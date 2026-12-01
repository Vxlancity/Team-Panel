import { db } from "./db.ts";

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
