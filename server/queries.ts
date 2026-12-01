import { db } from "./db.ts";

export type Member = {
  id: number;
  username: string;
  display_name: string;
  password?: string;
  discord_id?: string | null;
  joined_at: string;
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
  memberById: db.query<Member, [number]>("SELECT id, username, display_name, joined_at, discord_id FROM members WHERE id = ?"),
  memberByDiscordId: db.query<Member, [string]>("SELECT id, username, display_name, joined_at, discord_id FROM members WHERE discord_id = ?"),
  allMembers: db.query<Member, []>("SELECT id, username, display_name, joined_at FROM members ORDER BY display_name"),

  memberTeams: db.query<Team, [number]>(`
    SELECT t.id, t.name, t.color, t.description, tm.is_lead
    FROM teams t JOIN team_members tm ON tm.team_id = t.id
    WHERE tm.member_id = ? ORDER BY t.name`),
  allTeams: db.query<Team, []>("SELECT id, name, color, description, 0 as is_lead FROM teams ORDER BY name"),

  teamMembers: db.query<Member & { is_lead: number }, [number]>(`
    SELECT m.id, m.username, m.display_name, m.joined_at, tm.is_lead
    FROM members m JOIN team_members tm ON tm.member_id = m.id
    WHERE tm.team_id = ? ORDER BY tm.is_lead DESC, m.display_name`),
};

/** Macht ein Mitglied zum Owner (legt die Owner-Gruppe an, falls sie fehlt). */
export function ensureOwner(memberId: number) {
  let team = db.query<{ id: number }, []>("SELECT id FROM teams WHERE name = 'Owner'").get();
  if (!team) {
    const created = db.query(
      "INSERT INTO teams (name, color, description) VALUES ('Owner', '#f59e0b', 'Teamleitung und Entscheidungen')",
    ).run();
    team = { id: Number(created.lastInsertRowid) };
  }
  db.query(`
    INSERT INTO team_members (team_id, member_id, is_lead) VALUES (?, ?, 1)
    ON CONFLICT(team_id, member_id) DO UPDATE SET is_lead = 1
  `).run(team.id, memberId);
}

/** Owner = Mitglied der Gruppe "Owner" mit Leitungsflag. Teamleitung allein reicht nicht. */
export function isOwner(memberId: number): boolean {
  const row = db.query<{ n: number }, [number]>(
    `SELECT COUNT(*) AS n FROM team_members tm JOIN teams t ON t.id = tm.team_id
     WHERE tm.member_id = ? AND t.name = 'Owner' AND tm.is_lead = 1`,
  ).get(memberId);
  return !!row && row.n > 0;
}

export function hasLinkedOwner(): boolean {
  const row = db.query<{ n: number }, []>(`
    SELECT COUNT(*) AS n FROM team_members tm
    JOIN teams t ON t.id = tm.team_id
    JOIN members m ON m.id = tm.member_id
    WHERE t.name = 'Owner' AND tm.is_lead = 1 AND m.discord_id IS NOT NULL
  `).get();
  return !!row && row.n > 0;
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
