import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "./db.ts";
import { getSetting, setSetting } from "./settings.ts";
import { buildAssets } from "./build.ts";
import { reportInstanceNow } from "./instances.ts";

const ROOT = join(import.meta.dir, "..");
const DATA_DIR = process.env.DATA_DIR || "./data";
const CACHE_FILE = join(DATA_DIR, "update-cache.json");
const MAINTENANCE_FILE = join(DATA_DIR, "maintenance.json");
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 Stunden
const KEEP_BACKUPS = 10;

export type ReleaseInfo = {
  version: string;
  tag: string;
  name: string;
  notes: string;
  url: string;
  published_at: string | null;
  prerelease: boolean;
};

export type UpdateChannel = "stable" | "beta";

export type UpdateState = {
  current: string;
  /** Version, die der Update-Knopf tatsächlich installieren würde. */
  target_version: string | null;
  /** "branch" = git pull, "release" = Tag auschecken. */
  target_kind: "branch" | "release" | null;
  /** z. B. "origin/main" oder das Release-Tag. */
  target_ref: string | null;
  repo: string | null;
  repo_source: "env" | "git" | null;
  latest: ReleaseInfo | null;
  /** Alle wählbaren Versionen (nach Kanal gefiltert), neueste zuerst. */
  releases: ReleaseInfo[];
  channel: UpdateChannel;
  /** Nur mit Git-Checkout lassen sich Tags und ältere Versionen installieren. */
  git_checkout: boolean;
  /** Branch, auf den ein späteres „Zurück auf den Branch“ zurückgeht. */
  checkout_branch: string | null;
  update_available: boolean;
  checked_at: string | null;
  error: string | null;
  status: "ok" | "no-repo" | "no-release" | "error";
};

export const LOCAL_VERSION = readLocalVersion();

/** Klartext zu den Git-Befunden, die kein Fehler sind, aber erklärt werden müssen. */
const GIT_HINTS: Record<string, string> = {
  "kein Upstream-Branch":
    "Noch kein Upstream-Branch – nach dem ersten Push (`git push -u origin main`) liest das Panel die Version von dort.",
  "kein Git-Checkout":
    "Kein Git-Checkout – Updates werden nur angezeigt, nicht automatisch installiert.",
};

let state: UpdateState = {
  current: LOCAL_VERSION,
  target_version: null,
  target_kind: null,
  target_ref: null,
  repo: null,
  repo_source: null,
  latest: null,
  releases: [],
  channel: "stable",
  git_checkout: false,
  checkout_branch: null,
  update_available: false,
  checked_at: null,
  error: null,
  status: "no-repo",
};

let refreshing: Promise<UpdateState> | null = null;
let applying = false;

/* ---------------- Update-Kanal ---------------- */

/** Stable sieht nur finale Releases, Beta zusätzlich Vorabversionen. */
export function getUpdateChannel(): UpdateChannel {
  return getSetting("update_channel") === "beta" ? "beta" : "stable";
}

export function setUpdateChannel(channel: UpdateChannel) {
  if (channel !== "stable" && channel !== "beta") return;
  setSetting("update_channel", channel);
  // Der nächste Check muss mit dem neuen Kanal laufen; die alte Liste wäre falsch.
  state = { ...state, channel, releases: [], latest: null, update_available: false, checked_at: null };
  persist();
}

/* ---------------- Version ---------------- */

export function readLocalVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version?: string };
    return String(pkg.version ?? "0.0.0");
  } catch {
    return "0.0.0";
  }
}

function readVersionFromJson(text: string): string | null {
  try {
    const pkg = JSON.parse(text) as { version?: unknown };
    return typeof pkg.version === "string" ? pkg.version : null;
  } catch {
    return null;
  }
}

function parseVersion(value: string): { nums: number[]; pre: string } {
  const clean = value.trim().replace(/^v/i, "");
  const dash = clean.indexOf("-");
  const core = dash === -1 ? clean : clean.slice(0, dash);
  const pre = dash === -1 ? "" : clean.slice(dash + 1);
  const nums = core.split(".").map((part) => {
    const n = Number.parseInt(part.replace(/\D.*$/, ""), 10);
    return Number.isFinite(n) ? n : 0;
  });
  while (nums.length < 3) nums.push(0);
  return { nums, pre };
}

/** Vergleicht Vorabversionen nach Semver: 1.0.0-beta.10 > 1.0.0-beta.9. */
function comparePrerelease(a: string, b: string): number {
  const pa = a.split(".");
  const pb = b.split(".");
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const left = pa[i];
    const right = pb[i];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const leftNum = /^\d+$/.test(left);
    const rightNum = /^\d+$/.test(right);
    if (leftNum && rightNum) {
      const diff = Number(left) - Number(right);
      if (diff !== 0) return diff;
    } else if (leftNum) {
      return -1; // numerische Kennung ist niedriger als eine alphanumerische
    } else if (rightNum) {
      return 1;
    } else if (left !== right) {
      return left > right ? 1 : -1;
    }
  }
  return 0;
}

/** >0 wenn a neuer als b, 0 gleich, <0 aelter. */
export function compareVersions(a: string, b: string): number {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  for (let i = 0; i < 3; i += 1) {
    if (va.nums[i] !== vb.nums[i]) return va.nums[i] - vb.nums[i];
  }
  // Eine Vorabversion (z. B. 1.0.0-beta) ist aelter als die finale Version.
  if (!va.pre && !vb.pre) return 0;
  if (!va.pre) return 1;
  if (!vb.pre) return -1;
  return comparePrerelease(va.pre, vb.pre);
}

/* ---------------- Git / Repo ---------------- */

