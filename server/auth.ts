import { db } from "./db.ts";
import type { Member } from "./queries.ts";

const SESSION_COOKIE = "tp_session";

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function createSession(memberId: number): string {
  const token = crypto.randomUUID().replaceAll("-", "") + Math.random().toString(36).slice(2);
  db.query("DELETE FROM sessions WHERE created_at < datetime('now', '-30 days')").run();
  db.query("INSERT INTO sessions (token, member_id) VALUES (?, ?)").run(token, memberId);
  return token;
}

export function destroySession(token: string | undefined) {
  if (!token) return;
  db.query("DELETE FROM sessions WHERE token = ?").run(token);
}

/** Hinter HTTPS (erkennbar an der Discord-Redirect-URI) Cookies nur verschlüsselt senden. */
function secureSuffix(): string {
  const https = (process.env.DISCORD_REDIRECT_URI || "").trim().startsWith("https://") ||
    process.env.PANEL_SECURE_COOKIES === "1";
  return https ? "; Secure" : "";
}

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secureSuffix()}`;
}

export function clearCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureSuffix()}`;
}

export function oauthStateCookie(state: string): string {
  return `tp_oauth_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secureSuffix()}`;
}

export function clearOAuthStateCookie(): string {
  return `tp_oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureSuffix()}`;
}

export function currentMember(req: Request): Member | null {
  const token = parseCookies(req.headers.get("cookie"))[SESSION_COOKIE];
  if (!token) return null;
  const row = db.query<Member, [string]>(`
    SELECT m.id, m.username, m.display_name, m.joined_at, m.discord_id, m.language
    FROM sessions s JOIN members m ON m.id = s.member_id
    WHERE s.token = ? AND m.active = 1 AND s.created_at > datetime('now', '-30 days')`).get(token);
  return row ?? null;
}

export function sessionToken(req: Request): string | undefined {
  return parseCookies(req.headers.get("cookie"))[SESSION_COOKIE];
}

export async function hashPassword(password: string): Promise<string> {
  return await Bun.password.hash(password, { algorithm: "argon2id" });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await Bun.password.verify(password, hash);
  } catch {
    return false;
  }
}
