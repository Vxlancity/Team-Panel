import { db } from "./db.ts";
import {
  currentMember, createSession, sessionCookie, clearCookie, sessionToken, destroySession,
  hashPassword, verifyPassword, oauthStateCookie, clearOAuthStateCookie, parseCookies,
} from "./auth.ts";
import { activeOwnerCount, isOwner, memberTeamIds, q, logEvent, logMemberEvent, ensureOwner, type Task } from "./queries.ts";
import { isIpv4, normalizePublicUrl, panelName, publicUrl, setSetting, setupNeeded, splitHost } from "./settings.ts";
import { createLabel, deleteLabel, listLabels, updateLabel } from "./labels.ts";
import {
  authorizeUrl, createOAuthState, discordConfig, DiscordError, exchangeCode, fetchDiscordGuilds,
  fetchDiscordUser, findOrCreateDiscordMember, isInGuild, linkDiscord, passwordLoginEnabled,
  takeOAuthState, canStoreDiscordSecret, clearDiscordConfig, discordLoginAllowed, discordSecretSource,
  discordSetting, saveDiscordConfig, botTokenSetting, saveBotToken, clearBotToken,
} from "./discord.ts";
import {
  addChecklistItem, addComment, addDependency, assign, canDeleteTask, canEditInfoTask, canEditTask,
  canSee, canWorkTask, checklistItems,
  countsFor, decorate, deleteChecklistItem, getTask, HttpError, isOpen, isSupport, isUnfinished,
  isValidDueDate,
  normalizeLabels, release, removeDependency, replaceLabels, setChecklistItem, setStatus, todayIso, validateTargets,
} from "./tasks.ts";
import { removeTarget, setTargets } from "./tasks.ts";
import { listNotifications, markRead, notificationSettings, setNotificationSettings, unreadCount } from "./notify.ts";
import { addFile, addLink, attachmentFile, deleteAttachment, listAttachments, uploadStats } from "./attachments.ts";
import { addMeetingItem, deleteMeeting, deleteMeetingItem, meetingItems, setMeetingDecision, setMeetingItemDone, taskFromMeetingItem } from "./meetings.ts";
import { backupDatabase, backupPath, listBackups } from "./backup.ts";
import { applyRoleSync, botReady, guildMemberRoles, removeRoleMapping, roleMappings, sendDiscordDMDetailed, setRoleMapping } from "./discord-bot.ts";
import { lastRoleSync, syncAllRoles } from "./role-sync.ts";
import { statSync } from "node:fs";
import { join } from "node:path";
import {
  applyUpdate, beginMaintenance, getUpdateState, isSupervised, maintenanceForToken, refreshUpdateState, setUpdateChannel,
} from "./update.ts";
import { fetchInstallStats, installStats } from "./instances.ts";
import { createQuestion, listQuestions, questionPostingState, QuestionError } from "./questions.ts";

type Json = Record<string, unknown>;

function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

async function body(req: Request): Promise<Json> {
  try {
    return (await req.json()) as Json;
  } catch {
    return {};
  }
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function num(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

function requireLogin(req: Request) {
  const member = currentMember(req);
  if (!member) throw new HttpError(401, "Nicht angemeldet.");
  return member;
}

function redirect(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ location });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
}

/** Tag aus dem Browser, damit Zähler und Listen denselben „heute“-Begriff nutzen. */
function requestToday(req: Request): string {
  const value = new URL(req.url).searchParams.get("today") || "";
  return isValidDueDate(value) ? value : todayIso();
}

/**
 * Öffentliche Adresse des Panels. Ist in den Einstellungen eine feste Adresse
 * hinterlegt, gilt sie; sonst zählt der Request (auch hinter einem Proxy).
 */
function requestOrigin(req: Request): string {
  const fixed = publicUrl();
  if (fixed) return fixed;
  const proto = (req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "")).split(",")[0].trim();
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || new URL(req.url).host).split(",")[0].trim();
  const safeProto = proto === "https" || proto === "http" ? proto : "https";
  return `${safeProto}://${host}`;
}

/**
 * Wohin soll eine Domain zeigen? Tunnel-Kennung aus der Umgebung, sonst der
 * Server-Name oder die IP aus dem Request – und der Port, auf dem das Panel hört.
 */
function domainTarget(req: Request): { port: number; target: string; source: string } {
const port = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
const tunnel = (process.env.CLOUDFLARE_TUNNEL_ID || "").trim();
if (tunnel) return { port, target: `${tunnel}.cfargotunnel.com`, source: "tunnel" };
const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || new URL(req.url).host)
  .split(",")[0].trim().replace(/:\d+$/, "");
return { port, target: host, source: isIpv4(host) ? "ip" : "host" };
}


/**
 * Stand des Bot-Tokens für den Admin-Bereich: gesetzt oder nicht, Herkunft und
 * ob der Bot wirklich antwortet. Der Token selbst wird nie ausgegeben.
 */
function botPanelState() {
  const setting = botTokenSetting();
  return {
    set: Boolean(setting.value),
    source: setting.source,
    ready: botReady(),
    can_store: canStoreDiscordSecret(),
  };
}

/** Öffentlicher Callback, den der Owner im Discord Developer Portal einträgt. */
function suggestedRedirect(req: Request): string {
  return `${requestOrigin(req)}/api/auth/discord/callback`;
}

/** Stand der Discord-Anmeldung – für Einstellungen, ohne Secret auszugeben. */
function discordPanelState(req: Request) {
  const config = discordConfig();
  const fields = {
    client_id: discordSetting("client_id"),
    redirect_uri: discordSetting("redirect_uri"),
    guild_id: discordSetting("guild_id"),
    owner_id: discordSetting("owner_id"),
  };
  return {
    enabled: config.enabled,
    disabled: !discordLoginAllowed(),
    missing: config.missing,
    secret_set: Boolean(config.clientSecret),
    secret_source: discordSecretSource(),
    can_store_secret: canStoreDiscordSecret(),
    data_dir: process.env.DATA_DIR || "./data",
    suggested_redirect_uri: suggestedRedirect(req),
    fields: {
      client_id: { value: fields.client_id.value, source: fields.client_id.source },
      redirect_uri: { value: fields.redirect_uri.value, source: fields.redirect_uri.source },
      guild_id: { value: fields.guild_id.value, source: fields.guild_id.source },
      owner_id: { value: fields.owner_id.value, source: fields.owner_id.source },
    },
  };
}

