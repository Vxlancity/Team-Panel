import { db } from "./db.ts";

export type Member = {
  id: number;
  username: string;
  display_name: string;
  password?: string;
  discord_id?: string | null;
  joined_at: string;
  language?: string | null;
  role?: string;
  active?: number;
};

export type Team = {
  id: number;
  name: string;
  color: string;
  description: string;
  is_lead: number;
};

export type Task = {
  id: number;
  title: string;
  description: string;
  reporter: string;
  category: string;
  priority: string;
  status: string;
  creator_id: number;
  assignee_id: number | null;
  team_id: number | null;
  personal: number;
  ticket: string;
  due_at: string | null;
  created_at: string;
  updated_at: string;
};

export const q = {
  memberByUsername: db.query<Member, [string]>("SELECT * FROM members WHERE username = ?"),
  memberById: db.query<Member, [number]>("SELECT id, username, display_name, joined_at, discord_id, language, role, active FROM members WHERE id = ?"),
  memberByDiscordId: db.query<Member, [string]>("SELECT id, username, display_name, joined_at, discord_id, language, role, active FROM members WHERE discord_id = ?"),
  allMembers: db.query<Member, []>("SELECT id, username, display_name, joined_at, role FROM members WHERE active = 1 ORDER BY display_name"),
  allMembersWithInactive: db.query<Member, []>("SELECT id, username, display_name, joined_at, role, active FROM members ORDER BY active DESC, display_name"),

  memberTeams: db.query<Team, [number]>(`
    SELECT t.id, t.name, t.color, t.description, tm.is_lead
    FROM teams t JOIN team_members tm ON tm.team_id = t.id
    WHERE tm.member_id = ? ORDER BY t.sort_order, t.name`),
  allTeams: db.query<Team, []>("SELECT id, name, color, description, 0 as is_lead FROM teams ORDER BY sort_order, name"),

  teamMembers: db.query<Member & { is_lead: number }, [number]>(`
    SELECT m.id, m.username, m.display_name, m.joined_at, tm.is_lead
    FROM members m JOIN team_members tm ON tm.member_id = m.id
    WHERE tm.team_id = ? AND m.active = 1 ORDER BY tm.is_lead DESC, m.display_name`),
};

/**
 * Macht ein Mitglied zum Owner. Die Rolle hängt am Konto, nicht an einer Gruppe.
 * Ein entferntes Konto wird dabei bewusst nicht wieder aktiviert – dafür gibt
 * es den ausdrücklichen Wiederherstellen-Schritt.
 */
export function ensureOwner(memberId: number) {
  db.query("UPDATE members SET role = 'owner' WHERE id = ?").run(memberId);
}

/** Owner ist eine Rolle am Konto; Teamleitung einer Gruppe gibt keine Owner-Rechte. */
export function isOwner(memberId: number): boolean {
  return db.query<{ role: string }, [number]>(
    "SELECT role FROM members WHERE id = ? AND active = 1",
  ).get(memberId)?.role === "owner";
}

export function hasLinkedOwner(): boolean {
  const row = db.query<{ n: number }, []>(
    "SELECT COUNT(*) AS n FROM members WHERE role = 'owner' AND active = 1 AND discord_id IS NOT NULL",
  ).get();
  return !!row && row.n > 0;
}

/** Alle aktiven Owner – für die Warteliste und Hinweise. */
export function ownerIds(): number[] {
  return db.query<{ id: number }, []>(
    "SELECT id FROM members WHERE role = 'owner' AND active = 1",
  ).all().map((row) => row.id);
}

export function activeOwnerCount(): number {
  return db.query<{ n: number }, []>(
    "SELECT COUNT(*) AS n FROM members WHERE role = 'owner' AND active = 1",
  ).get()?.n ?? 0;
}

export function memberTeamIds(memberId: number): number[] {
  return db.query<{ team_id: number }, [number]>(
    "SELECT team_id FROM team_members WHERE member_id = ?",
  ).all(memberId).map((r) => r.team_id);
}

export function touchTask(taskId: number) {
  db.query("UPDATE tasks SET updated_at = datetime('now') WHERE id = ?").run(taskId);
}

export function logEvent(taskId: number, authorId: number, kind: string, detail = "") {
  db.query("INSERT INTO events (task_id, author_id, kind, detail) VALUES (?, ?, ?, ?)")
    .run(taskId, authorId, kind, detail);
  touchTask(taskId);
}

/** Verlauf der Mitgliederverwaltung – strukturiert, damit die Oberfläche übersetzen kann. */
export function logMemberEvent(actorId: number, targetId: number | null, kind: string, detail: unknown = {}) {
  const text = typeof detail === "string" ? detail : JSON.stringify(detail);
  db.query("INSERT INTO member_events (actor_id, target_id, kind, detail) VALUES (?, ?, ?, ?)")
    .run(actorId, targetId, kind, text);
}
