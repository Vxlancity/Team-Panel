import { db } from "./db.ts";
import { isOwner, memberTeamIds, ownerIds, q } from "./queries.ts";
import type { Task } from "./queries.ts";
import { sendDiscordDM } from "./discord-bot.ts";
import type { DmField } from "./discord-bot.ts";
import { panelName, publicUrl } from "./settings.ts";

export type Notification = {
  id: number;
  task_id: number | null;
  kind: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

export type NotifyInput = {
  /** Wer bekommt den Hinweis – der Auslöser selbst wird übersprungen. */
  memberIds: number[];
  taskId?: number | null;
  kind?: string;
  title: string;
  body?: string;
  actorId?: number;
};

type DiscordJob = {
  discordId: string;
  title: string;
  body: string;
  kind: string;
  taskId: number | null;
  actorId?: number;
};

const DISCORD_QUEUE: DiscordJob[] = [];
let draining = false;

const PRIORITY_WORD: Record<string, string> = {
  niedrig: "Niedrig",
  normal: "Normal",
  hoch: "Hoch",
  dringend: "Dringend",
};

const STATUS_WORD: Record<string, string> = {
  done: "Erledigt",
  rejected: "Abgelehnt",
  in_progress: "In Bearbeitung",
  assigned: "Offen",
  waiting: "Im Eingang",
  private: "Privat",
};

function memberName(id: number | null | undefined): string {
  if (!id) return "";
  return db.query<{ display_name: string }, [number]>("SELECT display_name FROM members WHERE id = ?").get(id)
    ?.display_name || "";
}

/**
 * Zusatzfelder für die Discord-DM: wer hat es ausgelöst, welche Aufgabe, Status,
 * Fälligkeit, Priorität, Ziel und ein kurzer Ausschnitt der Beschreibung.
 */
export function discordFields(job: Pick<DiscordJob, "taskId" | "actorId">): DmField[] {
  const fields: DmField[] = [];
  const actor = memberName(job.actorId);
  if (actor) fields.push({ name: "Von", value: actor, inline: true });
  if (!job.taskId) return fields;
  const task = db.query<Task, [number]>("SELECT * FROM tasks WHERE id = ?").get(job.taskId);
  if (!task) return fields;
  fields.push({ name: "Aufgabe", value: `#${task.id}`, inline: true });
  fields.push({ name: "Status", value: STATUS_WORD[task.status] || task.status, inline: true });
  fields.push({ name: "Priorität", value: PRIORITY_WORD[task.priority] || task.priority, inline: true });
  fields.push({ name: "Fällig", value: task.due_at || "kein Datum", inline: true });
  // Ziel: alle Personen und Gruppen aus task_targets, sonst die alten Spalten.
  const names: string[] = [];
  for (const target of db.query<{ member_id: number | null; team_id: number | null }, [number]>(
    "SELECT member_id, team_id FROM task_targets WHERE task_id = ?",
  ).all(task.id)) {
    if (target.member_id) {
      const name = memberName(target.member_id);
      if (name) names.push(name);
    }
    if (target.team_id) {
      const team = db.query<{ name: string }, [number]>("SELECT name FROM teams WHERE id = ?").get(target.team_id);
      if (team) names.push("Gruppe " + team.name);
    }
  }
  if (!names.length && task.assignee_id) {
    const name = memberName(task.assignee_id);
    if (name) names.push(name);
  }
  if (!names.length && task.team_id) {
    const team = db.query<{ name: string }, [number]>("SELECT name FROM teams WHERE id = ?").get(task.team_id);
    if (team) names.push("Gruppe " + team.name);
  }
  fields.push({ name: "Ziel", value: names.length ? names.join(", ") : "niemand", inline: false });
  const description = (task.description || "").replace(/\s+/g, " ").trim();
  if (description) {
    fields.push({
      name: "Beschreibung",
      value: description.length > 240 ? description.slice(0, 239) + "…" : description,
      inline: false,
    });
  }
  return fields;
}

/**
 * Panel-Hinweis sofort, Discord in einer kleinen Warteschlange. Fehler in der
 * Discord-Zustellung dürfen die Aktion im Panel nie blockieren.
 */
export function notify(input: NotifyInput): number {
  const ids = [...new Set(input.memberIds)]
    .filter((id) => Number.isInteger(id) && id > 0)
    .filter((id) => id !== input.actorId);
  if (!ids.length) return 0;

  const kind = input.kind || "info";
  const body = input.body || "";
  let created = 0;
  for (const memberId of ids) {
    const member = q.memberById.get(memberId);
    // Entfernte Konten bekommen weder Panel-Hinweise noch Discord-DMs.
    if (!member || member.active === 0) continue;
    const row = db.query<{ notify_panel: number; notify_discord: number; discord_id: string | null }, [number]>(
      "SELECT notify_panel, notify_discord, discord_id FROM members WHERE id = ?",
    ).get(memberId);
    if (!row) continue;
    if (row.notify_panel) {
      db.query("INSERT INTO notifications (member_id, task_id, kind, title, body) VALUES (?, ?, ?, ?, ?)")
        .run(memberId, input.taskId ?? null, kind, input.title.slice(0, 160), body.slice(0, 600));
      created += 1;
    }
    if (row.notify_discord && row.discord_id) {
      DISCORD_QUEUE.push({
        discordId: row.discord_id,
        title: input.title,
        body,
        kind,
        taskId: input.taskId ?? null,
        actorId: input.actorId,
      });
    }
  }
  void drainQueue();
  return created;
}

async function drainQueue() {
  if (draining) return;
  draining = true;
  try {
    while (DISCORD_QUEUE.length) {
      const job = DISCORD_QUEUE.shift()!;
      try {
        // Link zur Aufgabe, wenn das Panel eine öffentliche Adresse kennt.
        const base = publicUrl().replace(/\/+$/, "");
        const url = base && job.taskId ? `${base}/aufgaben?task=${job.taskId}` : undefined;
        await sendDiscordDM(job.discordId, {
          title: job.title,
          body: job.body,
          kind: job.kind,
          fields: discordFields(job),
          footer: `TeamPanel · ${panelName()}`,
          ...(url ? { url } : {}),
        });
      } catch {
        // Nächster Versuch ist der nächste Hinweis; kein Retry-Sturm.
      }
      // Discord mag keine Bursts.
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  } finally {
    draining = false;
  }
}

export function listNotifications(memberId: number, limit = 30): Notification[] {
  return db.query<Notification, [number, number]>(`
    SELECT id, task_id, kind, title, body, created_at, read_at
    FROM notifications WHERE member_id = ?
    ORDER BY id DESC LIMIT ?`).all(memberId, Math.min(Math.max(limit, 1), 100));
}

export function unreadCount(memberId: number): number {
  return db.query<{ n: number }, [number]>(
    "SELECT COUNT(*) AS n FROM notifications WHERE member_id = ? AND read_at IS NULL",
  ).get(memberId)?.n ?? 0;
}

export function markRead(memberId: number, ids?: number[]) {
  if (ids && ids.length) {
    const placeholders = ids.map(() => "?").join(",");
    db.query(`UPDATE notifications SET read_at = datetime('now')
      WHERE member_id = ? AND read_at IS NULL AND id IN (${placeholders})`).run(memberId, ...ids);
    return;
  }
  db.query("UPDATE notifications SET read_at = datetime('now') WHERE member_id = ? AND read_at IS NULL")
    .run(memberId);
}

export function notificationSettings(memberId: number) {
  const row = db.query<{ notify_panel: number; notify_discord: number; discord_id: string | null }, [number]>(
    "SELECT notify_panel, notify_discord, discord_id FROM members WHERE id = ?",
  ).get(memberId);
  return {
    panel: Boolean(row?.notify_panel),
    discord: Boolean(row?.notify_discord),
    discord_linked: Boolean(row?.discord_id),
  };
}

export function setNotificationSettings(memberId: number, input: { panel?: boolean; discord?: boolean }) {
  if (typeof input.panel === "boolean") {
    db.query("UPDATE members SET notify_panel = ? WHERE id = ?").run(input.panel ? 1 : 0, memberId);
  }
  if (typeof input.discord === "boolean") {
    db.query("UPDATE members SET notify_discord = ? WHERE id = ?").run(input.discord ? 1 : 0, memberId);
  }
  return notificationSettings(memberId);
}

/**
 * Wer an einer Aufgabe arbeitet: alle Ziele plus Ersteller. Nur wer die
 * Aufgabe sehen darf, bekommt auch Hinweise darüber.
 */
export function taskAudience(task: Task): number[] {
  const ids = new Set<number>();
  const targets = db.query<{ member_id: number | null; team_id: number | null }, [number]>(
    "SELECT member_id, team_id FROM task_targets WHERE task_id = ?",
  ).all(task.id);
  if (!targets.length) {
    if (task.assignee_id) ids.add(task.assignee_id);
    if (task.team_id !== null) {
      for (const row of db.query<{ member_id: number }, [number]>(
        "SELECT member_id FROM team_members WHERE team_id = ?",
      ).all(task.team_id)) ids.add(row.member_id);
    }
  }
  for (const target of targets) {
    if (target.member_id) ids.add(target.member_id);
    if (target.team_id !== null) {
      for (const row of db.query<{ member_id: number }, [number]>(
        "SELECT member_id FROM team_members WHERE team_id = ?",
      ).all(target.team_id)) ids.add(row.member_id);
    }
  }
  ids.add(task.creator_id);
  if (task.status === "waiting") {
    for (const ownerId of ownerIds()) ids.add(ownerId);
  }
  return [...ids];
}

/** Kurztext für Zuweisungen: „an Anna“ bzw. „an Gruppe Design und Anna“. */
export function describeTargets(names: string[]): string {
  if (!names.length) return "ohne Ziel";
  if (names.length === 1) return `an ${names[0]}`;
  return `an ${names.slice(0, -1).join(", ")} und ${names[names.length - 1]}`;
}

export { isOwner, memberTeamIds };
