import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Prüft einen Checkout vor dem Neustart: Sind alle Bündel da und lassen sie sich
 * bauen? Das Panel hat keinen Build-Schritt (Vanilla JS), aber ein kaputtes
 * app.js oder ein fehlendes styles.css würde nach dem Neustart eine leere Seite
 * liefern. Der Selbsttest fängt das ab, bevor der alte Prozess beendet wird.
 */

const CORE_FILES = ["public/index.html", "public/app.js", "public/styles.css", "public/maintenance.html", "runtime.ts"];
const BUILD_DIR = ".freebuff/build";

export type BuildReport = {
  ok: boolean;
  /** short: wie viele Zeichen große Bündel gebaut wurden, z. B. "app.js 122,1 KB". */
  summary: string[];
  error: string | null;
};

function run(args: string[], cwd: string, timeoutMs: number) {
  return (async () => {
    try {
      const proc = Bun.spawn(args, { cwd, stdout: "pipe", stderr: "pipe", stdin: "ignore", env: process.env as Record<string, string> });
      const timer = setTimeout(() => {
        try {
          proc.kill();
        } catch {
          /* schon beendet */
        }
      }, timeoutMs);
      const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
      const code = await proc.exited;
      clearTimeout(timer);
      return { ok: code === 0, out: out.trim(), err: err.trim() };
    } catch (error) {
      return { ok: false, out: "", err: error instanceof Error ? error.message : "Prozess fehlgeschlagen" };
    }
  })();
}

/** Alle JS-Bündel unter public/, inklusive Unterordner (z. B. public/js/…). */
function scriptFiles(root: string): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".js")) found.push(full);
    }
  };
  walk(join(root, "public"));
  return found;
}

function kb(bytes: number): string {
  return (bytes / 1024).toFixed(1).replace(".", ",") + " KB";
}

/**
 * Baut die Assets eines Checkouts neu (bun build → .freebuff/build) und prüft,
 * dass am Ende alle Kerndateien vorhanden sind. Fehler werden im Klartext
 * zurückgegeben, damit die Wartungsseite sie zeigen kann.
 */
export async function buildAssets(root: string): Promise<BuildReport> {
  const summary: string[] = [];

  for (const file of CORE_FILES) {
    if (!existsSync(join(root, file))) {
      return { ok: false, summary, error: `Nach dem Update fehlt ${file}.` };
    }
  }
  summary.push(`${CORE_FILES.length} Kerndateien vorhanden`);

  const bunCheck = await run(["bun", "--version"], root, 10_000);
  if (!bunCheck.ok) {
    return { ok: false, summary, error: `Bun läuft im Checkout nicht: ${bunCheck.err || bunCheck.out}` };
  }

  const outDir = join(root, BUILD_DIR);
  mkdirSync(outDir, { recursive: true });

  const scripts = scriptFiles(root);
  const problems: string[] = [];
  const hashes: string[] = [];
  for (const file of scripts) {
    const built = await run(["bun", "build", file, "--outdir", outDir, "--target", "browser"], root, 120_000);
    if (!built.ok) {
      problems.push(`${file.replace(root + "\\", "").replace(root + "/", "")}: ${(built.err || built.out).split("\n").slice(-3).join(" ")}`);
      continue;
    }
    hashes.push(createHash("sha256").update(readFileSync(file)).digest("hex"));
  }
  if (problems.length) {
    return { ok: false, summary, error: `Assets bauen fehlgeschlagen – ${problems.join(" | ")}` };
  }
  const total = scripts.reduce((sum, file) => sum + statSync(file).size, 0);
  summary.push(`${scripts.length} Skripte gebaut (${kb(total)})`);

  // Fingerabdruck der ausgelieferten Dateien: die Wartungsseite sieht daran,
  // dass wirklich der neue Stand antwortet.
  const fingerprint = createHash("sha256").update(hashes.join("")).digest("hex").slice(0, 16);
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify({ fingerprint, files: hashes.length, at: new Date().toISOString() }, null, 2));
  summary.push(`Build-Fingerabdruck ${fingerprint}`);

  return { ok: true, summary, error: null };
}

/** Fingerabdruck des zuletzt gebauten Stands (null, wenn noch keiner existiert). */
export function currentFingerprint(root: string): string | null {
  try {
    const data = JSON.parse(readFileSync(join(root, BUILD_DIR, "manifest.json"), "utf8")) as { fingerprint?: unknown };
    return typeof data.fingerprint === "string" ? data.fingerprint : null;
  } catch {
    return null;
  }
}
