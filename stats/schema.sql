CREATE TABLE IF NOT EXISTS servers (
  id         TEXT PRIMARY KEY,
  version    TEXT NOT NULL DEFAULT '',
  first_seen TEXT NOT NULL,
  last_seen  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS servers_last_seen ON servers (last_seen);
