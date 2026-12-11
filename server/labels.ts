import { db } from "./db.ts";
import { HttpError, normalizeLabels } from "./tasks.ts";

/** Ein Label im Katalog: Name (klein), Farbe und Position. */
export type Label = {
  name: string;
  color: string;
  position: number;
  count: number;
};

/** Erlaubte Farben: nur #rrggbb, damit nichts in die Seite geschrieben wird. */
const COLOR = /^#[0-9a-f]{6}$/;

/** Ein einzelner Label-Name, geprüft wie an einer Aufgabe. */
export function normalizeLabelName(input: unknown): string {
  const list = normalizeLabels([typeof input === "string" ? input : ""]);
  if (!list.length) throw new HttpError(400, "Label-Name fehlt.");
  return list[0];
}

export function normalizeLabelColor(input: unknown, fallback = "#8b5cf6"): string {
  const value = typeof input === "string" ? input.trim().toLowerCase() : "";
  if (!value) return fallback;
  if (!COLOR.test(value)) throw new HttpError(400, "Die Farbe muss wie #6366f1 geschrieben sein.");
  return value;
}

/** Alle Labels mit Farbe, Position und Zahl der Aufgaben. */
export function listLabels(): Label[] {
  return db.query<Label, []>(`
    SELECT l.name, l.color, l.position,
      (SELECT COUNT(*) FROM task_labels t WHERE t.label = l.name) AS count
    FROM labels l
    ORDER BY l.position, l.name`).all();
}

export function findLabel(name: string): Label | null {
  const row = db.query<{ name: string; color: string; position: number }, [string]>(
    "SELECT name, color, position FROM labels WHERE name = ?",
  ).get(name);
  if (!row) return null;
  return { ...row, count: labelUsage(row.name) };
}

function labelUsage(name: string): number {
  return db.query<{ n: number }, [string]>(
    "SELECT COUNT(*) AS n FROM task_labels WHERE label = ?",
  ).get(name)?.n ?? 0;
}

/** Legt ein neues Label an. Der Name ist eindeutig. */
export function createLabel(nameInput: unknown, colorInput: unknown): Label {
  const name = normalizeLabelName(nameInput);
  const color = normalizeLabelColor(colorInput, nextColor());
  if (findLabel(name)) throw new HttpError(409, "Dieses Label gibt es schon.");
  const position = db.query<{ pos: number | null }, []>(
    "SELECT MAX(position) AS pos FROM labels",
  ).get()?.pos ?? -1;
  db.query("INSERT INTO labels (name, color, position) VALUES (?, ?, ?)")
    .run(name, color, position + 1);
  return findLabel(name)!;
}

/**
 * Ändert ein Label. Ein neuer Name zieht die Aufgaben mit, weil der Name dort
 * der Schlüssel ist. Die Position richtet das Label neu aus.
 */
export function updateLabel(
  currentName: string,
  patch: { name?: unknown; color?: unknown; position?: unknown },
): Label {
  const existing = findLabel(currentName);
  if (!existing) throw new HttpError(404, "Label nicht gefunden.");
  const name = "name" in patch && patch.name !== undefined ? normalizeLabelName(patch.name) : currentName;
  const color = "color" in patch && patch.color !== undefined
    ? normalizeLabelColor(patch.color, existing.color)
    : existing.color;
  const position = "position" in patch && patch.position !== undefined
    ? Math.trunc(Number(patch.position))
    : existing.position;
  if (!Number.isFinite(position)) throw new HttpError(400, "Ungültige Position.");
  if (name !== currentName && findLabel(name)) throw new HttpError(409, "Dieses Label gibt es schon.");

  db.transaction(() => {
    db.query("UPDATE labels SET name = ?, color = ?, position = ? WHERE name = ?")
      .run(name, color, position, currentName);
    if (name !== currentName) {
      // ON CONFLICT: eine Aufgabe, die beide Namen trug, behält nur einen.
      db.query("INSERT OR IGNORE INTO task_labels (task_id, label) SELECT task_id, ? FROM task_labels WHERE label = ?")
        .run(name, currentName);
      db.query("DELETE FROM task_labels WHERE label = ?").run(currentName);
    }
  })();
  return findLabel(name)!;
}

/** Entfernt das Label aus dem Katalog und von allen Aufgaben. */
export function deleteLabel(name: string): { removed: number } {
  if (!findLabel(name)) throw new HttpError(404, "Label nicht gefunden.");
  const removed = db.transaction(() => {
    const res = db.query("DELETE FROM task_labels WHERE label = ?").run(name);
    db.query("DELETE FROM labels WHERE name = ?").run(name);
    return res.changes;
  })();
  return { removed };
}

/** Farben für neue Labels, reihum – wie die Palette der Oberfläche. */
const PALETTE = [
  "#8b5cf6", "#6366f1", "#0ea5e9", "#10b981", "#f59e0b",
  "#ef4444", "#ec4899", "#14b8a6", "#a855f7", "#64748b",
];

function nextColor(): string {
  const n = db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM labels").get()?.n ?? 0;
  return PALETTE[n % PALETTE.length];
}
