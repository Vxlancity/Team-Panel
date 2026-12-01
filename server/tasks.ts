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

/** Offene Arbeit im weiteren Sinn: alles außer erledigt und abgelehnt. */
export function isUnfinished(task: Task): boolean {
  return task.status !== "done" && task.status !== "rejected";
}

export type TaskCounts = {
  badge: number;
  assigned: number;
  mine: number;
  waiting: number;
  done: number;
  overdue: number;
};

/** Zähler für Sidebar, Tabs und Übersicht – eine Quelle für Server und UI. */
export function countsFor(tasks: Task[], memberId: number, today = todayIso()): TaskCounts {
  const teams = memberTeamIds(memberId);
  const myWork = tasks.filter((task) =>
    task.assignee_id === memberId || (task.team_id !== null && teams.includes(task.team_id)));
  const open = myWork.filter(isOpen).length;
  return {
    badge: open,
    assigned: open,
    mine: tasks.filter((task) => task.creator_id === memberId && task.status === "private").length,
    waiting: tasks.filter((task) => task.status === "waiting").length,
    done: tasks.filter((task) => task.status === "done").length,
    overdue: tasks.filter((task) => Boolean(task.due_at && task.due_at < today && isUnfinished(task))).length,
  };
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
  personal: number;
  due_at: string | null;
  labels: string[];
  checklist_done: number;
  checklist_total: number;
  blocked: boolean;
  blocked_count: number;
  blockers: { id: number; title: string; status: string }[];
  hidden_blockers: { id: number; status: string }[];
  created_at: string;
  updated_at: string;
  comment_count: number;
};

/** Heutiges Datum in der Server-Zeitzone als YYYY-MM-DD. */
export function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Prüft ein Datum im Format YYYY-MM-DD – auch, ob der Tag wirklich existiert. */
export function isValidDueDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

/**
 * Labels normalisieren: getrimmt, klein geschrieben, ohne Doppelte.
 * Erlaubt Buchstaben, Zahlen, Leerzeichen, _ und -.
 */
export function normalizeLabels(input: unknown): string[] {
  const raw = Array.isArray(input) ? input : typeof input === "string" ? input.split(",") : [];
  const labels: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const label = item.trim().replace(/^#\s*/, "").replace(/\s+/g, " ").toLowerCase();
    if (!label) continue;
    if (label.length > 24) throw new HttpError(400, "Ein Label darf höchstens 24 Zeichen haben.");
    if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(label)) {
      throw new HttpError(400, "Labels erlauben Buchstaben, Zahlen, Leerzeichen, _ und -.");
    }
    if (!labels.includes(label)) labels.push(label);
  }
  if (labels.length > 6) throw new HttpError(400, "Höchstens 6 Labels pro Aufgabe.");
  return labels;
}

/** Ersetzt alle Labels einer Aufgabe. */
export function replaceLabels(taskId: number, labels: string[]) {
  db.transaction(() => {
    db.query("DELETE FROM task_labels WHERE task_id = ?").run(taskId);
    for (const label of labels) {
      db.query("INSERT OR IGNORE INTO task_labels (task_id, label) VALUES (?, ?)").run(taskId, label);
    }
  })();
}

/** Wer darf Planung, Checkliste und Abhängigkeiten ändern? */
export function canEditTask(task: Task, memberId: number): boolean {
  if (isOwner(memberId)) return true;
  if (task.assignee_id === memberId) return true;
  if (task.team_id !== null && memberTeamIds(memberId).includes(task.team_id)) return true;
  // Persönliche ToDos und offene Wartelisten-Anfragen darf der Ersteller
  // bearbeiten. Ein vom Owner abgeschlossener Auftrag ohne Ziel gehört ihm nicht.
  return task.assignee_id === null && task.team_id === null && task.creator_id === memberId &&
    (task.personal === 1 || task.status === "waiting");
}

/** Wer darf den Status einer Aufgabe ändern (daran arbeiten)? */
export function canWorkTask(task: Task, memberId: number): boolean {
  if (isOwner(memberId)) return true;
  if (task.assignee_id === memberId) return true;
  if (task.team_id !== null && memberTeamIds(memberId).includes(task.team_id)) return true;
  // Nur echte persönliche ToDos gehören ihrem Ersteller. Eine wartende Meldung
  // oder ein abgeschlossener Auftrag ohne Ziel gehört den Ownern.
  return task.assignee_id === null && task.team_id === null &&
    task.creator_id === memberId && task.personal === 1;
}

