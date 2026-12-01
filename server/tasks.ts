import { db } from "./db.ts";
import { isOwner, memberTeamIds, logEvent, touchTask, q, type Task } from "./queries.ts";

export type Person = { id: number; name: string };

export function memberName(id: number): string {
  return q.memberById.get(id)?.display_name ?? `#${id}`;
}

export function teamName(id: number): string | null {
  const row = db.query<{ name: string }, [number]>("SELECT name FROM teams WHERE id = ?").get(id);
  return row?.name ?? null;
}

/**
 * Sichtbarkeit:
 *  - Owner sehen alles, inklusive der Warte-Liste.
 *  - Eigene (private) ToDos sieht nur der Ersteller.
 *  - Zugewiesene Aufgaben sieht Zielperson oder Zielgruppe.
 *  - Supporter duerfen wartende Aufgaben sehen (um sie an Owner zu schicken).
 */
export function canSee(task: Task, viewerId: number): boolean {
  if (isOwner(viewerId)) return true;
  if (task.creator_id === viewerId) return true;
  if (task.assignee_id === viewerId) return true;
  if (task.team_id !== null && memberTeamIds(viewerId).includes(task.team_id)) return true;
  // Die Warte-Liste ist fuer Owner und Support sichtbar, nicht fuer alle Mitglieder.
  if (task.status === "waiting") return isSupport(viewerId);
  return false;
}

export function isSupport(memberId: number): boolean {
  const row = db.query<{ n: number }, [number]>(
    "SELECT COUNT(*) AS n FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE tm.member_id = ? AND t.name = 'Support'",
  ).get(memberId);
  return !!row && row.n > 0;
}

/** Status, die als "offene Arbeit" eines Mitglieds zaehlen. */
const OPEN = new Set(["assigned", "in_progress"]);

export function isOpen(task: Task): boolean {
  return OPEN.has(task.status);
}

export type ApiTask = {
  id: number;
  title: string;
  description: string;
  reporter: string;
  category: string;
  priority: string;
  status: string;
  ticket: string;
  creator_id: number;
  creator: string;
  assignee_id: number | null;
  assignee: string | null;
  team_id: number | null;
  team: string | null;
  created_at: string;
  updated_at: string;
  comment_count: number;
};

export function decorate(task: Task): ApiTask {
  const comments = db.query<{ n: number }, [number]>(
    "SELECT COUNT(*) AS n FROM task_comments WHERE task_id = ?",
  ).get(task.id);
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    reporter: task.reporter,
    category: task.category,
    priority: task.priority,
    status: task.status,
    ticket: task.ticket,
    creator_id: task.creator_id,
    creator: memberName(task.creator_id),
    assignee_id: task.assignee_id,
    assignee: task.assignee_id ? memberName(task.assignee_id) : null,
    team_id: task.team_id,
    team: task.team_id ? teamName(task.team_id) : null,
    created_at: task.created_at,
    updated_at: task.updated_at,
    comment_count: comments?.n ?? 0,
  };
}

export function getTask(id: number): Task | null {
  return db.query<Task, [number]>("SELECT * FROM tasks WHERE id = ?").get(id) ?? null;
}

/** Setzt Ziel einer Aufgabe: Person oder Gruppe. Nur Owner duerfen zuweisen. */
export function assign(task: Task, actorId: number, target: { memberId?: number; teamId?: number }) {
  if (!isOwner(actorId)) throw new HttpError(403, "Nur Owner koennen Aufgaben zuweisen.");
  if (target.memberId) {
    if (!q.memberById.get(target.memberId)) throw new HttpError(400, "Mitglied nicht gefunden.");
    db.query("UPDATE tasks SET assignee_id = ?, team_id = NULL, status = 'assigned' WHERE id = ?")
      .run(target.memberId, task.id);
    logEvent(task.id, actorId, "zugewiesen", `an ${memberName(target.memberId)}`);
  } else if (target.teamId) {
    const team = db.query<{ id: number }, [number]>("SELECT id FROM teams WHERE id = ?").get(target.teamId);
    if (!team) throw new HttpError(400, "Gruppe nicht gefunden.");
    db.query("UPDATE tasks SET team_id = ?, assignee_id = NULL, status = 'assigned' WHERE id = ?")
      .run(target.teamId, task.id);
    logEvent(task.id, actorId, "zugewiesen", `an Gruppe ${teamName(target.teamId)}`);
  } else {
    throw new HttpError(400, "Ziel fehlt.");
  }
}