export async function handleApi(req: Request, path: string): Promise<Response> {
  const method = req.method;
  const parts = path.replace(/^\/api\/?/, "").split("/").filter(Boolean);

  // ---------- Auth ----------
  if (parts[0] === "auth" && parts[1] === "config" && method === "GET") {
    const config = discordConfig();
    return json({
      setup_needed: setupNeeded(),
      panel_name: panelName(),
      password_login: passwordLoginEnabled(config),
      discord: { enabled: config.enabled },
      installs: installStats(),
    });
  }

  // Wie viele Server das Panel nutzen – auch auf der Login-Seite sichtbar.
  if (parts[0] === "installs" && method === "GET") {
    await fetchInstallStats();
    return json(installStats());
  }

  if (parts[0] === "setup" && parts.length === 1 && method === "POST") {
    if (!setupNeeded()) return json({ error: "Das Panel ist bereits eingerichtet." }, 409);
    const b = await body(req);
    const panel = str(b.panel_name).trim();
    const display = str(b.display_name).trim();
    const username = str(b.username).trim().toLowerCase();
    const password = str(b.password);
    if (!panel) return json({ error: "Bitte einen Panel-Namen angeben." }, 400);
    if (panel.length > 60) return json({ error: "Der Panel-Name darf höchstens 60 Zeichen haben." }, 400);
    if (!display) return json({ error: "Bitte einen Anzeigenamen angeben." }, 400);
    if (display.length > 40) return json({ error: "Der Anzeigename darf höchstens 40 Zeichen haben." }, 400);
    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      return json({ error: "Ungültiger Benutzername (3–32 Zeichen: a–z, 0–9, _ . -)." }, 400);
    }
    if (password.length < 8 || password.length > 200) {
      return json({ error: "Das Passwort braucht 8–200 Zeichen." }, 400);
    }
    if (password !== str(b.password_confirm)) {
      return json({ error: "Die Passwörter stimmen nicht überein." }, 400);
    }
    const hash = await hashPassword(password);
    let id: number;
    try {
      id = db.transaction(() => {
        if (!setupNeeded()) throw new HttpError(409, "Das Panel ist bereits eingerichtet.");
        const res = db.query("INSERT INTO members (username, password, display_name) VALUES (?, ?, ?)")
          .run(username, hash, display);
        const memberId = Number(res.lastInsertRowid);
        ensureOwner(memberId);
        setSetting("panel_name", panel);
        return memberId;
      })();
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      return json({ error: "Benutzername ist bereits vergeben." }, 409);
    }
    const token = createSession(id);
    return json(
      { id, username, display_name: display, panel_name: panel },
      201,
      { "set-cookie": sessionCookie(token) },
    );
  }

  if (parts[0] === "auth" && parts[1] === "discord" && parts.length === 2 && method === "GET") {
    const config = discordConfig();
    if (!config.enabled) return json({ error: "Discord-Login ist nicht konfiguriert." }, 400);
    if (setupNeeded()) return redirect("/?auth=setup-required");
    const link = new URL(req.url).searchParams.get("link") === "1";
    let memberId: number | null = null;
    if (link) {
      const me = currentMember(req);
      if (!me) return redirect("/?auth=login-required");
      memberId = me.id;
    }
    const state = createOAuthState(link ? "link" : "login", memberId);
    return redirect(authorizeUrl(config, state), [oauthStateCookie(state)]);
  }

  if (parts[0] === "auth" && parts[1] === "discord" && parts[2] === "callback" && method === "GET") {
    const config = discordConfig();
    if (!config.enabled) return redirect("/?auth=discord-disabled");
    const url = new URL(req.url);
    const clear = clearOAuthStateCookie();
    if (url.searchParams.get("error")) return redirect("/?auth=denied", [clear]);
    const state = url.searchParams.get("state") || "";
    const cookieState = parseCookies(req.headers.get("cookie")).tp_oauth_state || "";
    if (!state || state !== cookieState) return redirect("/?auth=state", [clear]);
    const pending = takeOAuthState(state);
    if (!pending) return redirect("/?auth=state", [clear]);
    const code = url.searchParams.get("code") || "";
    if (!code) return redirect("/?auth=error", [clear]);
    try {
      const accessToken = await exchangeCode(config, code);
      const user = await fetchDiscordUser(accessToken);
      const guilds = await fetchDiscordGuilds(accessToken);
      if (!isInGuild(guilds, config)) return redirect("/?auth=not_in_guild", [clear]);
      let member;
      if (pending.mode === "link") {
        const me = currentMember(req);
        if (!me || me.id !== pending.member_id) return redirect("/?auth=link_session", [clear]);
        member = linkDiscord(me.id, user, config);
      } else {
        member = findOrCreateDiscordMember(user, config);
      }
      // Entfernte Konten bekommen auch über Discord keine neue Sitzung.
      if (member.active === 0) {
        const target = pending.mode === "link" ? "/?view=settings&auth=" : "/?auth=";
        return redirect(target + "removed", [clear]);
      }
      // Rollen-Sync beim Login: nur gemappte Gruppen werden angefasst.
      if (botReady()) {
        const roles = await guildMemberRoles(config.guildId, user.id);
        if (roles) applyRoleSync(member.id, roles);
      }
      const token = createSession(member.id);
      const target = pending.mode === "link" ? "/?view=settings&auth=discord_linked" : "/";
      return redirect(target, [clear, sessionCookie(token)]);
    } catch (err) {
      if (!(err instanceof DiscordError)) console.error(err);
      const reason = err instanceof DiscordError ? err.code : "error";
      const target = pending.mode === "link" ? "/?view=settings&auth=" : "/?auth=";
      return redirect(target + encodeURIComponent(reason), [clear]);
    }
  }

  if (parts[0] === "login" && method === "POST") {
    const config = discordConfig();
    if (!passwordLoginEnabled(config)) {
      return json({ error: "Der lokale Login ist deaktiviert. Bitte über Discord anmelden." }, 403);
    }
    const b = await body(req);
    const username = str(b.username).trim().toLowerCase();
    const password = str(b.password);
    const member = q.memberByUsername.get(username);
    if (!member || !(await verifyPassword(password, member.password ?? ""))) {
      return json({ error: "Benutzername oder Passwort falsch." }, 401);
    }
    if (member.active === 0) {
      return json({ error: "Dieses Konto wurde entfernt. Bitte wende dich an einen Owner." }, 403);
    }
    const token = createSession(member.id);
    return json(
      { id: member.id, display_name: member.display_name, username: member.username },
      200,
      { "set-cookie": sessionCookie(token) },
    );
  }

  if (parts[0] === "logout" && method === "POST") {
    destroySession(sessionToken(req));
    return json({ ok: true }, 200, { "set-cookie": clearCookie() });
  }

  if (parts[0] === "me" && method === "GET") {
    const member = currentMember(req);
    if (!member) return json({ member: null });
    return json({
      member,
      is_owner: isOwner(member.id),
      teams: q.memberTeams.all(member.id),
      discord_linked: Boolean(member.discord_id),
    });
  }

  // ---------- Einladung und Passwort-Reset (ohne Login) ----------
  // Der Link enthält nur ein zufälliges Token; das Konto entsteht erst beim
  // Setzen des Passworts. Ein benutzter oder abgelaufener Link verrät nichts.
  if (parts[0] === "invites" && parts[1] && parts.length === 2 && method === "GET") {
    const row = db.query<{
      kind: string; username: string; display_name: string; role: string; expires_at: string;
      used_at: string | null; expired: number; member_name: string | null; member_active: number | null;
      member_username: string | null;
    }, [string]>(`
      SELECT i.kind, i.username, i.display_name, i.role, i.expires_at, i.used_at,
        (i.expires_at < datetime('now')) AS expired,
        m.display_name AS member_name, m.username AS member_username, m.active AS member_active
      FROM invites i LEFT JOIN members m ON m.id = i.member_id
      WHERE i.token = ?`).get(parts[1]);
    if (!row) return json({ error: "Dieser Link ist ungültig." }, 404);
    if (row.used_at) return json({ error: "Dieser Link wurde bereits benutzt." }, 410);
    if (row.expired) return json({ error: "Dieser Link ist abgelaufen." }, 410);
    if (row.kind === "reset" && (!row.member_name || row.member_active === 0)) {
      return json({ error: "Dieses Konto ist nicht verfügbar." }, 410);
    }
    return json({
      kind: row.kind,
      username: row.kind === "reset" ? (row.member_username ?? "") : row.username,
      display_name: row.kind === "reset" ? row.member_name : row.display_name,
      role: row.role,
      panel_name: panelName(),
      expires_at: row.expires_at,
    });
  }

  if (parts[0] === "invites" && parts[1] && parts.length === 2 && method === "POST") {
    const token = parts[1];
    const row = db.query<{
      kind: string; username: string; display_name: string; role: string; member_id: number | null; team_id: number | null;
      expired: number; used_at: string | null;
    }, [string]>(`
      SELECT kind, username, display_name, role, member_id, team_id, used_at,
        (expires_at < datetime('now')) AS expired
      FROM invites WHERE token = ?`).get(token);
    if (!row) return json({ error: "Dieser Link ist ungültig." }, 404);
    if (row.used_at) return json({ error: "Dieser Link wurde bereits benutzt." }, 410);
    if (row.expired) return json({ error: "Dieser Link ist abgelaufen." }, 410);
    const b = await body(req);
    const password = str(b.password);
    if (password.length < 8 || password.length > 200) {
      return json({ error: "Das Passwort braucht 8–200 Zeichen." }, 400);
    }
    let memberId: number;
    if (row.kind === "invite") {
      if (!/^[a-z0-9_.-]{3,32}$/.test(row.username)) return json({ error: "Der Link enthält keinen gültigen Benutzernamen." }, 400);
      const display = str(b.display_name, row.display_name).trim() || row.display_name;
      if (!display || display.length > 40) return json({ error: "Der Anzeigename braucht 1–40 Zeichen." }, 400);
      const hash = await hashPassword(password);
      try {
        memberId = db.transaction(() => {
          const fresh = db.query<{ used_at: string | null }, [string]>("SELECT used_at FROM invites WHERE token = ?").get(token);
          if (fresh?.used_at) throw new HttpError(410, "Dieser Link wurde bereits benutzt.");
          if (q.memberByUsername.get(row.username)) throw new HttpError(409, "Benutzername ist vergeben.");
          const res = db.query("INSERT INTO members (username, password, display_name, role) VALUES (?, ?, ?, ?)")
            .run(row.username, hash, display, row.role === "owner" ? "owner" : "member");
          const id = Number(res.lastInsertRowid);
          if (row.team_id) {
            db.query("INSERT OR IGNORE INTO team_members (team_id, member_id, is_lead) VALUES (?, ?, 0)")
              .run(row.team_id, id);
          }
          db.query("UPDATE invites SET used_at = datetime('now') WHERE token = ?").run(token);
          return id;
        })();
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message }, err.status);
        throw err;
      }
      logMemberEvent(memberId, memberId, "joined", { username: row.username });
    } else {
      const member = row.member_id ? q.memberById.get(row.member_id) : null;
      if (!member || member.active === 0) return json({ error: "Dieses Konto ist nicht verfügbar." }, 410);
      const hash = await hashPassword(password);
      db.transaction(() => {
        const fresh = db.query<{ used_at: string | null }, [string]>("SELECT used_at FROM invites WHERE token = ?").get(token);
        if (fresh?.used_at) throw new HttpError(410, "Dieser Link wurde bereits benutzt.");
        db.query("UPDATE members SET password = ? WHERE id = ?").run(hash, member.id);
        db.query("DELETE FROM sessions WHERE member_id = ?").run(member.id);
        db.query("UPDATE invites SET used_at = datetime('now') WHERE token = ?").run(token);
      })();
      memberId = member.id;
      logMemberEvent(member.id, member.id, "password_reset", {});
    }
    const session = createSession(memberId);
    return json({ ok: true }, 200, { "set-cookie": sessionCookie(session) });
  }

  // Wartungsseite: läuft ohne Login (der Prozess startet gerade neu), aber nur mit dem Token aus der Update-Antwort.
  // Nach dem Neustart hat der laufende Prozess oft noch keinen Lauf im Speicher – dann
  // kommt 200 mit leerem Status, damit die Seite einen Start-Knopf anbietet statt zu hängen.
  if (parts[0] === "update" && parts[1] === "status" && method === "GET") {
    const token = new URL(req.url).searchParams.get("t") || "";
    const status = maintenanceForToken(token);
    if (!status) return json({ error: "Für diesen Link läuft gerade kein Update." }, 200, { "cache-control": "no-store" });
    return json(status, 200, { "cache-control": "no-store" });
  }

  const me = requireLogin(req);

  // ---------- Globale Suche ----------
  // Eine Abfrage über Aufgaben, Kommentare, Besprechungen und Personen. Die
  // Rechteprüfung passiert serverseitig über canSee – nie im Browser.
  if (parts[0] === "search" && parts.length === 1 && method === "GET") {
    const raw = (new URL(req.url).searchParams.get("q") ?? "").trim();
    if (raw.length < 2) return json({ tasks: [], comments: [], meetings: [], members: [] });
    const like = "%" + raw.toLowerCase() + "%";
    const taskRows = db.query<Task, [string, string, string]>(`
      SELECT * FROM tasks
      WHERE lower(title) LIKE ? OR lower(description) LIKE ? OR lower(ticket) LIKE ?
      ORDER BY updated_at DESC LIMIT 40`).all(like, like, like)
      .filter((task) => canSee(task, me.id))
      .slice(0, 6)
      .map((task) => ({ id: task.id, title: task.title, status: task.status, due_at: task.due_at }));
    const commentRows = db.query<{
      id: number; task_id: number; body: string; title: string; author: string; created_at: string;
    }, [string]>(`
      SELECT c.id, c.task_id, substr(c.body, 1, 160) AS body, t.title, m.display_name AS author, c.created_at
      FROM task_comments c JOIN tasks t ON t.id = c.task_id JOIN members m ON m.id = c.author_id
      WHERE lower(c.body) LIKE ? ORDER BY c.id DESC LIMIT 40`).all(like)
      .filter((row) => {
        const task = getTask(row.task_id);
        return Boolean(task && canSee(task, me.id));
      })
      .slice(0, 5);
    const meetingRows = db.query<{ id: number; title: string; starts_at: string }, [string, string]>(`
      SELECT id, title, starts_at FROM meetings
      WHERE lower(title) LIKE ? OR lower(notes) LIKE ? ORDER BY starts_at DESC LIMIT 5`).all(like, like);
    const memberRows = db.query<{ id: number; display_name: string; username: string }, [string, string]>(`
      SELECT id, display_name, username FROM members
      WHERE active = 1 AND (lower(display_name) LIKE ? OR lower(username) LIKE ?)
      ORDER BY display_name LIMIT 5`).all(like, like);
    return json({ tasks: taskRows, comments: commentRows, meetings: meetingRows, members: memberRows });
  }

  // ---------- Sprache der Oberfläche ----------
  if (parts[0] === "me" && parts[1] === "language" && method === "POST") {
    const b = await body(req);
    const language = str(b.language).toLowerCase();
    // Die Anzeige kennt ihre Sprachen selbst (public/i18n.js); hier wird nur ein
    // sauberer Sprachcode gespeichert, damit weitere Sprachen ohne Serveränderung gehen.
    if (!/^[a-z]{2,3}(?:-[a-z]{2,4})?$/.test(language)) {
      return json({ error: "Diese Sprache wird nicht unterstützt." }, 400);
    }
    db.query("UPDATE members SET language = ? WHERE id = ?").run(language, me.id);
    return json({ language });
  }

  // ---------- Discord-Verknüpfung lösen ----------
  if (parts[0] === "auth" && parts[1] === "discord" && parts[2] === "unlink" && method === "POST") {
    const config = discordConfig();
    if (!config.enabled) return json({ error: "Discord ist nicht konfiguriert." }, 400);
    const row = db.query<{ password: string }, [number]>(
      "SELECT password FROM members WHERE id = ?",
    ).get(me.id);
    if (!row || !row.password) {
      return json({ error: "Dieses Konto hat keinen lokalen Login. Die Verknüpfung kann nicht gelöst werden." }, 400);
    }
    const otherLinkedOwners = db.query<{ n: number }, [number]>(`
      SELECT COUNT(*) AS n FROM members
      WHERE role = 'owner' AND active = 1 AND discord_id IS NOT NULL AND id != ?
    `).get(me.id)?.n ?? 0;
    if (!config.allowPassword && otherLinkedOwners > 0) {
      return json({
        error: "Der lokale Login ist deaktiviert, weil ein anderer Owner mit Discord verknüpft ist. Setze AUTH_ALLOW_PASSWORD=1, um die Verknüpfung zu lösen.",
      }, 400);
    }
    db.query("UPDATE members SET discord_id = NULL WHERE id = ?").run(me.id);
    return json({ ok: true, password_login: passwordLoginEnabled(config) });
  }

  // ---------- Einstellungen ----------
  if (parts[0] === "settings" && parts.length === 1 && method === "GET") {
    const config = discordConfig();
    return json({
      panel_name: panelName(),
      public_url: publicUrl(),
      request_host: requestOrigin(req),
      is_owner: isOwner(me.id),
      auth: {
        password_login: passwordLoginEnabled(config),
        allow_password: config.allowPassword,
        discord_enabled: config.enabled,
        discord_missing: config.missing,
        discord_linked: Boolean(me.discord_id),
        discord_redirect_uri: config.redirectUri,
      },
    });
  }

  // ---------- Discord im Panel einrichten ----------
  if (parts[0] === "settings" && parts[1] === "discord" && parts.length === 2 && method === "GET") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen die Discord-Anmeldung einrichten." }, 403);
    return json(discordPanelState(req));
  }

  if (parts[0] === "settings" && parts[1] === "discord" && parts.length === 2 && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen die Discord-Anmeldung einrichten." }, 403);
    const b = await body(req);
    const input: Record<string, string> = {};
    for (const key of ["client_id", "client_secret", "redirect_uri", "guild_id", "owner_id"] as const) {
      const value = str(b[key]).trim();
      if (value) input[key] = value;
    }
    if (input.client_id && !/^\d{17,20}$/.test(input.client_id)) {
      return json({ error: "Die Client-ID ist eine 17–20-stellige Zahl aus dem Developer Portal." }, 400);
    }
    if (input.guild_id && !/^\d{17,20}$/.test(input.guild_id)) {
      return json({ error: "Die Server-ID ist eine 17–20-stellige Zahl (Discord → Servereinstellungen → Widget)." }, 400);
    }
    if (input.owner_id && !/^\d{17,20}$/.test(input.owner_id)) {
      return json({ error: "Die Owner-ID ist eine 17–20-stellige Discord-User-ID." }, 400);
    }
    if (input.redirect_uri) {
      let url: URL;
      try {
        url = new URL(input.redirect_uri);
      } catch {
        return json({ error: "Die Redirect-URL ist keine gültige URL." }, 400);
      }
      if (!/^https?:$/.test(url.protocol)) return json({ error: "Die Redirect-URL muss mit http:// oder https:// beginnen." }, 400);
      if (url.search || url.hash) return json({ error: "Die Redirect-URL darf keine Query oder Raute enthalten." }, 400);
    }
    if (input.client_secret && !canStoreDiscordSecret()) {
      return json({
        error: "Der Server konnte den Schlüssel nicht in DATA_DIR ablegen. Bitte Schreibrechte prüfen oder TEAMPANEL_SECRET setzen.",
      }, 400);
    }
    saveDiscordConfig(input);
    return json(discordPanelState(req));
  }

  // ---------- Discord-Bot-Token im Admin-Bereich ----------
  if (parts[0] === "settings" && parts[1] === "discord" && parts[2] === "bot" && parts.length === 3 && method === "GET") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen den Bot einrichten." }, 403);
    return json(botPanelState());
  }

  if (parts[0] === "settings" && parts[1] === "discord" && parts[2] === "bot" && parts.length === 3 && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen den Bot einrichten." }, 403);
    const b = await body(req);
    const token = str(b.token).trim();
    if (!token) return json({ error: "Bitte den Bot-Token eintragen." }, 400);
    // Discord-Bot-Token haben drei Teile, getrennt durch Punkte.
    if (!/^[\w-]{20,}\.[\w-]{5,}\.[\w-]{20,}$/.test(token)) {
      return json({ error: "Das sieht nicht wie ein Bot-Token aus. Er steht im Developer Portal unter Bot → Reset Token." }, 400);
    }
    if (!canStoreDiscordSecret()) {
      return json({
        error: "Der Server konnte den Schlüssel nicht in DATA_DIR ablegen. Bitte Schreibrechte prüfen oder TEAMPANEL_SECRET setzen.",
      }, 400);
    }
    saveBotToken(token);
    return json(botPanelState());
  }

  // Test-DM an das eigene Konto: zeigt, ob der Bot wirklich schreiben kann.
  if (parts[0] === "settings" && parts[1] === "discord" && parts[2] === "bot" && parts[3] === "test" && parts.length === 4 && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen den Bot einrichten." }, 403);
    const row = q.memberById.get(me.id);
    if (!row?.discord_id) {
      return json({ error: "Dein Konto hat noch kein Discord. Verknüpfe es zuerst unter Einstellungen → Discord." }, 400);
    }
    const panelBase = publicUrl().replace(/\/+$/, "");
    const version = getUpdateState().current;
    const result = await sendDiscordDMDetailed(row.discord_id, {
      title: "Test vom TeamPanel",
      body: "Wenn du diese Nachricht liest, klappen Discord-DMs. So sehen auch die Hinweise zu Aufgaben aus.",
      kind: "info",
      fields: [
        { name: "Panel", value: panelName(), inline: true },
        { name: "Version", value: "v" + version, inline: true },
        { name: "Empfänger", value: row.display_name || row.username, inline: true },
        { name: "Hinweise", value: "Jede DM zeigt Von, Status, Fälligkeit, Priorität, Ziel und den Link zur Aufgabe.", inline: false },
      ],
      footer: `TeamPanel · ${panelName()}`,
      ...(panelBase ? { url: panelBase + "/" } : {}),
    });
    if (!result.ok) {
      const code = result.status ? ` (${result.status})` : "";
      return json({ error: `Discord hat die DM abgelehnt${code}: ${result.error}` }, 400);
    }
    return json({ ok: true });
  }

  if (parts[0] === "settings" && parts[1] === "discord" && parts[2] === "bot" && parts[3] === "reset" && parts.length === 4 && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen den Bot einrichten." }, 403);
    clearBotToken();
    return json(botPanelState());
  }

  // "reset" muss vor dem Speichern stehen: sonst fängt POST /settings/discord den Pfad ab.
  if (parts[0] === "settings" && parts[1] === "discord" && parts[2] === "reset" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen die Discord-Anmeldung ändern." }, 403);
    clearDiscordConfig();
    return json(discordPanelState(req));
  }

  if (parts[0] === "settings" && parts.length === 1 && method === "POST") {
    if (String(req.headers.get("content-type") || "").includes("application/json") === false) {
      // Formular ohne JSON (z. B. alter Client) – freundliche statt irreleitender Antwort.
      return json({ error: "Bitte die Einstellungen über das Panel speichern." }, 415);
    }
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen Einstellungen ändern." }, 403);
    const b = await body(req);
    // Jedes Feld ist einzeln änderbar: der Panel-Name, die öffentliche Adresse
    // oder beides. Fehlt ein Feld, bleibt der alte Wert stehen.
    if (!("panel_name" in b) && !("public_url" in b)) {
      return json({ error: "Keine Änderung übergeben." }, 400);
    }
    let name = panelName();
    let publicAddress = publicUrl();
    if ("panel_name" in b) {
      name = str(b.panel_name).trim();
      if (!name || name.length > 60) {
        return json({ error: "Der Panel-Name braucht 1–60 Zeichen." }, 400);
      }
    }
    if ("public_url" in b) {
      try {
        publicAddress = normalizePublicUrl(b.public_url);
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message }, err.status);
        throw err;
      }
    }
    if ("panel_name" in b) setSetting("panel_name", name);
    if ("public_url" in b) setSetting("public_url", publicAddress);
    return json({ panel_name: name, public_url: publicAddress });
  }

  // ---------- Domain verbinden: CNAME-Anleitung für Cloudflare ----------
  // Das Panel erklärt, welchen DNS-Eintrag seine Adresse braucht. Es ändert
  // nichts bei Cloudflare – nur der Name, den man dort einträgt.
  if (parts[0] === "settings" && parts[1] === "domain" && parts.length === 2 && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen die Adresse prüfen." }, 403);
    if (!(req.headers.get("content-type") || "").includes("application/json")) {
      return json({ error: "Bitte über das Panel senden." }, 415);
    }
    const b = await body(req);
    let address: string;
    try {
      address = normalizePublicUrl(b.public_url);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      throw err;
    }
    if (!address) return json({ error: "Bitte zuerst eine Adresse eintragen, z. B. team.example.de." }, 400);
    const host = new URL(address).hostname;
    const { base, sub } = splitHost(host);
    const { port, target, source } = domainTarget(req);
    const viaTunnel = source === "tunnel";
    return json({
      host,
      zone: base,
      // Der Name, der in Cloudflare als „Name“ steht (team). Bei der Zone selbst: @
      record_name: sub || "@",
      target,
      port,
      source,
      // CNAME-Ziel: Tunnel-Adresse oder der Server-Name. Bei einer IP gibt es keinen CNAME.
      cname_target: viaTunnel ? target : (isIpv4(target) ? null : target),
      steps: [
        `Cloudflare → DNS → Add record: Typ ${viaTunnel || !isIpv4(target) ? "CNAME" : "A"}, Name „${sub || "@"}“, ${viaTunnel || !isIpv4(target) ? `Ziel „${target}“` : `Inhalt „${target}“`}, Proxy an (orange Wolke).`,
        viaTunnel
          ? `Im Tunnel unter Public Hostname „${host}“ auf http://127.0.0.1:${port} zeigen.`
          : `Ohne Tunnel kommt die Adresse an Port 443 deiner IP an. Läuft das Panel nicht auf 443, lege in Cloudflare → Rules → Origin Rules eine Regel an: Hostname „${host}“, Zielport ${port}.`,
        `SSL/TLS → Full (strict) und Always Use HTTPS einschalten – dann ist die Seite immer https.`,
        `Öffentliche Adresse speichern. Einladungs- und Passwort-Links nutzen dann https://${host}.`,
      ],
    });
  }

  // ---------- Übersicht ----------
  if (parts[0] === "bootstrap" && method === "GET") {
    const owner = isOwner(me.id);
    const today = requestToday(req);
    const all = db.query<Task, []>("SELECT * FROM tasks").all();
    const visible = all.filter((t) => canSee(t, me.id));
    const update = getUpdateState();
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");
    // Team-Level: alle offenen und erledigten Aufgaben im Panel, ohne private
    // und abgelehnte. So sieht jedes Mitglied dasselbe Level, auch wenn es
    // nicht alle Aufgaben sehen darf.
    const levelTasks = all.filter((t) => t.personal !== 1 && t.status !== "rejected");
    const stats = {
      done_7d: visible.filter((t) => t.status === "done" && t.updated_at >= weekAgo).length,
      oldest_waiting_at: visible
        .filter((t) => t.status === "waiting")
        .map((t) => t.created_at)
        .sort()[0] ?? null,
      open_total: visible.filter(isUnfinished).length,
      done_total: levelTasks.filter((t) => t.status === "done").length,
      task_total: levelTasks.length,
    };
    return json({
      member: me,
      is_owner: owner,
      is_support: isSupport(me.id),
      version: update.current,
      panel_name: panelName(),
      labels: listLabels(),
      notifications: { unread: unreadCount(me.id), settings: notificationSettings(me.id), bot_ready: botReady() },
      stats,
      admin: owner
        ? {
            update_available: update.update_available,
            update_current: update.current,
            update_target: update.target_version,
            discord_enabled: discordConfig().enabled,
            discord_missing: discordConfig().missing,
            bot_ready: botReady(),
            backups: listBackups().slice(0, 10),
            uploads: uploadStats(),
          }
        : null,
      update: {
        available: update.update_available,
        current: update.current,
        target_version: update.target_version,
        target_kind: update.target_kind,
        target_ref: update.target_ref,
        latest: update.latest?.version ?? null,
        checked_at: update.checked_at,
        repo: update.repo,
        status: update.status,
        error: update.error,
      },
      teams: q.memberTeams.all(me.id),
      members: q.allMembers.all(),
      all_teams: q.allTeams.all(),
      counts: countsFor(visible, me.id, today),
    });
  }

  // ---------- Fragen & Ideen (Fragen-Tab) ----------
  if (parts[0] === "questions" && parts.length === 1 && method === "GET") {
    return json({
      questions: listQuestions(),
      posting: await questionPostingState(),
    });
  }

  if (parts[0] === "questions" && parts.length === 1 && method === "POST") {
    const b = await body(req);
    const title = str(b.title).trim();
    const description = str(b.body).trim();
    if (title.length < 3 || title.length > 120) {
      return json({ error: "Der Titel braucht 3–120 Zeichen." }, 400);
    }
    if (description.length < 5 || description.length > 4000) {
      return json({ error: "Die Beschreibung braucht 5–4000 Zeichen." }, 400);
    }
    try {
      const question = await createQuestion({
        title,
        body: description,
        member: me,
        panelUrl: requestOrigin(req),
      });
      return json({ question }, 201);
    } catch (err) {
      if (err instanceof QuestionError) return json({ error: err.message, code: err.code }, err.status);
      throw err;
    }
  }

  // ---------- Update (GitHub) ----------
  if (parts[0] === "update" && parts.length === 1 && method === "GET") {
    const state = getUpdateState();
    return json({ ...state, can_apply: isOwner(me.id), supervised: isSupervised() });
  }

  // Die Oberfläche zeigt die Wartungsseite, bevor der Neuaufbau beginnt.
  if (parts[0] === "update" && parts[1] === "maintenance" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen das Panel aktualisieren." }, 403);
    const { url } = beginMaintenance();
    return json({ url }, 200, { "cache-control": "no-store" });
  }

  if (parts[0] === "update" && parts[1] === "check" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen nach Updates suchen." }, 403);
    await refreshUpdateState(true);
    return json({ ...getUpdateState(), can_apply: true });
  }

  if (parts[0] === "update" && parts[1] === "apply" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen das Panel aktualisieren." }, 403);
    const result = await applyUpdate();
    return json(result, result.ok ? 200 : 400);
  }

  if (parts[0] === "update" && parts[1] === "channel" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen den Update-Kanal ändern." }, 403);
    const b = await body(req);
    const channel = str(b.channel);
    if (channel !== "stable" && channel !== "beta") {
      return json({ error: "Unbekannter Update-Kanal." }, 400);
    }
    setUpdateChannel(channel);
    await refreshUpdateState(true);
    return json({ ...getUpdateState(), can_apply: true });
  }

  if (parts[0] === "update" && parts[1] === "install" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen eine Version installieren." }, 403);
    const b = await body(req);
    const tag = str(b.tag).trim();
    if (!tag) return json({ error: "Kein Versions-Tag angegeben." }, 400);
    const result = await applyUpdate(tag);
    return json(result, result.ok ? 200 : 400);
  }

  // ---------- Labels (Katalog fürs ganze Team) ----------
  if (parts[0] === "labels" && parts.length === 1 && method === "GET") {
    return json({ labels: listLabels() });
  }

  if (parts[0] === "labels" && parts.length === 1 && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen Labels anlegen." }, 403);
    const b = await body(req);
    try {
      return json({ label: createLabel(b.name, b.color), labels: listLabels() }, 201);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      throw err;
    }
  }

  if (parts[0] === "labels" && parts[1] && parts.length === 2) {
    const name = decodeURIComponent(parts[1]).trim().toLowerCase();
    if (method === "PATCH") {
      if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen Labels ändern." }, 403);
      const b = await body(req);
      try {
        return json({ label: updateLabel(name, b), labels: listLabels() });
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message }, err.status);
        throw err;
      }
    }
    if (method === "DELETE") {
      if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen Labels löschen." }, 403);
      try {
        const result = deleteLabel(name);
        return json({ ...result, labels: listLabels() });
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message }, err.status);
        throw err;
      }
    }
  }

  // ---------- Aufgaben ----------
  if (parts[0] === "tasks" && parts.length === 1 && method === "GET") {
    const url = new URL(req.url);
    const view = url.searchParams.get("view") ?? "all";
    const today = requestToday(req);
    const myTeams = memberTeamIds(me.id);
    const all = db.query<Task, []>("SELECT * FROM tasks ORDER BY updated_at DESC").all();
    const visible = all.filter((t) => canSee(t, me.id));
    const counts = countsFor(visible, me.id, today);
    let list = visible;
    if (view === "assigned") {
      list = list
        .filter((t) => t.assignee_id === me.id || (t.team_id !== null && myTeams.includes(t.team_id)))
        .filter(isOpen);
    } else if (view === "mine_open") {
      // Meine Aufgaben: alles, was mir über ein Ziel gehört – offen, überfällig oder heute.
      list = list
        .filter((t) => t.assignee_id === me.id || (t.team_id !== null && myTeams.includes(t.team_id)) ||
          (t.personal === 1 && t.creator_id === me.id) ||
          db.query<{ n: number }, [number, number, number]>(
            `SELECT COUNT(*) AS n FROM task_targets tt WHERE tt.task_id = ? AND (tt.member_id = ? OR
              (tt.team_id IS NOT NULL AND tt.team_id IN (SELECT team_id FROM team_members WHERE member_id = ?)))`,
          ).get(t.id, me.id, me.id)!.n > 0)
        .filter(isUnfinished);
    } else if (view === "done_by_me") {
      list = list.filter((t) => t.status === "done" && t.assignee_id === me.id);
    } else if (view === "waiting") {
      list = list.filter((t) => t.status === "waiting");
    } else if (view === "mine") {
      list = list.filter((t) => t.creator_id === me.id);
    } else if (view === "done") {
      list = list.filter((t) => t.status === "done" || t.status === "rejected");
    } else if (view === "overdue") {
      list = list
        .filter((t) => Boolean(t.due_at && t.due_at < today && isUnfinished(t)))
        .sort((a, b) => String(a.due_at).localeCompare(String(b.due_at)) || a.id - b.id);
    }
    const label = (url.searchParams.get("label") ?? "").trim().toLowerCase();
    if (label) {
      list = list.filter((t) =>
        db.query<{ n: number }, [number, string]>(
          "SELECT COUNT(*) AS n FROM task_labels WHERE task_id = ? AND label = ?",
        ).get(t.id, label)!.n > 0);
    }
    const search = (url.searchParams.get("q") ?? "").toLowerCase();
    if (search) {
      list = list.filter(
        (t) => t.title.toLowerCase().includes(search) || t.description.toLowerCase().includes(search) ||
          t.reporter.toLowerCase().includes(search) || t.category.toLowerCase().includes(search) ||
          db.query<{ n: number }, [number, string]>(`
            SELECT COUNT(*) AS n FROM task_labels WHERE task_id = ? AND label LIKE '%' || ? || '%'`
          ).get(t.id, search)!.n > 0,
      );
    }
    return json({ tasks: list.map((task) => decorate(task, me.id)), counts });
  }

  if (parts[0] === "tasks" && parts.length === 1 && method === "POST") {
    const b = await body(req);
    const title = str(b.title).trim();
    if (!title) return json({ error: "Titel fehlt." }, 400);
    const priority = ["niedrig", "normal", "hoch", "dringend"].includes(str(b.priority))
      ? str(b.priority) : "normal";
    const due = str(b.due_at).trim();
    if (due && !isValidDueDate(due)) return json({ error: "Ungültiges Fälligkeitsdatum." }, 400);
    let labels: string[] = [];
    try {
      labels = normalizeLabels(b.labels);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      throw err;
    }

    let status = "private";
    let assigneeId: number | null = null;
    let teamId: number | null = null;
    const toOwner = b.to_owner === true;
    const directMember = num(b.assignee_id);
    const directTeam = num(b.team_id);
    const manyMembers = Array.isArray(b.member_ids)
      ? b.member_ids.map((v) => num(v)).filter((v): v is number => !!v) : [];
    const manyTeams = Array.isArray(b.team_ids)
      ? b.team_ids.map((v) => num(v)).filter((v): v is number => !!v) : [];
    const repeatRule = ["daily", "weekly", "monthly"].includes(str(b.repeat_rule)) ? str(b.repeat_rule) : null;

    // Effektive Ziele vor dem Anlegen prüfen: sonst bliebe bei einem ungültigen
    // Ziel eine halb angelegte Aufgabe zurück.
    const targetMembers = manyMembers.length ? manyMembers : directMember ? [directMember] : [];
    const targetTeams = manyTeams.length ? manyTeams : directTeam ? [directTeam] : [];
    if (targetMembers.length || targetTeams.length) {
      if (!isOwner(me.id)) return json({ error: "Nur Owner können Aufgaben zuweisen." }, 403);
      try {
        validateTargets({ memberIds: targetMembers, teamIds: targetTeams });
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message }, err.status);
        throw err;
      }
    }
    if (toOwner) {
      status = "waiting";
    } else if (targetMembers.length || targetTeams.length) {
      status = "assigned";
      assigneeId = targetMembers[0] ?? null;
      teamId = targetTeams[0] ?? null;
    }

    const res = db.query(`
      INSERT INTO tasks (title, description, reporter, category, priority, status, creator_id, assignee_id, team_id, personal, ticket, due_at, repeat_rule)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        title,
        str(b.description),
        str(b.reporter).trim(),
        str(b.category, "Allgemein").trim() || "Allgemein",
        priority,
        status,
        me.id,
        assigneeId,
        teamId,
        status === "private" ? 1 : 0,
        str(b.ticket).trim(),
        due || null,
        repeatRule,
      );
    const id = Number(res.lastInsertRowid);
    if (labels.length) replaceLabels(id, labels);
    logEvent(id, me.id, "erstellt", status);
    if (status === "waiting") logEvent(id, me.id, "in_warteliste");
    // Auch ein einzelnes Ziel wird als Zielzeile geschrieben – sonst fehlt es
    // beim Entfernen eines Kontos und in der Ziel-Ansicht.
    if (targetMembers.length || targetTeams.length) {
      setTargets(getTask(id)!, me.id, { memberIds: targetMembers, teamIds: targetTeams });
    }
    return json({ task: decorate(getTask(id)!, me.id) }, 201);
  }

  if (parts[0] === "tasks" && parts.length >= 2) {
    const id = num(parts[1]);
    if (!id) return json({ error: "Ungültige ID." }, 400);
    const task = getTask(id);
    if (!task) return json({ error: "Aufgabe nicht gefunden." }, 404);
    if (!canSee(task, me.id)) return json({ error: "Kein Zugriff." }, 403);
    const owner = isOwner(me.id);

    if (parts.length === 2 && method === "GET") {
      const comments = db.query(`
        SELECT c.id, c.body, c.created_at, c.author_id, m.display_name AS author
        FROM task_comments c JOIN members m ON m.id = c.author_id
        WHERE c.task_id = ? ORDER BY c.id ASC`).all(id);
      const events = db.query(`
        SELECT e.id, e.kind, e.detail, e.created_at, m.display_name AS author
        FROM events e JOIN members m ON m.id = e.author_id
        WHERE e.task_id = ? ORDER BY e.id ASC`).all(id);
      return json({
        task: decorate(task, me.id),
        comments,
        events,
        checklist: checklistItems(task.id),
        attachments: listAttachments(task.id),
        is_owner: owner,
        can_edit: canEditTask(task, me.id),
        can_work: canWorkTask(task, me.id),
        can_delete: canDeleteTask(task, me.id),
      });
    }

    // ---------- Anhänge: Links und Dateien ----------
    if (parts[2] === "attachments" && parts.length === 3 && method === "POST") {
      if (!canEditTask(task, me.id) && !canWorkTask(task, me.id)) return json({ error: "Kein Zugriff." }, 403);
      const b = await body(req);
      try {
        addLink(task.id, me.id, str(b.label), str(b.url));
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message }, err.status);
        throw err;
      }
      return json({ attachments: listAttachments(task.id) }, 201);
    }

    if (parts[2] === "attachments" && parts[3] === "file" && method === "POST") {
      if (!canEditTask(task, me.id) && !canWorkTask(task, me.id)) return json({ error: "Kein Zugriff." }, 403);
      try {
        const form = await req.formData();
        const file = form.get("file");
        if (!(file instanceof File)) return json({ error: "Datei fehlt." }, 400);
        await addFile(task.id, me.id, file, str(form.get("label")));
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message }, err.status);
        throw err;
      }
      return json({ attachments: listAttachments(task.id) }, 201);
    }

    if (parts[2] === "attachments" && parts[3] && method === "DELETE") {
      const attachmentId = num(parts[3]);
      if (!attachmentId) return json({ error: "Ungültige ID." }, 400);
      try {
        deleteAttachment(task.id, me.id, attachmentId, canEditTask(task, me.id) || canWorkTask(task, me.id));
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message }, err.status);
        throw err;
      }
      return json({ attachments: listAttachments(task.id) });
    }

    // ---------- Mehrere Ziele ----------
    if (parts[2] === "targets" && parts.length === 3 && method === "POST") {
      const b = await body(req);
      const memberIds = Array.isArray(b.member_ids)
        ? b.member_ids.map((v) => num(v)).filter((v): v is number => !!v) : [];
      const teamIds = Array.isArray(b.team_ids)
        ? b.team_ids.map((v) => num(v)).filter((v): v is number => !!v) : [];
      try {
        setTargets(task, me.id, { memberIds, teamIds });
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message }, err.status);
        throw err;
      }
      return json({ task: decorate(getTask(id)!, me.id) });
    }

    if (parts[2] === "targets" && parts[3] && method === "DELETE") {
      const targetId = num(parts[3]);
      if (!targetId) return json({ error: "Ungültige ID." }, 400);
      try {
        removeTarget(task, me.id, targetId);
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.message }, err.status);
        throw err;
      }
      return json({ task: decorate(getTask(id)!, me.id) });
    }

    // ---------- Planung: Fälligkeit und Labels ----------
    if (parts[2] === "plan" && parts.length === 3 && method === "POST") {
      if (!canEditTask(task, me.id)) return json({ error: "Kein Zugriff." }, 403);
      const b = await body(req);
      let due: string | null | undefined;
      if ("due_at" in b) {
        const value = str(b.due_at).trim();
        if (value && !isValidDueDate(value)) return json({ error: "Ungültiges Fälligkeitsdatum." }, 400);
        due = value || null;
      }
      let labels: string[] | null = null;
      if ("labels" in b) {
        try {
          labels = normalizeLabels(b.labels);
        } catch (err) {
          if (err instanceof HttpError) return json({ error: err.message }, err.status);
          throw err;
        }
      }
      if (due === undefined && labels === null && !("repeat_rule" in b)) {
        return json({ error: "Keine Änderung übergeben." }, 400);
      }
      const detail: string[] = [];
      db.transaction(() => {
        if (due !== undefined) {
          db.query("UPDATE tasks SET due_at = ? WHERE id = ?").run(due, id);
          detail.push(due ? `fällig ${due}` : "Fälligkeit entfernt");
        }
        if (labels !== null) {
          replaceLabels(id, labels);
          detail.push(labels.length ? `Labels: ${labels.join(", ")}` : "Labels entfernt");
        }
        if ("repeat_rule" in b) {
          const rule = str(b.repeat_rule);
          const value = ["daily", "weekly", "monthly"].includes(rule) ? rule : null;
          db.query("UPDATE tasks SET repeat_rule = ? WHERE id = ?").run(value, id);
          detail.push(value ? `wiederholt sich ${value === "daily" ? "täglich" : value === "weekly" ? "wöchentlich" : "monatlich"}` : "Wiederholung aus");
        }
        if (detail.length) logEvent(id, me.id, "planung", detail.join(" · ").slice(0, 200));
      })();
      return json({ task: decorate(getTask(id)!, me.id) });
    }

    // ---------- Checkliste ----------
    if (parts[2] === "checklist" && parts.length === 3 && method === "POST") {
      const b = await body(req);
      addChecklistItem(task, me.id, str(b.body));
      return json({ task: decorate(getTask(id)!, me.id) }, 201);
    }

    if (parts[2] === "checklist" && parts[3] && method === "POST") {
      const itemId = num(parts[3]);
      if (!itemId) return json({ error: "Ungültige ID." }, 400);
      const b = await body(req);
      setChecklistItem(task, me.id, itemId, b.done === true);
      return json({ task: decorate(getTask(id)!, me.id) });
    }

    if (parts[2] === "checklist" && parts[3] && method === "DELETE") {
      const itemId = num(parts[3]);
      if (!itemId) return json({ error: "Ungültige ID." }, 400);
      deleteChecklistItem(task, me.id, itemId);
      return json({ task: decorate(getTask(id)!, me.id) });
    }

    // ---------- Blockierende Abhängigkeiten ----------
    if (parts[2] === "dependencies" && parts.length === 3 && method === "POST") {
      const b = await body(req);
      const blockerId = num(b.depends_on_id);
      if (!blockerId) return json({ error: "Aufgabe fehlt." }, 400);
      addDependency(task, me.id, blockerId);
      return json({ task: decorate(getTask(id)!, me.id) }, 201);
    }

    if (parts[2] === "dependencies" && parts[3] && method === "DELETE") {
      const blockerId = num(parts[3]);
      if (!blockerId) return json({ error: "Ungültige ID." }, 400);
      removeDependency(task, me.id, blockerId);
      return json({ task: decorate(getTask(id)!, me.id) });
    }

    if (parts[2] === "assign" && method === "POST") {
      const b = await body(req);
      assign(task, me.id, { memberId: num(b.member_id), teamId: num(b.team_id) });
      return json({ task: decorate(getTask(id)!, me.id) });
    }

    if (parts[2] === "release" && method === "POST") {
      const b = await body(req);
      release(task, me.id, str(b.note));
      return json({ task: decorate(getTask(id)!, me.id) });
    }

    if (parts[2] === "status" && method === "POST") {
      const b = await body(req);
      setStatus(task, me.id, str(b.status));
      return json({ task: decorate(getTask(id)!, me.id) });
    }

    if (parts[2] === "comments" && method === "POST") {
      const b = await body(req);
      addComment(task, me.id, str(b.body));
      return json({ ok: true }, 201);
    }

    if (parts.length === 2 && method === "PATCH") {
      const b = await body(req);
      if (!canEditInfoTask(task, me.id)) return json({ error: "Kein Zugriff." }, 403);
      const fields: string[] = [];
      const values: (string | number)[] = [];
      for (const key of ["title", "description", "reporter", "category", "priority", "ticket"] as const) {
        if (typeof b[key] === "string") {
          fields.push(`${key} = ?`);
          values.push(str(b[key]));
        }
      }
      if (fields.length) {
        values.push(id);
        db.query(`UPDATE tasks SET ${fields.join(", ")}, updated_at = datetime('now') WHERE id = ?`).run(...values);
        logEvent(id, me.id, "bearbeitet");
      }
      return json({ task: decorate(getTask(id)!, me.id) });
    }

    if (parts.length === 2 && method === "DELETE") {
      if (!canDeleteTask(task, me.id)) return json({ error: "Kein Zugriff." }, 403);
      db.query("DELETE FROM tasks WHERE id = ?").run(id);
      return json({ ok: true });
    }
  }

  // ---------- Teammitglieder / Profile ----------
  if (parts[0] === "members" && parts.length === 1 && method === "GET") {
    const owner = isOwner(me.id);
    // Entfernte Konten sieht nur, wer sie wiederherstellen kann.
    const list = owner ? q.allMembersWithInactive.all() : q.allMembers.all();
    return json({
      members: list.map((m) => ({
        ...m,
        teams: q.memberTeams.all(m.id),
        is_owner: m.role === "owner" && m.active !== 0,
      })),
    });
  }

  if (parts[0] === "members" && parts.length === 1 && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen Mitglieder anlegen." }, 403);
    const b = await body(req);
    const display = str(b.display_name).trim();
    const username = str(b.username).trim().toLowerCase();
    const password = str(b.password);
    const teamId = num(b.team_id);
    const role = str(b.role, "member");
    if (!display || display.length > 40) {
      return json({ error: "Der Anzeigename braucht 1–40 Zeichen." }, 400);
    }
    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      return json({ error: "Ungültiger Benutzername (3–32 Zeichen: a–z, 0–9, _ . -)." }, 400);
    }
    if (password.length < 8 || password.length > 200) {
      return json({ error: "Das Passwort braucht 8–200 Zeichen." }, 400);
    }
    if (role !== "owner" && role !== "member") {
      return json({ error: "Unbekannte Rolle." }, 400);
    }
    if (q.memberByUsername.get(username)) {
      return json({ error: "Benutzername ist vergeben." }, 409);
    }
    if (teamId) {
      const team = db.query<{ id: number }, [number]>("SELECT id FROM teams WHERE id = ?").get(teamId);
      if (!team) return json({ error: "Gruppe nicht gefunden." }, 400);
    }
    const hash = await hashPassword(password);
    try {
      const id = db.transaction(() => {
        if (q.memberByUsername.get(username)) throw new HttpError(409, "Benutzername ist vergeben.");
        const res = db.query("INSERT INTO members (username, password, display_name, role) VALUES (?, ?, ?, ?)")
          .run(username, hash, display, role);
        const memberId = Number(res.lastInsertRowid);
        if (teamId) {
          db.query("INSERT OR IGNORE INTO team_members (team_id, member_id, is_lead) VALUES (?, ?, 0)")
            .run(teamId, memberId);
        }
        return memberId;
      })();
      logMemberEvent(me.id, id, "created", { role });
      return json({ id }, 201);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      return json({ error: "Mitglied konnte nicht angelegt werden." }, 400);
    }
  }

  // Konto bearbeiten: Name, Benutzername, Passwort und Rolle – jederzeit änderbar.
  if (parts[0] === "members" && parts[1] && parts.length === 2 && method === "PATCH") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen Mitglieder bearbeiten." }, 403);
    const id = num(parts[1]);
    if (!id) return json({ error: "Ungültige ID." }, 400);
    const target = q.memberById.get(id);
    if (!target) return json({ error: "Mitglied nicht gefunden." }, 404);
    const b = await body(req);
    const display = typeof b.display_name === "string" ? b.display_name.trim() : null;
    const username = typeof b.username === "string" ? b.username.trim().toLowerCase() : null;
    const password = typeof b.password === "string" ? b.password : null;
    const role = typeof b.role === "string" ? b.role : null;
    if (display !== null && (!display || display.length > 40)) {
      return json({ error: "Der Anzeigename braucht 1–40 Zeichen." }, 400);
    }
    if (username !== null && !/^[a-z0-9_.-]{3,32}$/.test(username)) {
      return json({ error: "Ungültiger Benutzername (3–32 Zeichen: a–z, 0–9, _ . -)." }, 400);
    }
    if (username !== null) {
      const existing = q.memberByUsername.get(username);
      if (existing && existing.id !== id) return json({ error: "Benutzername ist vergeben." }, 409);
    }
    if (password !== null && password !== "" && (password.length < 8 || password.length > 200)) {
      return json({ error: "Das Passwort braucht 8–200 Zeichen." }, 400);
    }
    if (role !== null && role !== "owner" && role !== "member") {
      return json({ error: "Unbekannte Rolle." }, 400);
    }
    const changes: { field: string; from?: string; to?: string }[] = [];
    if (display !== null && display !== target.display_name) {
      changes.push({ field: "name", from: target.display_name, to: display });
    }
    if (username !== null && username !== target.username) {
      changes.push({ field: "username", from: target.username, to: username });
    }
    if (role !== null && role !== (target.role ?? "member")) {
      changes.push({ field: "role", from: target.role ?? "member", to: role });
    }
    if (password) changes.push({ field: "password" });
    const fields: string[] = [];
    const values: (string | number)[] = [];
    if (display !== null) { fields.push("display_name = ?"); values.push(display); }
    if (username !== null) { fields.push("username = ?"); values.push(username); }
    if (role !== null) { fields.push("role = ?"); values.push(role); }
    if (password) { fields.push("password = ?"); values.push(await hashPassword(password)); }
    try {
      db.transaction(() => {
        // Prüfung in der Transaktion: zwei gleichzeitige Anfragen dürfen nicht
        // gemeinsam das letzte Owner-Konto herabstufen.
        if (role === "member" && isOwner(id) && activeOwnerCount() <= 1) {
          throw new HttpError(400, "Mindestens ein aktives Owner-Konto muss bleiben.");
        }
        if (fields.length) {
          values.push(id);
          db.query(`UPDATE members SET ${fields.join(", ")} WHERE id = ?`).run(...values);
        }
      })();
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      throw err;
    }
    if (changes.length) logMemberEvent(me.id, id, "updated", { changes });
    return json({ member: q.memberById.get(id), is_owner: isOwner(id) });
  }

  // Konto entfernen: deaktiviert den Zugang, lässt Aufgaben und Verlauf stehen.
  if (parts[0] === "members" && parts[1] && parts.length === 2 && method === "DELETE") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen Mitglieder entfernen." }, 403);
    const id = num(parts[1]);
    if (!id) return json({ error: "Ungültige ID." }, 400);
    if (id === me.id) return json({ error: "Du kannst dein eigenes Konto nicht entfernen." }, 400);
    const target = q.memberById.get(id);
    if (!target) return json({ error: "Mitglied nicht gefunden." }, 404);
    let affected: number;
    try {
      affected = db.transaction(() => {
        if (isOwner(id) && activeOwnerCount() <= 1) {
          throw new HttpError(400, "Mindestens ein aktives Owner-Konto muss bleiben.");
        }
        db.query("DELETE FROM sessions WHERE member_id = ?").run(id);
        db.query("DELETE FROM oauth_states WHERE member_id = ?").run(id);
        const taskIds = db.query<{ task_id: number }, [number]>(
          "SELECT DISTINCT task_id FROM task_targets WHERE member_id = ?",
        ).all(id).map((row) => row.task_id);
        db.query("DELETE FROM task_targets WHERE member_id = ?").run(id);
        let returned = 0;
        for (const taskId of taskIds) {
          const rest = db.query<{ member_id: number | null; team_id: number | null }, [number]>(
            "SELECT member_id, team_id FROM task_targets WHERE task_id = ? ORDER BY id",
          ).all(taskId);
          if (!rest.length) {
            // Ohne Ziel gehört die Aufgabe zurück in die Owner-Warteliste.
            const res = db.query(`UPDATE tasks SET status = 'waiting', assignee_id = NULL, team_id = NULL,
              personal = 0, updated_at = datetime('now')
              WHERE id = ? AND status IN ('assigned', 'in_progress')`).run(taskId);
            if (res.changes > 0) {
              logEvent(taskId, me.id, "zurueck_in_warteliste", "Konto entfernt");
              returned += 1;
            }
          } else {
            db.query("UPDATE tasks SET assignee_id = ?, team_id = ?, updated_at = datetime('now') WHERE id = ?")
              .run(
                rest.find((row) => row.member_id !== null)?.member_id ?? null,
                rest.find((row) => row.team_id !== null)?.team_id ?? null,
                taskId,
              );
          }
        }
        db.query("UPDATE members SET active = 0 WHERE id = ?").run(id);
        return returned;
      })();
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      throw err;
    }
    logMemberEvent(me.id, id, "removed", { tasks_returned: affected });
    return json({ ok: true, tasks_returned: affected });
  }

  if (parts[0] === "members" && parts[1] && parts[2] === "restore" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen Konten wiederherstellen." }, 403);
    const id = num(parts[1]);
    if (!id) return json({ error: "Ungültige ID." }, 400);
    if (!q.memberById.get(id)) return json({ error: "Mitglied nicht gefunden." }, 404);
    db.query("UPDATE members SET active = 1 WHERE id = ?").run(id);
    logMemberEvent(me.id, id, "restored", {});
    return json({ ok: true });
  }

  // Einladungslink anlegen: Das Konto entsteht erst, wenn die Person ihr
  // Passwort setzt. So muss der Owner nie ein fremdes Passwort kennen.
  if (parts[0] === "members" && parts[1] === "invites" && parts.length === 2 && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen einladen." }, 403);
    const b = await body(req);
    const display = str(b.display_name).trim();
    const username = str(b.username).trim().toLowerCase();
    const role = str(b.role, "member");
    const teamId = num(b.team_id);
    if (!display || display.length > 40) {
      return json({ error: "Der Anzeigename braucht 1–40 Zeichen." }, 400);
    }
    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      return json({ error: "Ungültiger Benutzername (3–32 Zeichen: a–z, 0–9, _ . -)." }, 400);
    }
    if (role !== "owner" && role !== "member") return json({ error: "Unbekannte Rolle." }, 400);
    if (q.memberByUsername.get(username)) return json({ error: "Benutzername ist vergeben." }, 409);
    if (teamId) {
      const team = db.query<{ id: number }, [number]>("SELECT id FROM teams WHERE id = ?").get(teamId);
      if (!team) return json({ error: "Gruppe nicht gefunden." }, 400);
    }
    const days = Math.min(Math.max(Math.trunc(num(b.expires_in_days) ?? 7), 1), 30);
    const token = crypto.randomUUID().replaceAll("-", "") + Math.random().toString(36).slice(2);
    const expires = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");
    db.query("DELETE FROM invites WHERE kind = 'invite' AND used_at IS NULL AND username = ?").run(username);
    db.query(`INSERT INTO invites (token, kind, username, display_name, role, team_id, created_by, expires_at)
      VALUES (?, 'invite', ?, ?, ?, ?, ?, ?)`)
      .run(token, username, display, role, teamId ?? null, me.id, expires);
    logMemberEvent(me.id, null, "invite", { username });
    return json({ token, url: requestOrigin(req) + "/invite?token=" + token, expires_at: expires }, 201);
  }

  // Reset-Link: Der Owner teilt ihn weiter, das Passwort setzt die Person selbst.
  if (parts[0] === "members" && parts[1] && parts[2] === "reset-link" && parts.length === 3 && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen Passwörter zurücksetzen." }, 403);
    const id = num(parts[1]);
    if (!id) return json({ error: "Ungültige ID." }, 400);
    const target = q.memberById.get(id);
    if (!target) return json({ error: "Mitglied nicht gefunden." }, 404);
    if (target.active === 0) return json({ error: "Entfernte Konten können kein Passwort zurücksetzen." }, 400);
    const token = crypto.randomUUID().replaceAll("-", "") + Math.random().toString(36).slice(2);
    const expires = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");
    db.query("DELETE FROM invites WHERE kind = 'reset' AND member_id = ? AND used_at IS NULL").run(id);
    db.query("INSERT INTO invites (token, kind, member_id, created_by, expires_at) VALUES (?, 'reset', ?, ?, ?)")
      .run(token, id, me.id, expires);
    logMemberEvent(me.id, id, "reset_link", {});
    return json({ token, url: requestOrigin(req) + "/invite?token=" + token, expires_at: expires }, 201);
  }

  // Verlauf der Mitgliederverwaltung (nur Owner).
  if (parts[0] === "members" && parts[1] === "audit" && parts.length === 2 && method === "GET") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen den Verlauf sehen." }, 403);
    const limit = Math.min(Math.max(num(new URL(req.url).searchParams.get("limit")) ?? 40, 1), 100);
    const events = db.query<{
      id: number; kind: string; detail: string; created_at: string;
      actor: string; target: string | null; target_username: string | null;
    }, [number]>(`
      SELECT e.id, e.kind, e.detail, e.created_at,
        a.display_name AS actor,
        t.display_name AS target, t.username AS target_username
      FROM member_events e
      JOIN members a ON a.id = e.actor_id
      LEFT JOIN members t ON t.id = e.target_id
      ORDER BY e.id DESC LIMIT ?`).all(limit);
    return json({ events });
  }

  if (parts[0] === "members" && parts[1] && method === "GET") {
    const id = num(parts[1]);
    if (!id) return json({ error: "Ungültige ID." }, 400);
    const member = q.memberById.get(id);
    if (!member) return json({ error: "Mitglied nicht gefunden." }, 404);
    if (member.active === 0 && !isOwner(me.id)) return json({ error: "Mitglied nicht gefunden." }, 404);
    const tasks = db.query<Task, [number, number, number]>(
      "SELECT * FROM tasks WHERE assignee_id = ? OR creator_id = ? OR team_id IN (SELECT team_id FROM team_members WHERE member_id = ?) ORDER BY updated_at DESC",
    ).all(id, id, id).filter((t) => canSee(t, me.id));
    return json({
      member,
      teams: q.memberTeams.all(id),
      is_owner: isOwner(id),
      tasks: tasks.map((task) => decorate(task, me.id)),
    });
  }

  if (parts[0] === "members" && parts[1] && parts[2] === "sessions" && parts[3] === "revoke" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen Sitzungen beenden." }, 403);
    const id = num(parts[1]);
    if (!id) return json({ error: "Ungültige ID." }, 400);
    if (!q.memberById.get(id)) return json({ error: "Mitglied nicht gefunden." }, 404);
    const res = db.query("DELETE FROM sessions WHERE member_id = ?").run(id);
    return json({ ok: true, revoked: res.changes });
  }

  // ---------- Gruppen (Teams) ----------
  if (parts[0] === "teams" && parts.length === 1 && method === "GET") {
    return json({
      teams: q.allTeams.all().map((t) => ({ ...t, members: q.teamMembers.all(t.id) })),
    });
  }

  if (parts[0] === "teams" && parts.length === 1 && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner." }, 403);
    const b = await body(req);
    const name = str(b.name).trim();
    if (!name) return json({ error: "Name fehlt." }, 400);
    try {
      // Neue Gruppe ans Ende der eigenen Reihenfolge hängen.
      const res = db.query(`INSERT INTO teams (name, color, description, sort_order)
        VALUES (?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM teams))`)
        .run(name, str(b.color, "#6366f1"), str(b.description));
      return json({ id: Number(res.lastInsertRowid) }, 201);
    } catch {
      return json({ error: "Gruppe existiert bereits." }, 409);
    }
  }

  // Neue Reihenfolge der Gruppen, wie sie im Panel gezogen wurde.
  if (parts[0] === "teams" && parts[1] === "reorder" && parts.length === 2 && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen die Reihenfolge ändern." }, 403);
    const b = await body(req);
    const ids = Array.isArray(b.ids) ? b.ids.map((value) => Number(value)) : [];
    const known = new Set(q.allTeams.all().map((t) => t.id));
    // Nur eine vollständige Liste ohne Doppel und Fremde wird übernommen.
    if (ids.length !== known.size || new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) {
      return json({ error: "Die Liste der Gruppen passt nicht." }, 400);
    }
    db.transaction(() => {
      ids.forEach((id, index) => {
        db.query("UPDATE teams SET sort_order = ? WHERE id = ?").run(index, id);
      });
    })();
    return json({ teams: q.allTeams.all() });
  }

  if (parts[0] === "teams" && parts[1] && parts[2] === "members" && method === "POST") {
    const teamId = num(parts[1]);
    if (!teamId) return json({ error: "Ungültige ID." }, 400);
    const team = db.query<{ id: number }, [number]>("SELECT id FROM teams WHERE id = ?").get(teamId);
    if (!team) return json({ error: "Gruppe nicht gefunden." }, 404);
    const isLead = db.query<{ is_lead: number }, [number, number]>(
      "SELECT is_lead FROM team_members WHERE team_id = ? AND member_id = ?",
    ).get(teamId, me.id);
    if (!isOwner(me.id) && !isLead?.is_lead) return json({ error: "Nur Owner oder Teamleitung." }, 403);
    const b = await body(req);
    const memberId = num(b.member_id);
    if (!memberId) return json({ error: "Mitglied fehlt." }, 400);
    const member = q.memberById.get(memberId);
    if (!member || member.active === 0) return json({ error: "Mitglied nicht gefunden." }, 404);
    const leadFlag = typeof b.is_lead === "boolean" ? b.is_lead : undefined;
    if (leadFlag !== undefined && !isOwner(me.id)) {
      return json({ error: "Nur Owner dürfen Teamleitungen bestimmen." }, 403);
    }
    if (leadFlag === undefined) {
      db.query("INSERT OR IGNORE INTO team_members (team_id, member_id, is_lead) VALUES (?, ?, 0)")
        .run(teamId, memberId);
    } else {
      db.query(`INSERT INTO team_members (team_id, member_id, is_lead) VALUES (?, ?, ?)
        ON CONFLICT(team_id, member_id) DO UPDATE SET is_lead = excluded.is_lead`)
        .run(teamId, memberId, leadFlag ? 1 : 0);
    }
    const teamName = db.query<{ name: string }, [number]>("SELECT name FROM teams WHERE id = ?").get(teamId)?.name ?? "";
    logMemberEvent(me.id, memberId, leadFlag === true ? "lead_on" : leadFlag === false ? "lead_off" : "team_add", { team: teamName });
    return json({ ok: true }, 201);
  }

  if (parts[0] === "teams" && parts[1] && parts[2] === "members" && parts[3] && method === "DELETE") {
    const teamId = num(parts[1]) ?? 0;
    const isLead = db.query<{ is_lead: number }, [number, number]>(
      "SELECT is_lead FROM team_members WHERE team_id = ? AND member_id = ?",
    ).get(teamId, me.id);
    if (!isOwner(me.id) && !isLead?.is_lead) return json({ error: "Nur Owner oder Teamleitung." }, 403);
    const removedMember = num(parts[3]) ?? 0;
    const teamName = db.query<{ name: string }, [number]>("SELECT name FROM teams WHERE id = ?").get(teamId)?.name ?? "";
    const res = db.query("DELETE FROM team_members WHERE team_id = ? AND member_id = ?")
      .run(teamId, removedMember);
    if (res.changes > 0) logMemberEvent(me.id, removedMember, "team_remove", { team: teamName });
    return json({ ok: true });
  }

  // ---------- Besprechungen ----------
  if (parts[0] === "meetings" && parts.length === 1 && method === "GET") {
    const list = db.query(`
      SELECT mt.id, mt.title, mt.starts_at, mt.notes, m.display_name AS creator
      FROM meetings mt JOIN members m ON m.id = mt.created_by
      ORDER BY mt.starts_at DESC`).all();
    return json({ meetings: list });
  }

  if (parts[0] === "meetings" && parts.length === 1 && method === "POST") {
    const b = await body(req);
    const title = str(b.title).trim();
    const startsAt = str(b.starts_at).trim();
    if (!title || !startsAt) return json({ error: "Titel und Termin sind Pflicht." }, 400);
    const res = db.query("INSERT INTO meetings (title, starts_at, notes, created_by) VALUES (?, ?, ?, ?)")
      .run(title, startsAt, str(b.notes), me.id);
    const id = Number(res.lastInsertRowid);
    const all = q.allMembers.all();
    for (const m of all) {
      db.query("INSERT OR IGNORE INTO meeting_attendance (meeting_id, member_id, status) VALUES (?, ?, 'offen')")
        .run(id, m.id);
    }
    return json({ id }, 201);
  }

  if (parts[0] === "meetings" && parts[1] && method === "GET") {
    const id = num(parts[1]);
    if (!id) return json({ error: "Ungültige ID." }, 400);
    const meeting = db.query(`
      SELECT mt.id, mt.title, mt.starts_at, mt.notes, mt.decision, mt.created_by, m.display_name AS creator
      FROM meetings mt JOIN members m ON m.id = mt.created_by WHERE mt.id = ?`).get(id);
    if (!meeting) return json({ error: "Besprechung nicht gefunden." }, 404);
    const attendance = db.query(`
      SELECT a.member_id, a.status, m.display_name
      FROM meeting_attendance a JOIN members m ON m.id = a.member_id
      WHERE a.meeting_id = ? ORDER BY m.display_name`).all(id);
    return json({ meeting, attendance, items: meetingItems(id) });
  }

  if (parts[0] === "meetings" && parts[1] && parts.length === 2 && method === "DELETE") {
    const id = num(parts[1]);
    if (!id) return json({ error: "Ungültige ID." }, 400);
    try {
      deleteMeeting(id, me.id);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      throw err;
    }
    return json({ ok: true });
  }

  if (parts[0] === "meetings" && parts[1] && parts[2] === "attendance" && method === "POST") {
    const b = await body(req);
    const meetingId = num(parts[1]);
    const memberId = num(b.member_id) ?? me.id;
    if (!meetingId) return json({ error: "Ungültige ID." }, 400);
    if (memberId !== me.id && !isOwner(me.id)) return json({ error: "Nur Owner." }, 403);
    const status = str(b.status, "offen");
    if (!["offen", "anwesend", "abgemeldet", "entschuldigt"].includes(status)) {
      return json({ error: "Unbekannter Status." }, 400);
    }
    db.query("UPDATE meeting_attendance SET status = ? WHERE meeting_id = ? AND member_id = ?")
      .run(status, meetingId, memberId);
    return json({ ok: true });
  }

  if (parts[0] === "meetings" && parts[1] && parts[2] === "notes" && method === "POST") {
    const id = num(parts[1]);
    const b = await body(req);
    if (!id) return json({ error: "Ungültige ID." }, 400);
    db.query("UPDATE meetings SET notes = ? WHERE id = ?").run(str(b.notes), id);
    return json({ ok: true });
  }

  if (parts[0] === "meetings" && parts[1] && parts[2] === "attendees" && method === "POST") {
    const meetingId = num(parts[1]);
    if (!meetingId) return json({ error: "Ungültige ID." }, 400);
    const b = await body(req);
    const meeting = db.query<{ created_by: number }, [number]>(
      "SELECT created_by FROM meetings WHERE id = ?",
    ).get(meetingId);
    if (!meeting) return json({ error: "Besprechung nicht gefunden." }, 404);
    if (!isOwner(me.id) && meeting.created_by !== me.id) {
      return json({ error: "Nur Owner oder Ersteller." }, 403);
    }
    const ids = Array.isArray(b.member_ids) ? b.member_ids.map((v) => num(v)).filter((v): v is number => !!v) : [];
    for (const memberId of ids) {
      db.query("INSERT OR IGNORE INTO meeting_attendance (meeting_id, member_id, status) VALUES (?, ?, 'offen')")
        .run(meetingId, memberId);
    }
    return json({ ok: true, added: ids.length });
  }

  // ---------- Benachrichtigungen ----------
  if (parts[0] === "notifications" && parts.length === 1 && method === "GET") {
    const limit = num(new URL(req.url).searchParams.get("limit") ?? undefined) ?? 30;
    return json({
      notifications: listNotifications(me.id, limit),
      unread: unreadCount(me.id),
      settings: notificationSettings(me.id),
      bot_ready: botReady(),
    });
  }

  if (parts[0] === "notifications" && parts[1] === "read" && method === "POST") {
    const b = await body(req);
    const ids = Array.isArray(b.ids) ? b.ids.map((v) => num(v)).filter((v): v is number => !!v) : undefined;
    markRead(me.id, ids);
    return json({ unread: unreadCount(me.id) });
  }

  if (parts[0] === "notifications" && parts[1] === "settings" && method === "POST") {
    const b = await body(req);
    const settings = setNotificationSettings(me.id, {
      panel: typeof b.panel === "boolean" ? b.panel : undefined,
      discord: typeof b.discord === "boolean" ? b.discord : undefined,
    });
    return json({ settings, bot_ready: botReady() });
  }

  // ---------- Anhänge herunterladen ----------
  if (parts[0] === "attachments" && parts.length === 3 && method === "GET") {
    const taskId = num(parts[1]);
    const attachmentId = num(parts[2]);
    if (!taskId || !attachmentId) return json({ error: "Ungültige ID." }, 400);
    try {
      const file = attachmentFile(taskId, attachmentId, me.id);
      const data = await Bun.file(file.path).arrayBuffer();
      const asciiName = file.name.replace(/[^\x20-\x7e]/g, "_").replace(/[\"\\]/g, "_");
      return new Response(data, {
        headers: {
          "content-type": file.mime,
          "content-disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
          "cache-control": "private, no-store",
        },
      });
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      throw err;
    }
  }

  // ---------- Besprechungs-Agenda ----------
  if (parts[0] === "meetings" && parts[1] && parts[2] === "items" && parts.length === 3 && method === "POST") {
    const meetingId = num(parts[1]);
    if (!meetingId) return json({ error: "Ungültige ID." }, 400);
    const b = await body(req);
    try {
      addMeetingItem(meetingId, me.id, str(b.title), str(b.at_time));
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      throw err;
    }
    return json({ items: meetingItems(meetingId) }, 201);
  }

  if (parts[0] === "meetings" && parts[1] && parts[2] === "items" && parts[3] && parts[4] === "task" && method === "POST") {
    const meetingId = num(parts[1]);
    const itemId = num(parts[3]);
    if (!meetingId || !itemId) return json({ error: "Ungültige ID." }, 400);
    try {
      const taskId = taskFromMeetingItem(meetingId, me.id, itemId);
      return json({ task_id: taskId, items: meetingItems(meetingId) }, 201);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      throw err;
    }
  }

  if (parts[0] === "meetings" && parts[1] && parts[2] === "items" && parts[3] && method === "POST") {
    const meetingId = num(parts[1]);
    const itemId = num(parts[3]);
    if (!meetingId || !itemId) return json({ error: "Ungültige ID." }, 400);
    const b = await body(req);
    try {
      setMeetingItemDone(meetingId, me.id, itemId, b.done === true);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      throw err;
    }
    return json({ items: meetingItems(meetingId) });
  }

  if (parts[0] === "meetings" && parts[1] && parts[2] === "items" && parts[3] && method === "DELETE") {
    const meetingId = num(parts[1]);
    const itemId = num(parts[3]);
    if (!meetingId || !itemId) return json({ error: "Ungültige ID." }, 400);
    try {
      deleteMeetingItem(meetingId, me.id, itemId);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      throw err;
    }
    return json({ items: meetingItems(meetingId) });
  }

  if (parts[0] === "meetings" && parts[1] && parts[2] === "decision" && method === "POST") {
    const meetingId = num(parts[1]);
    if (!meetingId) return json({ error: "Ungültige ID." }, 400);
    const b = await body(req);
    try {
      setMeetingDecision(meetingId, me.id, str(b.decision));
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      throw err;
    }
    return json({ ok: true });
  }

  // ---------- Admin: Daten und Discord-Rollen ----------
  if (parts[0] === "admin" && parts[1] === "data" && parts.length === 2 && method === "GET") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner." }, 403);
    const dbFile = join(process.env.DATA_DIR || "./data", "panel.db");
    let dbSize = 0;
    try {
      dbSize = statSync(dbFile).size;
    } catch {
      dbSize = 0;
    }
    return json({ backups: listBackups(), uploads: uploadStats(), db_size: dbSize });
  }

  if (parts[0] === "admin" && parts[1] === "data" && parts[2] === "backup" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner." }, 403);
    const path = backupDatabase();
    if (!path) return json({ error: "Backup fehlgeschlagen – die Datenbankdatei ist nicht lesbar." }, 500);
    return json({ backups: listBackups() }, 201);
  }

  if (parts[0] === "admin" && parts[1] === "data" && parts[2] === "backups" && parts[3] && method === "GET") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner." }, 403);
    const path = backupPath(parts.slice(3).join("/"));
    if (!path) return json({ error: "Backup nicht gefunden." }, 404);
    const data = await Bun.file(path).arrayBuffer();
    return new Response(data, {
      headers: {
        "content-type": "application/octet-stream",
        "content-disposition": `attachment; filename="${parts[3]}"`,
        "cache-control": "private, no-store",
      },
    });
  }

  if (parts[0] === "admin" && parts[1] === "roles" && parts.length === 2 && method === "GET") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner." }, 403);
    return json({
      mappings: roleMappings(),
      bot_ready: botReady(),
      teams: q.allTeams.all(),
      // Stand des automatischen Abgleichs (alle 10 Minuten, siehe role-sync.ts).
      last_sync: lastRoleSync(),
    });
  }

  if (parts[0] === "admin" && parts[1] === "roles" && parts.length === 2 && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner." }, 403);
    const b = await body(req);
    const roleId = str(b.role_id).trim();
    const teamId = num(b.team_id);
    if (!/^\d{5,25}$/.test(roleId)) return json({ error: "Rollen-ID ist eine lange Zahl aus Discord." }, 400);
    if (!teamId || !q.allTeams.all().some((t) => t.id === teamId)) {
      return json({ error: "Gruppe nicht gefunden." }, 400);
    }
    setRoleMapping(roleId, teamId);
    return json({ mappings: roleMappings() }, 201);
  }

  if (parts[0] === "admin" && parts[1] === "roles" && parts[2] && method === "DELETE") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner." }, 403);
    removeRoleMapping(parts[2]);
    return json({ mappings: roleMappings() });
  }

  if (parts[0] === "admin" && parts[1] === "roles" && parts[2] === "sync" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner." }, 403);
    if (!botReady()) return json({ error: "Dafür fehlt DISCORD_BOT_TOKEN (Bot im Discord Developer Portal anlegen und einladen)." }, 400);
    const result = await syncAllRoles();
    return json({ ...result, mappings: roleMappings() });
  }

  return json({ error: "Unbekannter Endpunkt." }, 404);
}
