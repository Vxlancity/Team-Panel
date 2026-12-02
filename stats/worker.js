/**
 * Zähler für TeamPanel-Installationen.
 *
 * POST /ping    { id: "<hash>", version: "0.6.2" }  → zählt den Server fuer heute
 * GET  /stats                                      → {"active": 12, "total": 34, "updated_at": "..."}
 * GET  /shields                                    → Badge im shields.io-Endpoint-Format
 *
 * Gespeichert wird nur ein Hash der Server-Kennung, der Version und der letzten Sichtbarkeit.
 * Keine IP, keine Namen, keine Paneldaten.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Nach 30 Tagen ohne Meldung fällt ein Server aus der Gesamtzahl. */
const EXPIRE_MS = 30 * DAY_MS;

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=60",
  "access-control-allow-origin": "*",
};

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...headers } });
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

async function summary(env) {
  const last = new Date(Date.now() - EXPIRE_MS).toISOString().slice(0, 10);
  const todayCount = await env.DB.prepare("SELECT COUNT(*) AS n FROM servers WHERE last_seen = ?")
    .bind(today())
    .first();
  const total = await env.DB.prepare("SELECT COUNT(*) AS n FROM servers WHERE last_seen >= ?")
    .bind(last)
    .first();
  // Herzschlag des Zählers: wann hat sich der letzte Server gemeldet.
  const at = await env.DB.prepare("SELECT MAX(last_seen) AS t FROM servers").first();
  return {
    active: Number(todayCount?.n ?? 0),
    total: Number(total?.n ?? 0),
    updated_at: at?.t ?? null,
  };
}

async function versions(env) {
  const last = new Date(Date.now() - EXPIRE_MS).toISOString().slice(0, 10);
  const rows = await env.DB.prepare(
    "SELECT version, COUNT(*) AS n FROM servers WHERE last_seen >= ? GROUP BY version ORDER BY n DESC",
  )
    .bind(last)
    .all();
  const result = {};
  for (const row of rows?.results ?? []) {
    const version = typeof row.version === "string" ? row.version.trim() : "";
    if (version) result["v" + version.replace(/^v/i, "")] = Number(row.n ?? 0);
  }
  return result;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type",
        },
      });
    }

    if (url.pathname === "/ping" && request.method === "POST") {
      let data;
      try {
        data = await request.json();
      } catch {
        return json({ error: "JSON erwartet." }, 400);
      }
      const id = typeof data?.id === "string" ? data.id.trim().toLowerCase() : "";
      if (!/^[a-f0-9]{16,64}$/.test(id)) return json({ error: "Ungültige Kennung." }, 400);
      const version = typeof data?.version === "string" ? data.version.slice(0, 32) : "";

      await env.DB.prepare(`
        INSERT INTO servers (id, version, first_seen, last_seen)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET version = excluded.version, last_seen = excluded.last_seen
      `).bind(id, version, today(), today()).run();
      await env.DB.prepare("DELETE FROM servers WHERE last_seen < ?")
        .bind(new Date(Date.now() - EXPIRE_MS * 2).toISOString().slice(0, 10))
        .run();

      return json({ ok: true, ...(await summary(env)) }, 200, { "access-control-allow-origin": "*" });
    }

    // Wildcard-Versionen (z. B. „v0.6.2“ auf alle Repos) für Badges und README.
    if (url.pathname.startsWith("/v/") || url.pathname === "/versions") {
      return json(await versions(env));
    }

    if ((url.pathname === "/" || url.pathname === "/stats") && request.method === "GET") {
      return json(await summary(env));
    }

    // Shields-Format für das README-Badge.
    if (url.pathname === "/shields" && request.method === "GET") {
      const { total, active } = await summary(env);
      return json({
        schemaVersion: 1,
        label: "TeamPanel-Server",
        message: `${total} gesamt · ${active} aktiv`,
        color: "22c55e",
      });
    }

    return json({ error: "Nicht gefunden." }, 404);
  },
};