async function run(
  args: string[],
  cwd = ROOT,
  timeoutMs = 30_000,
): Promise<{ ok: boolean; code: number | null; out: string; err: string }> {
  try {
    const proc = Bun.spawn(args, {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
      env: process.env as Record<string, string>,
    });
    const timer = setTimeout(() => {
      try {
        proc.kill();
      } catch {
        /* bereits beendet */
      }
    }, timeoutMs);
    const [out, err] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    const code = await proc.exited;
    clearTimeout(timer);
    return { ok: code === 0, code, out: out.trim(), err: err.trim() };
  } catch (error) {
    return {
      ok: false,
      code: null,
      out: "",
      err: error instanceof Error ? error.message : "Prozess konnte nicht gestartet werden",
    };
  }
}

function parseRepoFromRemote(remote: string): string | null {
  const trimmed = remote.trim();
  if (!trimmed) return null;
  const https = trimmed.match(/github\.com[/:]([^/]+)\/([^/\s]+?)(?:\.git)?$/i);
  if (https) return `${https[1]}/${https[2]}`;
  const ssh = trimmed.match(/^git@github\.com:([^/]+)\/([^/\s]+?)(?:\.git)?$/i);
  if (ssh) return `${ssh[1]}/${ssh[2]}`;
  return null;
}

export async function resolveRepo(): Promise<{ repo: string | null; source: "env" | "git" | null }> {
  const fromEnv = (process.env.GITHUB_REPO || "").trim();
  if (fromEnv) {
    const cleaned = fromEnv
      .replace(/^https?:\/\/github\.com\//i, "")
      .replace(/^git@github\.com:/i, "")
      .replace(/\.git$/i, "")
      .replace(/\/+$/, "");
    if (/^[\w.-]+\/[\w.-]+$/.test(cleaned)) return { repo: cleaned, source: "env" };
  }
  const remote = await run(["git", "config", "--get", "remote.origin.url"]);
  if (remote.ok) {
    const parsed = parseRepoFromRemote(remote.out);
    if (parsed) return { repo: parsed, source: "git" };
  }
  return { repo: null, source: null };
}

type GitTarget = {
  ok: boolean;
  version: string | null;
  ref: string | null;
  reason: string | null;
};

async function currentBranch(): Promise<string | null> {
  const branch = await run(["git", "symbolic-ref", "--short", "-q", "HEAD"]);
  return branch.ok && branch.out ? branch.out.trim() : null;
}

async function defaultBranch(): Promise<string> {
  const remoteHead = await run(["git", "symbolic-ref", "--short", "-q", "refs/remotes/origin/HEAD"]);
  if (remoteHead.ok && remoteHead.out.trim()) return remoteHead.out.trim().replace(/^origin\//, "");
  for (const name of ["main", "master"]) {
    const exists = await run(["git", "rev-parse", "--verify", "--quiet", `refs/heads/${name}`]);
    if (exists.ok) return name;
  }
  return "main";
}

/**
 * Ermittelt genau den Stand, den der Branch-Update-Knopf installieren würde: die
 * version aus package.json des Upstream-Branches. Auf einem ausgecheckten Tag
 * (Downgrade) wird der Branch genommen, auf den der Rückweg führt.
 */
async function detectGitTarget(): Promise<GitTarget> {
  const inside = await run(["git", "rev-parse", "--is-inside-work-tree"]);
  if (!inside.ok || inside.out !== "true") {
    return { ok: false, version: null, ref: null, reason: "kein Git-Checkout" };
  }

  const branch = await currentBranch();
  // Tags werden zusätzlich geforced: liegt lokal ein Tag mit anderem Inhalt (z. B. umgesetzt
  // oder von einem Wechsel übrig), scheitert sonst der ganze fetch – und damit jedes Update.
  const fetched = await run(["git", "fetch", "--quiet", "--prune", "origin", "+refs/tags/*:refs/tags/*"], ROOT, 60_000);
  if (!fetched.ok) {
    return { ok: false, version: null, ref: branch ? `origin/${branch}` : null, reason: `git fetch fehlgeschlagen: ${fetched.err || fetched.out}` };
  }

  let ref: string | null = null;
  if (branch) {
    const upstream = await run(["git", "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
    if (upstream.ok && upstream.out) ref = upstream.out.trim();
  }
  if (!ref) {
    const fallback = state.checkout_branch || await defaultBranch();
    const candidate = `origin/${fallback}`;
    const valid = await run(["git", "rev-parse", "--verify", "--quiet", candidate]);
    if (valid.ok) ref = candidate;
  }
  if (!ref) {
    return { ok: false, version: null, ref: null, reason: "kein Upstream-Branch" };
  }

  const show = await run(["git", "show", `${ref}:package.json`]);
  if (!show.ok) {
    return { ok: false, version: null, ref, reason: `package.json auf ${ref} nicht lesbar` };
  }
  const version = readVersionFromJson(show.out);
  if (!version) return { ok: false, version: null, ref, reason: "package.json ohne version-Feld" };
  return { ok: true, version, ref, reason: null };
}


/* ---------------- GitHub (nur fuer Release-Notes) ---------------- */

type GithubRelease = {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  prerelease?: boolean;
  draft?: boolean;
};

async function github(path: string): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "user-agent": "TeamPanel-UpdateCheck",
    "x-github-api-version": "2022-11-28",
  };
  const token = process.env.GITHUB_TOKEN;
  if (token) headers.authorization = `Bearer ${token}`;

  try {
    const res = await fetch(`https://api.github.com${path}`, {
      headers,
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) {
      return { ok: false, status: 404, data: null, error: "Repository oder Release nicht gefunden" };
    }
    if (res.status === 403 || res.status === 429) {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: "GitHub-Rate-Limit erreicht. Setze GITHUB_TOKEN für höhere Limits.",
      };
    }
    if (!res.ok) return { ok: false, status: res.status, data: null, error: `GitHub antwortete mit ${res.status}` };
    return { ok: true, status: res.status, data: await res.json() };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: error instanceof Error ? `GitHub nicht erreichbar: ${error.message}` : "GitHub nicht erreichbar",
    };
  }
}

function toRelease(input: GithubRelease): ReleaseInfo | null {
  const tag = String(input.tag_name ?? "").trim();
  if (!tag) return null;
  return {
    version: tag.replace(/^v/i, ""),
    tag,
    name: String(input.name ?? tag),
    notes: String(input.body ?? "").slice(0, 20_000),
    url: String(input.html_url ?? ""),
    published_at: input.published_at ? String(input.published_at) : null,
    prerelease: Boolean(input.prerelease),
  };
}

async function fetchReleases(repo: string, includePrerelease: boolean): Promise<{
  releases: ReleaseInfo[];
  error: string | null;
}> {
  // Die Listen-API kann das neueste Release kurzzeitig auslassen; /releases/latest
  // wird deshalb zusätzlich gelesen und per Tag zusammengeführt.
  const [list, newest] = await Promise.all([
    github(`/repos/${repo}/releases?per_page=100`),
    github(`/repos/${repo}/releases/latest`),
  ]);
  if ((list.ok && Array.isArray(list.data)) || (newest.ok && newest.data)) {
    const raw: GithubRelease[] = [];
    if (list.ok && Array.isArray(list.data)) raw.push(...(list.data as GithubRelease[]));
    if (newest.ok && newest.data) raw.push(newest.data as GithubRelease);
    const byTag = new Map<string, ReleaseInfo>();
    for (const item of raw) {
      const release = toRelease(item);
      if (!release || item.draft) continue;
      if (!includePrerelease && release.prerelease) continue;
      byTag.set(release.tag, release);
    }
    const releases = [...byTag.values()].sort((a, b) => compareVersions(b.version, a.version));
    if (releases.length) return { releases, error: null };
  } else if (list.error && list.status !== 404) {
    return { releases: [], error: list.error };
  }

  // Keine Releases vorhanden: Tags als Rückfallebene (auch für ältere Versionen).
  const tags = await github(`/repos/${repo}/tags?per_page=100`);
  if (tags.ok && Array.isArray(tags.data)) {
    const tagList = (tags.data as { name?: string }[])
      .map((t) => String(t.name ?? "").trim())
      .filter((name) => /^v?\d+\.\d+\.\d+/.test(name));
    const releases = tagList.map((tag) => ({
      version: tag.replace(/^v/i, ""),
      tag,
      name: tag,
      notes: "Kein GitHub-Release mit Changelog vorhanden – dieser Eintrag stammt aus den Git-Tags.",
      url: `https://github.com/${repo}/releases/tag/${tag}`,
      published_at: null,
      prerelease: /-/.test(tag.replace(/^v/i, "")),
    }));
    const filtered = releases.filter((r) => includePrerelease || !r.prerelease);
    filtered.sort((a, b) => compareVersions(b.version, a.version));
    return { releases: filtered, error: null };
  }
  return { releases: [], error: tags.error ?? null };
}

/* ---------------- Wartungsmodus ---------------- */

/**
 * Während eines Updates bauen sich Code und Assets neu. Solange das läuft, zeigt
 * die Oberfläche eine Wartungsseite mit Fortschritt statt Anfragen ins Leere laufen
 * zu lassen. Der Stand liegt in data/, damit auch der neu gestartete Prozess ihn
 * noch kennt.
 */
export type MaintenanceStep = { label: string; state: "pending" | "running" | "done" | "failed"; detail?: string };

export type MaintenanceStatus = {
  state: "running" | "ready" | "failed";
  version: string;
  from: string;
  to: string | null;
  steps: MaintenanceStep[];
  step_index: number;
  started_at: string;
  elapsed_ms: number;
  finished_at: string | null;
  /** Zufallswert aus der Wartungs-URL – nur wer sie kennt, sieht die Details. */
  token: string;
  error: string | null;
  rollback: boolean;
  restart_required: boolean;
};

let maintenance: MaintenanceStatus | null = null;

function persistMaintenance() {
  if (!maintenance) return;
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(MAINTENANCE_FILE, JSON.stringify(maintenance, null, 2), "utf8");
  } catch {
    /* Fortschritt ist optional */
  }
}

