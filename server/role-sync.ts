import { db } from "./db.ts";
import { discordConfig } from "./discord.ts";
import { applyRoleSync, botReady, guildMemberRoles, roleMappings } from "./discord-bot.ts";

/**
 * Automatischer Abgleich Discord-Rollen → Panel-Gruppen. Er läuft im Hintergrund
 * alle 10 Minuten (ROLE_SYNC_MINUTES ändert das, 0 schaltet ihn ab). Angefasst
 * werden nur gemappte Rollen; von Hand vergebene Gruppen bleiben unberührt.
 */

const DEFAULT_MINUTES = 10;
/** Pause zwischen zwei Discord-Abfragen – schont das Rate-Limit. */
const PAUSE_MS = 150;

export type RoleSyncRun = {
  /** Zeitpunkt des letzten Laufs (ISO) oder null. */
  at: string | null;
  members: number;
  changed: number;
  /** Grund, warum nichts passiert ist: "bot", "mapping" oder ein Fehlertext. */
  skipped: string | null;
};

let lastRun: RoleSyncRun = { at: null, members: 0, changed: 0, skipped: null };
let running = false;

export function lastRoleSync(): RoleSyncRun {
  return lastRun;
}

type MemberRow = { id: number; display_name: string; discord_id: string };

/**
 * Einmal alle verknüpften Konten abgleichen. Gibt die Zahl der geprüften
 * Konten und der geänderten Konten zurück.
 */
export async function syncAllRoles(): Promise<RoleSyncRun> {
  if (!botReady()) {
    lastRun = { ...lastRun, skipped: "bot" };
    return lastRun;
  }
  if (!roleMappings().length) {
    lastRun = { ...lastRun, skipped: "mapping" };
    return lastRun;
  }
  const guildId = discordConfig().guildId;
  const members = db.query<MemberRow, []>(
    "SELECT id, display_name, discord_id FROM members WHERE active = 1 AND discord_id IS NOT NULL",
  ).all();

  let membersChecked = 0;
  let changed = 0;
  for (const [index, member] of members.entries()) {
    if (index > 0) await Bun.sleep(PAUSE_MS);
    const roles = await guildMemberRoles(guildId, member.discord_id);
    if (!roles) continue;
    membersChecked += 1;
    const result = applyRoleSync(member.id, roles);
    if (result.added.length || result.removed.length) {
      changed += 1;
      const parts = [
        result.added.length ? "+" + result.added.join(",") : "",
        result.removed.length ? "-" + result.removed.join(",") : "",
      ].filter(Boolean);
      console.log(`[role-sync] ${member.display_name}: ${parts.join(" ")}`);
    }
  }
  lastRun = { at: new Date().toISOString(), members: membersChecked, changed, skipped: null };
  return lastRun;
}

/** Startet den Hintergrund-Abgleich. Ein Lauf zur selben Zeit genügt. */
export function startRoleSync(): void {
  const minutes = Number(process.env.ROLE_SYNC_MINUTES ?? DEFAULT_MINUTES);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    console.log("[role-sync] automatischer Abgleich aus (ROLE_SYNC_MINUTES=0).");
    return;
  }
  const every = Math.max(1, Math.round(minutes)) * 60_000;

  const run = async (why: string) => {
    if (running) return;
    running = true;
    try {
      const result = await syncAllRoles();
      if (result.at) {
        console.log(`[role-sync] ${why}: ${result.members} Konten geprüft, ${result.changed} geändert.`);
      } else if (result.skipped === "bot" || result.skipped === "mapping") {
        // Ohne Bot oder ohne Zuordnung gibt es nichts zu tun – kein Fehler.
      }
    } catch (err) {
      console.error("[role-sync] Abgleich fehlgeschlagen:", err);
    } finally {
      running = false;
    }
  };

  // Erst nach dem Start, damit der Server sofort erreichbar ist.
  setTimeout(() => void run("Start"), 20_000);
  const timer = setInterval(() => void run("alle " + Math.round(every / 60_000) + " Minuten"), every);
  // Der Timer darf den Prozess nicht am Beenden hindern.
  timer.unref?.();
}
