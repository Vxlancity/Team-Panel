import { db } from "./db.ts";
import { HttpError } from "./tasks.ts";

/** Liest einen Wert aus der settings-Tabelle (null, wenn nicht gesetzt). */
export function getSetting(key: string): string | null {
  const row = db.query<{ value: string }, [string]>(
    "SELECT value FROM settings WHERE key = ?",
  ).get(key);
  return row?.value ?? null;
}

/** Legt einen Wert ab bzw. überschreibt ihn. */
export function setSetting(key: string, value: string) {
  db.query(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, value);
}

/**
 * Öffentliche Adresse des Panels prüfen und auf https bringen. Ein fehlendes
 * oder ein http:// wird zu https://, damit Links immer verschlüsselt sind.
 * Host Pflicht, kein Pfad, keine Query, keine Raute, kein Endschrägstrich.
 * Leer heißt: keine feste Adresse.
 */
export function normalizePublicUrl(input: unknown): string {
  let value = typeof input === "string" ? input.trim() : "";
  if (!value) return "";
  if (value.length > 200) throw new HttpError(400, "Die öffentliche Adresse darf höchstens 200 Zeichen haben.");
  if (/^http:\/\//i.test(value)) {
    value = "https://" + value.slice(7);
  } else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    // Ohne Schema: https davorsetzen. Auch //host und /host werden angenommen.
    value = "https://" + value.replace(/^\/+/, "");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, "Die öffentliche Adresse ist keine gültige URL.");
  }
  if (url.protocol !== "https:") {
    throw new HttpError(400, "Die öffentliche Adresse muss mit https:// beginnen.");
  }
  if (!url.hostname || !url.hostname.includes(".")) {
    throw new HttpError(400, "Die öffentliche Adresse braucht einen Rechnernamen, z. B. beispiel.domain.de.");
  }
  if (url.username || url.password) throw new HttpError(400, "Die öffentliche Adresse darf keine Zugangsdaten enthalten.");
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new HttpError(400, "Die öffentliche Adresse ist nur der Rechnername, z. B. https://beispiel.domain.de.");
  }
  return `${url.protocol}//${url.host}`;
}

/** Gespeicherte öffentliche Adresse (leer, wenn nicht gesetzt). */
export function publicUrl(): string {
  return getSetting("public_url") || "";
}

export function memberCount(): number {
  return db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM members").get()?.n ?? 0;
}

/** Solange niemand existiert, ist die Ersteinrichtung offen. */
export function setupNeeded(): boolean {
  return memberCount() === 0;
}

/**
 * Anzeigename des Panels: zuerst der in der Einrichtung gespeicherte Name,
 * danach PANEL_NAME aus der Umgebung, zuletzt "Team".
 */
export function panelName(): string {
  const stored = (getSetting("panel_name") || "").trim();
  const fallback = (process.env.PANEL_NAME || "Team").trim();
  return (stored || fallback || "Team").slice(0, 60);
}
