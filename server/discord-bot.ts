import { db } from "./db.ts";
import { botTokenSetting, discordConfig } from "./discord.ts";
import { q } from "./queries.ts";

/**
 * Discord-Zustellung über einen Bot. Ohne Token bleibt das Panel die einzige
 * Anzeige; der Admin-Bereich nennt dann, was fehlt. Der Token kommt aus der
 * Egg-Variable DISCORD_BOT_TOKEN oder aus dem Admin-Bereich (verschlüsselt).
 */
export function botToken(): string {
  return botTokenSetting().value;
}

export function botReady(): boolean {
  return Boolean(botToken() && discordConfig().guildId);
}

async function api(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch("https://discord.com/api/v10" + path, {
    ...init,
    headers: {
      authorization: `Bot ${botToken()}`,
      "content-type": "application/json",
      ...(init.headers || {}),
    },
  });
}

/** Direktnachricht an ein Discord-Konto. Gibt false zurück, wenn es nicht ging. */
export async function sendDiscordDM(discordId: string, content: string): Promise<boolean> {
  if (!botReady() || !discordId) return false;
  try {
    const channel = await api("/users/@me/channels", {
      method: "POST",
      body: JSON.stringify({ recipient_id: discordId }),
    });
    if (!channel.ok) return false;
    const data = (await channel.json()) as { id?: string };
    if (!data.id) return false;
    const message = await api(`/channels/${data.id}/messages`, {
      method: "POST",
      body: JSON.stringify({ content: content.slice(0, 1900) }),
    });
    return message.ok;
  } catch {
    return false;
  }
}

/** Rollen einer Person im konfigurierten Server (Bot-Sicht). */
export async function guildMemberRoles(guildId: string, discordId: string): Promise<string[] | null> {
  if (!botToken() || !guildId || !discordId) return null;
  try {
    const res = await api(`/guilds/${guildId}/members/${discordId}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { roles?: string[] };
    return Array.isArray(data.roles) ? data.roles.map(String) : [];
  } catch {
    return null;
  }
}

export type RoleMapping = { role_id: string; team_id: number; team_name: string };

export function roleMappings(): RoleMapping[] {
  return db.query<RoleMapping, []>(`
    SELECT m.role_id, m.team_id, t.name AS team_name
    FROM discord_role_teams m JOIN teams t ON t.id = m.team_id
    ORDER BY t.name, m.role_id`).all();
}

export function setRoleMapping(roleId: string, teamId: number) {
  db.query(`INSERT INTO discord_role_teams (role_id, team_id) VALUES (?, ?)
    ON CONFLICT(role_id) DO UPDATE SET team_id = excluded.team_id`).run(roleId, teamId);
}

export function removeRoleMapping(roleId: string) {
  db.query("DELETE FROM discord_role_teams WHERE role_id = ?").run(roleId);
}

/**
 * Spiegelt Discord-Rollen auf Panel-Gruppen. Nur gemappte Gruppen werden
 * angefasst: nichts, was im Panel von Hand vergeben wurde, geht verloren.
 */
export function applyRoleSync(memberId: number, roleIds: string[]): { added: string[]; removed: string[] } {
  const member = q.memberById.get(memberId);
  if (!member) return { added: [], removed: [] };
  const mappings = roleMappings();
  const map = new Map(mappings.map((m) => [m.role_id, m.team_id]));
  const own = new Set(memberTeamIdsOf(memberId));

  // Gemerkte Rollen aus der Datenbank: nur so lässt sich eine entzogene Rolle
  // wieder entfernen. (memberById liefert die Spalte nicht mit.)
  const stored = db.query<{ discord_roles: string }, [number]>(
    "SELECT discord_roles FROM members WHERE id = ?",
  ).get(memberId)?.discord_roles || "";
  const previous = new Set(
    stored.split(",").map((s) => s.trim()).filter(Boolean)
      .map((role) => map.get(role))
      .filter((id): id is number => typeof id === "number"),
  );
  const next = new Set(
    roleIds.map((role) => map.get(role)).filter((id): id is number => typeof id === "number"),
  );

  const added: string[] = [];
  const removed: string[] = [];
  db.transaction(() => {
    for (const teamId of next) {
      if (!own.has(teamId)) {
        db.query("INSERT OR IGNORE INTO team_members (team_id, member_id, is_lead) VALUES (?, ?, 0)")
          .run(teamId, memberId);
        added.push(teamNameOf(teamId) || `#${teamId}`);
      }
    }
    for (const teamId of previous) {
      if (!next.has(teamId)) {
        db.query("DELETE FROM team_members WHERE team_id = ? AND member_id = ?").run(teamId, memberId);
        removed.push(teamNameOf(teamId) || `#${teamId}`);
      }
    }
    db.query("UPDATE members SET discord_roles = ? WHERE id = ?").run(roleIds.join(","), memberId);
  })();
  return { added, removed };
}

function memberTeamIdsOf(memberId: number): number[] {
  return db.query<{ team_id: number }, [number]>(
    "SELECT team_id FROM team_members WHERE member_id = ?",
  ).all(memberId).map((row) => row.team_id);
}

function teamNameOf(teamId: number): string | null {
  return db.query<{ name: string }, [number]>("SELECT name FROM teams WHERE id = ?").get(teamId)?.name ?? null;
}
