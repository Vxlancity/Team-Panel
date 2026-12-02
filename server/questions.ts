import { db } from "./db.ts";
import { resolveRepo } from "./update.ts";

/**
 * Der Fragen-Tab spiegelt jede Frage als GitHub-Issue. Die Panel-Datenbank
 * bleibt die Anzeige-Quelle; GitHub ist der Ort für die Diskussion.
 */
const LABELS = ["idea", "question"] as const;
const API_BASE = (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, "");
const REQUEST_TIMEOUT_MS = 10_000;

export class QuestionError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export type Question = {
  id: number;
  title: string;
  body: string;
  author_id: number;
  author: string;
  author_username: string;
  issue_number: number | null;
  issue_url: string | null;
  created_at: string;
};

export type PostingState = {
  configured: boolean;
  repo: string | null;
  repo_private: boolean | null;
  reason: string | null;
};

type GithubResult = {
  ok: boolean;
  status: number;
  data: unknown;
  error?: string;
  rateLimited: boolean;
};

type GithubIssue = {
  number?: unknown;
  html_url?: unknown;
};

async function github(
  method: "GET" | "POST",
  path: string,
  token: string,
  payload?: unknown,
): Promise<GithubResult> {
  try {
    const res = await fetch(API_BASE + path, {
      method,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "user-agent": "TeamPanel-Questions",
        "x-github-api-version": "2022-11-28",
        ...(payload === undefined ? {} : { "content-type": "application/json" }),
      },
      body: payload === undefined ? undefined : JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return {
      ok: res.ok,
      status: res.status,
      data,
      error: typeof (data as { message?: unknown })?.message === "string"
        ? String((data as { message: string }).message)
        : undefined,
      rateLimited: res.headers.get("x-ratelimit-remaining") === "0",
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : "GitHub nicht erreichbar.",
      rateLimited: false,
    };
  }
}

function githubFailure(result: GithubResult, action: string): QuestionError {
  if (result.status === 0) {
    return new QuestionError(
      502,
      "github_unreachable",
      "GitHub ist gerade nicht erreichbar. Bitte in einigen Minuten erneut versuchen.",
    );
  }
  if (result.status === 401) {
    return new QuestionError(
      502,
      "github_token",
      "Der GitHub-Token ist ungültig oder abgelaufen. Bitte GITHUB_TOKEN im Server erneuern.",
    );
  }
  if (result.status === 403) {
    if (result.rateLimited) {
      return new QuestionError(
        503,
        "github_rate_limit",
        "Das GitHub-Rate-Limit ist erreicht. Bitte später erneut versuchen.",
      );
    }
    return new QuestionError(
      502,
      "github_forbidden",
      "GitHub hat den Zugriff verweigert. Der Token braucht Schreibrecht für Issues (issues:write oder repo).",
    );
  }
  if (result.status === 404) {
    return new QuestionError(
      502,
      "github_not_found",
      "Repository oder Label wurde nicht gefunden. Bitte GITHUB_REPO und den Token-Zugriff prüfen.",
    );
  }
  if (result.status === 410) {
    return new QuestionError(
      502,
      "github_issues_disabled",
      "Issues sind in diesem Repository deaktiviert. Bitte in den GitHub-Einstellungen aktivieren.",
    );
  }
  if (result.status === 422) {
    return new QuestionError(
      502,
      "github_rejected",
      "GitHub hat die Anfrage abgelehnt" + (result.error ? ": " + result.error : "."),
    );
  }
  return new QuestionError(
    502,
    "github_error",
    `GitHub konnte ${action} nicht abschließen (Status ${result.status}).`,
  );
}

async function ensureLabel(repo: string, token: string, name: string): Promise<void> {
  const existing = await github("GET", `/repos/${repo}/labels/${encodeURIComponent(name)}`, token);
  if (existing.ok) return;
  // 404 heißt hier: Label fehlt (oder Repo fehlt). Das Anlegen zeigt, was zutrifft.
  if (existing.status !== 404) throw githubFailure(existing, `das Label „${name}“ zu lesen`);

  const created = await github("POST", `/repos/${repo}/labels`, token, {
    name,
    color: "1d76db",
    description: "Frage oder Idee aus dem TeamPanel",
  });
  // 422 = Label wurde parallel angelegt; das ist kein Fehler.
  if (created.ok || created.status === 422) return;
  throw githubFailure(created, `das Label „${name}“ anzulegen`);
}

const SELECT_QUESTIONS = `
  SELECT qs.id, qs.title, qs.body, qs.author_id, qs.issue_number, qs.issue_url, qs.created_at,
         m.display_name AS author, m.username AS author_username
  FROM questions qs JOIN members m ON m.id = qs.author_id
`;

function getQuestion(id: number): Question | null {
  return db.query<Question, [number]>(SELECT_QUESTIONS + " WHERE qs.id = ?").get(id) ?? null;
}

export function listQuestions(): Question[] {
  return db.query<Question, []>(SELECT_QUESTIONS + " ORDER BY qs.id DESC").all();
}

const POSTING_CACHE_MS = 30_000;
let cachedPostingState: { value: PostingState; at: number } | null = null;

export async function questionPostingState(): Promise<PostingState> {
  if (cachedPostingState && Date.now() - cachedPostingState.at < POSTING_CACHE_MS) {
    return cachedPostingState.value;
  }

  const token = (process.env.GITHUB_TOKEN || "").trim();
  if (!token) {
    const value: PostingState = {
      configured: false,
      repo: null,
      repo_private: null,
      reason: "GITHUB_TOKEN fehlt. Für den Fragen-Tab braucht der Server einen Token mit Schreibrecht für Issues.",
    };
    cachedPostingState = { value, at: Date.now() };
    return value;
  }

  const { repo } = await resolveRepo();
  if (!repo) {
    const value: PostingState = {
      configured: false,
      repo: null,
      repo_private: null,
      reason: "Kein GitHub-Repository erkannt. Bitte GITHUB_REPO setzen (z. B. Vxlancity/Team-Panel).",
    };
    cachedPostingState = { value, at: Date.now() };
    return value;
  }

  // Öffentliche Repos machen jede Frage öffentlich. Das muss vor dem Posten
  // sichtbar sein; bei fehlender Auskunft bleibt der Status bewusst "unbekannt".
  let repoPrivate: boolean | null = null;
  const info = await github("GET", `/repos/${repo}`, token);
  if (info.status === 401 || info.status === 404) {
    const value: PostingState = {
      configured: false,
      repo,
      repo_private: null,
      reason: info.status === 401
        ? "Der GitHub-Token ist ungültig oder abgelaufen."
        : "Repository nicht gefunden oder der Token hat keinen Zugriff darauf.",
    };
    cachedPostingState = { value, at: Date.now() };
    return value;
  }
  if (info.ok) {
    const privateFlag = (info.data as { private?: unknown })?.private;
    if (typeof privateFlag === "boolean") repoPrivate = privateFlag;
  }

  const value: PostingState = { configured: true, repo, repo_private: repoPrivate, reason: null };
  cachedPostingState = { value, at: Date.now() };
  return value;
}

export async function createQuestion(input: {
  title: string;
  body: string;
  member: { id: number; username: string; display_name: string };
  panelUrl: string;
}): Promise<Question> {
  const state = await questionPostingState();
  const token = (process.env.GITHUB_TOKEN || "").trim();
  if (!state.configured || !state.repo || !token) {
    throw new QuestionError(503, "github_not_configured", state.reason || "GitHub ist nicht konfiguriert.");
  }

  // Erst die Zeile anlegen, dann das Issue. So hinterlässt ein GitHub-Fehler
  // keine Frage im Panel, die nie ein Issue bekommen hat.
  const res = db.query(
    "INSERT INTO questions (title, body, author_id) VALUES (?, ?, ?)",
  ).run(input.title, input.body, input.member.id);
  const id = Number(res.lastInsertRowid);
  const discard = () => {
    try {
      db.query("DELETE FROM questions WHERE id = ? AND issue_url IS NULL").run(id);
    } catch (cleanupError) {
      console.error("Fragen-Tab: unvollständige Zeile konnte nicht entfernt werden", cleanupError);
    }
  };

  const panelUrl = input.panelUrl.replace(/\/+$/, "") + "/?view=questions";
  const issueBody = [
    input.body,
    "",
    "---",
    "**Aus dem TeamPanel**",
    `- Autor: **${input.member.display_name}** (Panel-Benutzername: ${input.member.username})`,
    "- Bereich: Fragen & Ideen",
    `- Panel: ${panelUrl}`,
  ].join("\n");

  let issueNumber: number;
  let issueUrl: string;
  try {
    for (const label of LABELS) await ensureLabel(state.repo, token, label);

    const created = await github("POST", `/repos/${state.repo}/issues`, token, {
      title: input.title,
      body: issueBody,
      labels: [...LABELS],
    });
    if (!created.ok) throw githubFailure(created, "das Issue anzulegen");

    const issue = created.data as GithubIssue;
    const number = typeof issue?.number === "number" ? issue.number : null;
    const url = typeof issue?.html_url === "string" ? issue.html_url : null;
    if (!number || !url) {
      throw new QuestionError(
        502,
        "github_invalid",
        "GitHub hat das Issue angelegt, aber keine gültige Nummer oder URL zurückgegeben.",
      );
    }
    issueNumber = number;
    issueUrl = url;
  } catch (err) {
    discard();
    throw err;
  }

  try {
    db.query("UPDATE questions SET issue_number = ?, issue_url = ? WHERE id = ?")
      .run(issueNumber, issueUrl, id);
  } catch (err) {
    console.error("Fragen-Tab: Issue angelegt, aber Panel-Zeile nicht aktualisiert", err);
    throw new QuestionError(
      500,
      "panel_db",
      `Das GitHub-Issue wurde angelegt (${issueUrl}), konnte aber nicht im Panel gespeichert werden.`,
    );
  }

  return getQuestion(id)!;
}
