import { db } from "./db.ts";
import {
  currentMember, createSession, sessionCookie, clearCookie, sessionToken, destroySession,
  hashPassword, verifyPassword,
} from "./auth.ts";
import { isOwner, memberTeamIds, q, logEvent, type Task } from "./queries.ts";
import {
  addComment, assign, canSee, decorate, getTask, HttpError, isOpen, isSupport, release, setStatus,
} from "./tasks.ts";
import { applyUpdate, getUpdateState, isSupervised, refreshUpdateState } from "./update.ts";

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

export async function handleApi(req: Request, path: string): Promise<Response> {
  const method = req.method;
  const parts = path.replace(/^\/api\/?/, "").split("/").filter(Boolean);

  // ---------- Auth ----------
  if (parts[0] === "login" && method === "POST") {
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

  if (parts[0] === "register" && method === "POST") {
    const b = await body(req);
    const username = str(b.username).trim().toLowerCase();
    const password = str(b.password);
    const display = str(b.display_name).trim() || username;
    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) return json({ error: "Ungültiger Benutzername." }, 400);
    if (password.length < 8) return json({ error: "Passwort braucht mindestens 8 Zeichen." }, 400);
    if (q.memberByUsername.get(username)) return json({ error: "Benutzername ist vergeben." }, 409);
    const hash = await hashPassword(password);
    const res = db.query("INSERT INTO members (username, password, display_name) VALUES (?, ?, ?)")
      .run(username, hash, display);
    const id = Number(res.lastInsertRowid);
    const token = createSession(id);
    return json({ id, display_name: display, username }, 201, { "set-cookie": sessionCookie(token) });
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
    });
  }

  const me = requireLogin(req);

  // ---------- Übersicht ----------
  if (parts[0] === "bootstrap" && method === "GET") {
    const owner = isOwner(me.id);
    const myTeams = memberTeamIds(me.id);
    const all = db.query<Task, []>("SELECT * FROM tasks").all();
    const visible = all.filter((t) => canSee(t, me.id));
    const assigned = visible.filter(
      (t) => t.assignee_id === me.id || (t.team_id !== null && myTeams.includes(t.team_id)),
    );
    const badge = assigned.filter(isOpen).length;
    const update = getUpdateState();
    return json({
      member: me,
      is_owner: owner,
      is_support: isSupport(me.id),
      version: update.current,
      panel_name: (process.env.PANEL_NAME || "Team").trim() || "Team",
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
      counts: {
        badge,
        assigned: assigned.filter(isOpen).length,
        mine: visible.filter((t) => t.creator_id === me.id && t.status === "private").length,
        waiting: visible.filter((t) => t.status === "waiting").length,
        done: visible.filter((t) => t.status === "done").length,
      },
    });
  }

  // ---------- Update (GitHub) ----------
  if (parts[0] === "update" && parts.length === 1 && method === "GET") {
    const state = getUpdateState();
    return json({ ...state, can_apply: isOwner(me.id), supervised: isSupervised() });
  }

  if (parts[0] === "update" && parts[1] === "check" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen nach Updates suchen." }, 403);
    const state = await refreshUpdateState(true);
    return json({ ...state, can_apply: true });
  }

  if (parts[0] === "update" && parts[1] === "apply" && method === "POST") {
    if (!isOwner(me.id)) return json({ error: "Nur Owner dürfen das Panel aktualisieren." }, 403);
    const result = await applyUpdate();
    return json(result, result.ok ? 200 : 400);
  }

  // ---------- Aufgaben ----------
  if (parts[0] === "tasks" && parts.length === 1 && method === "GET") {
    const url = new URL(req.url);
    const view = url.searchParams.get("view") ?? "all";
    const myTeams = memberTeamIds(me.id);
    const all = db.query<Task, []>("SELECT * FROM tasks ORDER BY updated_at DESC").all();
    let list = all.filter((t) => canSee(t, me.id));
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
    }
    const search = (url.searchParams.get("q") ?? "").toLowerCase();
    if (search) {
      list = list.filter(
        (t) => t.title.toLowerCase().includes(search) || t.description.toLowerCase().includes(search) ||
          t.reporter.toLowerCase().includes(search),
      );
    }
    return json({ tasks: list.map(decorate) });
  }

  if (parts[0] === "tasks" && parts.length === 1 && method === "POST") {
    const b = await body(req);
    const title = str(b.title).trim();
    if (!title) return json({ error: "Titel fehlt." }, 400);
    const priority = ["niedrig", "normal", "hoch", "dringend"].includes(str(b.priority))
      ? str(b.priority) : "normal";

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
      INSERT INTO tasks (title, description, reporter, category, priority, status, creator_id, assignee_id, team_id, ticket)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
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
        str(b.ticket).trim(),
      );
    const id = Number(res.lastInsertRowid);
    logEvent(id, me.id, "erstellt", status);
    if (status === "waiting") logEvent(id, me.id, "in_warteliste");
    return json({ task: decorate(getTask(id)!) }, 201);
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
      return json({ task: decorate(task), comments, events, is_owner: owner });
    }

    if (parts[2] === "assign" && method === "POST") {
      const b = await body(req);
      assign(task, me.id, { memberId: num(b.member_id), teamId: num(b.team_id) });
      return json({ task: decorate(getTask(id)!) });
    }

    if (parts[2] === "release" && method === "POST") {
      const b = await body(req);
      release(task, me.id, str(b.note));
      return json({ task: decorate(getTask(id)!) });
    }

    if (parts[2] === "status" && method === "POST") {
      const b = await body(req);
      setStatus(task, me.id, str(b.status));
      return json({ task: decorate(getTask(id)!) });
    }

    if (parts[2] === "comments" && method === "POST") {
      const b = await body(req);
      addComment(task, me.id, str(b.body));
      return json({ ok: true }, 201);
    }

    if (parts.length === 2 && method === "PATCH") {
      const b = await body(req);
      const isCreator = task.creator_id === me.id;
      if (!(isCreator || owner)) return json({ error: "Kein Zugriff." }, 403);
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
      return json({ task: decorate(getTask(id)!) });
    }

    if (parts.length === 2 && method === "DELETE") {
      if (!(task.creator_id === me.id || owner)) return json({ error: "Kein Zugriff." }, 403);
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
      tasks: tasks.map(decorate),
    });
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
