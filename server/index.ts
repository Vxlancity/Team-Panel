import { existsSync, readFileSync, statSync } from "node:fs";
import { join, normalize } from "node:path";
import { handleApi } from "./api.ts";
import { invitePageHtml } from "./invite-page.ts";
import { maintenancePageHtml } from "./maintenance-page.ts";
import { notFoundPageHtml } from "./not-found-page.ts";
import { setupNeeded } from "./settings.ts";
import { LOCAL_VERSION, maintenanceState, startAutoCheck } from "./update.ts";
import { registerInstance } from "./instances.ts";
import { assetsVersion, hasBotTokenField, repairAssets } from "./assets.ts";
import { startRoleSync } from "./role-sync.ts";
import { handleCounter } from "./stats.ts";

const PUBLIC_DIR = join(import.meta.dir, "..", "public");

/** Alle Adressen, die die SPA selbst kennt (siehe VIEW_ROUTES in public/app.js). */
const APP_ROUTES = new Set([
  "/",
  "/meine-woche",
  "/board",
  "/aufgaben",
  "/teamprofile",
  "/besprechungen",
  "/fragen",
  "/mitglieder",
  "/einstellungen",
  "/admin",
  "/ueber",
  "/index.html",
]);

function isAppRoute(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, "").toLowerCase() || "/";
  return APP_ROUTES.has(clean);
}

/**
 * Liefert eine Seite aus public/ und ersetzt sie durch die eingebaute Fassung,
 * wenn die Datei fehlt oder nicht lesbar ist (nach einem Update im Container
 * passiert genau das). Ohne das scheitert die ganze Anfrage mit ENOENT.
 */