function readMaintenanceFile(): MaintenanceStatus | null {
  try {
    if (!existsSync(MAINTENANCE_FILE)) return null;
    const data = JSON.parse(readFileSync(MAINTENANCE_FILE, "utf8")) as MaintenanceStatus;
    return data && typeof data === "object" && Array.isArray(data.steps) ? data : null;
  } catch {
    return null;
  }
}

/**
 * Stand für den neuen Prozess: ein Lauf, der nach dem Neustart noch als „running“
 * markiert ist, war abgebrochen – die neue Version läuft aber. Erst wenn der Lauf
 * älter als RUN_GRACE_MS ist, ist das sicher (der Neuaufbau selbst braucht nur
 * Sekunden); ein fertiger Lauf bleibt kurz liegen, damit die Wartungsseite ihn sieht.
 */
export function maintenanceState(): { wasRunning: boolean; status: MaintenanceStatus | null } {
  const saved = readMaintenanceFile();
  if (!saved) return { wasRunning: false, status: null };
  const running = saved.state === "running";
  const old = running
    ? runAgeMinutes(saved) >= RUN_TIMEOUT_MINUTES
    : Date.now() - Date.parse(saved.finished_at || saved.started_at) > 10 * 60 * 1000;
  if (old) {
    clearMaintenance();
    return { wasRunning: false, status: null };
  }
  maintenance = saved;
  return { wasRunning: running, status: saved };
}

export function getMaintenance(): MaintenanceStatus | null {
  return maintenance;
}

/**
 * Die Wartungsseite fragt mit ihrem Token. Nach einem Neustart hat der neue Prozess
 * den Stand nicht mehr im Speicher – dann zählt die Datei, und der Fortschritt
 * springt auf „fertig“ (der Prozess, der es beendet hätte, ist schon weg).
 */
export function maintenanceForToken(token: string): MaintenanceStatus | null {
  // Immer die Datei lesen: ein zweiter Prozess kann den Stand verändert haben.
  const current = readMaintenanceFile() ?? maintenance;
  if (!current || !token || current.token !== token) return null;
  if (current.state === "running" && runAgeMinutes(current) >= RUN_TIMEOUT_MINUTES) {
    current.state = "failed";
    current.error = current.error || "Der Update-Lauf wurde beim Neustart unterbrochen. Das Panel läuft mit der vorherigen Version – bitte neu starten und erneut installieren.";
    current.restart_required = false;
  }
  return { ...current, elapsed_ms: Date.now() - Date.parse(current.started_at) };
}

