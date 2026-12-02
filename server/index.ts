import { existsSync, statSync } from "node:fs";
import { join, normalize } from "node:path";
import { handleApi } from "./api.ts";
import { setupNeeded } from "./settings.ts";
import { LOCAL_VERSION, maintenanceState, startAutoCheck } from "./update.ts";
import { registerInstance } from "./instances.ts";

const PUBLIC_DIR = join(import.meta.dir, "..", "public");

async function serveStatic(pathname: string): Promise<Response> {
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const candidate = normalize(join(PUBLIC_DIR, rel));
  if (!candidate.startsWith(normalize(PUBLIC_DIR))) {
    return new Response("Forbidden", { status: 403 });
  }
  if (existsSync(candidate) && statSync(candidate).isFile()) {
    return new Response(Bun.file(candidate), {
      // Bei neuen Dateinamen sofort ausliefern, alte Assets aber zwischengespeichert lassen.
      headers: { "cache-control": rel.startsWith("img/") ? "public, max-age=86400" : "no-cache" },
    });
  }
  // SPA-Fallback: jede Unter-URL (z. B. /fragen, /ueber) liefert das Panel aus.
  return new Response(Bun.file(join(PUBLIC_DIR, "index.html")), {
    headers: { "cache-control": "no-cache" },
  });
}

const port = Number(process.env.PORT || process.env.SERVER_PORT || 3000);

const server = Bun.serve({
  port,
  hostname: "0.0.0.0",
  async fetch(req) {
    const url = new URL(req.url);
    const path = url.pathname;

    try {
      if (path.startsWith("/api")) {
        const res = await handleApi(req, path);
        return res;
      }
      if (path.startsWith("/health")) {
        return new Response(JSON.stringify({ ok: true }), {
          headers: { "content-type": "application/json", "cache-control": "no-store" },
        });
      }
      if (path === "/maintenance") {
        return new Response(Bun.file(join(PUBLIC_DIR, "maintenance.html")), {
          headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
        });
      }
      return await serveStatic(path);
    } catch (err) {
      const status = (err as { status?: number }).status ?? 500;
      const message = err instanceof Error ? err.message : "Unbekannter Fehler";
      if (status === 500) console.error(err);
      return new Response(JSON.stringify({ error: message }), {
        status,
        headers: { "content-type": "application/json" },
      });
    }
  },
});

// Update-Check: beim Start und danach alle 6 Stunden.
startAutoCheck();
// Anonyme Installations-Zählung (höchstens eine Meldung pro Tag).
registerInstance();

// Ist der Start ein Neustart aus dem Update? Dann meldet sich die Oberfläche
// ohne Reload bei der Wartungsseite ab. Ein hängender Lauf wird als abgebrochen markiert.
const maintenance = maintenanceState();
if (maintenance.wasRunning) {
  console.log("[update] Wartungsstatus vom letzten Update-Lauf übernommen (abgebrochen, falls kein Abschluss folgt).");
}

// Damit das Panel den Server im Egg als "running" erkennt.
console.log(`[team-panel] TeamPanel v${LOCAL_VERSION} listening on ${server.hostname}:${server.port}`);
if (setupNeeded()) console.log("[team-panel] Ersteinrichtung offen: Panel im Browser öffnen und Name/Owner festlegen.");
console.log("TeamPanel started");

process.on("SIGINT", () => {
  console.log("TeamPanel stopping");
  process.exit(0);
});
