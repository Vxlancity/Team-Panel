import { db } from "./db.ts";
import {
  currentMember, createSession, sessionCookie, clearCookie, sessionToken, destroySession,
  hashPassword, verifyPassword, oauthStateCookie, clearOAuthStateCookie, parseCookies,
} from "./auth.ts";
import { isOwner, memberTeamIds, q, logEvent, ensureOwner, type Task } from "./queries.ts";
import { panelName, setSetting, setupNeeded } from "./settings.ts";
import {
  authorizeUrl, createOAuthState, discordConfig, DiscordError, exchangeCode, fetchDiscordGuilds,
  fetchDiscordUser, findOrCreateDiscordMember, isInGuild, linkDiscord, passwordLoginEnabled,
  takeOAuthState, canStoreDiscordSecret, clearDiscordConfig, discordLoginAllowed, discordSecretSource,
  discordSetting, saveDiscordConfig,
} from "./discord.ts";
import {
  addChecklistItem, addComment, addDependency, assign, canDeleteTask, canEditInfoTask, canEditTask,
  canSee, canWorkTask, checklistItems,
  countsFor, decorate, deleteChecklistItem, getTask, HttpError, isOpen, isSupport, isUnfinished,
  isValidDueDate,
  normalizeLabels, release, removeDependency, replaceLabels, setChecklistItem, setStatus, todayIso,
} from "./tasks.ts";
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