/* ---------------- Cache ---------------- */

function persist() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(CACHE_FILE, JSON.stringify(state, null, 2), "utf8");
  } catch {
    /* Cache ist optional */
  }
}

function restoreCache() {
  try {
    if (!existsSync(CACHE_FILE)) return;
    const cached = JSON.parse(readFileSync(CACHE_FILE, "utf8")) as Partial<UpdateState>;
    if (!cached || typeof cached !== "object") return;
    // Alter Cache ohne Kanal/Release-Liste wird verworfen, damit die neuen
    // Versionen nicht erst nach sechs Stunden auftauchen.
    const hasNewShape = Array.isArray(cached.releases) && (cached.channel === "stable" || cached.channel === "beta");
    state = {
      ...state,
      repo: cached.repo ?? null,
      repo_source: cached.repo_source ?? null,
      latest: cached.latest ?? null,
      releases: Array.isArray(cached.releases) ? cached.releases : [],
      channel: cached.channel === "beta" ? "beta" : "stable",
      git_checkout: Boolean(cached.git_checkout),
      checkout_branch: typeof cached.checkout_branch === "string" ? cached.checkout_branch : null,
      checked_at: hasNewShape ? cached.checked_at ?? null : null,
      error: cached.error ?? null,
      status: cached.status ?? "no-repo",
      target_version: cached.target_version ?? null,
      target_kind: cached.target_kind ?? null,
      target_ref: cached.target_ref ?? null,
    };
  } catch {
    /* defekter Cache wird ignoriert */
  }
}

function recomputeAvailability(): boolean {
  const current = readLocalVersion();
  return Boolean(state.target_version && compareVersions(state.target_version, current) > 0);
}

/* ---------------- Check ---------------- */

export async function refreshUpdateState(force = false): Promise<UpdateState> {
  if (refreshing) return refreshing;

  refreshing = (async () => {
    const current = readLocalVersion();
    const { repo, source } = await resolveRepo();
    const channel = getUpdateChannel();

    const fresh = !force && state.checked_at && state.repo === repo && state.channel === channel &&
      Date.now() - Date.parse(state.checked_at) < CHECK_INTERVAL_MS;
    if (fresh) {
      state = { ...state, current, channel, update_available: recomputeAvailability() };
      return state;
    }

    const [gitTarget, releaseResult] = await Promise.all([
      detectGitTarget(),
      repo
        ? fetchReleases(repo, channel === "beta")
        : Promise.resolve({ releases: [], error: null }),
    ]);

    const releases = releaseResult.releases;
    const latest = releases[0] ?? null;

    // Vorrang hat der Branch: das ist genau das, was der Update-Knopf installiert.
    let targetVersion: string | null = null;
    let targetKind: UpdateState["target_kind"] = null;
    let targetRef: string | null = null;
    let error: string | null = null;
    let status: UpdateState["status"] = "ok";

    const previousBranchTarget =
      state.target_kind === "branch" && state.target_ref && state.target_version
        ? { ref: state.target_ref, version: state.target_version }
        : null;

    if (gitTarget.ok && gitTarget.version) {
      // Beta darf ein neueres Vorab-Release auschecken; Stable folgt dem Branch.
      if (channel === "beta" && latest && compareVersions(latest.version, gitTarget.version) > 0) {
        targetVersion = latest.version;
        targetKind = "release";
        targetRef = latest.tag;
      } else {
        targetVersion = gitTarget.version;
        targetKind = "branch";
        targetRef = gitTarget.ref;
      }
    } else if (previousBranchTarget && gitTarget.ref === previousBranchTarget.ref) {
      // fetch/Netzfehler: letzten bekannten Branch-Stand behalten, aber den Grund melden.
      targetVersion = previousBranchTarget.version;
      targetKind = "branch";
      targetRef = previousBranchTarget.ref;
      status = "error";
      error = `Update-Check fehlgeschlagen: ${gitTarget.reason}`;
    } else if (latest) {
      targetVersion = latest.version;
      targetKind = "release";
      targetRef = latest.tag;
      const why = gitTarget.reason === "kein Upstream-Branch"
        ? "Kein Upstream-Branch gesetzt (git branch --set-upstream-to=origin/main)."
        : gitTarget.reason === "kein Git-Checkout"
          ? "Kein Git-Checkout."
          : gitTarget.reason;
      error = [
        why,
        "Die angezeigte Version stammt aus dem GitHub-Release und kann nicht automatisch installiert werden.",
      ].filter(Boolean).join(" ");
    } else {
      status = repo ? "no-release" : "no-repo";
      if (repo && releaseResult.error && /nicht erreichbar|Rate-Limit|antwortete mit/.test(releaseResult.error)) {
        // GitHub ist gerade nicht erreichbar – das ist ein Fehler, kein „noch kein Release".
        status = "error";
        error = releaseResult.error;
      } else if (repo) {
        const gitHint =
          GIT_HINTS[gitTarget.reason ?? ""] ?? gitTarget.reason;
        const releaseHint =
          releaseResult.error && /nicht erreichbar|Rate-Limit|antwortete mit/.test(releaseResult.error)
            ? releaseResult.error
            : "Noch kein Release oder Tag im Repository.";
        error = [gitHint, releaseHint].filter(Boolean).join(" ");
      } else if (gitTarget.reason && gitTarget.reason !== "kein Git-Checkout") {
        error = `Update-Check fehlgeschlagen: ${gitTarget.reason}`;
      } else {
        error = "Kein GitHub-Repository konfiguriert (GITHUB_REPO setzen).";
      }
    }

    if (releaseResult.error && status === "ok") {
      error = error ? `${error} ${releaseResult.error}` : releaseResult.error;
    }

    state = {
      current,
      target_version: targetVersion,
      target_kind: targetKind,
      target_ref: targetRef,
      repo,
      repo_source: source,
      latest,
      releases,
      channel,
      git_checkout: gitTarget.reason !== "kein Git-Checkout",
      checkout_branch: state.checkout_branch,
      update_available: Boolean(targetVersion && compareVersions(targetVersion, current) > 0),
      checked_at: new Date().toISOString(),
      error,
      status,
    };
    persist();
    return state;
  })().finally(() => {
    refreshing = null;
  });

  return refreshing;
}