/** Wer darf Stammdaten einer noch nicht zugewiesenen eigenen Aufgabe ändern? */
export function canEditInfoTask(task: Task, memberId: number): boolean {
  if (isOwner(memberId)) return true;
  if (task.assignee_id !== null || task.team_id !== null) return false;
  return task.creator_id === memberId && canEditTask(task, memberId);
}

/** Wer darf eine Aufgabe dauerhaft löschen? Zielgruppen bearbeiten, löschen aber nicht. */
export function canDeleteTask(task: Task, memberId: number): boolean {
  return canEditInfoTask(task, memberId);
}

function blockerTasks(taskId: number): Task[] {
  return db.query<Task, [number]>(`
    SELECT t.* FROM task_dependencies d JOIN tasks t ON t.id = d.depends_on_id
    WHERE d.task_id = ? ORDER BY t.id`).all(taskId);
}

/** Eine Aufgabe blockiert nur, solange sie nicht erledigt oder abgelehnt ist. */
function isBlocking(task: Task): boolean {
  return task.status !== "done" && task.status !== "rejected";
}

export function decorate(task: Task, viewerId?: number): ApiTask {
  const comments = db.query<{ n: number }, [number]>(
    "SELECT COUNT(*) AS n FROM task_comments WHERE task_id = ?",
  ).get(task.id);
  const checklist = db.query<{ total: number; done: number }, [number]>(
    "SELECT COUNT(*) AS total, COALESCE(SUM(done), 0) AS done FROM task_checklist WHERE task_id = ?",
  ).get(task.id);
  const allBlockers = blockerTasks(task.id);
  const visibleBlockers = viewerId === undefined
    ? allBlockers
    : allBlockers.filter((blocker) => canSee(blocker, viewerId));
  const visibleIds = new Set(visibleBlockers.map((blocker) => blocker.id));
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
    personal: task.personal,
    due_at: task.due_at ?? null,
    labels: db.query<{ label: string }, [number]>(
      "SELECT label FROM task_labels WHERE task_id = ? ORDER BY label",
    ).all(task.id).map((row) => row.label),
    checklist_done: checklist?.done ?? 0,
    checklist_total: checklist?.total ?? 0,
    blocked: isBlocking(task) && allBlockers.some(isBlocking),
    blocked_count: allBlockers.filter(isBlocking).length,
    blockers: visibleBlockers.map((blocker) => ({
      id: blocker.id,
      title: blocker.title,
      status: blocker.status,
    })),
    hidden_blockers: allBlockers
      .filter((blocker) => isBlocking(blocker) && !visibleIds.has(blocker.id))
      .map((blocker) => ({ id: blocker.id, status: blocker.status })),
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
    db.query("UPDATE tasks SET assignee_id = ?, team_id = NULL, status = 'assigned', personal = 0 WHERE id = ?")
      .run(target.memberId, task.id);
    logEvent(task.id, actorId, "zugewiesen", `an ${memberName(target.memberId)}`);
  } else if (target.teamId) {
    const team = db.query<{ id: number }, [number]>("SELECT id FROM teams WHERE id = ?").get(target.teamId);
    if (!team) throw new HttpError(400, "Gruppe nicht gefunden.");
    db.query("UPDATE tasks SET team_id = ?, assignee_id = NULL, status = 'assigned', personal = 0 WHERE id = ?")
      .run(target.teamId, task.id);
    logEvent(task.id, actorId, "zugewiesen", `an Gruppe ${teamName(target.teamId)}`);
  } else {
    throw new HttpError(400, "Ziel fehlt.");
  }
}

/** Owner schickt eine wartende Aufgabe zurueck in die eigene Warteliste-Kette. */
export function release(task: Task, actorId: number, note = "") {
  if (!isOwner(actorId)) throw new HttpError(403, "Nur Owner koennen Aufgaben verschieben.");
  db.query("UPDATE tasks SET status = 'waiting', assignee_id = NULL, team_id = NULL, personal = 0 WHERE id = ?").run(task.id);
  logEvent(task.id, actorId, "zurueck_in_warteliste", note);
}

