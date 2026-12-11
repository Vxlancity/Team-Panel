import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { join, normalize } from "node:path";

/** Ziffern der Version – kürzere Versionen werden mit 0 ergänzt. */
function nums(version: string): number[] {
  const parts = version.split(".").map((p) => Number.parseInt(p, 10) || 0);
  while (parts.length < 3) parts.push(0);
  return parts.slice(0, 3);
}

/** true, wenn Version a älter als Version b ist. */
function older(a: string, b: string): boolean {
  const x = nums(a);
  const y = nums(b);
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] < y[i];
  }
  return false;
}

/**
 * Versionen aus dem Bündel. app.js beginnt mit `const APP_VERSION = "0.9.3";`,
 * jede neuere Fassung trägt dort ihre eigene Nummer ein.
 */
function citedVersions(text: string): string[] {
  const out: string[] = [];
  for (const key of ["APP_VERSION", "\"version\""]) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`${escaped}\\s*[=:]\\s*["'](\\d+\\.\\d+\\.\\d+)["']`, "g");
    for (const m of text.matchAll(re)) out.push(m[1]);
  }
  return out;
}

/** Vergleich für reduce: kleinste Version zuerst. */
function lower(a: string, b: string): string {
  return older(b, a) ? b : a;
}

/**
 * Version, die die Oberfläche im Browser wirklich hat – die älteste im Bündel
 * genannte Nummer. Leer, wenn app.js fehlt.
 */
export function assetsVersion(publicDir = join(import.meta.dir, "..", "public")): string {
  try {
    const versions = citedVersions(readFileSync(join(publicDir, "app.js"), "utf8"));
    return versions.reduce(lower, versions[0]);
  } catch {
    return "";
  }
}

/**
 * Steht das Bot-Token-Feld im ausgelieferten app.js? Dient /version als Hinweis,
 * ob der Browser die neue Oberfläche überhaupt bekommen kann.
 */
export function hasBotTokenField(publicDir = join(import.meta.dir, "..", "public")): boolean {
  try {
    return readFileSync(join(publicDir, "app.js"), "utf8").includes("/settings/discord/bot");
  } catch {
    return false;
  }
}

/**
 * Fehlt die Oberfläche im Egg oder ist sie älter als das Panel, holt sie sich der
 * Server aus dem GitHub-Archiv dieser Version. Fehlt das Programm tar, kommt der
 * Inhalt über die GitHub-API (eine Datei pro Anfrage).
 * Rückgabe: Namen der ersetzten Dateien.
 */
export async function repairAssets(publicDir: string, repo: string, version: string): Promise<string[]> {
  const targets = ["app.js", "i18n.js", "styles.css"];
  const needed: string[] = [];
  for (const name of targets) {
    const file = join(publicDir, name);
    let text = "";
    try {
      if (existsSync(file)) text = readFileSync(file, "utf8").replace(/\0/g, "");
    } catch {
      text = "";
    }
    // Das Bündel app.js ist hart geprüft; die anderen nur auf „fehlt“ oder kaputt.
    const missing = name.endsWith(".css") ? text.length < 1000 : text.length < 100;
    if (missing || (name === "app.js" && citedVersions(text).some((v) => older(v, version)))) needed.push(name);
  }
  if (!needed.length) return [];

  const known = join(publicDir, ".repair-tmp", version + ".done");
  if (existsSync(known)) return [];

  const repaired: string[] = [];
  for (const name of await fromTar(publicDir, repo, version, needed)) repaired.push(name);
  for (const name of needed.filter((n) => !repaired.includes(n))) {
    if (await fromApi(publicDir, repo, version, name)) repaired.push(name);
  }
  if (repaired.length === needed.length) {
    try {
      mkdirSync(join(publicDir, ".repair-tmp"), { recursive: true });
      Bun.write(known, "ok");
    } catch {
      /* egal */
    }
  }
  return repaired;
}

/** Weg 1: das ganze Archiv des Tags über tar entpacken. */
async function fromTar(publicDir: string, repo: string, version: string, needed: string[]): Promise<string[]> {
  let archive: Uint8Array<ArrayBuffer>;
  try {
    const res = await fetch(`https://codeload.github.com/${repo}/tar.gz/refs/tags/v${version}`, {
      headers: { "user-agent": "team-panel" },
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) return [];
    archive = new Uint8Array(await res.arrayBuffer());
  } catch {
    return [];
  }

  const tmp = join(publicDir, ".repair-tmp", version);
  mkdirSync(tmp, { recursive: true });
  // Immer mit Schrägstrichen: tar unter Windows kennt keine Backslashes in Pfaden.
  const target = tmp.replace(/\\/g, "/");
  const base = normalize(tmp);
  const extract = Bun.spawnSync(["tar", "-xzf", "-", "-C", target], { stdin: archive });
  if (extract.exitCode !== 0) return [];

  const done: string[] = [];
  for (const name of needed) {
    const source = normalize(join(base, `Team-Panel-${version}`, "public", name));
    if (!source.startsWith(base) || !existsSync(source)) continue;
    try {
      renameSync(source, join(publicDir, name));
      done.push(name);
    } catch {
      /* Datei gesperrt – beim nächsten Start erneut */
    }
  }
  return done;
}

/** Weg 2: ein einzelner Dateiinhalt über die GitHub-API (ohne tar, ohne Token). */
async function fromApi(publicDir: string, repo: string, version: string, name: string): Promise<boolean> {
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/contents/public/${name}?ref=v${version}`, {
      headers: { "user-agent": "team-panel", accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { content?: string };
    if (!data.content) return false;
    const bytes = Uint8Array.from(atob(data.content.replace(/\s/g, "")), (c) => c.charCodeAt(0));
    if (bytes.length < 100) return false;
    await Bun.write(join(publicDir, name), bytes);
    return true;
  } catch {
    return false;
  }
}