export function getUpdateState(): UpdateState {
  const current = readLocalVersion();
  const channel = getUpdateChannel();
  // Ein zwischengespeichertes Ziel, das nicht neuer als die lokale Version ist,
  // ist kein sinnvolles Update-Ziel (z. B. nach einem lokalen Versionssprung).
  const ahead = Boolean(state.target_version && compareVersions(state.target_version, current) <= 0);
  return {
    ...state,
    channel,
    // Beim Kanalwechsel keine alte Release-Liste des anderen Kanals zeigen.
    releases: state.channel === channel ? state.releases : [],
    target_version: ahead ? null : state.target_version,
    target_kind: ahead ? null : state.target_kind,
    target_ref: ahead ? null : state.target_ref,
    current,
    update_available: !ahead && Boolean(state.target_version && compareVersions(state.target_version, current) > 0),
  };
}

export function startAutoCheck() {
  restoreCache();
  void refreshUpdateState().catch(() => undefined);
  setInterval(() => {
    void refreshUpdateState().catch(() => undefined);
  }, CHECK_INTERVAL_MS).unref?.();
}

/* ---------------- Installation ---------------- */

export function isSupervised(): boolean {
  return Boolean(
    process.env.P_SERVER_UUID ||
      process.env.P_SERVER_LOCATION ||
      process.env.PTERODACTYL ||
      process.env.SERVER_MEMORY ||
      process.env.FEATHER_PANEL ||
      process.env.FEATHERPANEL,
  );
}

/** Konsistenter Snapshot inklusive aller WAL-Daten (VACUUM INTO statt Dateikopie). */
function backupDatabase(): string | null {
  const source = join(DATA_DIR, "panel.db");
  if (!existsSync(source)) return null;

  const dir = join(DATA_DIR, "backups");
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const target = join(dir, `panel-${stamp}.db`);

  try {
    db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  } catch {
    // Notloesung: erst WAL wegschreiben, dann kopieren. Sonst fehlen
    // die zuletzt geschriebenen Zeilen im Backup.
    try {
      db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    } catch {
      /* Checkpoint ist best effort */
    }
    try {
      copyFileSync(source, target);
    } catch {
      return null;
    }
  }

  rotateBackups(dir);
  return target;
}

function rotateBackups(dir: string) {
  try {
    const files = readdirSync(dir)
      .filter((name) => /^panel-.*\.db$/.test(name))
      .sort()
      .reverse();
    for (const old of files.slice(KEEP_BACKUPS)) {
      unlinkSync(join(dir, old));
    }
  } catch {
    /* Rotation ist optional */
  }
}

export type ApplyResult = {
  ok: boolean;
  message: string;
  steps: string[];
  restart_required: boolean;
  restart_in_seconds: number | null;
  from: string;
  to: string | null;
  /** "maintenance" = Oberfläche jetzt auf /maintenance?t=… umleiten. */
  mode?: "maintenance";
  maintenance_url?: string;
};

/** Ein Update-Lauf: Wartungsseite, Schritte, Abschluss oder Rückrollung. */
type Run = {
  from: string;
  to: string | null;
  steps: string[];
  start: (labels: string[]) => void;
  step: (label: string, detail?: string, index?: number) => void;
  failStep: (label: string, message: string) => void;
  finish: (ok: boolean, error: string | null, rollback: boolean) => void;
  progress: () => MaintenanceStatus;
};

function startRun(from: string, keepToken?: string): Run {
  // Wartungsseite und Update teilen sich denselben Lauf, wenn die Seite schon offen ist.
  const token = keepToken || crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  const started = new Date().toISOString();
  const steps: string[] = [];
  maintenance = {
    state: "running",
    version: from,
    from,
    to: null,
    steps: [],
    step_index: 0,
    started_at: started,
    elapsed_ms: 0,
    finished_at: null,
    token,
    error: null,
    rollback: false,
    restart_required: false,
  };
  persistMaintenance();

  const run: Run = {
    from,
    to: null,
    steps,
    start(labels) {
      if (!maintenance) return;
      maintenance.steps = labels.map((label) => ({ label, state: "pending" }));
      maintenance.step_index = 0;
      persistMaintenance();
    },
    step(label, detail, index) {
      if (!maintenance) return;
      const target = typeof index === "number"
        ? index
        : maintenance.steps.findIndex((s) => s.label === label && s.state !== "done");
      if (target >= 0 && maintenance.steps[target]) {
        // Alles davor gilt als erledigt – auch wenn eine Reihe von Schritten übersprungen wird.
        for (let i = 0; i <= target; i += 1) {
          const s = maintenance.steps[i];
          if (!s) continue;
          if (i < target && s.state === "pending") s.state = "done";
        }
        maintenance.steps[target] = { label, state: "done", detail };
        maintenance.step_index = target;
      }
      persistMaintenance();
    },
    failStep(label, message) {
      if (!maintenance) return;
      const target = maintenance.steps.findIndex((s) => s.label === label && s.state !== "done");
      const index = target >= 0 ? target : maintenance.steps.length - 1;
      if (maintenance.steps[index]) maintenance.steps[index] = { label, state: "failed", detail: message };
      maintenance.step_index = Math.max(0, index);
      persistMaintenance();
    },
    finish(ok, error, rollback) {
      if (!maintenance) return;
      maintenance.state = ok ? "ready" : "failed";
      maintenance.error = error;
      maintenance.rollback = rollback;
      maintenance.finished_at = new Date().toISOString();
      maintenance.elapsed_ms = Date.now() - Date.parse(maintenance.started_at);
      persistMaintenance();
    },
    progress() {
      return { ...(maintenance as MaintenanceStatus), elapsed_ms: Date.now() - Date.parse(started) };
    },
  };
  return run;
}