export function setStatus(task: Task, actorId: number, status: string) {
  const allowed = ["in_progress", "done", "rejected", "assigned", "waiting", "private"];
  if (!allowed.includes(status)) throw new HttpError(400, "Unbekannter Status.");
  const owner = isOwner(actorId);
  const isAssignee = task.assignee_id === actorId;
  const inTeam = task.team_id !== null && memberTeamIds(actorId).includes(task.team_id);
  const isCreator = task.creator_id === actorId;
  const hasTarget = task.assignee_id !== null || task.team_id !== null;
  // Nach der Zuweisung darf nur noch das Ziel (Person oder Gruppe) den Status
  // ändern. Der Ersteller verliert dieses Recht bewusst – sonst könnte er eine
  // fremde Aufgabe wieder öffnen oder abhaken.
  const mayWork = canWorkTask(task, actorId);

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
  // "private" entfernt die Aufgabe aus der Team-Sicht – das darf nur der
  // Ersteller einer noch nicht zugewiesenen Aufgabe (oder ein Owner).
  if (status === "private" && !(owner || (!hasTarget && isCreator && task.personal === 1))) {
    throw new HttpError(403, "Nur der Ersteller einer persönlichen Aufgabe kann sie privat stellen.");
  }
  // Zugewiesen heisst immer "hat ein Ziel" – sonst steht eine Aufgabe in der
  // Liste, die niemandem gehoert.
  if (status === "assigned" && !task.assignee_id && task.team_id === null) {
    throw new HttpError(400, "Zum Zuweisen fehlt ein Ziel. Bitte eine Person oder Gruppe wählen.");
  }
  // Private Aufgaben ohne Ziel darf der Ersteller abschliessen. Sobald ein Ziel
  // existiert, arbeitet nur dieses Ziel an der Aufgabe.
  if (
    (status === "in_progress" || status === "done" || status === "rejected") &&
    !mayWork
  ) {
    throw new HttpError(403, "Nur die zugewiesene Person oder Gruppe kann diese Aufgabe bearbeiten.");
  }
  if (task.status === "private" && !(isCreator || owner) && !isAssignee) {
    throw new HttpError(403, "Kein Zugriff.");
  }
  // Blockierende Aufgaben muessen zuerst abgeschlossen werden.
  if (status === "done") {
    const blocker = db.query<Task, [number]>(
      `SELECT t.* FROM task_dependencies d JOIN tasks t ON t.id = d.depends_on_id
       WHERE d.task_id = ? AND t.status NOT IN ('done','rejected') ORDER BY t.id LIMIT 1`,
    ).get(task.id);
    if (blocker) {
      const maySee = canSee(blocker, actorId);
      const mayFix = canEditTask(task, actorId);
      throw new HttpError(
        409,
        maySee
          ? `Blockiert durch #${blocker.id} „${blocker.title}“ – zuerst diese Aufgabe abschließen.`
          : `Blockiert durch #${blocker.id} – die Aufgabe liegt außerhalb deiner Sicht. ` +
            (mayFix
              ? "Du kannst die Blockierung im Aufgabendialog entfernen."
              : "Bitte an die Owner wenden."),
      );
    }
  }
  // Wartend heisst immer "ohne Ziel" – sonst bleibt eine Zuweisung haengen,
  // die im Eingang niemand mehr sieht (gleiche Invariante wie assign()/release()).
  if (status === "waiting") {
    db.query("UPDATE tasks SET status = ?, assignee_id = NULL, team_id = NULL, personal = 0 WHERE id = ?").run(status, task.id);
  } else if (status === "private") {
    db.query("UPDATE tasks SET status = ?, assignee_id = NULL, team_id = NULL, personal = 1 WHERE id = ?").run(status, task.id);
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

/* ---------------- Checklisten ---------------- */

export type ChecklistItem = {
  id: number;
  body: string;
  done: number;
  position: number;
  created_at: string;
};

export function checklistItems(taskId: number): ChecklistItem[] {
  return db.query<ChecklistItem, [number]>(
    "SELECT id, body, done, position, created_at FROM task_checklist WHERE task_id = ? ORDER BY position, id",
  ).all(taskId);
}

export function addChecklistItem(task: Task, actorId: number, body: string) {
  if (!canEditTask(task, actorId)) throw new HttpError(403, "Kein Zugriff auf die Checkliste.");
  const text = body.trim();
  if (!text) throw new HttpError(400, "Checklisten-Punkt ist leer.");
  if (text.length > 200) throw new HttpError(400, "Ein Checklisten-Punkt darf höchstens 200 Zeichen haben.");
  const count = db.query<{ n: number }, [number]>(
    "SELECT COUNT(*) AS n FROM task_checklist WHERE task_id = ?",
  ).get(task.id)?.n ?? 0;
  if (count >= 50) throw new HttpError(400, "Höchstens 50 Checklisten-Punkte pro Aufgabe.");
  const position = db.query<{ pos: number | null }, [number]>(
    "SELECT MAX(position) AS pos FROM task_checklist WHERE task_id = ?",
  ).get(task.id)?.pos ?? 0;
  db.query("INSERT INTO task_checklist (task_id, body, position) VALUES (?, ?, ?)")
    .run(task.id, text, position + 1);
  logEvent(task.id, actorId, "checkliste", `+ ${text.slice(0, 160)}`);
}

function findChecklistItem(taskId: number, itemId: number) {
  return db.query<{ id: number; body: string; done: number }, [number, number]>(
    "SELECT id, body, done FROM task_checklist WHERE id = ? AND task_id = ?",
  ).get(itemId, taskId) ?? null;
}

export function setChecklistItem(task: Task, actorId: number, itemId: number, done: boolean) {
  if (!canEditTask(task, actorId)) throw new HttpError(403, "Kein Zugriff auf die Checkliste.");
  if (!findChecklistItem(task.id, itemId)) throw new HttpError(404, "Checklisten-Punkt nicht gefunden.");
  db.query("UPDATE task_checklist SET done = ? WHERE id = ? AND task_id = ?")
    .run(done ? 1 : 0, itemId, task.id);
  touchTask(task.id);
}

export function deleteChecklistItem(task: Task, actorId: number, itemId: number) {
  if (!canEditTask(task, actorId)) throw new HttpError(403, "Kein Zugriff auf die Checkliste.");
  const item = findChecklistItem(task.id, itemId);
  if (!item) throw new HttpError(404, "Checklisten-Punkt nicht gefunden.");
  db.query("DELETE FROM task_checklist WHERE id = ? AND task_id = ?").run(item.id, task.id);
  logEvent(task.id, actorId, "checkliste", `- ${item.body.slice(0, 160)}`);
}

/* ---------------- Blockierende Abhängigkeiten ---------------- */

/** Legt fest, dass `task` erst nach `dependsOnId` abgeschlossen werden kann. */
export function addDependency(task: Task, actorId: number, dependsOnId: number) {
  if (!canEditTask(task, actorId)) throw new HttpError(403, "Kein Zugriff auf die Abhängigkeiten.");
  if (!isBlocking(task)) {
    throw new HttpError(400, "Abgeschlossene Aufgaben brauchen keine Blockierungen mehr.");
  }
  if (!Number.isInteger(dependsOnId) || dependsOnId <= 0) throw new HttpError(400, "Aufgabe fehlt.");
  if (dependsOnId === task.id) throw new HttpError(400, "Eine Aufgabe kann sich nicht selbst blockieren.");
  const blocker = getTask(dependsOnId);
  if (!blocker) throw new HttpError(404, "Aufgabe nicht gefunden.");
  if (!canSee(blocker, actorId)) throw new HttpError(403, "Kein Zugriff auf die blockierende Aufgabe.");
  if (!isBlocking(blocker)) {
    throw new HttpError(400, "Diese Aufgabe ist bereits abgeschlossen und blockiert nichts mehr.");
  }
  const existing = db.query<{ n: number }, [number]>(
    `SELECT COUNT(*) AS n FROM task_dependencies d JOIN tasks t ON t.id = d.depends_on_id
     WHERE d.task_id = ? AND t.status NOT IN ('done','rejected')`,
  ).get(task.id)?.n ?? 0;
  if (existing >= 10) throw new HttpError(400, "Höchstens 10 blockierende Aufgaben.");

  // Kreisprüfung: von der neuen Blockierung aus nach unten laufen. Ein bereits
  // besuchter Knoten wird übersprungen (Diamanten sind kein Kreis).
  const visited = new Set<number>();
  const stack = [dependsOnId];
  while (stack.length) {
    const current = stack.pop()!;
    if (current === task.id) throw new HttpError(400, "Das würde einen Abhängigkeitskreis erzeugen.");
    if (visited.has(current)) continue;
    visited.add(current);
    for (const row of db.query<{ depends_on_id: number }, [number]>(
      "SELECT depends_on_id FROM task_dependencies WHERE task_id = ?",
    ).all(current)) {
      stack.push(row.depends_on_id);
    }
  }

  const res = db.query("INSERT OR IGNORE INTO task_dependencies (task_id, depends_on_id) VALUES (?, ?)")
    .run(task.id, dependsOnId);
  if (res.changes) {
    // Nur die ID protokollieren: Wer die Aufgabe sieht, muss den Blocker nicht sehen dürfen.
    logEvent(task.id, actorId, "blockiert_durch", `#${blocker.id}`);
  }
}

export function removeDependency(task: Task, actorId: number, dependsOnId: number) {
  if (!canEditTask(task, actorId)) throw new HttpError(403, "Kein Zugriff auf die Abhängigkeiten.");
  const res = db.query("DELETE FROM task_dependencies WHERE task_id = ? AND depends_on_id = ?")
    .run(task.id, dependsOnId);
  if (!res.changes) throw new HttpError(404, "Abhängigkeit nicht gefunden.");
  logEvent(task.id, actorId, "entblockt", `#${dependsOnId}`);
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
