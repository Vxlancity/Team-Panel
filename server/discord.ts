import { db } from "./db.ts";
import { ensureOwner, hasLinkedOwner, q, type Member } from "./queries.ts";
import { getSetting } from "./settings.ts";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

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

/** Quelle eines Werts: Umgebungsvariable (Egg) oder im Panel gespeichert. */
export type ConfigSource = "env" | "panel" | null;

const DISCORD_KEYS = ["client_id", "client_secret", "redirect_uri", "guild_id", "owner_id"] as const;
type DiscordKey = typeof DISCORD_KEYS[number];

/* ---------------- Discord-Konfiguration im Panel ---------------- */

const DATA_DIR = process.env.DATA_DIR || "./data";
const GENERATED_KEY_FILE = "secret.key";

/**
 * Schlüssel für verschlüsselte Werte. Ohne TEAMPANEL_SECRET/PANEL_SECRET wird
 * einmalig eine Zufallszeichenkette erzeugt und neben der Datenbank abgelegt
 * (dataDir/secret.key). So lässt sich das Client-Secret ohne Egg-Eintrag
 * speichern; beim Wegfall dieses Schritts bleibt nur DISCORD_CLIENT_SECRET.
 */
function secretKey(): Buffer | null {
  const source = env("TEAMPANEL_SECRET") || env("PANEL_SECRET") || env("DISCORD_CLIENT_SECRET");
  const value = source || generatedSecret();
  return value ? createHmac("sha256", "team-panel/v1").update(value).digest() : null;
}

let generated: string | null | undefined;

function generatedSecret(): string | null {
  if (generated !== undefined) return generated;
  const file = join(DATA_DIR, GENERATED_KEY_FILE);
  try {
    const existing = readFileSync(file, "utf8").trim();
    if (existing) return (generated = existing);
  } catch {}
  const value = randomBytes(32).toString("base64url");
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, value + "\n", { mode: 0o600 });
    generated = value;
  } catch {
    generated = null;
  }
  return generated;
}

/**
 * Das Client-Secret wird verschlüsselt in der Datenbank abgelegt. Der Schlüssel
 * kommt aus TEAMPANEL_SECRET oder wird automatisch neben der Datenbank erzeugt.
 */
export function canStoreDiscordSecret(): boolean {
  return secretKey() !== null;
}

function encrypt(value: string): string {
  const key = secretKey();
  if (!key) throw new Error("Kein Schlüssel verfügbar");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
}

function decrypt(value: string): string | null {
  const key = secretKey();
  const parts = value.split(".");
  if (!key || parts.length !== 4 || parts[0] !== "v1") return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(parts[1], "base64url"));
    decipher.setAuthTag(Buffer.from(parts[2], "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(parts[3], "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

function readStored(key: DiscordKey): string {
  if (key === "client_secret") {
    const stored = getSetting("discord_client_secret");
    return stored ? decrypt(stored) ?? "" : "";
  }
  return (getSetting("discord_" + key) || "").trim();
}

function hasStored(key: DiscordKey): boolean {
  if (key === "client_secret") return Boolean(getSetting("discord_client_secret"));
  return Boolean(readStored(key));
}

/** Wert und Herkunft eines Discord-Felds: Egg-Variable hat Vorrang. */
export function discordSetting(key: DiscordKey): { value: string; source: ConfigSource } {
  const fromEnv = env("DISCORD_" + key.toUpperCase());
  if (fromEnv) return { value: fromEnv, source: "env" };
  const stored = readStored(key);
  return { value: stored, source: stored ? "panel" : null };
}

/**
 * Bot-Token: Egg-Variable hat Vorrang, sonst der im Panel gespeicherte Wert.
 * Gespeichert wird verschlüsselt wie das Client-Secret.
 */
export function botTokenSetting(): { value: string; source: ConfigSource } {
  const fromEnv = env("DISCORD_BOT_TOKEN");
  if (fromEnv) return { value: fromEnv, source: "env" };
  const stored = getSetting("discord_bot_token");
  const value = stored ? decrypt(stored) ?? "" : "";
  return { value, source: value ? "panel" : null };
}

/** Bot-Token im Panel speichern (verschlüsselt). Leer = nichts ändern. */
export function saveBotToken(token: string) {
  const value = token.trim();
  if (!value) return;
  if (!canStoreDiscordSecret()) throw new Error("Kein Schlüssel für verschlüsselte Werte");
  db.query(`
    INSERT INTO settings (key, value) VALUES ('discord_bot_token', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(encrypt(value));
}

/** Entfernt nur den im Panel gespeicherten Bot-Token; die Egg-Variable bleibt. */
export function clearBotToken() {
  db.query("DELETE FROM settings WHERE key = 'discord_bot_token'").run();
}

export function discordSecretSource(): ConfigSource {
  if (env("DISCORD_CLIENT_SECRET")) return "env";
  return hasStored("client_secret") ? "panel" : null;
}

export function discordLoginAllowed(): boolean {
  return env("DISCORD_DISABLED") !== "1";
}

export type DiscordPanelInput = {
  client_id?: string;
  client_secret?: string;
  redirect_uri?: string;
  guild_id?: string;
  owner_id?: string;
};

export function saveDiscordConfig(input: DiscordPanelInput) {
  const set = (key: string, value: string) => {
    db.query(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key, value);
  };
  for (const key of DISCORD_KEYS) {
    const value = (input[key === "client_secret" ? "client_secret" : key] ?? "").trim();
    if (!value) continue;
    set("discord_" + key, key === "client_secret" ? encrypt(value) : value);
  }
}

/** Entfernt nur die im Panel gespeicherten Werte; Egg-Variablen bleiben. */
export function clearDiscordConfig() {
  for (const key of DISCORD_KEYS) {
    db.query("DELETE FROM settings WHERE key = ?").run("discord_" + key);
  }
}

/** Fehler beim Token-Tausch deuten (z. B. nicht registrierte Redirect-URL). */
function describeTokenError(status: number, text: string): string {
  const invalidRedirect = /redirect_uri/i.test(text);
  if (invalidRedirect) {
    return "Discord lehnt die Redirect-URL ab. Sie muss im Developer Portal unter OAuth2 → Redirects exakt eingetragen sein.";
  }
  if (/invalid_client/i.test(text)) {
    return "Discord akzeptiert Client-ID und Secret nicht. Bitte beide Werte prüfen.";
  }
  if (/invalid_grant/i.test(text)) {
    return "Der Anmeldeversuch ist abgelaufen. Bitte noch einmal über Discord anmelden.";
  }
  return `Discord-Token konnte nicht geholt werden (HTTP ${status}).`;
}

/**
 * Discord ist nur aktiv, wenn Client-ID, Secret, Redirect-URI und Server-ID
 * gesetzt sind. Die Server-ID ist Pflicht, damit nicht jeder Discord-Account
 * Zutritt bekommt.
 */
export function discordConfig(): DiscordConfig {
  const clientId = discordSetting("client_id").value;
  const clientSecret = discordSetting("client_secret").value;
  const redirectUri = discordSetting("redirect_uri").value;
  const guildId = discordSetting("guild_id").value;
  const ownerId = discordSetting("owner_id").value;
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
  if (!res.ok) {
    throw new DiscordError("token", describeTokenError(res.status, await res.text().catch(() => "")));
  }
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
