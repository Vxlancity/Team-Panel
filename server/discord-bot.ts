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

export type DmResult = { ok: boolean; status: number; error: string };

/** Ein Feld im Embed, z. B. „Status: In Bearbeitung“. */
export type DmField = { name: string; value: string; inline?: boolean };

/** Inhalt einer DM: Titel, Text, Art (Farbe), Zusatzfelder, Fußzeile und optional ein Link. */
export type DmMessage = {
  title: string;
  body?: string;
  kind?: string;
  url?: string;
  fields?: DmField[];
  footer?: string;
};

/** Farbstreifen links: nach Art des Hinweises, Standard ist das Panel-Grün. */
const KIND_COLORS: Record<string, number> = {
  info: 0x4ade80,
  waiting: 0xf59e0b,
  assigned: 0x0ea5e9,
  in_progress: 0x22c55e,
  done: 0x22c55e,
  rejected: 0xef4444,
  // Arten aus notify()
  zugewiesen: 0x0ea5e9,
  status: 0x22c55e,
  wiederholung: 0xa855f7,
  kommentar: 0x64748b,
};

/**
 * Baut das Discord-Embed. Grenzen von Discord: Titel 256, Text 4096 Zeichen,
 * höchstens 25 Felder, Feldname 256, Feldwert 1024, Fußzeile 2048 Zeichen.
 */
function embedFor(message: DmMessage) {
  const fields = (message.fields || [])
    .filter((f) => f && String(f.name || "").trim() && String(f.value || "").trim())
    .slice(0, 25)
    .map((f) => ({
      name: String(f.name).slice(0, 256),
      value: String(f.value).slice(0, 1024),
      inline: f.inline !== false,
    }));
  return {
    title: message.title.slice(0, 256),
    description: (message.body || "").slice(0, 4000) || undefined,
    color: KIND_COLORS[message.kind || "info"] ?? KIND_COLORS.info,
    ...(fields.length ? { fields } : {}),
    timestamp: new Date().toISOString(),
    footer: { text: (message.footer || "TeamPanel").slice(0, 2048) },
    ...(message.url ? { url: message.url } : {}),
  };
}

/**
 * Direktnachricht als Embed, mit Grund bei Fehlern (401 = Token ungültig,
 * 403 = Person erlaubt keine DMs). Der Text hilft im Admin-Bereich.
 */
export async function sendDiscordDMDetailed(discordId: string, message: DmMessage): Promise<DmResult> {
  if (!botReady()) {
    return { ok: false, status: 0, error: "Es fehlt der Bot-Token oder die Server-ID." };
  }
  if (!discordId) return { ok: false, status: 0, error: "Dieses Konto hat kein Discord verknüpft." };
  try {
    const channel = await api("/users/@me/channels", {
      method: "POST",
      body: JSON.stringify({ recipient_id: discordId }),
    });
    if (!channel.ok) return { ok: false, status: channel.status, error: await discordError(channel) };
    const data = (await channel.json()) as { id?: string };
    if (!data.id) return { ok: false, status: channel.status, error: "Discord hat keinen DM-Kanal geschickt." };
    const sent = await api(`/channels/${data.id}/messages`, {
      method: "POST",
      // Keine Ping-Auslöser aus Aufgabentexten übernehmen.
      body: JSON.stringify({ embeds: [embedFor(message)], allowed_mentions: { parse: [] } }),
    });
    if (!sent.ok) return { ok: false, status: sent.status, error: await discordError(sent) };
    return { ok: true, status: sent.status, error: "" };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : "Unbekannter Fehler" };
  }
}

/** Fehlertext aus einer Discord-Antwort, kurz und lesbar. */
async function discordError(res: Response): Promise<string> {
  // Die häufigen Fälle bekommen einen Satz, den man ohne Discord-Wissen versteht.
  if (res.status === 401) return "Der Bot-Token ist ungültig oder wurde zurückgesetzt.";
  if (res.status === 403) return "Diese Person erlaubt keine DMs von Server-Mitgliedern.";
  if (res.status === 404) return "Diese Discord-ID kennt Discord nicht (Konto gelöscht oder falsch verknüpft).";
  try {
    const data = (await res.json()) as { message?: string };
    if (data?.message) return data.message;
  } catch {
    /* kein JSON */
  }
  return res.statusText || "Discord hat die Anfrage abgelehnt.";
}

/** Direktnachricht an ein Discord-Konto. Gibt false zurück, wenn es nicht ging. */
export async function sendDiscordDM(discordId: string, message: DmMessage): Promise<boolean> {
  const result = await sendDiscordDMDetailed(discordId, message);
  if (!result.ok && result.status) {
    console.warn(`[discord] DM an ${discordId} fehlgeschlagen (${result.status}): ${result.error}`);
  }
  return result.ok;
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