/** Oberfläche ruft das kurz vor dem Update: sofort die Wartungsseite zeigen. */
export function beginMaintenance(fromVersion?: string): { url: string } {
  const from = fromVersion || readLocalVersion();
  startRun(from);
  // Dieselbe URL für den echten Lauf (siehe applyUpdate): der Stand in der Datei
  // bleibt gültig, nur die Schritte füllen sich.
  return { url: maintenanceUrl() };
}

function maintenanceUrl(): string {
  const token = maintenance?.token || "";
  const name = encodeURIComponent((getSetting("panel_name") || "").slice(0, 40));
  return `/maintenance?t=${encodeURIComponent(token)}${name ? `&name=${name}` : ""}`;
}

/** Länger als das gilt ein Lauf als hängend. */
const RUN_TIMEOUT_MINUTES = 10;

function runAgeMinutes(status: MaintenanceStatus): number {
  return (Date.now() - Date.parse(status.started_at)) / 60_000;
}

function abandoned(): ApplyResult {
  const steps = (getMaintenance()?.steps ?? []).map((s) => s.label);
  clearMaintenance();
  return {
    ok: false,
    message: "Ein früheres Update wurde unterbrochen. Der Lauf wurde zurückgesetzt – bitte das Update erneut starten.",
    steps: [...steps, "Wartungsstatus zurückgesetzt"],
    restart_required: false,
    restart_in_seconds: null,
    from: readLocalVersion(),
    to: null,
  };
}

function clearMaintenance() {
  maintenance = null;
  try {
    if (existsSync(MAINTENANCE_FILE)) unlinkSync(MAINTENANCE_FILE);
  } catch {
    /* egal */
  }
}

const STEP_LABELS = [
  "Repo-Stand holen",
  "Datenbank sichern",
  "Versionsstand wechseln",
  "Abhängigkeiten installieren",
  "Assets neu bauen und prüfen",
  "Panel neu starten",
];

/**
 * Spielt ein Update ein: Branch-Stand (ohne Tag) oder eine konkrete Version (Tag,
 * auch älter). Läuft im Hintergrund, damit die Wartungsseite den Fortschritt sieht.
 * Schlägt ein Schritt fehl, wird auf den vorherigen Stand zurückgerollt – die neue
 * Version wird nie gestartet, wenn die Assets nicht sauber bauen.
 */
export async function applyUpdate(targetTag?: string): Promise<ApplyResult> {
  const from = readLocalVersion();
  const requestedTag = (targetTag || "").trim();

  if (process.env.TEAMPANEL_DISABLE_UPDATE === "1") {
    return {
      ok: false, message: "Selbst-Update ist per TEAMPANEL_DISABLE_UPDATE=1 deaktiviert.",
      steps: [], restart_required: false, restart_in_seconds: null, from, to: null,
    };
  }
  if (applying) {
    return {
      ok: false, message: "Es läuft bereits ein Update. Bitte warten.",
      steps: [], restart_required: false, restart_in_seconds: null, from, to: null,
    };
  }
  const previous = getMaintenance() ?? maintenanceState().status;
  if (previous) {
    // Läuft gerade wirklich ein Update (Schritte begonnen)? Dann blockieren.
    if (previous.state === "running" && previous.steps.length && runAgeMinutes(previous) < RUN_TIMEOUT_MINUTES) {
      return {
        ok: false, message: "Es läuft bereits ein Update. Bitte warten.",
        steps: [], restart_required: false, restart_in_seconds: null, from, to: null,
      };
    }
    // Eine nur geöffnete Wartungsseite nimmt das Update mit; alles andere ist alt.
    if (!(previous.state === "running" && !previous.steps.length && previous.from === from)) clearMaintenance();
  }
  const inside = await run(["git", "rev-parse", "--is-inside-work-tree"]);
  if (!inside.ok || inside.out !== "true") {
    return {
      ok: false,
      message: "Dieser Ordner ist kein Git-Checkout. Lege den Server im Egg per Git-Repo an (Egg-Variable GIT_ADDRESS) oder lade die neue Version manuell hoch.",
      steps: [], restart_required: false, restart_in_seconds: null, from, to: null,
    };
  }

  // Nur getrackte Änderungen blockieren. Ungetrackte Dateien (Uploads, lokale
  // Notizen) werden von git pull nicht überschrieben.
  const dirty = await run(["git", "status", "--porcelain", "--untracked-files=no"]);
  if (!dirty.ok) {
    return {
      ok: false, message: `git status fehlgeschlagen: ${dirty.err || dirty.out}`,
      steps: [], restart_required: false, restart_in_seconds: null, from, to: null,
    };
  }
  const changes = dirty.out.split("\n").map((l) => l.trim()).filter(Boolean);
  if (changes.length) {
    return {
      ok: false,
      message: "Es gibt lokale Änderungen an versionierten Dateien. Bitte committen oder verwerfen – sonst würde das Update sie überschreiben.",
      steps: changes.slice(0, 10), restart_required: false, restart_in_seconds: null, from, to: null,
    };
  }

  // Ein lokaler Tag mit abweichendem Inhalt würde den fetch sonst abbrechen ("would clobber existing tag").
  const check = await run(["git", "fetch", "--prune", "origin", "+refs/heads/*:refs/remotes/origin/*", "+refs/tags/*:refs/tags/*"], ROOT, 120_000);
  if (!check.ok) {
    return {
      ok: false, message: `git fetch fehlgeschlagen: ${check.err || check.out}`,
      steps: [], restart_required: false, restart_in_seconds: null, from, to: null,
    };
  }
  return runInBackground(from, requestedTag);
}

