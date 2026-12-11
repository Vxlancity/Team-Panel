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

-- Zähler für Installationen: nur Hash, Version und Tag der letzten Meldung.
CREATE TABLE IF NOT EXISTS install_servers (
  id         TEXT PRIMARY KEY,
  version    TEXT NOT NULL DEFAULT '',
  first_seen TEXT NOT NULL DEFAULT (date('now')),
  last_seen  TEXT NOT NULL DEFAULT (date('now'))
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

// Reihenfolge der Gruppen: sort_order hält die im Panel gezogene Reihenfolge fest.
const teamColumns = db.query<{ name: string }, []>("PRAGMA table_info(teams)").all();
if (!teamColumns.some((column) => column.name === "sort_order")) {
  db.exec("ALTER TABLE teams ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0");
  db.exec("UPDATE teams SET sort_order = id");
}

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

// ---------- v0.8: Benachrichtigungen, Ziele, Wiederholung, Anhänge, Agenda ----------

// Eigene Benachrichtigungen: eine Zeile pro Person, gelesen oder nicht.
db.exec(`
CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id  INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  task_id    INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL DEFAULT 'info',
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  read_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_notifications_member ON notifications(member_id, read_at);

-- Ziele einer Aufgabe: mehrere Personen und Gruppen gleichzeitig.
-- member_id und team_id sind genau dann gesetzt, wenn die Zeile den Typ meint.
CREATE TABLE IF NOT EXISTS task_targets (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id   INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  member_id INTEGER REFERENCES members(id) ON DELETE CASCADE,
  team_id   INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  CHECK ((member_id IS NOT NULL) <> (team_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_task_targets_member
  ON task_targets(task_id, member_id) WHERE member_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_task_targets_team
  ON task_targets(task_id, team_id) WHERE team_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_task_targets_task ON task_targets(task_id);

-- Anhänge: Links und hochgeladene Dateien. Dateien liegen unter data/uploads/.
CREATE TABLE IF NOT EXISTS task_attachments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('link','file')),
  label      TEXT NOT NULL DEFAULT '',
  url        TEXT NOT NULL DEFAULT '',
  path       TEXT NOT NULL DEFAULT '',
  size       INTEGER NOT NULL DEFAULT 0,
  mime       TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_task_attachments_task ON task_attachments(task_id);

-- Besprechungs-Agenda: Punkte mit Position, optional Uhrzeit und Aufgabe.
CREATE TABLE IF NOT EXISTS meeting_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  at_time    TEXT NOT NULL DEFAULT '',
  done       INTEGER NOT NULL DEFAULT 0,
  position   INTEGER NOT NULL DEFAULT 0,
  task_id    INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_meeting_items_meeting ON meeting_items(meeting_id, position, id);

-- Discord-Rollen auf Panel-Gruppen abbilden (Rollen-Sync beim Login).
CREATE TABLE IF NOT EXISTS discord_role_teams (
  role_id TEXT PRIMARY KEY,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE
);
`);

// Spalten nachrüsten: Wiederholung, Beschluss, Benachrichtigungs-Schalter, Discord-Rollen.
const extraTaskColumns = db.query<{ name: string }, []>("PRAGMA table_info(tasks)").all();
if (!extraTaskColumns.some((c) => c.name === "repeat_rule")) {
  db.exec("ALTER TABLE tasks ADD COLUMN repeat_rule TEXT");
}
if (!extraTaskColumns.some((c) => c.name === "repeat_parent")) {
  db.exec("ALTER TABLE tasks ADD COLUMN repeat_parent INTEGER");
}

const extraMeetingColumns = db.query<{ name: string }, []>("PRAGMA table_info(meetings)").all();
if (!extraMeetingColumns.some((c) => c.name === "decision")) {
  db.exec("ALTER TABLE meetings ADD COLUMN decision TEXT NOT NULL DEFAULT ''");
}

const extraMemberColumns = db.query<{ name: string }, []>("PRAGMA table_info(members)").all();
if (!extraMemberColumns.some((c) => c.name === "notify_panel")) {
  db.exec("ALTER TABLE members ADD COLUMN notify_panel INTEGER NOT NULL DEFAULT 1");
}
if (!extraMemberColumns.some((c) => c.name === "notify_discord")) {
  db.exec("ALTER TABLE members ADD COLUMN notify_discord INTEGER NOT NULL DEFAULT 1");
}
if (!extraMemberColumns.some((c) => c.name === "discord_roles")) {
  db.exec("ALTER TABLE members ADD COLUMN discord_roles TEXT NOT NULL DEFAULT ''");
}
// Sprache pro Person; NULL heißt: beim nächsten Login die Browsersprache nehmen.
if (!extraMemberColumns.some((c) => c.name === "language")) {
  db.exec("ALTER TABLE members ADD COLUMN language TEXT");
}

// Altbestand: jedes vorhandene Einzelziel wird zu genau einem Ziel in task_targets.
db.exec(`
  INSERT INTO task_targets (task_id, member_id, team_id)
  SELECT t.id, t.assignee_id, NULL FROM tasks t
  WHERE t.assignee_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM task_targets x WHERE x.task_id = t.id);

  INSERT INTO task_targets (task_id, member_id, team_id)
  SELECT t.id, NULL, t.team_id FROM tasks t
  WHERE t.team_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM task_targets x WHERE x.task_id = t.id);
`);

// ---------- Rollen und Entfernen ----------
// „Owner“ ist eine Rolle am Konto, keine Sondergruppe. Der Altbestand (Leitung
// der Gruppe „Owner“) wird beim ersten Start übernommen; danach fällt die Gruppe
// weg. Das läuft nach dem Ziel-Backfill, damit auch alte Team-Ziele bekannt sind.
if (!extraMemberColumns.some((c) => c.name === "role")) {
  db.exec("ALTER TABLE members ADD COLUMN role TEXT NOT NULL DEFAULT 'member'");
  db.exec(`
    -- Aufgaben, die nur an der alten Owner-Gruppe hingen, gehören zurück in den
    -- Eingang. Aufgaben mit weiteren Zielen bleiben beim restlichen Ziel.
    CREATE TEMP TABLE legacy_owner_tasks AS
      SELECT DISTINCT task_id AS id FROM task_targets
      WHERE team_id = (SELECT id FROM teams WHERE name = 'Owner');

    UPDATE tasks SET status = 'waiting', assignee_id = NULL, team_id = NULL, personal = 0
    WHERE status IN ('assigned', 'in_progress')
      AND id IN (SELECT id FROM legacy_owner_tasks)
      AND NOT EXISTS (
        SELECT 1 FROM task_targets x
        WHERE x.task_id = tasks.id
          AND (x.member_id IS NOT NULL
            OR (x.team_id IS NOT NULL AND x.team_id != (SELECT id FROM teams WHERE name = 'Owner')))
      );
    DELETE FROM task_targets WHERE team_id = (SELECT id FROM teams WHERE name = 'Owner');
    -- Bei mehreren Zielen zeigen die alten Spalten wieder auf das verbliebene Ziel.
    UPDATE tasks SET
      assignee_id = (SELECT member_id FROM task_targets
        WHERE task_id = tasks.id AND member_id IS NOT NULL ORDER BY id LIMIT 1),
      team_id = (SELECT team_id FROM task_targets
        WHERE task_id = tasks.id AND team_id IS NOT NULL ORDER BY id LIMIT 1)
    WHERE id IN (SELECT id FROM legacy_owner_tasks);
    DROP TABLE legacy_owner_tasks;

    UPDATE members SET role = 'owner'
    WHERE id IN (
      SELECT tm.member_id FROM team_members tm
      JOIN teams t ON t.id = tm.team_id
      WHERE t.name = 'Owner' AND tm.is_lead = 1
    );
    -- Sicherheitsnetz: Gab es eine Owner-Gruppe ohne Leitungsflag, übernimmt ihr
    -- erstes Mitglied. Danach das erste Konto, damit niemand ohne Rechte dasteht.
    UPDATE members SET role = 'owner'
    WHERE NOT EXISTS (SELECT 1 FROM members WHERE role = 'owner')
      AND id = (
        SELECT tm.member_id FROM team_members tm
        JOIN teams t ON t.id = tm.team_id
        WHERE t.name = 'Owner' ORDER BY tm.is_lead DESC, tm.member_id LIMIT 1
      );
    UPDATE members SET role = 'owner'
    WHERE NOT EXISTS (SELECT 1 FROM members WHERE role = 'owner')
      AND id = (SELECT id FROM members ORDER BY id LIMIT 1);
    DELETE FROM teams WHERE name = 'Owner';
  `);
}
// Entfernte Konten: active = 0 sperrt den Zugang, ohne Verlauf zu löschen.
if (!extraMemberColumns.some((c) => c.name === "active")) {
  db.exec("ALTER TABLE members ADD COLUMN active INTEGER NOT NULL DEFAULT 1");
}

// ---------- Einladungen, Passwort-Reset und Mitglieder-Verlauf ----------
// Ein Einladungslink legt noch kein Konto an – erst beim Setzen des Passworts.
// Ein Reset-Link gehört zu genau einem Konto und verfällt nach Benutzung.
db.exec(`
CREATE TABLE IF NOT EXISTS invites (
  token        TEXT PRIMARY KEY,
  kind         TEXT NOT NULL CHECK (kind IN ('invite','reset')),
  member_id    INTEGER REFERENCES members(id) ON DELETE CASCADE,
  username     TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  role         TEXT NOT NULL DEFAULT 'member',
  team_id      INTEGER REFERENCES teams(id) ON DELETE SET NULL,
  created_by   INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at   TEXT NOT NULL,
  used_at      TEXT
);
CREATE INDEX IF NOT EXISTS idx_invites_member ON invites(member_id);

-- Mitglieder-Verlauf: wer hat wen angelegt, befördert, entfernt, verschoben.
CREATE TABLE IF NOT EXISTS member_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id   INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  target_id  INTEGER REFERENCES members(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  detail     TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_member_events_created ON member_events(id DESC);

DELETE FROM invites WHERE expires_at < datetime('now', '-30 days');
`);

// ---------- Labels ----------
// Ein Katalog fürs ganze Team: Name, Farbe und Reihenfolge. An der Aufgabe
// bleibt der Name in task_labels; die Farbe kommt aus dem Katalog.
db.exec(`
CREATE TABLE IF NOT EXISTS labels (
  name     TEXT PRIMARY KEY,
  color    TEXT NOT NULL DEFAULT '#8b5cf6',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// Altbestand: jedes schon benutzte Label bekommt seinen Katalog-Eintrag.
db.exec(`
  INSERT OR IGNORE INTO labels (name, color, position)
  SELECT label, '#8b5cf6',
    ROW_NUMBER() OVER (ORDER BY label) - 1
  FROM (SELECT DISTINCT label FROM task_labels ORDER BY label)
  WHERE label NOT IN (SELECT name FROM labels);
`);
