import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { db } from "./db.ts";
import { canSee, HttpError, getTask } from "./tasks.ts";
import { logEvent } from "./queries.ts";

const DATA_DIR = process.env.DATA_DIR || "./data";
const UPLOAD_DIR = join(DATA_DIR, "uploads");
const MAX_BYTES = 5 * 1024 * 1024;

export type Attachment = {
  id: number;
  kind: "link" | "file";
  label: string;
  url: string;
  name: string;
  size: number;
  mime: string;
  created_at: string;
  created_by: string;
};

export function listAttachments(taskId: number): Attachment[] {
  return db.query<Attachment, [number]>(`
    SELECT a.id, a.kind, a.label, a.url,
           CASE WHEN a.kind = 'file' THEN a.path ELSE a.url END AS name,
           a.size, a.mime, a.created_at, m.display_name AS created_by
    FROM task_attachments a JOIN members m ON m.id = a.created_by
    WHERE a.task_id = ? ORDER BY a.id`).all(taskId);
}

/** Nur http(s) – sonst könnte ein Link auf javascript: im Panel landen. */
export function normalizeLinkUrl(input: string): string {
  const value = input.trim();
  if (!value) throw new HttpError(400, "Link fehlt.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, "Der Link ist keine gültige Adresse (mit https:// beginnen).");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new HttpError(400, "Nur http- und https-Links sind erlaubt.");
  }
  return url.toString();
}

export function addLink(taskId: number, actorId: number, label: string, rawUrl: string) {
  const url = normalizeLinkUrl(rawUrl);
  const text = label.trim().slice(0, 80);
  const res = db.query(
    "INSERT INTO task_attachments (task_id, kind, label, url, created_by) VALUES (?, 'link', ?, ?, ?)",
  ).run(taskId, text, url, actorId);
  logEvent(taskId, actorId, "anhang", text || url);
  return Number(res.lastInsertRowid);
}

/** Datei ablegen: name ohne Pfad, Größe begrenzt, alles unter data/uploads/. */
export async function addFile(taskId: number, actorId: number, file: File, label: string) {
  if (!file || typeof file.size !== "number") throw new HttpError(400, "Datei fehlt.");
  if (file.size <= 0) throw new HttpError(400, "Die Datei ist leer.");
  if (file.size > MAX_BYTES) throw new HttpError(400, "Dateien bis 5 MB.");
  const original = (file.name || "datei").split(/[\\/]/).pop() || "datei";
  const safe = original.replace(/[^\w.\-]+/g, "_").slice(-80) || "datei";
  const stored = `${randomUUID()}-${safe}`;
  mkdirSync(UPLOAD_DIR, { recursive: true });
  const buffer = new Uint8Array(await file.arrayBuffer());
  writeFileSync(join(UPLOAD_DIR, stored), buffer);
  const res = db.query(
    "INSERT INTO task_attachments (task_id, kind, label, path, size, mime, created_by) VALUES (?, 'file', ?, ?, ?, ?, ?)",
  ).run(taskId, label.trim().slice(0, 80) || original, stored, file.size, file.type || "application/octet-stream", actorId);
  logEvent(taskId, actorId, "anhang", original);
  return Number(res.lastInsertRowid);
}

export function deleteAttachment(taskId: number, actorId: number, attachmentId: number, mayDelete: boolean) {
  if (!mayDelete) throw new HttpError(403, "Kein Zugriff auf die Anhänge.");
  const row = db.query<{ id: number; kind: string; path: string; label: string }, [number, number]>(
    "SELECT id, kind, path, label FROM task_attachments WHERE id = ? AND task_id = ?",
  ).get(attachmentId, taskId);
  if (!row) throw new HttpError(404, "Anhang nicht gefunden.");
  db.query("DELETE FROM task_attachments WHERE id = ?").run(row.id);
  if (row.kind === "file" && row.path) {
    try {
      unlinkSync(join(UPLOAD_DIR, row.path));
    } catch {
      /* Datei schon weg – Eintrag ist trotzdem entfernt. */
    }
  }
  logEvent(taskId, actorId, "anhang_entfernt", row.label);
}

/** Datei für den Download: Rechte werden am Task geprüft, nicht am Pfad. */
export function attachmentFile(taskId: number, attachmentId: number, viewerId: number): { path: string; name: string; mime: string } {
  const task = getTask(taskId);
  if (!task || !canSee(task, viewerId)) throw new HttpError(403, "Kein Zugriff.");
  const row = db.query<{ path: string; label: string; mime: string }, [number, number]>(
    "SELECT path, label, mime FROM task_attachments WHERE id = ? AND task_id = ? AND kind = 'file'",
  ).get(attachmentId, taskId);
  if (!row) throw new HttpError(404, "Datei nicht gefunden.");
  const path = join(UPLOAD_DIR, row.path);
  if (!existsSync(path)) throw new HttpError(404, "Datei liegt nicht mehr auf dem Server.");
  return { path, name: row.label || row.path, mime: row.mime || "application/octet-stream" };
}

export function uploadStats(): { count: number; bytes: number } {
  try {
    const files = readdirSync(UPLOAD_DIR);
    let bytes = 0;
    for (const name of files) {
      try {
        bytes += statSync(join(UPLOAD_DIR, name)).size;
      } catch {
        /* egal */
      }
    }
    return { count: files.length, bytes };
  } catch {
    return { count: 0, bytes: 0 };
  }
}