/** Ab hier läuft der Lauf im Hintergrund; die Antwort startet nur die Wartungsseite. */
function runInBackground(from: string, requestedTag: string): ApplyResult {
  // Eine schon geöffnete Wartungsseite behält ihren Token – sie zeigt dann live
  // den Fortschritt dieses Laufs.
  const opened = getMaintenance();
  const flow = startRun(from, opened && opened.state === "running" && !opened.steps.length && opened.from === from ? opened.token : undefined);
  applying = true;
  void executeRun(flow, from, requestedTag)
    .catch((error) => {
      flow.finish(false, error instanceof Error ? error.message : "Unbekannter Fehler beim Update.", false);
      stepsFromRun(flow).forEach((line) => console.error("[update]", line));
    })
    .finally(() => {
      applying = false;
    });

  return {
    ok: true,
    message: "Update gestartet. Das Panel baut sich gerade neu auf.",
    steps: [],
    restart_required: true,
    restart_in_seconds: null,
    from,
    to: null,
    mode: "maintenance",
    maintenance_url: maintenanceUrl(),
  };

}

function stepsFromRun(flow: Run): string[] {
  return flow.progress().steps.map((s) => `${s.state === "done" ? "✓" : s.state === "failed" ? "✗" : "·"} ${s.label}${s.detail ? " – " + s.detail : ""}`);
}

