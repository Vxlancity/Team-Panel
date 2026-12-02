import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const dataDir = process.env.DATA_DIR || "./data";
mkdirSync(dataDir, { recursive: true });

export const db = new Database(join(dataDir, "panel.db"), { create: true });
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS members (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  username    TEXT NOT NULL UNIQUE,
  password    TEXT NOT NULL,
  display_name TEXT NOT NULL,
  joined_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS teams (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  name  TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#6366f1',
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS team_members (
  team_id   INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  is_lead   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (team_id, member_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  member_id  INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tasks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  reporter     TEXT NOT NULL DEFAULT '',
  category     TEXT NOT NULL DEFAULT 'Allgemein',
  priority     TEXT NOT NULL DEFAULT 'normal',
  status       TEXT NOT NULL CHECK (status IN ('private','waiting','assigned','in_progress','done','rejected')),
  creator_id   INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  assignee_id  INTEGER REFERENCES members(id) ON DELETE SET NULL,
  team_id      INTEGER REFERENCES teams(id) ON DELETE SET NULL,
  personal     INTEGER NOT NULL DEFAULT 0,
  ticket       TEXT NOT NULL DEFAULT '',
  due_at       TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS task_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_id  INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_id  INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  detail     TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS meetings (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL,
  starts_at  TEXT NOT NULL,
  notes      TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS meeting_attendance (
  meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  member_id  INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  status     TEXT NOT NULL DEFAULT 'offen',
  PRIMARY KEY (meeting_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id);
CREATE INDEX IF NOT EXISTS idx_tasks_team ON tasks(team_id);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_states (
  state      TEXT PRIMARY KEY,
  mode       TEXT NOT NULL DEFAULT 'login',
  member_id  INTEGER REFERENCES members(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// Discord-Verknüpfung nachrüsten, ohne bestehende Datenbanken anzufassen.
const memberColumns = db.query<{ name: string }, []>("PRAGMA table_info(members)").all();
if (!memberColumns.some((column) => column.name === "discord_id")) {
  db.exec("ALTER TABLE members ADD COLUMN discord_id TEXT");
}
db.exec(`
CREATE UNIQUE INDEX IF NOT EXISTS idx_members_discord_id
  ON members(discord_id) WHERE discord_id IS NOT NULL;
DELETE FROM oauth_states WHERE created_at < datetime('now', '-15 minutes');
DELETE FROM sessions WHERE created_at < datetime('now', '-30 days');
`);

// Planung nachrüsten: Fälligkeiten, Labels, Checklisten und blockierende Aufgaben.
const taskColumns = db.query<{ name: string }, []>("PRAGMA table_info(tasks)").all();
if (!taskColumns.some((column) => column.name === "due_at")) {
  db.exec("ALTER TABLE tasks ADD COLUMN due_at TEXT");
}
if (!taskColumns.some((column) => column.name === "personal")) {
  db.exec("ALTER TABLE tasks ADD COLUMN personal INTEGER NOT NULL DEFAULT 0");
  // Alte private ToDos bleiben persönlich. Aufgaben, die als Wartelisten-Auftrag
  // entstanden oder jemals zugewiesen wurden, gehören dagegen dem Ziel.
  db.exec(`
    UPDATE tasks SET personal = 1
    WHERE EXISTS (SELECT 1 FROM events e WHERE e.task_id = tasks.id AND e.kind = 'erstellt' AND e.detail = 'private')
      AND NOT EXISTS (
        SELECT 1 FROM events e WHERE e.task_id = tasks.id AND (
          e.kind = 'zugewiesen' OR e.kind = 'zurueck_in_warteliste' OR
          (e.kind = 'status' AND e.detail = 'waiting')
        )
      );
  `);
}

// Private heißt immer: kein Ziel und nur für den Ersteller. Dieser Lauf ist
// idempotent und repariert auch Altbestände, die vor dem personal-Flag privat
// wurden (sonst wären sie für ihren Ersteller weder bearbeitbar noch löschbar).
db.exec(`
  UPDATE tasks
  SET personal = 1, assignee_id = NULL, team_id = NULL
  WHERE status = 'private';
`);

// Auch ein früher abgeschlossenes privates ToDo bleibt persönlich. Erkannt wird
// das an der letzten privaten Status-Transition; eine spätere Zuweisung oder
// Rückkehr in die Warteliste gewinnt dagegen (dann gehört die Aufgabe dem Ziel).
db.exec(`
  UPDATE tasks SET personal = 1
  WHERE status IN ('done', 'rejected')
    AND assignee_id IS NULL
    AND team_id IS NULL
    AND EXISTS (
      SELECT 1 FROM events e
      WHERE e.task_id = tasks.id AND e.kind = 'status' AND e.detail = 'private'
    )
    AND NOT EXISTS (
      SELECT 1 FROM events e
      WHERE e.task_id = tasks.id
        AND (
          e.kind = 'zugewiesen' OR e.kind = 'zurueck_in_warteliste' OR
          (e.kind = 'status' AND e.detail = 'waiting')
        )
        AND e.id > (
          SELECT MAX(e2.id) FROM events e2
          WHERE e2.task_id = tasks.id AND e2.kind = 'status' AND e2.detail = 'private'
        )
    );
`);

db.exec(`
CREATE TABLE IF NOT EXISTS task_labels (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  label   TEXT NOT NULL,
  PRIMARY KEY (task_id, label)
);

CREATE TABLE IF NOT EXISTS task_checklist (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  position   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS task_dependencies (
  task_id       INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  depends_on_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, depends_on_id),
  CHECK (task_id <> depends_on_id)
);

CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_at);
CREATE INDEX IF NOT EXISTS idx_task_labels_label ON task_labels(label);
CREATE INDEX IF NOT EXISTS idx_task_checklist_task ON task_checklist(task_id, position, id);
CREATE INDEX IF NOT EXISTS idx_task_dependencies_dep ON task_dependencies(depends_on_id);

-- Fragen-Tab: Jede Frage wird zusätzlich als GitHub-Issue gespiegelt.
CREATE TABLE IF NOT EXISTS questions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,
  author_id    INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  issue_number INTEGER,
  issue_url    TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_questions_created ON questions(id DESC);
`);