/** Owner schickt eine wartende Aufgabe zurueck in die eigene Warteliste-Kette. */
export function release(task: Task, actorId: number, note = "") {
  if (!isOwner(actorId)) throw new HttpError(403, "Nur Owner koennen Aufgaben verschieben.");
  db.query("UPDATE tasks SET status = 'waiting', assignee_id = NULL, team_id = NULL WHERE id = ?").run(task.id);
  logEvent(task.id, actorId, "zurueck_in_warteliste", note);
}

export function setStatus(task: Task, actorId: number, status: string) {
  const allowed = ["in_progress", "done", "rejected", "assigned", "waiting", "private"];
  if (!allowed.includes(status)) throw new HttpError(400, "Unbekannter Status.");
  const owner = isOwner(actorId);
  const isAssignee = task.assignee_id === actorId;
  const inTeam = task.team_id !== null && memberTeamIds(actorId).includes(task.team_id);
  const isCreator = task.creator_id === actorId;

  // Was im Eingang liegt, entscheidet der Owner – auch der Ersteller nicht.
  if (task.status === "waiting" && !owner) {
    throw new HttpError(403, "Diese Aufgabe wartet auf die Entscheidung der Owner.");
  }
  if ((status === "waiting" || status === "assigned") && !owner) {
    // Eine bereits zugewiesene Aufgabe wieder oeffnen ist kein Umverteilen:
    // wer das Ziel schon ist, darf sie zurueck auf "offen" setzen.
    const keepsTarget =
      status === "assigned" &&
      (task.assignee_id === actorId ||
        (task.team_id !== null && memberTeamIds(actorId).includes(task.team_id)));
    if (!keepsTarget) {
      throw new HttpError(403, "Nur Owner koennen Aufgaben in die Warteliste legen oder zuweisen.");
    }
  }
  // "private" entfernt die Aufgabe aus der Team-Sicht – das darf nur der Ersteller.
  if (status === "private" && !(isCreator || owner)) {
    throw new HttpError(403, "Nur der Ersteller kann eine Aufgabe privat stellen.");
  }
  // Zugewiesen heisst immer "hat ein Ziel" – sonst steht eine Aufgabe in der
  // Liste, die niemandem gehoert.
  if (status === "assigned" && !task.assignee_id && task.team_id === null) {
    throw new HttpError(400, "Zum Zuweisen fehlt ein Ziel. Bitte eine Person oder Gruppe wählen.");
  }
  // Ersteller duerfen ihre eigene Aufgabe abschliessen, auch wenn sie privat ist.
  if (
    (status === "in_progress" || status === "done" || status === "rejected") &&
    !(owner || isAssignee || inTeam || isCreator)
  ) {
    throw new HttpError(403, "Diese Aufgabe gehoert dir nicht.");
  }
  if (task.status === "private" && !(isCreator || owner) && !isAssignee) {
    throw new HttpError(403, "Kein Zugriff.");
  }
  // Wartend heisst immer "ohne Ziel" – sonst bleibt eine Zuweisung haengen,
  // die im Eingang niemand mehr sieht (gleiche Invariante wie assign()/release()).
  if (status === "waiting") {
    db.query("UPDATE tasks SET status = ?, assignee_id = NULL, team_id = NULL WHERE id = ?").run(status, task.id);
  } else {
    db.query("UPDATE tasks SET status = ? WHERE id = ?").run(status, task.id);
  }
  logEvent(task.id, actorId, "status", status);
}

export function addComment(task: Task, actorId: number, body: string) {
  const trimmed = body.trim();
  if (!trimmed) throw new HttpError(400, "Kommentar ist leer.");
  db.query("INSERT INTO task_comments (task_id, author_id, body) VALUES (?, ?, ?)")
    .run(task.id, actorId, trimmed);
  touchTask(task.id);
  logEvent(task.id, actorId, "kommentar", trimmed.slice(0, 200));
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
