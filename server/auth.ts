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
  db.query("INSERT INTO sessions (token, member_id) VALUES (?, ?)").run(token, memberId);
  return token;
}

export function destroySession(token: string | undefined) {
  if (!token) return;
  db.query("DELETE FROM sessions WHERE token = ?").run(token);
}

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`;
}

export function clearCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function currentMember(req: Request): Member | null {
  const token = parseCookies(req.headers.get("cookie"))[SESSION_COOKIE];
  if (!token) return null;
  const row = db.query<Member, [string]>(`
    SELECT m.id, m.username, m.display_name, m.joined_at
    FROM sessions s JOIN members m ON m.id = s.member_id
    WHERE s.token = ?`).get(token);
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