/** Öffentliche Adresse des Panels – auch hinter einem Reverse-Proxy. */
function requestOrigin(req: Request): string {
  const proto = (req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "")).split(",")[0].trim();
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || new URL(req.url).host).split(",")[0].trim();
  const safeProto = proto === "https" || proto === "http" ? proto : "https";
  return `${safeProto}://${host}`;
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
      SELECT COUNT(*) AS n FROM team_members tm
      JOIN teams t ON t.id = tm.team_id
      JOIN members m ON m.id = tm.member_id
      WHERE t.name = 'Owner' AND tm.is_lead = 1 AND m.discord_id IS NOT NULL AND m.id != ?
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
        error: "Für das Speichern des Secrets fehlt TEAMPANEL_SECRET (beliebige lange Zufallszeichenkette) im Egg bzw. in der .env. Alternativ DISCORD_CLIENT_SECRET setzen.",
      }, 400);
    }
    saveDiscordConfig(input);
    return json(discordPanelState(req));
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
    const name = str(b.panel_name).trim();
    if (!name || name.length > 60) {
      return json({ error: "Der Panel-Name braucht 1–60 Zeichen." }, 400);
    }
    setSetting("panel_name", name);
    return json({ panel_name: name });
  }

  // ---------- Übersicht ----------
  if (parts[0] === "bootstrap" && method === "GET") {
    const owner = isOwner(me.id);
    const today = requestToday(req);
    const all = db.query<Task, []>("SELECT * FROM tasks").all();
    const visible = all.filter((t) => canSee(t, me.id));
    const update = getUpdateState();
    return json({
      member: me,
      is_owner: owner,
      is_support: isSupport(me.id),
      version: update.current,
      panel_name: panelName(),
      admin: owner
        ? {
            update_available: update.update_available,
            update_current: update.current,
            update_target: update.target_version,
            discord_enabled: discordConfig().enabled,
            discord_missing: discordConfig().missing,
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
    const search = (url.searchParams.get("q") ?? "").toLowerCase();
    if (search) {
      list = list.filter(
        (t) => t.title.toLowerCase().includes(search) || t.description.toLowerCase().includes(search) ||
          t.reporter.toLowerCase().includes(search),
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

    // Nur Owner duerfen jemanden zuweisen – auch beim direkten Anlegen.
    if ((directMember || directTeam) && !isOwner(me.id)) {
      return json({ error: "Nur Owner können Aufgaben zuweisen." }, 403);
    }

    if (toOwner) {
      status = "waiting";
    } else if (directMember) {
      const target = q.memberById.get(directMember);
      if (!target) return json({ error: "Mitglied nicht gefunden." }, 400);
      assigneeId = directMember;
      status = "assigned";
    } else if (directTeam) {
      const team = db.query<{ id: number }, [number]>("SELECT id FROM teams WHERE id = ?").get(directTeam);
      if (!team) return json({ error: "Gruppe nicht gefunden." }, 400);
      teamId = directTeam;
      status = "assigned";
    }

    const res = db.query(`
      INSERT INTO tasks (title, description, reporter, category, priority, status, creator_id, assignee_id, team_id, personal, ticket, due_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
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
      );
    const id = Number(res.lastInsertRowid);
    if (labels.length) replaceLabels(id, labels);
    logEvent(id, me.id, "erstellt", status);
    if (status === "waiting") logEvent(id, me.id, "in_warteliste");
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
        is_owner: owner,
        can_edit: canEditTask(task, me.id),
        can_work: canWorkTask(task, me.id),
        can_delete: canDeleteTask(task, me.id),
      });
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
      if (due === undefined && labels === null) return json({ error: "Keine Änderung übergeben." }, 400);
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
    return json({
      members: q.allMembers.all().map((m) => ({
        ...m,
        teams: q.memberTeams.all(m.id),
        is_owner: isOwner(m.id),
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
    if (!display || display.length > 40) {
      return json({ error: "Der Anzeigename braucht 1–40 Zeichen." }, 400);
    }
    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      return json({ error: "Ungültiger Benutzername (3–32 Zeichen: a–z, 0–9, _ . -)." }, 400);
    }
    if (password.length < 8 || password.length > 200) {
      return json({ error: "Das Passwort braucht 8–200 Zeichen." }, 400);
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
        const res = db.query("INSERT INTO members (username, password, display_name) VALUES (?, ?, ?)")
          .run(username, hash, display);
        const memberId = Number(res.lastInsertRowid);
        if (teamId) {
          db.query("INSERT OR IGNORE INTO team_members (team_id, member_id, is_lead) VALUES (?, ?, 0)")
            .run(teamId, memberId);
        }
        return memberId;
      })();
      return json({ id }, 201);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      return json({ error: "Mitglied konnte nicht angelegt werden." }, 400);
    }
  }

  if (parts[0] === "members" && parts[1] && method === "GET") {
    const id = num(parts[1]);
    if (!id) return json({ error: "Ungültige ID." }, 400);
    const member = q.memberById.get(id);
    if (!member) return json({ error: "Mitglied nicht gefunden." }, 404);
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
  if (parts[0] === "teams" && method === "GET") {
    return json({
      teams: q.allTeams.all().map((t) => ({ ...t, members: q.teamMembers.all(t.id) })),
    });
  }

  if (parts[0] === "teams" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner." }, 403);
    const b = await body(req);
    const name = str(b.name).trim();
    if (!name) return json({ error: "Name fehlt." }, 400);
    try {
      const res = db.query("INSERT INTO teams (name, color, description) VALUES (?, ?, ?)")
        .run(name, str(b.color, "#6366f1"), str(b.description));
      return json({ id: Number(res.lastInsertRowid) }, 201);
    } catch {
      return json({ error: "Gruppe existiert bereits." }, 409);
    }
  }

  if (parts[0] === "teams" && parts[1] && parts[2] === "members" && method === "POST") {
    const teamId = num(parts[1]);
    if (!teamId) return json({ error: "Ungültige ID." }, 400);
    const isLead = db.query<{ is_lead: number }, [number, number]>(
      "SELECT is_lead FROM team_members WHERE team_id = ? AND member_id = ?",
    ).get(teamId, me.id);
    if (!isOwner(me.id) && !isLead?.is_lead) return json({ error: "Nur Owner oder Teamleitung." }, 403);
    const b = await body(req);
    const memberId = num(b.member_id);
    if (!memberId) return json({ error: "Mitglied fehlt." }, 400);
    db.query("INSERT OR IGNORE INTO team_members (team_id, member_id, is_lead) VALUES (?, ?, ?)")
      .run(teamId, memberId, b.is_lead === true ? 1 : 0);
    return json({ ok: true }, 201);
  }

  if (parts[0] === "teams" && parts[1] && parts[2] === "members" && parts[3] && method === "DELETE") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner." }, 403);
    db.query("DELETE FROM team_members WHERE team_id = ? AND member_id = ?")
      .run(num(parts[1]) ?? 0, num(parts[3]) ?? 0);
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
      SELECT mt.id, mt.title, mt.starts_at, mt.notes, m.display_name AS creator
      FROM meetings mt JOIN members m ON m.id = mt.created_by WHERE mt.id = ?`).get(id);
    if (!meeting) return json({ error: "Besprechung nicht gefunden." }, 404);
    const attendance = db.query(`
      SELECT a.member_id, a.status, m.display_name
      FROM meeting_attendance a JOIN members m ON m.id = a.member_id
      WHERE a.meeting_id = ? ORDER BY m.display_name`).all(id);
    return json({ meeting, attendance });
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

  return json({ error: "Unbekannter Endpunkt." }, 404);
}
