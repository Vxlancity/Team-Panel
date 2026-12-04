import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { basename, join } from "node:path";
import { db } from "./db.ts";

const DATA_DIR = process.env.DATA_DIR || "./data";
const BACKUP_DIR = join(DATA_DIR, "backups");
const KEEP_BACKUPS = 10;

export type BackupInfo = {
  name: string;
  size: number;
  modified_at: string;
};

/** Nur Dateien aus dem Backup-Ordner – kein Pfad, den ein Client schickt. */
export function backupPath(name: string): string | null {
  const clean = basename(name);
  if (clean !== name || !/^panel-[\w.-]+\.db$/.test(clean)) return null;
  const path = join(BACKUP_DIR, clean);
  return existsSync(path) ? path : null;
}

export function listBackups(): BackupInfo[] {
  try {
    return readdirSync(BACKUP_DIR)
      .filter((name) => /^panel-.*\.db$/.test(name))
      .map((name) => {
        const stat = statSync(join(BACKUP_DIR, name));
        return {
          name,
          size: stat.size,
          modified_at: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.name.localeCompare(a.name));
  } catch {
    return [];
  }
}

/** Konsistenter Snapshot inklusive aller WAL-Daten (VACUUM INTO statt Dateikopie). */
export function backupDatabase(): string | null {
  const source = join(DATA_DIR, "panel.db");
  if (!existsSync(source)) return null;

  mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const target = join(BACKUP_DIR, `panel-${stamp}.db`);

  try {
    db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  } catch {
    // Notlosung: erst WAL wegschreiben, dann kopieren. Sonst fehlen die
    // zuletzt geschriebenen Zeilen im Backup.
    try {
      db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    } catch {
      /* Checkpoint ist best effort */
    }
    try {
      copyFileSync(source, target);
    } catch {
      return null;
    }
  }

  rotateBackups();
  return target;
}

function rotateBackups() {
  try {
    const files = readdirSync(BACKUP_DIR)
      .filter((name) => /^panel-.*\.db$/.test(name))
      .sort()
      .reverse();
    for (const old of files.slice(KEEP_BACKUPS)) {
      unlinkSync(join(BACKUP_DIR, old));
    }
  } catch {
    /* Rotation ist optional */
  }
}