function publicPage(name: string, builtin: () => string, status = 200): Response {
  const file = join(PUBLIC_DIR, name);
  try {
    const html = readFileSync(file, "utf8");
    return new Response(html, {
      status,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  } catch (err) {
    console.error(`[static] ${name} nicht lesbar, eingebaute Seite wird ausgeliefert:`, err);
    return new Response(builtin(), {
      status,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  }
}

/**
 * index.html mit Versions-Abfrage an app.js und styles.css. Ändert sich das Bündel,
 * holt der Browser die neuen Dateien und zeigt keine alte Kopie aus dem Cache –
 * sonst fehlen neue Felder, obwohl der Server sie schon hat.
 */
function appShell(): Response {
  let html: string;
  try {
    html = readFileSync(join(PUBLIC_DIR, "index.html"), "utf8");
  } catch {
    return new Response(
      "Die Datei public/index.html fehlt auf dem Server. Unter /version zeigt der Server, welche Version er hat.",
      { status: 502, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } },
    );
  }
  const v = assetsVersion(PUBLIC_DIR) || LOCAL_VERSION;
  html = html
    .replace(/(["'])\/app\.js(\?[^"']*)?(["'])/g, `$1/app.js?v=${v}$3`)
    .replace(/(["'])\/styles\.css(\?[^"']*)?(["'])/g, `$1/styles.css?v=${v}$3`);
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Schöne 404-Seite statt einer weißen SPA-Seite für jeden Tippfehler. */
function notFoundPage(): Response {
  const hint = !existsSync(join(PUBLIC_DIR, "app.js"))
    ? "Die Datei public/app.js fehlt auf dem Server. Mit /version zeigt der Server, welche Version er hat."
    : "";
  return publicPage("404.html", () => notFoundPageHtml(hint), 404);
}

/** Einladung und Passwort-Reset: eigene, login-freie Seite mit Token in der URL. */
function invitePage(): Response {
  return publicPage("invite.html", invitePageHtml);
}

/** Wartungsseite; fehlt public/maintenance.html, kommt die eingebaute. */
function maintenancePage(): Response {
  return publicPage("maintenance.html", maintenancePageHtml);
}

async function serveStatic(pathname: string): Promise<Response> {
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const candidate = normalize(join(PUBLIC_DIR, rel));
  if (!candidate.startsWith(normalize(PUBLIC_DIR))) {
    return new Response("Forbidden", { status: 403 });
  }
  if (rel === "index.html") return appShell();
  if (existsSync(candidate) && statSync(candidate).isFile()) {
    const type = rel.endsWith(".js") ? "application/javascript; charset=utf-8"
      : rel.endsWith(".css") ? "text/css; charset=utf-8" : null;
    return new Response(Bun.file(candidate), {
      // Bei neuen Dateinamen sofort ausliefern, alte Assets aber zwischengespeichert lassen.
      headers: {
        "cache-control": rel.startsWith("img/") ? "public, max-age=86400" : "no-cache",
        ...(type ? { "content-type": type } : {}),
      },
    });
  }
  // Fehlende Assets (Bilder, Fonts, .js) bekommen kein HTML, sondern ein schlichtes 404.
  // Die drei Dateien, ohne die die Oberfläche leer bleibt, nennen ihren Namen.
  if (pathname.includes(".") && !pathname.endsWith(".html")) {
    const why = /\/(app|i18n)\.js$|\/styles\.css$/.test(pathname)
      ? `Die Datei ${pathname} fehlt auf dem Server. Im Panel unter Admin → Panel-Update erneut installieren.`
      : "";
    return new Response(why, { status: 404, headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" } });
  }
  // Fehlt die Oberfläche selbst, erklärt die 404-Seite das – sonst ist die Seite nur leer.
  if (!existsSync(join(PUBLIC_DIR, "app.js"))) {
    return publicPage("404.html", () => notFoundPageHtml(
      "Die Datei public/app.js fehlt auf dem Server – deshalb bleibt die Seite leer. Unter /version zeigt der Server, welche Version er hat."), 502);
  }
  if (!isAppRoute(pathname)) return notFoundPage();
  // SPA-Fallback: jede Unter-URL (z. B. /fragen, /ueber) liefert das Panel aus.
  return appShell();
}

const port = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
// Im Egg/Container weiter auf allen Schnittstellen lauschen; lokal lässt sich
// mit BIND_HOST=127.0.0.1 bewusst nur der eigene Rechner freigeben.
const hostname = process.env.BIND_HOST || "0.0.0.0";

const server = Bun.serve({
  port,
  hostname,
  async fetch(req) {
    const url = new URL(req.url);
    const path = url.pathname;

    try {
      if (path.startsWith("/api")) {
        const res = await handleApi(req, path);
        return res;
      }
          // Zähler für Installationen: absichtlich ohne Login, damit das Badge und
      // andere Panels ihn lesen können.
      if (path === "/ping" || path === "/stats" || path === "/shields" || path === "/versions") {
        const res = await handleCounter(req, path);
        if (res) return res;
      }
      if (path === "/version") {
        const ui = assetsVersion(PUBLIC_DIR);
        return new Response(JSON.stringify({
          version: LOCAL_VERSION,
          assets: ui || "fehlt",
          // Steht das Token-Feld im ausgelieferten Bündel? Bei false fehlt der
          // Server-Datei public/app.js der neue Stand.
          bot_token_field: hasBotTokenField(PUBLIC_DIR),
        }), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
      }
      if (path.startsWith("/health")) {
        return new Response(JSON.stringify({ ok: true }), {
          headers: { "content-type": "application/json", "cache-control": "no-store" },
        });
      }
      if (path === "/maintenance") {
        return maintenancePage();
      }
      // Einladung und Passwort-Reset: eigene, login-freie Seite mit Token in der URL.
      if (path === "/invite" || path === "/invite/" || path === "/einladung" || path === "/einladung/") {
        return invitePage();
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
// Rollen-Sync: Discord-Rollen laufen alle 10 Minuten in die Panel-Gruppen.
startRoleSync();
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

// Fehlt eine Oberflächen-Datei oder ist sie älter als das Panel, wird sie aus dem
// GitHub-Archiv dieser Version geholt. Das läuft im Hintergrund, der Start wartet nicht.
repairAssets(PUBLIC_DIR, (process.env.GITHUB_REPO || "Vxlancity/Team-Panel").trim(), LOCAL_VERSION)
  .then((repaired) => { if (repaired.length) console.log("[assets] ersetzt:", repaired.join(", ")); })
  .catch((err) => console.error("[assets] Reparatur fehlgeschlagen:", err));

process.on("SIGINT", () => {
  console.log("TeamPanel stopping");
  process.exit(0);
});