async function executeRun(flow: Run, from: string, requestedTag: string) {
  flow.start(STEP_LABELS);
  const exec = (args: string[], cwd = ROOT, timeoutMs = 30_000) => run(args, cwd, timeoutMs);
  const supervised = isSupervised();
  try {
    // ---------- 1. Repo-Stand ----------
    let branch = await currentBranch();
    let returnedFromTag = false;
    if (!branch) {
      const returnBranch = state.checkout_branch || await defaultBranch();
      const checkout = await run(["git", "checkout", returnBranch]);
      if (!checkout.ok) throw new UpdateFailure("Repo-Stand holen", `Rückkehr auf den Branch „${returnBranch}“ fehlgeschlagen: ${checkout.err || checkout.out}`);
      branch = returnBranch;
      returnedFromTag = true;
      flow.step("Repo-Stand holen", `zurück auf ${returnBranch}`);
    } else {
      flow.step("Repo-Stand holen", branch);
    }

    // Für einen Tag-Pull (Downgrade) genügt der Tag im Checkout – der Upstream
    // wird nur für den Branch-Weg gebraucht.
    const upstream = await run(["git", "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
    const upstreamRef = upstream.ok && upstream.out ? upstream.out.trim() : null;
    if (!requestedTag && !upstreamRef) {
      throw new UpdateFailure("Repo-Stand holen", "Kein Upstream-Branch gesetzt. Setze ihn z. B. mit: git branch --set-upstream-to=origin/main");
    }

    // ---------- Ziel bestimmen: Tag oder Branch-Stand ----------
    let tag: string | null = null;
    let tagVersion: string | null = null;
    if (requestedTag) {
      tag = requestedTag.replace(/^refs\/tags\//, "");
      if (!/^[A-Za-z0-9._-]{1,80}$/.test(tag)) throw new UpdateFailure("Repo-Stand holen", "Ungültiger Versions-Tag.");
      const tagRef = await run(["git", "rev-parse", "--verify", "--quiet", `refs/tags/${tag}^{commit}`]);
      if (!tagRef.ok || !tagRef.out) throw new UpdateFailure("Repo-Stand holen", `Den Tag „${tag}“ gibt es im Checkout nicht.`);
      const tagPkg = await run(["git", "show", `${tag}:package.json`]);
      tagVersion = readVersionFromJson(tagPkg.out);
      if (!tagVersion) throw new UpdateFailure("Repo-Stand holen", `package.json auf ${tag} ist nicht lesbar.`);
      if (compareVersions(tagVersion, from) === 0) {
        flow.step("Repo-Stand holen", "zeigt auf das gewählte Ziel", 0);
        flow.step("Datenbank sichern", "Version ist bereits installiert", 1);
        for (let i = 2; i < STEP_LABELS.length; i += 1) flow.step(STEP_LABELS[i], "nicht nötig", i);
        flow.finish(true, null, false);
        return;
      }
    }

    const returnBranch = branch || state.checkout_branch || await defaultBranch();
    if (!tag) flow.step("Repo-Stand holen", `${upstreamRef} verglichen`);

    // Bereits aktuell (nur bei Branch-Ziel mit unverändertem Stand).
    if (!tag && upstreamRef) {
      const behind = await run(["git", "rev-list", "--count", `HEAD..${upstreamRef}`]);
      if (behind.ok && behind.out.trim() === "0" && !returnedFromTag) {
        flow.step("Repo-Stand holen", "bereits aktuell", 0);
        flow.step("Datenbank sichern", "nicht nötig", 1);
        for (let i = 2; i < STEP_LABELS.length; i += 1) flow.step(STEP_LABELS[i], "nicht nötig", i);
        state = {
          ...state,
          current: from,
          target_version: from,
          target_kind: "branch",
          target_ref: upstreamRef,
          checkout_branch: null,
          update_available: false,
          checked_at: new Date().toISOString(),
        };
        persist();
        flow.finish(true, null, false);
        return;
      }
    }

    // ---------- 2. Datenbank sichern ----------
    const backup = backupDatabase();
    flow.step("Datenbank sichern", backup ? backup.split(/[\\/]/).pop() || "gesichert" : "keine Datenbank vorhanden");

    // ---------- 3. Versionsstand wechseln ----------
    const before = await run(["git", "rev-parse", "HEAD"]);
    if (!before.ok || !before.out) throw new UpdateFailure("Versionsstand wechseln", "Aktueller Commit konnte nicht ermittelt werden.");
    const beforeSha = before.out.trim();

    if (tag) {
      // Nur Dateien umstellen, nicht den Branch loslassen: `checkout --detach` schreibt sonst
      // Laufzeitdaten (z. B. data/panel.db) über die offene Datenbank – auf Windows mit
      // „unable to unlink data/panel.db“ und danach auch kein Rollback mehr.
      const checkout = await run(["git", "reset", "--hard", `refs/tags/${tag}`], ROOT, 120_000);
      if (!checkout.ok) throw new UpdateFailure("Versionsstand wechseln", `${tag} konnte nicht ausgecheckt werden: ${(checkout.err || checkout.out || "").slice(0, 500)}`);
      flow.step("Versionsstand wechseln", `v${tagVersion} (${tag})`);
    } else {
      const pull = await run(["git", "pull", "--ff-only"], ROOT, 120_000);
      if (!pull.ok) {
        const detail = `${pull.err || ""} ${pull.out || ""}`.trim();
        const hint = /untracked working tree file/i.test(detail)
          ? "Eine ungetrackte Datei würde überschrieben. Bitte umbenennen oder löschen."
          : "Meist liegen lokale Commits vor oder der Branch ist divergiert.";
        throw new UpdateFailure("Versionsstand wechseln", `git pull --ff-only fehlgeschlagen. ${hint} Details: ${detail}`);
      }
      flow.step("Versionsstand wechseln", branch || "Branch");
    }
    const after = await run(["git", "rev-parse", "HEAD"]);
    const to = readLocalVersion();
    flow.to = to;

    const different = after.ok && after.out.trim() !== beforeSha;
    const rollbackToPrevious = async (why: string) => {
      flow.failStep("Assets neu bauen und prüfen", why);
      // Zurück auf den Stand vor dem Wechsel; der Report sagt ehrlich, ob das geklappt hat.
      const rollback = await run(["git", "reset", "--hard", beforeSha], ROOT, 60_000);
      if (rollback.ok) {
        flow.failStep("Versionsstand wechseln", "zurückgerollt");
        return true;
      }
      flow.failStep("Versionsstand wechseln", `Rollback fehlgeschlagen: ${(rollback.err || rollback.out || "").slice(0, 300)}`);
      return false;
    };

    // ---------- 4. Abhängigkeiten ----------
    const pkgChanged = await run(["git", "diff", "--name-only", beforeSha, "HEAD", "--", "package.json"]);
    if ((pkgChanged.ok && pkgChanged.out.trim()) || !different) {
      const bunCheck = await run(["bun", "--version"]);
      const install = bunCheck.ok
        ? await run(["bun", "install"], ROOT, 180_000)
        : await run(["npm", "install", "--omit-dev"], ROOT, 180_000);
      if (!install.ok) {
        const detail = (install.err || install.out || "").slice(0, 600);
        flow.failStep("Abhängigkeiten installieren", detail);
        const back = await rollbackToPrevious("Abhängigkeiten konnten nicht installiert werden.");
        flow.finish(false, `Abhängigkeiten konnten nicht installiert werden – ${back ? "das Panel wurde zurückgerollt" : "der Rückbau ist fehlgeschlagen, bitte neu starten"}. Details: ${detail}`, back);
        return;
      }
      flow.step("Abhängigkeiten installieren", bunCheck.ok ? "bun install" : "npm install");

      // Eine versionierte bun.lock darf den nächsten Update-Lauf nicht blockieren.
      const lockTracked = await run(["git", "ls-files", "--error-unmatch", "bun.lock"]);
      if (lockTracked.ok) {
        const lockDirty = await run(["git", "status", "--porcelain", "--", "bun.lock"]);
        if (lockDirty.ok && lockDirty.out.trim()) await run(["git", "checkout", "--", "bun.lock"]);
      }
    } else {
      flow.step("Abhängigkeiten installieren", "package.json unverändert");
    }

    // ---------- 5. Assets neu bauen und prüfen ----------
    const build = await buildAssets(ROOT);
    if (!build.ok) {
      const back = await rollbackToPrevious(build.error || "Assets bauen fehlgeschlagen.");
      // Der vorherige Stand wird wieder gebaut, damit auch er einen gültigen Build hat.
      const rebuilt = await buildAssets(ROOT);
      flow.finish(
        false,
        back
          ? `${build.error || "Assets bauen fehlgeschlagen."} Das Panel wurde auf v${from} zurückgerollt${rebuilt.ok ? " (Assets neu gebaut)" : ""}.`
          : `${build.error || "Assets bauen fehlgeschlagen."} Der Rückbau auf v${from} ist fehlgeschlagen – bitte den Server neu starten und den Stand prüfen.`,
        back,
      );
      return;
    }
    flow.step("Assets neu bauen und prüfen", build.summary[build.summary.length - 1] || "ok");

    // ---------- 6. Neustart ----------
    state = {
      ...state,
      current: to,
      target_version: to,
      target_kind: tag ? "release" : "branch",
      target_ref: tag || upstreamRef || null,
      checkout_branch: tag ? returnBranch : null,
      update_available: false,
      checked_at: new Date().toISOString(),
      error: null,
    };
    persist();
    flow.step("Panel neu starten", supervised ? "Prozess startet neu" : "bitte manuell neu starten");

    if (supervised) {
      const progress = flow.progress();
      maintenance = { ...progress, state: "ready", finished_at: new Date().toISOString(), elapsed_ms: Date.now() - Date.parse(progress.started_at) };
      persistMaintenance();
      console.log(`[update] Update auf v${to} fertig (${(maintenance.elapsed_ms / 1000).toFixed(1)} s). Neustart.`);
      reportInstanceNow();
      setTimeout(() => process.exit(0), 1200);
    } else {
      flow.finish(true, null, false);
    }
  } catch (error) {
    if (error instanceof UpdateFailure) {
      flow.failStep(error.step, error.message);
      flow.finish(false, error.message, false);
    } else {
      flow.finish(false, error instanceof Error ? error.message : "Unbekannter Fehler beim Update.", false);
    }
    stepsFromRun(flow).forEach((line) => console.error("[update]", line));
  }
}

/** Fehler in einem Schritt: Schritt + Klartext. */
class UpdateFailure extends Error {
  constructor(public step: string, message: string) {
    super(message);
  }
}
