import { db } from "./db.ts";

/**
 * Zähler für TeamPanel-Installationen – läuft im Panel selbst, damit kein
 * fremder Dienst gebraucht wird.
 *
 *   POST /ping     { id: "<hash>", version: "0.9.12" }
 *   GET  /stats    { "active": 3, "total": 12, "updated_at": "2026-12-11" }
 *   GET  /shields  Badge im shields.io-Endpoint-Format
 *
 * Gespeichert wird nur der Hash der Server-Kennung, die Version und der Tag der
 * letzten Meldung. Keine IP, keine Namen, keine Paneldaten.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Nach 30 Tagen ohne Meldung fällt ein Server aus der Gesamtzahl. */
const EXPIRE_DAYS = 30;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

export type CounterSummary = { active: number; total: number; updated_at: string | null };

/** Tag als JJJJ-MM-TT, wie im Worker; so bleiben die Tage vergleichbar. */
function day(offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60", ...CORS },
  });
}

/** Heute aktiv und die Summe der letzten 30 Tage. */
export function counterSummary(): CounterSummary {
  const active = db.query<{ n: number }, [string]>(
    "SELECT COUNT(*) AS n FROM install_servers WHERE last_seen = ?",
  ).get(day())?.n ?? 0;
  const total = db.query<{ n: number }, [string]>(
    "SELECT COUNT(*) AS n FROM install_servers WHERE last_seen >= ?",
  ).get(day(-EXPIRE_DAYS))?.n ?? 0;
  const at = db.query<{ t: string | null }, []>(
    "SELECT MAX(last_seen) AS t FROM install_servers",
  ).get()?.t ?? null;
  return { active: Number(active), total: Number(total), updated_at: at };
}

/** Eine Meldung zählt den Server für heute. Die Kennung ist ein Hash. */
export function counterPing(payload: unknown): { ok: boolean; error?: string } {
  const data = (payload || {}) as { id?: unknown; version?: unknown };
  const id = typeof data.id === "string" ? data.id.trim().toLowerCase() : "";
  if (!/^[a-f0-9]{16,64}$/.test(id)) return { ok: false, error: "Ungültige Kennung." };
  const version = typeof data.version === "string" ? data.version.slice(0, 32) : "";
  const today = day();
  db.query(`INSERT INTO install_servers (id, version, first_seen, last_seen)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET version = excluded.version, last_seen = excluded.last_seen`)
    .run(id, version, today, today);
  // Alte Einträge irgendwann aufräumen; sie zählen ohnehin nicht mehr.
  db.query("DELETE FROM install_servers WHERE last_seen < ?").run(day(-EXPIRE_DAYS * 2));
  return { ok: true };
}

/** Verteilung der Versionen, z. B. {"v0.9.12": 3}. */
function versions(): Record<string, number> {
  const rows = db.query<{ version: string; n: number }, [string]>(
    "SELECT version, COUNT(*) AS n FROM install_servers WHERE last_seen >= ? GROUP BY version ORDER BY n DESC",
  ).all(day(-EXPIRE_DAYS));
  const result: Record<string, number> = {};
  for (const row of rows) {
    const version = String(row.version || "").trim();
    if (version) result["v" + version.replace(/^v/i, "")] = Number(row.n);
  }
  return result;
}

/** Antwortet auf /ping, /stats, /shields und /versions; sonst null. */
export async function handleCounter(req: Request, path: string): Promise<Response | null> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  if (path === "/ping" && req.method === "POST") {
    let payload: unknown;
    try {
      payload = await req.json();
    } catch {
      return json({ error: "JSON erwartet." }, 400);
    }
    const result = counterPing(payload);
    if (!result.ok) return json({ error: result.error }, 400);
    return json({ ok: true, ...counterSummary() });
  }

  if (path === "/stats" && req.method === "GET") return json(counterSummary());
  if (path === "/versions" && req.method === "GET") return json(versions());

  if (path === "/shields" && req.method === "GET") {
    const { total, active } = counterSummary();
    return json({
      schemaVersion: 1,
      label: "TeamPanel-Server",
      message: `${total} installiert · ${active} aktiv`,
      color: "22c55e",
    });
  }

  return null;
}
