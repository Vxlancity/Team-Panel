import { db } from "./db.ts";
import { isOwner, logEvent } from "./queries.ts";
import { HttpError } from "./tasks.ts";

export type MeetingItem = {
  id: number;
  title: string;
  at_time: string;
  done: number;
  position: number;
  task_id: number | null;
};

function meeting(id: number): { id: number; created_by: number; title: string } | null {
  return db.query<{ id: number; created_by: number; title: string }, [number]>(
    "SELECT id, created_by, title FROM meetings WHERE id = ?",
  ).get(id) ?? null;
}

/** Owner und Ersteller dürfen die Agenda einer Besprechung ändern. */
function mayEdit(meetingId: number, memberId: number): boolean {
  const row = meeting(meetingId);
  if (!row) throw new HttpError(404, "Besprechung nicht gefunden.");
  if (isOwner(memberId) || row.created_by === memberId) return true;
  throw new HttpError(403, "Nur Owner oder Ersteller ändern die Agenda.");
}

export function meetingItems(meetingId: number): MeetingItem[] {
  return db.query<MeetingItem, [number]>(
    "SELECT id, title, at_time, done, position, task_id FROM meeting_items WHERE meeting_id = ? ORDER BY position, id",
  ).all(meetingId);
}

export function addMeetingItem(meetingId: number, actorId: number, title: string, atTime: string) {
  mayEdit(meetingId, actorId);
  const text = title.trim();
  if (!text) throw new HttpError(400, "Der Punkt braucht einen Titel.");
  if (text.length > 200) throw new HttpError(400, "Ein Punkt darf höchstens 200 Zeichen haben.");
  const time = atTime.trim();
  if (time && !/^\d{1,2}:\d{2}$/.test(time)) throw new HttpError(400, "Uhrzeit als HH:MM angeben.");
  const count = db.query<{ n: number }, [number]>(
    "SELECT COUNT(*) AS n FROM meeting_items WHERE meeting_id = ?",
  ).get(meetingId)?.n ?? 0;
  if (count >= 40) throw new HttpError(400, "Höchstens 40 Punkte pro Besprechung.");
  const res = db.query(
    "INSERT INTO meeting_items (meeting_id, title, at_time, position) VALUES (?, ?, ?, ?)",
  ).run(meetingId, text, time, count + 1);
  return Number(res.lastInsertRowid);
}

export function setMeetingItemDone(meetingId: number, actorId: number, itemId: number, done: boolean) {
  mayEdit(meetingId, actorId);
  const res = db.query("UPDATE meeting_items SET done = ? WHERE id = ? AND meeting_id = ?")
    .run(done ? 1 : 0, itemId, meetingId);
  if (!res.changes) throw new HttpError(404, "Punkt nicht gefunden.");
}

export function deleteMeetingItem(meetingId: number, actorId: number, itemId: number) {
  mayEdit(meetingId, actorId);
  const res = db.query("DELETE FROM meeting_items WHERE id = ? AND meeting_id = ?").run(itemId, meetingId);
  if (!res.changes) throw new HttpError(404, "Punkt nicht gefunden.");
}

/**
 * Löscht eine Besprechung samt Anwesenheit und Agenda-Punkten (ON DELETE
 * CASCADE). Aufgaben, die aus einem Punkt entstanden sind, bleiben erhalten.
 */
export function deleteMeeting(meetingId: number, actorId: number) {
  const row = meeting(meetingId);
  if (!row) throw new HttpError(404, "Besprechung nicht gefunden.");
  if (!isOwner(actorId) && row.created_by !== actorId) {
    throw new HttpError(403, "Nur Owner oder Ersteller löschen die Besprechung.");
  }
  const res = db.query("DELETE FROM meetings WHERE id = ?").run(meetingId);
  if (!res.changes) throw new HttpError(404, "Besprechung nicht gefunden.");
}

export function setMeetingDecision(meetingId: number, actorId: number, decision: string) {
  mayEdit(meetingId, actorId);
  db.query("UPDATE meetings SET decision = ? WHERE id = ?").run(decision.slice(0, 4000), meetingId);
}

/**
 * Aus einem Agenda-Punkt eine Aufgabe machen. Sie landet im Eingang, damit
 * ein Owner sie zuweist – genau wie eine Meldung aus dem Team.
 */
export function taskFromMeetingItem(meetingId: number, actorId: number, itemId: number): number | null {
  mayEdit(meetingId, actorId);
  const row = db.query<{ id: number; title: string; task_id: number | null; done: number }, [number, number]>(
    "SELECT id, title, task_id, done FROM meeting_items WHERE id = ? AND meeting_id = ?",
  ).get(itemId, meetingId);
  if (!row) throw new HttpError(404, "Punkt nicht gefunden.");
  if (row.task_id) return row.task_id;
  const current = meeting(meetingId);
  const res = db.query(`
    INSERT INTO tasks (title, description, reporter, category, priority, status, creator_id, personal)
    VALUES (?, ?, '', 'Besprechung', 'normal', 'waiting', ?, 0)`)
    .run(row.title, `Aus der Besprechung „${current?.title ?? ""}“.`, actorId);
  const taskId = Number(res.lastInsertRowid);
  db.query("UPDATE meeting_items SET task_id = ? WHERE id = ?").run(taskId, row.id);
  logEvent(taskId, actorId, "erstellt", "waiting");
  logEvent(taskId, actorId, "in_warteliste", `aus Besprechung #${meetingId}`);
  return taskId;
}
