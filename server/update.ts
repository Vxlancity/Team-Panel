import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "./db.ts";
import { getSetting, setSetting } from "./settings.ts";

const ROOT = join(import.meta.dir, "..");
const DATA_DIR = process.env.DATA_DIR || "./data";
const CACHE_FILE = join(DATA_DIR, "update-cache.json");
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
  const fetched = await run(["git", "fetch", "--quiet", "--prune", "origin"], ROOT, 60_000);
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
};

export async function applyUpdate(targetTag?: string): Promise<ApplyResult> {
  const from = readLocalVersion();
  const requestedTag = (targetTag || "").trim();
  const steps: string[] = [];
  const result = (data: Omit<ApplyResult, "from" | "steps">): ApplyResult => ({ ...data, steps, from });

  const fail = (message: string): ApplyResult =>
    result({ ok: false, message, restart_required: false, restart_in_seconds: null, to: null });

  const upToDate = (): ApplyResult =>
    result({
      ok: true,
      message: "Das Panel ist bereits auf dem neuesten Stand.",
      restart_required: false,
      restart_in_seconds: null,
      to: null,
    });

  if (process.env.TEAMPANEL_DISABLE_UPDATE === "1") {
    return fail("Selbst-Update ist per TEAMPANEL_DISABLE_UPDATE=1 deaktiviert.");
  }
  if (applying) return fail("Es läuft bereits ein Update. Bitte warten.");

  applying = true;
  try {
    const inside = await run(["git", "rev-parse", "--is-inside-work-tree"]);
    if (!inside.ok || inside.out !== "true") {
      return fail(
        "Dieser Ordner ist kein Git-Checkout. Lege den Server im Egg per Git-Repo an (Egg-Variable GIT_ADDRESS) oder lade die neue Version manuell hoch.",
      );
    }

    // Nur getrackte Aenderungen blockieren. Ungetrackte Dateien (Uploads,
    // lokale Notizen) werden von git pull nicht ueberschrieben.
    const dirty = await run(["git", "status", "--porcelain", "--untracked-files=no"]);
    if (!dirty.ok) return fail(`git status fehlgeschlagen: ${dirty.err || dirty.out}`);
    const changes = dirty.out.split("\n").map((l) => l.trim()).filter(Boolean);
    if (changes.length) {
      steps.push(...changes.slice(0, 10));
      return fail(
        "Es gibt lokale Änderungen an versionierten Dateien. Bitte committen oder verwerfen – sonst würde das Update sie überschreiben.",
      );
    }

    // Nach einem Downgrade hängt der Checkout an einem Tag. Für ein normales
    // Update zuerst zurück auf den Branch, sonst gibt es keinen Upstream.
    let branch = await currentBranch();
    let returnedFromTag = false;
    if (!branch) {
      const returnBranch = state.checkout_branch || await defaultBranch();
      const checkout = await run(["git", "checkout", returnBranch]);
      if (!checkout.ok) {
        return fail(`Rückkehr auf den Branch „${returnBranch}“ fehlgeschlagen: ${checkout.err || checkout.out}`);
      }
      steps.push(`git checkout ${returnBranch}`);
      branch = returnBranch;
      returnedFromTag = true;
    }

    const upstream = await run(["git", "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
    if (!upstream.ok || !upstream.out) {
      return fail(
        "Kein Upstream-Branch gesetzt. Setze ihn z. B. mit: git branch --set-upstream-to=origin/main",
      );
    }
    const upstreamRef = upstream.out.trim();

    const { repo } = await resolveRepo();
    if (!repo) steps.push("Kein GitHub-Repo erkannt – Update per git pull auf origin.");

    const fetchRes = await run(["git", "fetch", "--all", "--tags", "--prune"]);
    if (!fetchRes.ok) return fail(`git fetch fehlgeschlagen: ${fetchRes.err || fetchRes.out}`);
    steps.push("git fetch --all --tags");

    // Ein konkreter Tag (auch älter als die aktuelle Version) wird ausgecheckt.
    if (requestedTag) {
      const tag = requestedTag.replace(/^refs\/tags\//, "");
      if (!/^[A-Za-z0-9._-]{1,80}$/.test(tag)) return fail("Ungültiger Versions-Tag.");
      const tagRef = await run(["git", "rev-parse", "--verify", "--quiet", `refs/tags/${tag}^{commit}`]);
      if (!tagRef.ok || !tagRef.out) return fail(`Den Tag „${tag}“ gibt es im Checkout nicht.`);
      const tagPkg = await run(["git", "show", `${tag}:package.json`]);
      const tagVersion = readVersionFromJson(tagPkg.out);
      if (!tagVersion) return fail(`package.json auf ${tag} ist nicht lesbar.`);
      if (compareVersions(tagVersion, from) === 0) {
        return result({
          ok: true,
          message: `Version v${tagVersion} ist bereits installiert.`,
          restart_required: false,
          restart_in_seconds: null,
          to: tagVersion,
        });
      }

      const returnBranch = branch || state.checkout_branch || await defaultBranch();
      const before = await run(["git", "rev-parse", "HEAD"]);
      if (!before.ok || !before.out) return fail("Aktueller Commit konnte nicht ermittelt werden.");

      const backup = backupDatabase();
      if (backup) steps.push(`Datenbank gesichert: ${backup}`);

      const checkout = await run(["git", "checkout", "--detach", tag], ROOT, 120_000);
      if (!checkout.ok) {
        return fail(`Version ${tag} konnte nicht ausgecheckt werden: ${checkout.err || checkout.out}`);
      }
      steps.push(`Version ${tag} ausgecheckt`);

      // Abhängigkeiten nur nachziehen, wenn sich package.json unterscheidet.
      const pkgChanged = await run(["git", "diff", "--name-only", before.out, tag, "--", "package.json"]);
      if (pkgChanged.ok && pkgChanged.out.trim()) {
        const bunCheck = await run(["bun", "--version"]);
        const install = bunCheck.ok
          ? await run(["bun", "install"], ROOT, 180_000)
          : await run(["npm", "install", "--omit=dev"], ROOT, 180_000);
        if (!install.ok) {
          const detail = (install.err || install.out || "").slice(0, 800);
          steps.push(`Abhängigkeiten fehlgeschlagen: ${detail}`);
          const rollback = branch
            ? await run(["git", "checkout", branch], ROOT, 60_000)
            : await run(["git", "checkout", "--detach", before.out], ROOT, 60_000);
          steps.push(rollback.ok ? "Version zurückgerollt" : `Rollback fehlgeschlagen: ${rollback.err}`);
          return fail(`Abhängigkeiten für ${tag} konnten nicht installiert werden – zurückgerollt. Details: ${detail}`);
        }
        steps.push("Abhängigkeiten installiert");

        // Eine versionierte bun.lock darf den nächsten Wechsel nicht blockieren.
        const lockTracked = await run(["git", "ls-files", "--error-unmatch", "bun.lock"]);
        if (lockTracked.ok) {
          const lockDirty = await run(["git", "status", "--porcelain", "--", "bun.lock"]);
          if (lockDirty.ok && lockDirty.out.trim()) {
            await run(["git", "checkout", "--", "bun.lock"]);
            steps.push("bun.lock unverändert gelassen (versioniert)");
          }
        }
      }

      const to = readLocalVersion();
      const supervised = isSupervised();
      steps.push(supervised ? "Prozess wird neu gestartet" : "Prozess muss manuell neu gestartet werden");
      state = {
        ...state,
        current: to,
        target_version: to,
        target_kind: "release",
        target_ref: tag,
        checkout_branch: returnBranch,
        update_available: false,
        checked_at: new Date().toISOString(),
        error: null,
      };
      persist();

      if (supervised) {
        setTimeout(() => {
          console.log("[update] Neustart nach Versionswechsel");
          process.exit(0);
        }, 1500);
      }

      return result({
        ok: true,
        message: supervised
          ? `Version v${to} (${tag}) installiert. Das Panel startet in wenigen Sekunden neu.`
          : `Version v${to} (${tag}) installiert. Bitte den Prozess neu starten (bun runtime.ts).`,
        restart_required: true,
        restart_in_seconds: supervised ? 2 : null,
        to,
      });
    }

    const behind = await run(["git", "rev-list", "--count", `HEAD..${upstreamRef}`]);
    if (behind.ok && behind.out.trim() === "0") {
      const to = readLocalVersion();
      if (returnedFromTag || to !== from) {
        // Der Branch-Checkout selbst hat Dateien geändert (Rückweg von einem Tag).
        const supervised = isSupervised();
        steps.push(supervised ? "Prozess wird neu gestartet" : "Prozess muss manuell neu gestartet werden");
        state = {
          ...state,
          current: to,
          target_version: to,
          target_kind: "branch",
          target_ref: upstreamRef,
          checkout_branch: null,
          update_available: false,
          checked_at: new Date().toISOString(),
          error: null,
        };
        persist();
        if (supervised) {
          setTimeout(() => {
            console.log("[update] Neustart nach Rückkehr auf den Branch");
            process.exit(0);
          }, 1500);
        }
        return result({
          ok: true,
          message: supervised
            ? `Zurück auf ${branch} (v${to}) gewechselt. Das Panel startet in wenigen Sekunden neu.`
            : `Zurück auf ${branch} (v${to}) gewechselt. Bitte den Prozess neu starten (bun runtime.ts).`,
          restart_required: true,
          restart_in_seconds: supervised ? 2 : null,
          to,
        });
      }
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
      return upToDate();
    }

    const backup = backupDatabase();
    if (backup) steps.push(`Datenbank gesichert: ${backup}`);

    const before = await run(["git", "rev-parse", "HEAD"]);
    const pull = await run(["git", "pull", "--ff-only"], ROOT, 120_000);
    if (!pull.ok) {
      const detail = `${pull.err || ""} ${pull.out || ""}`.trim();
      const hint = /untracked working tree file/i.test(detail)
        ? "Eine ungetrackte Datei würde überschrieben. Bitte umbenennen oder löschen."
        : "Meist liegen lokale Commits vor oder der Branch ist divergiert.";
      return fail(`git pull --ff-only fehlgeschlagen. ${hint} Details: ${detail}`);
    }
    steps.push(pull.out || "git pull --ff-only");
    const after = await run(["git", "rev-parse", "HEAD"]);
    if (!(before.ok && after.ok && before.out !== after.out)) {
      state = { ...state, current: from, target_version: from, update_available: false };
      persist();
      return upToDate();
    }

    // Abhaengigkeiten nachziehen, wenn sich package.json geaendert hat.
    const pkgChanged = await run(["git", "diff", "--name-only", `${before.out}`, `${after.out}`, "--", "package.json"]);
    if (pkgChanged.ok && pkgChanged.out.trim()) {
      const bunCheck = await run(["bun", "--version"]);
      const install = bunCheck.ok
        ? await run(["bun", "install"], ROOT, 180_000)
        : await run(["npm", "install", "--omit=dev"], ROOT, 180_000);
      if (!install.ok) {
        const detail = (install.err || install.out || "").slice(0, 800);
        steps.push(`Abhängigkeiten fehlgeschlagen: ${detail}`);
        // Zurueck auf den vorherigen Commit, damit das Panel startfaehig bleibt.
        const rollback = await run(["git", "reset", "--hard", before.out], ROOT, 60_000);
        steps.push(rollback.ok ? "Update zurückgerollt" : `Rollback fehlgeschlagen: ${rollback.err}`);
        return fail(
          `Abhängigkeiten konnten nicht installiert werden – das Update wurde zurückgerollt. Details: ${detail}`,
        );
      }
      steps.push("Abhängigkeiten installiert");

      // Eine versionierte bun.lock darf den naechsten Update-Lauf nicht blockieren.
      const lockTracked = await run(["git", "ls-files", "--error-unmatch", "bun.lock"]);
      if (lockTracked.ok) {
        const lockDirty = await run(["git", "status", "--porcelain", "--", "bun.lock"]);
        if (lockDirty.ok && lockDirty.out.trim()) {
          await run(["git", "checkout", "--", "bun.lock"]);
          steps.push("bun.lock unverändert gelassen (versioniert)");
        }
      }
    }

    const to = readLocalVersion();
    const supervised = isSupervised();
    steps.push(supervised ? "Prozess wird neu gestartet" : "Prozess muss manuell neu gestartet werden");

    // Nach erfolgreichem Pull ist der Branch-Stand erreicht: Badge sofort aufloesen.
    state = {
      ...state,
      current: to,
      target_version: to,
      target_ref: upstreamRef,
      target_kind: "branch",
      checkout_branch: null,
      update_available: false,
      checked_at: new Date().toISOString(),
    };
    persist();

    if (supervised) {
      setTimeout(() => {
        console.log("[update] Neustart nach Update");
        process.exit(0);
      }, 1500);
    }

    return result({
      ok: true,
      message: supervised
        ? `Update auf v${to} installiert. Das Panel startet in wenigen Sekunden neu.`
        : `Update auf v${to} installiert. Bitte den Prozess neu starten (bun runtime.ts).`,
      restart_required: true,
      restart_in_seconds: supervised ? 2 : null,
      to,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Unbekannter Fehler beim Update.");
  } finally {
    applying = false;
  }
}
