import { db } from "./db.ts";
import { ensureOwner, hasLinkedOwner, q, type Member } from "./queries.ts";

export type DiscordConfig = {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  guildId: string;
  ownerId: string;
  allowPassword: boolean;
  missing: string[];
};

export type DiscordUser = {
  id: string;
  username: string;
  global_name?: string | null;
};

export class DiscordError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function env(name: string): string {
  return (process.env[name] || "").trim();
}

/**
 * Discord ist nur aktiv, wenn Client-ID, Secret, Redirect-URI und Server-ID
 * gesetzt sind. Die Server-ID ist Pflicht, damit nicht jeder Discord-Account
 * Zutritt bekommt.
 */
export function discordConfig(): DiscordConfig {
  const clientId = env("DISCORD_CLIENT_ID");
  const clientSecret = env("DISCORD_CLIENT_SECRET");
  const redirectUri = env("DISCORD_REDIRECT_URI");
  const guildId = env("DISCORD_GUILD_ID");
  const ownerId = env("DISCORD_OWNER_ID");
  const allowPassword = env("AUTH_ALLOW_PASSWORD") === "1";

  const missing: string[] = [];
  if (!clientId) missing.push("DISCORD_CLIENT_ID");
  if (!clientSecret) missing.push("DISCORD_CLIENT_SECRET");
  if (!redirectUri) missing.push("DISCORD_REDIRECT_URI");
  if (!guildId) missing.push("DISCORD_GUILD_ID");

  return {
    enabled: missing.length === 0 && env("DISCORD_DISABLED") !== "1",
    clientId,
    clientSecret,
    redirectUri,
    guildId,
    ownerId,
    allowPassword,
    missing,
  };
}

/**
 * Ohne Discord bleibt der lokale Login immer verfügbar. Mit Discord bleibt er
 * so lange aktiv, bis ein Owner sein Discord-Konto verknüpft hat – so kann sich
 * niemand beim Umschalten aussperren. AUTH_ALLOW_PASSWORD=1 hält ihn dauerhaft.
 */
export function passwordLoginEnabled(config = discordConfig()): boolean {
  return !config.enabled || config.allowPassword || !hasLinkedOwner();
}

function apiBase(): string {
  return env("DISCORD_API_BASE") || "https://discord.com/api";
}

export function createOAuthState(mode: "login" | "link", memberId: number | null): string {
  const state = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "").slice(0, 8);
  db.query("DELETE FROM oauth_states WHERE created_at < datetime('now', '-10 minutes')").run();
  db.query("INSERT INTO oauth_states (state, mode, member_id) VALUES (?, ?, ?)")
    .run(state, mode, memberId);
  return state;
}

export function takeOAuthState(state: string): { mode: string; member_id: number | null } | null {
  const row = db.query<{ mode: string; member_id: number | null }, [string]>(
    "SELECT mode, member_id FROM oauth_states WHERE state = ? AND created_at > datetime('now', '-10 minutes')",
  ).get(state);
  if (!row) return null;
  db.query("DELETE FROM oauth_states WHERE state = ?").run(state);
  return row;
}

export function authorizeUrl(config: DiscordConfig, state: string): string {
  const url = new URL("https://discord.com/oauth2/authorize");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "identify guilds");
  url.searchParams.set("state", state);
  return url.toString();
}

export async function exchangeCode(config: DiscordConfig, code: string): Promise<string> {
  const res = await fetch(apiBase() + "/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: config.redirectUri,
    }),
  });
  if (!res.ok) throw new DiscordError("token", "Discord-Token konnte nicht geholt werden.");
  const data = await res.json() as { access_token?: string };
  if (!data.access_token) throw new DiscordError("token", "Discord lieferte kein Token.");
  return data.access_token;
}

export async function fetchDiscordUser(accessToken: string): Promise<DiscordUser> {
  const res = await fetch(apiBase() + "/users/@me", {
    headers: { authorization: "Bearer " + accessToken },
  });
  if (!res.ok) throw new DiscordError("user", "Discord-Profil konnte nicht geladen werden.");
  const user = await res.json() as DiscordUser;
  if (!user.id) throw new DiscordError("user", "Discord-Profil ist unvollständig.");
  return user;
}

export async function fetchDiscordGuilds(accessToken: string): Promise<{ id: string }[]> {
  const res = await fetch(apiBase() + "/users/@me/guilds", {
    headers: { authorization: "Bearer " + accessToken },
  });
  if (!res.ok) throw new DiscordError("guilds", "Discord-Serverliste konnte nicht geladen werden.");
  return await res.json() as { id: string }[];
}

export function isInGuild(guilds: { id: string }[], config: DiscordConfig): boolean {
  return guilds.some((guild) => guild.id === config.guildId);
}

function displayName(user: DiscordUser): string {
  return (user.global_name?.trim() || user.username || "Discord").slice(0, 40);
}

/** Legt beim ersten Discord-Login ein Mitglied an; der Owner wird nur per DISCORD_OWNER_ID gesetzt. */
export function findOrCreateDiscordMember(user: DiscordUser, config: DiscordConfig): Member {
  const linked = q.memberByDiscordId.get(user.id);
  if (linked) {
    if (config.ownerId && config.ownerId === user.id) ensureOwner(linked.id);
    return linked;
  }

  let username = "discord_" + user.id;
  let result: { lastInsertRowid: number | bigint } | null = null;
  try {
    result = db.query(
      "INSERT INTO members (username, password, display_name, discord_id) VALUES (?, '', ?, ?)",
    ).run(username, displayName(user), user.id);
  } catch {
    // Sehr unwahrscheinlich: Der generierte Benutzername ist schon vergeben.
    username = username + "_" + Math.random().toString(36).slice(2, 6);
    try {
      result = db.query(
        "INSERT INTO members (username, password, display_name, discord_id) VALUES (?, '', ?, ?)",
      ).run(username, displayName(user), user.id);
    } catch {
      const existing = q.memberByDiscordId.get(user.id);
      if (existing) return existing;
      throw new DiscordError("create", "Discord-Konto konnte nicht angelegt werden.");
    }
  }
  if (!result) throw new DiscordError("create", "Discord-Konto konnte nicht angelegt werden.");
  const id = Number(result.lastInsertRowid);
  if (config.ownerId && config.ownerId === user.id) ensureOwner(id);
  return q.memberById.get(id)!;
}

/** Verknüpft Discord mit einem bereits angemeldeten Konto. */
export function linkDiscord(memberId: number, user: DiscordUser, config: DiscordConfig): Member {
  const existing = q.memberByDiscordId.get(user.id);
  if (existing && existing.id !== memberId) {
    throw new DiscordError("already_linked", "Dieses Discord-Konto gehört bereits zu einem anderen Mitglied.");
  }
  db.query("UPDATE members SET discord_id = ? WHERE id = ?").run(user.id, memberId);
  if (config.ownerId && config.ownerId === user.id) ensureOwner(memberId);
  return q.memberById.get(memberId)!;
}
