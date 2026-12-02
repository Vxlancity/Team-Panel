const app = document.getElementById("app");

const state = {
  me: null,
  boot: null,
  view: "dashboard",
  tasks: [],
  filter: "assigned",
  search: "",
  labelFilter: "",
  toast: null,
  modal: null,
  teamsData: [],
  membersData: [],
  meetingsData: [],
  questionsData: [],
  questionsPosting: null,
  questionsError: "",
  questionDraft: null,
  update: null,
  updateLog: [],
  auth: null,
  settings: null,
};

/* ---------------- Helpers ---------------- */

async function api(path, options = {}) {
  const res = await fetch("/api" + path, {
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && state.me) {
      state.me = null;
      state.questionDraft = null;
      renderLogin();
    }
    // Server-Fehler tragen ihre Erklärung in `message` (Update) oder `error`.
    const error = new Error(data.message || data.error || "Anfrage fehlgeschlagen (" + res.status + ")");
    error.data = data;
    throw error;
  }
  return data;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "html") node.innerHTML = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else if (k === "value") node.value = v;
    else if (k === "checked") node.checked = !!v;
    else node.setAttribute(k, v);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/** Dezentes Wasserzeichen: Made by Vxlancity. */
function creditLine() {
  return el(
    "a",
    {
      href: "https://discord.com/users/1422272718459633664",
      target: "_blank",
      rel: "noopener noreferrer",
      title: "Vxlancity (@craftcore14) auf Discord",
    },
    "Vxlancity · Discord",
  );
}

/** Enter/Leertaste auf klickbaren Zeilen und Karten. */
function keyActivate(fn) {
  return (ev) => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      fn();
    }
  };
}

let fieldSeq = 0;

/** Label + Eingabe, per for/id verknüpft (Screenreader-freundlich). */
function field(labelText, control) {
  const id = control.id || "field-" + (++fieldSeq);
  control.id = id;
  return el(
    "div",
    { class: "field" },
    el("label", { for: id }, labelText),
    control,
  );
}

function initials(name) {
  return (name || "?").split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
}

/* Pixel-Icons im Minecraft-Stil (8x8-Raster, eine Zelle = ein Pixel). */
const PIXEL_ICONS = {
  dashboard: [
    "###..###",
    "###..###",
    "###..###",
    "........",
    "###..###",
    "###..###",
    "###..###",
    "........",
  ],
  board: [
    ".##..##.",
    ".##..##.",
    ".##..##.",
    ".##.....",
    ".##.....",
    ".##..##.",
    ".##..##.",
    "........",
  ],
  todos: [
    "........",
    ".......#",
    "......##",
    ".....##.",
    "#...##..",
    "##.##...",
    ".#####..",
    "..###...",
  ],
  teams: [
    "########",
    "#.#.#.#.",
    "########",
    "#......#",
    "#......#",
    "#......#",
    "#......#",
    "#......#",
  ],
  meetings: [
    "..####..",
    ".#....#.",
    "#..##..#",
    "#..##..#",
    "#..###.#",
    "#......#",
    ".#....#.",
    "..####..",
  ],
  members: [
    "...##...",
    "..####..",
    "..####..",
    "...##...",
    "..####..",
    ".######.",
    "########",
    "########",
  ],
  update: [
    "...##...",
    "..####..",
    ".######.",
    "########",
    "...##...",
    "...##...",
    "...##...",
    "...##...",
  ],
  inbox: [
    "........",
    "#......#",
    "#......#",
    "#......#",
    "#......#",
    "########",
    ".######.",
    "........",
  ],
  note: [
    "#######.",
    "#.....#.",
    "#.###.#.",
    "#.....#.",
    "#.###.#.",
    "#.....#.",
    "#######.",
    "........",
  ],
  questions: [
    "..####..",
    ".#....#.",
    "#......#",
    ".....##.",
    "....##..",
    "...##...",
    "........",
    "...##...",
  ],
  target: [
    "...##...",
    "..#..#..",
    ".#....#.",
    "#..##..#",
    "#..##..#",
    ".#....#.",
    "..#..#..",
    "...##...",
  ],
  settings: [
    "..####..",
    ".#....#.",
    "#..##..#",
    "#.####.#",
    "#.####.#",
    "#..##..#",
    ".#....#.",
    "..####..",
  ],
  discord: [
    "........",
    ".##..##.",
    "########",
    "########",
    "########",
    ".######.",
    "..#..#..",
    "........",
  ],
};

function pixelIcon(name) {
  const rows = PIXEL_ICONS[name] || PIXEL_ICONS.dashboard;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 " + rows[0].length + " " + rows.length);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.classList.add("pixel-icon");
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== "#") continue;
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", String(x));
      rect.setAttribute("y", String(y));
      rect.setAttribute("width", "1");
      rect.setAttribute("height", "1");
      rect.setAttribute("fill", "currentColor");
      svg.append(rect);
    }
  });
  return svg;
}

function when(iso) {
  if (!iso) return "";
  const d = new Date(iso.replace(" ", "T") + (iso.includes("Z") ? "" : "Z"));
  if (Number.isNaN(d.getTime())) return iso;
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "gerade eben";
  if (diff < 3600) return Math.floor(diff / 60) + " Min.";
  if (diff < 86400) return Math.floor(diff / 3600) + " Std.";
  if (diff < 604800) return Math.floor(diff / 86400) + " Tagen";
  return d.toLocaleDateString("de-DE");
}

/** Heutiges Datum als YYYY-MM-DD in der lokalen Zeitzone. */
function todayIso() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

function isOpenTask(task) {
  return task.status === "assigned" || task.status === "in_progress";
}

/** Offene Arbeit im weiteren Sinn: alles außer erledigt und abgelehnt. */
function isUnfinishedTask(task) {
  return task.status !== "done" && task.status !== "rejected";
}

/** Fälligkeit als kurzer Text; erledigte Aufgaben werden nie rot markiert. */
function dueInfo(due) {
  if (!due) return null;
  const target = new Date(due + "T00:00:00");
  const base = new Date(todayIso() + "T00:00:00");
  if (Number.isNaN(target.getTime())) return null;
  const days = Math.round((target - base) / 86400000);
  const dateLabel = target.toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: target.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
  if (days < 0) {
    const n = Math.abs(days);
    return { label: n === 1 ? "Gestern fällig" : "Überfällig · " + n + " Tage", cls: "due-late" };
  }
  if (days === 0) return { label: "Heute fällig", cls: "due-today" };
  if (days === 1) return { label: "Morgen fällig", cls: "due-soon" };
  if (days <= 7) return { label: "In " + days + " Tagen", cls: "due-soon" };
  return { label: "Fällig " + dateLabel, cls: "due-date" };
}

function dueChip(task) {
  const info = dueInfo(task.due_at);
  if (!info) return null;
  const closed = task.status === "done" || task.status === "rejected";
  if (closed) {
    const target = new Date(task.due_at + "T00:00:00");
    const label = target.toLocaleDateString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: target.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    });
    return el("span", { class: "due-chip due-date", title: "Fällig am " + task.due_at }, "Fällig " + label);
  }
  return el("span", { class: "due-chip " + info.cls, title: "Fällig am " + task.due_at }, info.label);
}

function labelChips(task) {
  return (task.labels || []).map((label) =>
    el("span", { class: "label-chip", title: "Label: " + label }, "#" + label));
}

function checklistChip(task) {
  if (!task.checklist_total) return null;
  const complete = task.checklist_done === task.checklist_total;
  return el(
    "span",
    { class: "check-chip" + (complete ? " complete" : ""), title: "Checkliste: " + task.checklist_done + " von " + task.checklist_total },
    "☑ " + task.checklist_done + "/" + task.checklist_total,
  );
}

function blockedChip(task) {
  if (!task.blocked) return null;
  const details = (task.blockers || []).length
    ? "Blockiert durch: " + task.blockers.map((b) => "#" + b.id + " " + b.title).join(", ")
    : "Durch eine Aufgabe außerhalb deiner Sicht blockiert.";
  return el("span", { class: "blocked-chip", title: details }, "Blockiert · " + task.blocked_count);
}

function toast(message, isError = false) {
  state.toast = { message, isError };
  render();
  setTimeout(() => {
    state.toast = null;
    render();
  }, 3200);
}

const STATUS_LABEL = {
  private: "Eigene",
  waiting: "Warteliste",
  assigned: "Zugewiesen",
  in_progress: "In Arbeit",
  done: "Erledigt",
  rejected: "Abgelehnt",
};

const EVENT_LABEL = {
  erstellt: "hat die Aufgabe erstellt",
  in_warteliste: "in die Warteliste gelegt",
  weitergeleitet: "weitergeleitet",
  zugewiesen: "zugewiesen",
  zurueck_in_warteliste: "zurück in die Warteliste",
  status: "Status geändert",
  kommentar: "kommentiert",
  bearbeitet: "bearbeitet",
  planung: "hat die Planung geändert",
  checkliste: "hat die Checkliste geändert",
  blockiert_durch: "blockiert durch",
  entblockt: "Blockierung entfernt",
};

function statusPill(status) {
  return el("span", { class: "pill " + status }, STATUS_LABEL[status] || status);
}

function priorityPill(p) {
  if (p === "normal" || p === "niedrig") return null;
  return el("span", { class: "pill " + p }, p);
}

/* ---------------- Login ---------------- */

function loginPoint(icon, text) {
  return el(
    "li",
    { class: "login-point" },
    el("span", { class: "lp-icon" }, pixelIcon(icon)),
    text,
  );
}

async function loadAuthConfig() {
  try {
    const res = await fetch("/api/auth/config", { credentials: "same-origin" });
    if (!res.ok) throw new Error();
    state.auth = await res.json();
  } catch {
    state.auth = null;
  }
}

const AUTH_FLASH = {
  "setup-required": ["Bitte schließe zuerst die Einrichtung ab.", true],
  "login-required": ["Bitte melde dich zuerst an.", true],
  "discord-disabled": ["Discord-Login ist nicht konfiguriert.", true],
  denied: ["Discord-Anmeldung abgebrochen.", true],
  state: ["Die Discord-Anmeldung ist abgelaufen. Bitte erneut versuchen.", true],
  "not_in_guild": ["Dein Discord-Konto ist nicht auf dem freigegebenen Server.", true],
  "link_session": ["Die Verknüpfung gehört zu einer anderen Sitzung. Bitte erneut anmelden.", true],
  "already_linked": ["Dieses Discord-Konto ist bereits mit einem anderen Mitglied verknüpft.", true],
  token: ["Discord hat die Anmeldung nicht bestätigt. Bitte erneut versuchen.", true],
  user: ["Das Discord-Profil konnte nicht geladen werden.", true],
  guilds: ["Die Discord-Serverliste konnte nicht geladen werden.", true],
  create: ["Das Discord-Konto konnte nicht angelegt werden.", true],
  error: ["Die Discord-Anmeldung ist fehlgeschlagen.", true],
  discord_linked: ["Discord erfolgreich verknüpft.", false],
};

function authBrand(panel) {
  return el(
    "div",
    { class: "brand" },
    el("div", { class: "brand-mark", "aria-hidden": "true" }),
    el(
      "div",
      {},
      el("div", { class: "brand-name", title: panel }, panel),
      el("div", { class: "brand-sub" }, "Team-Organisation & Aufgaben"),
    ),
  );
}

function authShell(card) {
  return el(
    "div",
    { class: "login-wrap" },
    el(
      "div",
      { class: "login-shell" },
      el(
        "section",
        { class: "login-hero" },
        el("div", { class: "eyebrow" }, el("span", { class: "live-dot" }), "SELF-HOSTED · TEAM PANEL"),
        el(
          "h1",
          { class: "login-title" },
          "Dein Team. ",
          el("span", { class: "accent" }, "Alles im Blick."),
        ),
        el(
          "p",
          { class: "login-lead" },
          "Aufgaben, Gruppen und Besprechungen – ein Login für alles, was euer Team bewegt.",
        ),
        el(
          "ul",
          { class: "login-points" },
          loginPoint("todos", "Eigene To-dos und Owner-Warteliste"),
          loginPoint("board", "Kanban-Board mit Drag & Drop"),
          loginPoint("update", "Update-Check direkt im Panel"),
        ),
        el("div", { class: "credit" }, "Made by ", creditLine()),
      ),
      card,
    ),
  );
}

function renderLogin() {
  if (state.auth?.setup_needed) return renderSetup();
  const discordEnabled = Boolean(state.auth?.discord?.enabled);
  const passwordLogin = state.auth?.password_login !== false;
  const panel = state.auth?.panel_name || "TeamPanel";

  const usernameInput = el("input", {
    name: "username",
    autocomplete: "username",
    required: "required",
    autofocus: passwordLogin ? "autofocus" : undefined,
  });
  const passwordInput = el("input", {
    name: "password", type: "password", autocomplete: "current-password", required: "required",
  });

  const form = passwordLogin
    ? el(
        "form",
        {
          onsubmit: async (ev) => {
            ev.preventDefault();
            const formEl = ev.currentTarget;
            const button = formEl.querySelector("button");
            button.disabled = true;
            try {
              const member = await api("/login", {
                method: "POST",
                body: { username: formEl.username.value, password: formEl.password.value },
              });
              state.me = member;
              state.questionDraft = null;
              state.questionsError = "";
              if (state.auth) state.auth.setup_needed = false;
              await loadBoot();
              const pending = takePendingView();
              const wanted = canSeeView(viewFromPath() || "") ? viewFromPath() : pending;
              if (wanted && wanted !== "dashboard" && canSeeView(wanted)) {
                await openView(wanted);
              } else {
                state.view = "dashboard";
                syncViewUrl();
              }
              await refreshTasks();
              render();
            } catch (err) {
              toast(err.message, true);
              button.disabled = false;
            }
          },
        },
        field("Benutzername", usernameInput),
        field("Passwort", passwordInput),
        el("button", { class: "primary", type: "submit" }, "Anmelden"),
      )
    : null;

  const card = el(
    "div",
    { class: "login-card" },
    authBrand(panel),
    el(
      "p",
      { class: "login-sub" },
      discordEnabled
        ? "Melde dich mit Discord an. Der Zugang ist auf Mitglieder des freigegebenen Servers begrenzt."
        : "Melde dich an, um Aufgaben, Gruppen und Besprechungen zu verwalten.",
    ),
    discordEnabled
      ? el(
          "button",
          {
            class: "primary discord-login",
            type: "button",
            onclick: () => { location.href = "/api/auth/discord"; },
          },
          pixelIcon("discord"),
          "Mit Discord anmelden",
        )
      : null,
    discordEnabled && passwordLogin
      ? el("div", { class: "login-divider" }, el("span", {}, "oder lokal anmelden"))
      : null,
    form,
    el(
      "div",
      { class: "hero-hint" },
      discordEnabled
        ? "Beim ersten Discord-Login entsteht ein Panel-Konto. Owner-Rechte werden über DISCORD_OWNER_ID vergeben."
        : "Nur für Teammitglieder. Die Ersteinrichtung legt den Owner fest.",
    ),
  );

  app.replaceChildren(authShell(card));
  if (state.toast) app.append(toastNode());
}

function renderSetup() {
  const panel = state.auth?.panel_name || "Team";
  // Discord kann vor der Ersteinrichtung noch nicht per Login angebunden werden.
  // Wer es schon im Egg eingetragen hat, bekommt die Owner-Verknüpfung direkt.
  const discordFirstOwner = Boolean(state.auth?.discord?.enabled);
  const panelInput = el("input", {
    name: "panel_name", maxlength: "60", required: "required", value: panel, autofocus: "autofocus",
  });
  const displayInput = el("input", {
    name: "display_name", maxlength: "40", required: "required", autocomplete: "name",
  });
  const usernameInput = el("input", {
    name: "username", autocomplete: "username", required: "required",
  });
  const passwordInput = el("input", {
    name: "password", type: "password", autocomplete: "new-password", required: "required", minlength: "8",
  });
  const confirmInput = el("input", {
    name: "password_confirm", type: "password", autocomplete: "new-password", required: "required", minlength: "8",
  });

  const form = el(
    "form",
    {
      class: "login-card setup-card",
      onsubmit: async (ev) => {
        ev.preventDefault();
        const formEl = ev.currentTarget;
        if (formEl.password.value !== formEl.password_confirm.value) {
          toast("Die Passwörter stimmen nicht überein.", true);
          return;
        }
        const button = formEl.querySelector("button");
        button.disabled = true;
        try {
          const created = await api("/setup", {
            method: "POST",
            body: {
              panel_name: formEl.panel_name.value,
              display_name: formEl.display_name.value,
              username: formEl.username.value,
              password: formEl.password.value,
              password_confirm: formEl.password_confirm.value,
            },
          });
          state.me = created;
          state.questionDraft = null;
          state.questionsError = "";
          if (state.auth) {
            state.auth.setup_needed = false;
            state.auth.panel_name = created.panel_name;
          }
          await loadBoot();
          await refreshTasks();
          const pending = takePendingView();
          const wanted = canSeeView(viewFromPath() || "") ? viewFromPath() : pending;
          if (wanted && wanted !== "dashboard" && canSeeView(wanted)) {
            await openView(wanted);
            toast("Panel eingerichtet.");
          } else if (discordFirstOwner) {
            state.view = "settings";
            syncViewUrl();
            await loadSettings();
            toast("Panel eingerichtet.");
          } else {
            state.view = viewFromPath() || "dashboard";
            syncViewUrl();
            toast("Panel eingerichtet. Die Discord-Anmeldung richtest du unter Admin ein.");
          }
        } catch (err) {
          toast(err.message, true);
          button.disabled = false;
        }
      },
    },
    authBrand(panel),
    el("h2", { class: "setup-title" }, "Panel einrichten"),
    el(
      "p",
      { class: "login-sub" },
      "Lege den Panel-Namen und den ersten Owner fest. Dieses Konto hat alle Rechte.",
    ),
    field("Panel-Name", panelInput),
    field("Dein Anzeigename", displayInput),
    field("Benutzername", usernameInput),
    field("Passwort", passwordInput),
    field("Passwort wiederholen", confirmInput),
    el("button", { class: "primary", type: "submit" }, "Panel einrichten"),
    el(
      "div",
      { class: "hero-hint" },
      discordFirstOwner
        ? "Discord-Login ist aktiv. Nach der Einrichtung kannst du dein Konto unter Admin → Discord verknüpfen."
        : "Den Panel-Namen änderst du später in den Einstellungen; die Discord-Anmeldung richtest du dort ebenfalls ein.",
    ),
  );

  app.replaceChildren(authShell(form));
  if (state.toast) app.append(toastNode());
}

/* ---------------- Daten ---------------- */

async function loadBoot() {
  const res = await fetch("/api/me", { credentials: "same-origin" });
  const data = await res.json();
  if (!data.member) {
    state.me = null;
    state.boot = null;
    return;
  }
  state.me = data.member;
  state.boot = await api("/bootstrap?today=" + todayIso());
}

/** Laedt alle sichtbaren Aufgaben; Liste und Board filtern clientseitig. */
async function refreshTasks() {
  const data = await api("/tasks?view=all&today=" + todayIso());
  state.tasks = data.tasks;
  if (state.boot && data.counts) state.boot.counts = data.counts;
}

/** Ist die Aufgabe mir zugewiesen (Person oder meine Gruppe)? */
function isMine(task) {
  const boot = state.boot || {};
  if (boot.member && task.assignee_id === boot.member.id) return true;
  const myTeams = (boot.teams || []).map((t) => t.id);
  return task.team_id !== null && task.team_id !== undefined && myTeams.includes(task.team_id);
}

/** Hat die Aufgabe ein Ziel (Person oder Gruppe)? */
function hasTaskTarget(task) {
  return (task.assignee_id !== null && task.assignee_id !== undefined) ||
    (task.team_id !== null && task.team_id !== undefined);
}

/**
 * Verschieben darf nur das Ziel: die zugewiesene Person, ein Mitglied der
 * zugewiesenen Gruppe oder ein Owner. Private Aufgaben ohne Ziel gehören ihrem
 * Ersteller. Wartende Aufgaben entscheidet ausschließlich der Owner.
 */
function canMoveTask(task) {
  const boot = state.boot || {};
  if (!boot.member) return false;
  if (boot.is_owner) return true;
  if (task.status === "waiting") return false;
  const myTeams = (boot.teams || []).map((team) => team.id);
  if (task.assignee_id === boot.member.id) return true;
  if (task.team_id !== null && task.team_id !== undefined && myTeams.includes(task.team_id)) return true;
  return !hasTaskTarget(task) && task.creator_id === boot.member.id && task.personal === 1;
}

function filteredTasks() {
  const boot = state.boot || {};
  const q = (state.search || "").trim().toLowerCase();
  let list = state.tasks || [];
  if (q) {
    list = list.filter((t) =>
      (t.title + " " + t.description + " " + t.reporter + " " + t.creator + " " + (t.assignee || "") +
        " " + (t.labels || []).join(" ")).toLowerCase().includes(q),
    );
  }
  if (state.labelFilter) {
    list = list.filter((t) => (t.labels || []).includes(state.labelFilter));
  }
  switch (state.filter) {
    case "assigned":
      return list.filter((t) => isOpenTask(t) && isMine(t));
    case "waiting":
      return list.filter((t) => t.status === "waiting");
    case "mine":
      return list.filter((t) => t.creator_id === boot.member?.id);
    case "done":
      return list.filter((t) => t.status === "done" || t.status === "rejected");
    case "overdue":
      return list
        .filter((t) => isUnfinishedTask(t) && Boolean(t.due_at && t.due_at < todayIso()))
        .sort((a, b) => String(a.due_at).localeCompare(String(b.due_at)) || a.id - b.id);
    default:
      return list;
  }
}

async function reload() {
  await loadBoot();
  if (!state.me) return renderLogin();
  await refreshTasks();
  render();
}

async function loadTeams() {
  const data = await api("/teams");
  state.teamsData = data.teams;
}

async function loadMembers() {
  const data = await api("/members");
  state.membersData = data.members;
}

async function loadMeetings() {
  const data = await api("/meetings");
  state.meetingsData = data.meetings;
}

async function loadQuestions() {
  try {
    const data = await api("/questions");
    state.questionsData = data.questions || [];
    state.questionsPosting = data.posting || null;
    state.questionsError = "";
  } catch (err) {
    state.questionsError = err.message;
    throw err;
  }
}

/* ---------------- URLs ---------------- */

/**
 * Jede Ansicht hat eine eigene Adresse. Ein Reload bleibt so auf der Ansicht
 * und Links wie /fragen lassen sich direkt teilen.
 */
const VIEW_ROUTES = {
  dashboard: "/",
  board: "/board",
  todos: "/aufgaben",
  teams: "/teamprofile",
  meetings: "/besprechungen",
  questions: "/fragen",
  members: "/mitglieder",
  settings: "/einstellungen",
  admin: "/admin",
  about: "/ueber",
};

function viewFromPath(pathname = location.pathname) {
  const clean = pathname.replace(/\/+$/, "").toLowerCase() || "/";
  for (const [view, route] of Object.entries(VIEW_ROUTES)) {
    if (route === clean) return view;
  }
  if (clean === "/index.html") return "dashboard";
  return null;
}

/** Hält die Adresszeile synchron zur Ansicht, ohne einen neuen History-Eintrag. */
function syncViewUrl() {
  const route = VIEW_ROUTES[state.view];
  if (!route || location.pathname === route) return;
  try {
    history.replaceState({ view: state.view }, "", route + location.hash);
  } catch {
    // Wenn History blockiert ist, bleibt die Seite einfach ohne URL-Update.
  }
}

const FALLBACK_QUESTION_REPO = "Vxlancity/Team-Panel";
const PENDING_VIEW_KEY = "tp_pending_view";
const PENDING_VIEW_COOKIE = "tp_pending_view";

function setPendingCookie(view = "questions") {
  if (!VIEW_ROUTES[view]) return;
  try {
    document.cookie = PENDING_VIEW_COOKIE + "=" + encodeURIComponent(view) + "; Path=/; Max-Age=600; SameSite=Lax";
  } catch {
    // Dann bleibt nur der direkte Weg über die aktuelle URL.
  }
}

function clearPendingCookie() {
  try {
    document.cookie = PENDING_VIEW_COOKIE + "=; Path=/; Max-Age=0; SameSite=Lax";
  } catch {
    // ignorieren
  }
}

function readPendingCookie() {
  try {
    for (const part of document.cookie.split(";")) {
      const [name, value] = part.trim().split("=");
      if (name !== PENDING_VIEW_COOKIE || !value) continue;
      const view = decodeURIComponent(value);
      if (VIEW_ROUTES[view]) return view;
    }
  } catch {
    // ignorieren
  }
  return null;
}

function rememberPendingView(view = "questions") {
  if (!VIEW_ROUTES[view]) return;
  try {
    sessionStorage.setItem(PENDING_VIEW_KEY, view);
  } catch {
    // Privater Modus/Storage blockiert: Cookie als Fallback.
    setPendingCookie(view);
  }
}

function takePendingView() {
  try {
    const value = sessionStorage.getItem(PENDING_VIEW_KEY);
    if (value) sessionStorage.removeItem(PENDING_VIEW_KEY);
    if (value && VIEW_ROUTES[value]) return value;
  } catch {
    // Cookie unten prüfen.
  }
  const fromCookie = readPendingCookie();
  if (fromCookie) clearPendingCookie();
  return fromCookie;
}

async function openQuestionsView() {
  state.view = "questions";
  syncViewUrl();
  try {
    await loadQuestions();
  } catch {
    // Der Fehler steht in state.questionsError und wird in der Ansicht gezeigt.
  }
}

/** Öffnet eine Ansicht, die über ihre URL aufgerufen wurde (Start oder Vor/Zurück). */
async function openView(view) {
  state.view = view || "dashboard";
  syncViewUrl();
  try {
    if (view === "questions") await loadQuestions();
    if (view === "teams") await loadTeams();
    if (view === "meetings") await loadMeetings();
    if (view === "members") await loadMembers();
    if (view === "settings") await loadSettings();
    if (view === "admin") await loadAdmin();
  } catch {
    // Fehler zeigen sich in der jeweiligen Ansicht bzw. im Toast des Ladens.
  }
  render();
}

async function loadSettings() {
  state.settings = await api("/settings");
}

async function loadUpdate() {
  try {
    state.update = await api("/update");
    syncUpdateBadge();
  } catch (err) {
    toast(err.message, true);
  }
}

async function loadAdmin() {
  await Promise.all([loadUpdate(), loadDiscordSettings()]);
}

async function loadDiscordSettings() {
  try {
    state.discord = await api("/settings/discord");
  } catch (err) {
    state.discord = { error: err.message };
  }
}

/** Hält Sidebar-Badge und Übersichts-Banner mit dem Update-Status synchron. */
function syncUpdateBadge() {
  if (!state.boot || !state.update) return;
  const u = state.update;
  state.boot.version = u.current || state.boot.version;
  state.boot.update = {
    available: Boolean(u.update_available),
    current: u.current,
    target_version: u.target_version,
    target_kind: u.target_kind,
    target_ref: u.target_ref,
    latest: u.latest ? u.latest.version : null,
    checked_at: u.checked_at,
    repo: u.repo,
    status: u.status,
    error: u.error,
  };
}

/* ---------------- Layout ---------------- */

function toastNode() {
  return el("div", { class: "toast" + (state.toast.isError ? " error" : "") }, state.toast.message);
}

const NAV = [
  { id: "dashboard", icon: "dashboard", label: "Übersicht" },
  { id: "board", icon: "board", label: "Board" },
  { id: "todos", icon: "todos", label: "Aufgaben" },
  { id: "teams", icon: "teams", label: "Teamprofile" },
  { id: "meetings", icon: "meetings", label: "Besprechungen" },
  { id: "questions", icon: "questions", label: "Fragen" },
  { id: "members", icon: "members", label: "Mitglieder" },
  { id: "settings", icon: "settings", label: "Einstellungen", ownerOnly: true },
  { id: "admin", icon: "update", label: "Admin", ownerOnly: true },
];

function sidebar() {
  const boot = state.boot;
  const badge = boot?.counts?.badge || 0;
  return el(
    "aside",
    { class: "sidebar" },
    el(
      "div",
      { class: "brand" },
      el("div", { class: "brand-mark", "aria-hidden": "true" }),
      el(
        "div",
        {},
        el("div", { class: "brand-name", title: boot?.panel_name || "TeamPanel" }, boot?.panel_name || "TeamPanel"),
        el("div", { class: "brand-sub" }, boot?.member?.display_name || ""),
      ),
    ),
    ...NAV.filter((item) => !item.ownerOnly || boot?.is_owner).map((item) =>
      el(
        "button",
        {
          class: "nav-item" + (state.view === item.id ? " active" : ""),
          onclick: async () => {
            if (state.view === item.id) return;
            state.view = item.id;
            syncViewUrl();
            render();
            if (item.id === "board") { await refreshTasks(); render(); }
            if (item.id === "todos") await reload();
            if (item.id === "teams") { await loadTeams(); render(); }
            if (item.id === "meetings") { await loadMeetings(); render(); }
            if (item.id === "questions") {
              try { await loadQuestions(); } catch { /* Fehler wird in der Ansicht gezeigt. */ }
              render();
            }
            if (item.id === "members") { await loadMembers(); render(); }
            if (item.id === "settings") { await loadSettings(); render(); }
            if (item.id === "admin") { await loadAdmin(); render(); }
          },
        },
        el("span", { class: "icon" }, pixelIcon(item.icon)),
        el("span", {}, item.label),
        item.id === "todos" && badge > 0 ? el("span", { class: "badge" }, badge) : null,
        item.id === "admin" && boot?.update?.available
          ? el("span", { class: "badge badge-warn" }, "1")
          : null,
      ),
    ),
    boot?.version
      ? el("div", { class: "small muted", style: "padding:8px 10px 0" }, "v" + boot.version)
      : null,
    el(
      "div",
      { class: "nav-extra" },
      el(
        "button",
        {
          class: "nav-item" + (state.view === "about" ? " active" : ""),
          onclick: () => openView("about"),
        },
        el("span", { class: "icon" }, pixelIcon("note")),
        el("span", { class: "nav-about-label", title: "Über TeamPanel" }, "Über"),
      ),
    ),
    el("div", { class: "nav-sep" }),
    el(
      "div",
      { class: "who" },
      el(
        "button",
        {
          class: "who-icon",
          type: "button",
          title: "Über TeamPanel",
          "aria-label": "Über TeamPanel",
          onclick: () => openView("about"),
        },
        "?",
      ),
      el("div", { class: "avatar" }, initials(boot?.member?.display_name)),
      el(
        "div",
        {},
        el("div", { class: "who-name" }, boot?.member?.display_name || ""),
        el("div", { class: "who-role" }, boot?.is_owner ? "Owner" : boot?.teams?.map((t) => t.name).join(", ") || "Mitglied"),
      ),
      el(
        "button",
        {
          class: "ghost small right",
          title: "Abmelden",
          onclick: async () => {
            await api("/logout", { method: "POST" });
            state.me = null;
            state.boot = null;
            state.questionDraft = null;
            state.questionsError = "";
            try { sessionStorage.removeItem(PENDING_VIEW_KEY); } catch { /* ignorieren */ }
            clearPendingCookie();
            await loadAuthConfig();
            renderLogin();
          },
        },
        "Abmelden",
      ),
    ),
    el("div", { class: "credit sidebar-credit" }, "Made by ", creditLine()),
  );
}

const VIEW_EYEBROW = {
  dashboard: "TEAMPANEL · ÜBERSICHT",
  board: "TEAMPANEL · BOARD",
  todos: "TEAMPANEL · AUFGABEN",
  teams: "TEAMPANEL · GRUPPEN",
  meetings: "TEAMPANEL · BESPRECHUNGEN",
  questions: "TEAMPANEL · FRAGEN",
  members: "TEAMPANEL · MITGLIEDER",
  settings: "TEAMPANEL · EINSTELLUNGEN",
  update: "TEAMPANEL · SYSTEM",
  about: "TEAMPANEL · ÜBER",
};

function topbar(title, actions = []) {
  return el(
    "div",
    { class: "topbar" },
    el(
      "div",
      { class: "topbar-title" },
      el("span", { class: "eyebrow" }, VIEW_EYEBROW[state.view] || "TEAMPANEL"),
      el("h1", {}, title),
    ),
    el("div", { class: "spacer" }),
    el("span", { class: "live-chip", title: "Panel erreichbar" }, el("span", { class: "live-dot" }), "ONLINE"),
    el(
      "button",
      { class: "ghost" + (state.view === "about" ? " is-active" : ""), type: "button", title: "Über TeamPanel", onclick: () => openView("about") },
      "Über",
    ),
    ...actions,
  );
}

const ISSUE_GUIDE_ID = "issue-guide";

function openIssueGuide(ev) {
  ev?.preventDefault();
  // Scrollen statt neu rendern – der Entwurf im Formular bleibt dabei erhalten.
  const guide = document.getElementById(ISSUE_GUIDE_ID);
  if (!guide) return;
  guide.open = true;
  guide.scrollIntoView({ behavior: "smooth", block: "center" });
  guide.focus({ preventScroll: true });
}

function render() {
  if (!state.me) return renderLogin();
  const view = state.view;
  const actions = view === "todos"
    ? [el("button", { class: "primary", onclick: () => openCreateTask() }, "+ Neue Aufgabe")]
    : view === "meetings"
      ? [el("button", { class: "primary", onclick: () => openCreateMeeting() }, "+ Besprechung")]
      : view === "questions"
        ? [el("button", { class: "ghost", onclick: openIssueGuide }, "Anleitung: Issue erstellen")]
        : [];

  const title = {
    dashboard: "Übersicht",
    board: "Board",
    todos: "Aufgaben",
    teams: "Teamprofile",
    meetings: "Besprechungen",
    questions: "Fragen & Ideen",
    about: "Über TeamPanel",
    members: "Mitglieder",
    settings: "Einstellungen",
    admin: "Administration",
  }[view];

  syncViewUrl();
  app.replaceChildren(
    el("div", { class: "shell" }, sidebar(), el("main", { class: "main" }, topbar(title, actions), el("div", { class: "content" }, viewContent()))),
  );
  if (state.toast) app.append(toastNode());
  if (state.modal) app.append(state.modal());
}

function viewContent() {
  switch (state.view) {
    case "dashboard": return dashboardView();
    case "board": return boardView();
    case "todos": return todosView();
    case "teams": return teamsView();
    case "meetings": return meetingsView();
    case "questions": return questionsView();
    case "members": return membersView();
    case "settings": return settingsView();
    case "admin": return adminView();
    case "about": return aboutView();
    default: return el("div");
  }
}

/* ---------------- Dashboard ---------------- */

function dashboardView() {
  const boot = state.boot || {};
  const c = boot.counts || {};
  const assigned = (state.tasks || [])
    .filter((t) => isOpenTask(t) && isMine(t))
    .sort((a, b) =>
      (a.due_at || "9999-12-31").localeCompare(b.due_at || "9999-12-31") || a.id - b.id)
    .slice(0, 6);
  const waiting = (boot.is_owner || boot.is_support)
    ? (state.tasks || []).filter((t) => t.status === "waiting").slice(0, 6)
    : [];
  const teams = boot.teams || [];
  const allTasks = state.tasks || [];
  const totalTasks = allTasks.length;
  const doneTasks = allTasks.filter((t) => t.status === "done").length;
  const openTasks = allTasks.filter((t) => t.status !== "done" && t.status !== "rejected").length;
  const percent = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;
  const level = 1 + Math.floor(doneTasks / 5);
  const firstName = (boot.member?.display_name || "").split(/\s+/)[0];

  return el(
    "div",
    { class: "grid", style: "gap:20px" },
    state.boot?.counts?.overdue
      ? el(
          "div",
          { class: "card notice warn" },
          el(
            "div",
            { class: "spread" },
            el(
              "div",
              {},
              el("b", {}, state.boot.counts.overdue + " überfällige Aufgabe" +
                (state.boot.counts.overdue === 1 ? "" : "n")),
              el("div", { class: "muted small" }, "Das Fälligkeitsdatum ist überschritten. Jetzt priorisieren."),
            ),
            el(
              "button",
              {
                class: "primary",
                onclick: async () => { state.view = "todos"; state.filter = "overdue"; syncViewUrl(); await reload(); },
              },
              "Ansehen",
            ),
          ),
        )
      : null,
    state.boot?.update?.available
      ? el(
          "div",
          { class: "card notice warn" },
          el(
            "div",
            { class: "spread" },
            el(
              "div",
              {},
              el("b", {}, "Update verfügbar: v" + (state.boot.update.target_version || state.boot.update.latest)),
              el("div", { class: "muted small" },
                "Installiert ist v" + state.boot.update.current + " – Changelog ansehen und aktualisieren."),
            ),
            el(
              "button",
              {
                class: "primary",
                onclick: async () => { state.view = "admin"; syncViewUrl(); await loadAdmin(); render(); },
              },
              "Ansehen",
            ),
          ),
        )
      : null,
    el(
      "section",
      { class: "hero" },
      el(
        "div",
        { class: "hero-main" },
        el("div", { class: "eyebrow" }, el("span", { class: "live-dot" }), "TEAM ONLINE"),
        el(
          "h2",
          { class: "hero-title" },
          "Willkommen zurück,",
          el("span", { class: "accent" }, firstName || "Team"),
        ),
        el(
          "p",
          { class: "hero-sub" },
          openTasks + " offene Aufgabe" + (openTasks === 1 ? "" : "n") + " im Panel" +
            (c.waiting ? " · " + c.waiting + " warten auf eine Entscheidung" : "") +
            ". Alles Wichtige für " + (boot.panel_name || "dein Team") + " auf einen Blick.",
        ),
        el(
          "div",
          { class: "level", title: "Team-Fortschritt: " + percent + " % der Aufgaben abgeschlossen" },
          el("span", { class: "level-badge" }, "TEAM LVL " + level),
          el(
            "div",
            {
              class: "level-bar",
              role: "progressbar",
              "aria-label": "Abgeschlossene Aufgaben",
              "aria-valuemin": "0",
              "aria-valuemax": "100",
              "aria-valuenow": String(percent),
            },
            el("div", { class: "level-fill", style: "width:" + percent + "%" }),
          ),
          el("span", { class: "level-text" }, doneTasks + "/" + totalTasks),
        ),
      ),
      el(
        "div",
        { class: "hero-stats" },
        heroStat("Zugewiesen", c.assigned || 0, "target"),
        heroStat("Warteliste", c.waiting || 0, "inbox"),
        heroStat("Eigene ToDos", c.mine || 0, "note"),
        heroStat("Erledigt", c.done || 0, "todos"),
      ),
    ),
    el(
      "div",
      { class: "grid cols-2" },
      el(
        "div",
        { class: "card" },
        el("h2", {}, "Deine nächsten Aufgaben"),
        assigned.length
          ? el("div", { class: "list" }, ...assigned.map(taskRow))
          : el("div", { class: "empty" }, "Nichts offen. Gute Arbeit."),
        el("button", { class: "ghost small", style: "margin-top:12px", onclick: () => { state.view = "todos"; state.filter = "assigned"; syncViewUrl(); reload(); } }, "Alle anzeigen →"),
      ),
      el(
        "div",
        { class: "card" },
        el("h2", {}, "Warten auf Entscheidung"),
        waiting.length
          ? el("div", { class: "list" }, ...waiting.map(taskRow))
          : el("div", { class: "empty" }, "Die Warteliste ist leer."),
        el("div", { class: "flow", style: "margin-top:12px" },
          el("span", { class: "step" }, "Support legt an"),
          "→",
          el("span", { class: "step" }, "Owner entscheidet"),
          "→",
          el("span", { class: "step" }, "Dev bekommt ToDo"),
        ),
      ),
    ),
    el(
      "div",
      { class: "card" },
      el("h2", {}, "Deine Gruppen"),
      teams.length
        ? el("div", { class: "inline" }, ...teams.map((t) =>
            el("span", { class: "chip" },
              el("span", { class: "dot", style: "background:" + t.color }),
              t.name,
              t.is_lead ? el("span", { class: "muted small" }, "· Leitung") : null,
            ),
          ))
        : el("div", { class: "empty" }, "Du bist in keiner Gruppe."),
    ),
  );
}

function heroStat(label, value, icon) {
  return el(
    "div",
    { class: "hero-stat" },
    el("div", { class: "hstat-head" }, pixelIcon(icon), el("span", {}, label)),
    el("div", { class: "hstat-value" }, String(value)),
  );
}

/* ---------------- Board ---------------- */

const BOARD_COLUMNS = [
  { id: "inbox", title: "Eingang", statuses: ["waiting"], createTarget: "owner", hint: "Keine offenen Meldungen." },
  { id: "open", title: "Offen", statuses: ["private", "assigned"], createTarget: "self", hint: "Nichts offen." },
  { id: "progress", title: "In Bearbeitung", statuses: ["in_progress"], createTarget: "self", after: "in_progress", hint: "Nichts in Arbeit." },
  { id: "done", title: "Abgeschlossen", statuses: ["done", "rejected"], createTarget: "self", after: "done", hint: "Noch nichts abgeschlossen." },
];

function boardColumns() {
  const boot = state.boot || {};
  // Die Warteliste sehen nur Owner und Support.
  return BOARD_COLUMNS.filter((col) => col.id !== "inbox" || boot.is_owner || boot.is_support);
}

function boardView() {
  const boot = state.boot || {};
  const tasks = state.tasks || [];
  const columns = boardColumns();
  const openCount = tasks.filter((t) => t.status !== "done" && t.status !== "rejected").length;
  const teamName = boot.panel_name || "Team";

  return el(
    "div",
    { class: "board" },
    el(
      "div",
      { class: "board-head" },
      el(
        "div",
        {},
        el(
          "div",
          { class: "crumb" },
          el("span", {}, "Startseite"),
          el("span", { class: "crumb-sep" }, "›"),
          el("span", {}, "Aufgaben"),
          el("span", { class: "crumb-sep" }, "›"),
          el("b", {}, "Board"),
        ),
        el("div", { class: "board-title" }, teamName, el("span", { class: "muted" }, " · Board")),
      ),
      el(
        "div",
        { class: "board-actions" },
        el("span", { class: "counter-pill", title: "offen / gesamt" }, el("span", { class: "counter-dot" }), openCount + " / " + tasks.length),
        el("span", { class: "ghost-pill" }, (boot.members ? boot.members.length : 0) + " Mitglieder"),
        el("button", { class: "ghost-pill", onclick: async () => { state.view = "todos"; syncViewUrl(); await reload(); } }, "Liste"),
        el("button", { class: "primary", onclick: () => openCreateTask() }, "+ Neue Aufgabe"),
      ),
    ),
    el(
      "div",
      { class: "board-cols" },
      ...columns.map((col) => boardColumn(col, tasks.filter((t) => col.statuses.includes(t.status)))),
    ),
  );
}

function boardColumn(col, tasks) {
  const node = el(
    "div",
    { class: "bcol bcol-" + col.id },
    el(
      "div",
      { class: "bcol-head" },
      el("span", { class: "bcol-title" }, col.title),
      el("span", { class: "bcol-count" }, tasks.length),
    ),
    el(
      "button",
      { class: "bcol-add", onclick: () => openCreateTask({ target: col.createTarget, after: col.after }) },
      el("span", { class: "plus" }, "+"),
      "Neue Aufgabe",
    ),
    el(
      "div",
      { class: "bcards" },
      ...(tasks.length ? tasks.map(boardCard) : [el("div", { class: "bcol-empty" }, col.hint || "Nichts hier.")]),
    ),
  );

  node.addEventListener("dragover", (ev) => {
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = "move";
    node.classList.add("drop");
  });
  node.addEventListener("dragleave", (ev) => {
    if (!node.contains(ev.relatedTarget)) node.classList.remove("drop");
  });
  node.addEventListener("drop", async (ev) => {
    ev.preventDefault();
    node.classList.remove("drop");
    const id = Number(ev.dataTransfer.getData("text/plain"));
    const task = (state.tasks || []).find((t) => t.id === id);
    if (task) await moveTaskToColumn(task, col);
  });

  return node;
}

/** Statuswechsel mit Neuladen – von Dialog und Board gemeinsam genutzt. */
async function changeStatus(task, status, doneMessage) {
  try {
    await api("/tasks/" + task.id + "/status", { method: "POST", body: { status } });
    await refreshTasks();
    await openTask(task.id, true);
    if (doneMessage) toast(doneMessage);
  } catch (err) {
    toast(err.message, true);
  }
}

function boardCard(task) {
  const movable = canMoveTask(task);
  const card = el(
    "div",
    {
      class: "bcard" + (movable ? "" : " locked"),
      draggable: movable ? "true" : undefined,
      title: movable ? undefined : hasTaskTarget(task)
        ? "Nur die zugewiesene Person oder Gruppe kann diese Aufgabe verschieben."
        : "Diese Aufgabe kann nur ein Owner verschieben.",
      "data-id": task.id,
      role: "button",
      tabindex: "0",
      onclick: () => openTask(task.id),
      onkeydown: keyActivate(() => openTask(task.id)),
    },
    el("div", { class: "bcard-title" }, task.title),
    el(
      "div",
      { class: "bcard-meta" },
      dueChip(task),
      blockedChip(task),
      checklistChip(task),
      el("span", { class: "mini-chip" }, task.category),
      task.priority === "hoch" || task.priority === "dringend"
        ? el("span", { class: "mini-chip prio-" + task.priority }, task.priority)
        : null,
      ...labelChips(task),
      task.team ? el("span", { class: "mini-chip" }, task.team) : null,
      task.status === "private" ? el("span", { class: "mini-chip" }, "eigenes") : null,
      task.status === "rejected" ? el("span", { class: "mini-chip prio-dringend" }, "abgelehnt") : null,
    ),
    el(
      "div",
      { class: "bcard-foot" },
      task.assignee
        ? el(
            "span",
            { class: "assignee" },
            el("span", { class: "avatar-mini" }, initials(task.assignee)),
            el("span", { class: "name" }, task.assignee),
          )
        : el(
            "span",
            { class: "assignee muted" },
            el("span", { class: "avatar-mini ghost" }, initials(task.creator)),
            el("span", { class: "name" }, "von " + task.creator),
          ),
      el("span", { class: "spacer" }),
      el(
        "span",
        { class: "bcard-time" },
        (task.comment_count ? task.comment_count + " Komm. · " : "") + when(task.updated_at),
      ),
    ),
  );

  if (movable) {
    card.addEventListener("dragstart", (ev) => {
      ev.dataTransfer.setData("text/plain", String(task.id));
      ev.dataTransfer.effectAllowed = "move";
      card.classList.add("dragging");
    });
    card.addEventListener("dragend", () => card.classList.remove("dragging"));
  }

  return card;
}

async function moveTaskToColumn(task, col) {
  if (col.statuses.includes(task.status)) return;

  // Wartende Aufgaben gehören dem Owner: erst zuweisen, dann verschieben.
  if (task.status === "waiting") {
    if (!(state.boot && state.boot.is_owner)) {
      toast("Nur Owner können Aufgaben aus der Warteliste zuweisen.", true);
      return;
    }
    toast("Aufgabe aus der Warteliste braucht ein Ziel – bitte im Dialog zuweisen.");
    openTask(task.id);
    return;
  }
  if (!canMoveTask(task)) {
    toast(
      hasTaskTarget(task)
        ? "Nur die zugewiesene Person oder Gruppe kann diese Aufgabe verschieben."
        : "Diese Aufgabe kann nur ein Owner verschieben.",
      true,
    );
    return;
  }
  if (col.id === "inbox" && !(state.boot && state.boot.is_owner)) {
    toast("Nur Owner können Aufgaben in die Warteliste legen.", true);
    return;
  }

  let status;
  if (col.id === "inbox") status = "waiting";
  else if (col.id === "open") {
    status = task.assignee_id || task.team_id ? "assigned" : task.personal === 1 ? "private" : "waiting";
  }
  else if (col.id === "progress") status = "in_progress";
  else status = "done";

  try {
    await api("/tasks/" + task.id + "/status", { method: "POST", body: { status } });
    await refreshTasks();
    render();
  } catch (err) {
    toast(err.message, true);
    await refreshTasks();
    render();
  }
}

/* ---------------- Aufgaben ---------------- */

function todosView() {
  const filters = [
    ["assigned", "Mir zugewiesen"],
    ["overdue", "Überfällig"],
    ["waiting", "Owner-Warteliste"],
    ["mine", "Meine eigenen"],
    ["all", "Alle sichtbaren"],
    ["done", "Erledigt"],
  ];

  const search = el("input", {
    placeholder: "Suchen (Titel, Beschreibung, Melder)…",
    value: state.search,
    class: "todos-search",
    "aria-label": "Aufgaben durchsuchen",
    oninput: (ev) => {
      state.search = ev.target.value;
    },
    onkeydown: (ev) => {
      if (ev.key === "Enter") render();
    },
  });

  const counts = state.boot?.counts || {};
  const allLabels = [...new Set((state.tasks || []).flatMap((t) => t.labels || []))]
    .sort((a, b) => a.localeCompare(b, "de"));
  if (state.labelFilter && !allLabels.includes(state.labelFilter)) state.labelFilter = "";
  const labelFilter = allLabels.length
    ? el(
        "select",
        {
          class: "todos-label",
          "aria-label": "Nach Label filtern",
          onchange: (ev) => { state.labelFilter = ev.target.value; render(); },
        },
        el("option", { value: "" }, "Alle Labels"),
        ...allLabels.map((label) =>
          el("option", { value: label, selected: state.labelFilter === label }, "#" + label)),
      )
    : null;

  return el(
    "div",
    { class: "stack", style: "gap:16px" },
    el(
      "div",
      { class: "spread todos-head" },
      el("div", { class: "tabs", style: "margin:0" },
        ...filters.map(([id, label]) =>
          el(
            "button",
            {
              class: "tab" + (state.filter === id ? " active" : ""),
              onclick: async () => {
                state.filter = id;
                await refreshTasks();
                render();
              },
            },
            label,
            id === "assigned" && counts.assigned ? el("span", { class: "badge", style: "margin-left:6px" }, counts.assigned) : null,
            id === "overdue" && counts.overdue ? el("span", { class: "badge badge-warn", style: "margin-left:6px" }, counts.overdue) : null,
            id === "waiting" && counts.waiting ? el("span", { class: "badge badge-warn", style: "margin-left:6px" }, counts.waiting) : null,
          ),
        ),
      ),
      el("div", { class: "todos-tools" }, search, labelFilter),
    ),
    el(
      "div",
      { class: "card" },
      (() => {
        const list = filteredTasks();
        return list.length
          ? el("div", { class: "list" }, ...list.map(taskRow))
          : el("div", { class: "empty" }, "Keine Aufgaben in dieser Liste.");
      })(),
    ),
    el(
      "div",
      { class: "card" },
      el("h3", {}, "So funktioniert es"),
      el("div", { class: "flow" },
        el("span", { class: "step" }, "1. Eigene ToDo oder Meldung an Owner"),
        "→",
        el("span", { class: "step" }, "2. Owner-Warteliste"),
        "→",
        el("span", { class: "step" }, "3. Owner weist Person oder Gruppe zu"),
        "→",
        el("span", { class: "step" }, "4. Erledigt"),
      ),
      el("div", { class: "muted small", style: "margin-top:8px" },
        "Jedes Mitglied kann eigene ToDos anlegen und Aufgaben an die Owner-Warteliste schicken. Nur Owner leiten daraus zugewiesene Aufgaben weiter.",
      ),
    ),
  );
}

function taskRow(task) {
  return el(
    "div",
    { class: "row", role: "button", tabindex: "0", onclick: () => openTask(task.id), onkeydown: keyActivate(() => openTask(task.id)) },
    el(
      "div",
      { class: "grow" },
      el("div", { class: "title" }, task.title),
      el(
        "div",
        { class: "meta" },
        statusPill(task.status),
        priorityPill(task.priority),
        dueChip(task),
        blockedChip(task),
        checklistChip(task),
        ...labelChips(task),
        el("span", {}, task.category),
        task.assignee ? el("span", {}, "→ " + task.assignee) : null,
        task.team ? el("span", {}, "→ " + task.team) : null,
        task.reporter ? el("span", {}, "gemeldet von " + task.reporter) : null,
        el("span", {}, "von " + task.creator),
        task.comment_count ? el("span", {}, task.comment_count + " Kommentare") : null,
        el("span", {}, when(task.updated_at)),
      ),
    ),
  );
}

/* ---------------- Modal: Aufgabe ---------------- */

function modalBox(title, bodyNodes, footNodes) {
  return el(
    "div",
    {
      class: "overlay",
      onclick: (ev) => {
        if (ev.target === ev.currentTarget) closeModal();
      },
    },
    el(
      "div",
      { class: "modal" },
      el("div", { class: "modal-head" }, el("h2", {}, title),
        el("button", { class: "ghost small", onclick: closeModal, title: "Schließen" }, "✕")),
      el("div", { class: "modal-body" }, ...bodyNodes),
      footNodes ? el("div", { class: "modal-foot" }, ...footNodes) : null,
    ),
  );
}

async function closeModal() {
  state.modal = null;
  try {
    if (state.me) await refreshTasks();
  } catch {
    /* Daten bleiben vom letzten Stand */
  }
  render();
}

async function openTask(id, keepPosition = false, focusKey = null) {
  // Bei Aktionen im Dialog (Haken, Checkliste, Blocker) Scrollposition und
  // Fokus retten – sonst springt der lange Dialog nach jeder Änderung nach oben.
  const bodyBefore = keepPosition ? document.querySelector(".modal .modal-body") : null;
  const scrollTop = bodyBefore ? bodyBefore.scrollTop : 0;
  const active = keepPosition ? document.activeElement : null;
  const focusLabel = active && active.getAttribute ? active.getAttribute("aria-label") : null;
  const activeKey = active && active.getAttribute ? active.getAttribute("data-focus-key") : null;
  try {
    const data = await api("/tasks/" + id);
    state.modal = () => taskModal(data);
    render();
    if (keepPosition) {
      const bodyAfter = document.querySelector(".modal .modal-body");
      if (bodyAfter) bodyAfter.scrollTop = scrollTop;
      const wantedKey = focusKey || activeKey;
      if (wantedKey) {
        const target = document.querySelector('.modal [data-focus-key="' + CSS.escape(String(wantedKey)) + '"]');
        if (target) target.focus({ preventScroll: true });
      } else if (focusLabel) {
        const target = [...document.querySelectorAll(".modal [aria-label]")]
          .find((node) => node.getAttribute("aria-label") === focusLabel);
        if (target) target.focus({ preventScroll: true });
      }
    }
  } catch (err) {
    toast(err.message, true);
  }
}

function taskModal(data) {
  const task = data.task;
  const boot = state.boot;
  const isOwner = boot.is_owner;
  const members = boot.members || [];
  const teams = boot.all_teams || [];
  const canWork = Boolean(data.can_work);
  const canEdit = Boolean(data.can_edit);
  const canDelete = Boolean(data.can_delete);

  const body = [
    el(
      "div",
      { class: "inline", style: "margin-bottom:14px" },
      statusPill(task.status),
      priorityPill(task.priority),
      dueChip(task),
      blockedChip(task),
      ...labelChips(task),
      el("span", { class: "chip" }, task.category),
      task.ticket ? el("span", { class: "chip" }, "Ticket: " + task.ticket) : null,
      el("span", { class: "chip" }, "von " + task.creator),
      task.assignee ? el("span", { class: "chip" }, "→ " + task.assignee) : null,
      task.team ? el("span", { class: "chip" }, "→ Gruppe " + task.team) : null,
    ),
    task.description ? el("p", { style: "white-space:pre-wrap;line-height:1.55" }, task.description) : el("p", { class: "muted" }, "Keine Beschreibung."),
    task.reporter ? el("p", { class: "muted small" }, "Gemeldet von: ", el("b", {}, task.reporter)) : null,
    !canWork && !canEdit && !isOwner && task.status !== "waiting"
      ? el("div", { class: "muted small", style: "margin-bottom:12px" },
          hasTaskTarget(task)
            ? "Diese Aufgabe ist einer anderen Person oder Gruppe zugewiesen. Nur das Ziel kann sie bearbeiten."
            : "Diese Aufgabe wurde abgeschlossen. Nur Owner können sie wieder öffnen.")
      : null,
    task.blocked
      ? el(
          "div",
          { class: "card notice warn", style: "margin-top:12px;padding:12px 14px" },
          el("b", {}, "Blockiert. "),
          "Diese Aufgabe kann erst erledigt werden, wenn die Aufgaben unter „Blockiert durch“ abgeschlossen sind.",
        )
      : null,
  ];

  if (isOwner) {
    const assignTo = el(
      "select",
      { "aria-label": "Ziel auswählen" },
      el("option", { value: "" }, "— Ziel auswählen —"),
      el("optgroup", { label: "Person" }, ...members.map((m) =>
        el("option", { value: "m:" + m.id, selected: task.assignee_id === m.id }, m.display_name))),
      el("optgroup", { label: "Gruppe" }, ...teams.map((t) =>
        el("option", { value: "t:" + t.id, selected: task.team_id === t.id }, t.name))),
    );

    body.push(
      el(
        "div",
        { class: "card inset", style: "margin-top:16px" },
        el("h3", {}, "Weiterleiten (Owner)"),
        el("div", { class: "inline" },
          el("div", { style: "flex:1;min-width:200px" }, assignTo),
          el("button", {
            class: "primary",
            onclick: async () => {
              const value = assignTo.value;
              if (!value) return toast("Bitte ein Ziel auswählen.", true);
              const [kind, id] = value.split(":");
              try {
                await api("/tasks/" + task.id + "/assign", {
                  method: "POST",
                  body: kind === "m" ? { member_id: Number(id) } : { team_id: Number(id) },
                });
                toast("Weitergeleitet.");
                await refreshTasks();
                await openTask(task.id, true);
              } catch (err) { toast(err.message, true); }
            },
          }, "Zuweisen"),
        ),
        el("div", { class: "muted small", style: "margin-top:8px" },
          "Zuweisen schickt die Aufgabe aus der Warteliste in die ToDo-Liste der Person oder Gruppe. Discord-Ping folgt später über den Bot."),
      ),
    );
  }

  // ---------- Planung ----------
  if (canEdit) {
    const dueInput = el("input", { type: "date", value: task.due_at || "", "aria-label": "Fälligkeitsdatum" });
    const labelsInput = el("input", {
      value: (task.labels || []).join(", "),
      placeholder: "z. B. bug, backend",
      maxlength: "180",
      "aria-label": "Labels",
    });
    body.push(
      el(
        "div",
        { class: "card inset", style: "margin-top:16px" },
        el("h3", {}, "Planung"),
        el(
          "div",
          { class: "grid cols-2", style: "gap:12px" },
          field("Fällig am", dueInput),
          field("Labels (Komma-getrennt, max. 6)", labelsInput),
        ),
        el("button", {
          class: "small",
          "data-focus-key": "plan-save",
          onclick: async (ev) => {
            const button = ev.currentTarget;
            button.disabled = true;
            try {
              await api("/tasks/" + task.id + "/plan", {
                method: "POST",
                body: { due_at: dueInput.value, labels: labelsInput.value.split(",") },
              });
              toast("Planung gespeichert.");
              await refreshTasks();
              await openTask(task.id, true, "plan-save");
            } catch (err) {
              toast(err.message, true);
              button.disabled = false;
            }
          },
        }, "Planung speichern"),
      ),
    );
  }

  // ---------- Checkliste ----------
  {
    const items = data.checklist || [];
    const doneCount = items.filter((item) => item.done).length;
    const percent = items.length ? Math.round((doneCount / items.length) * 100) : 0;
    const itemList = items.length
      ? el(
          "div",
          { class: "checklist" },
          ...items.map((item) =>
            el(
              "div",
              { class: "check-item" + (item.done ? " done" : "") },
              el("input", {
                type: "checkbox",
                checked: item.done ? "checked" : undefined,
                disabled: canEdit ? undefined : "disabled",
                "aria-label": item.body,
                "data-focus-key": "check-" + item.id,
                onchange: async (ev) => {
                  const box = ev.currentTarget;
                  box.disabled = true;
                  try {
                    await api("/tasks/" + task.id + "/checklist/" + item.id, {
                      method: "POST",
                      body: { done: box.checked },
                    });
                    await refreshTasks();
                    await openTask(task.id, true, "check-" + item.id);
                  } catch (err) {
                    toast(err.message, true);
                    box.checked = Boolean(item.done);
                    box.disabled = false;
                  }
                },
              }),
              el("span", { class: "check-body" }, item.body),
              canEdit
                ? el("button", {
                    class: "ghost small check-del",
                    title: "Punkt löschen",
                    "aria-label": "Punkt löschen: " + item.body,
                    onclick: async () => {
                      try {
                        await api("/tasks/" + task.id + "/checklist/" + item.id, { method: "DELETE" });
                        await refreshTasks();
                        await openTask(task.id, true, "check-new");
                      } catch (err) { toast(err.message, true); }
                    },
                  }, "✕")
                : null,
            ),
          ),
        )
      : el("div", { class: "muted small" }, "Noch keine Punkte.");
    const addInput = el("input", {
      placeholder: "Neuer Punkt…",
      maxlength: "200",
      "aria-label": "Neuer Checklisten-Punkt",
      "data-focus-key": "check-new",
    });
    const addItem = async () => {
      if (!addInput.value.trim()) return;
      try {
        await api("/tasks/" + task.id + "/checklist", { method: "POST", body: { body: addInput.value } });
        await refreshTasks();
        await openTask(task.id, true, "check-new");
      } catch (err) { toast(err.message, true); }
    };
    addInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        addItem();
      }
    });

    body.push(
      el(
        "div",
        { class: "card inset", style: "margin-top:16px" },
        el(
          "div",
          { class: "spread" },
          el("h3", {}, "Checkliste"),
          el("span", { class: "muted small" }, doneCount + "/" + items.length),
        ),
        items.length
          ? el(
              "div",
              {
                class: "check-progress",
                role: "progressbar",
                "aria-label": "Checkliste abgeschlossen",
                "aria-valuemin": "0",
                "aria-valuemax": String(items.length),
                "aria-valuenow": String(doneCount),
              },
              el("div", { class: "check-progress-fill", style: "width:" + percent + "%" }),
            )
          : null,
        itemList,
        canEdit
          ? el("div", { class: "check-add" }, addInput, el("button", { class: "small", onclick: addItem }, "Hinzufügen"))
          : null,
      ),
    );
  }

  // ---------- Blockierende Abhängigkeiten ----------
  {
    const blockers = task.blockers || [];
    const hiddenBlockers = task.hidden_blockers || [];
    const hasOpenBlockers = blockers.some((blocker) =>
      blocker.status !== "done" && blocker.status !== "rejected") || hiddenBlockers.length > 0;
    const removeBlocker = async (blockerId) => {
      try {
        await api("/tasks/" + task.id + "/dependencies/" + blockerId, { method: "DELETE" });
        await refreshTasks();
        await openTask(task.id, true, "dep-add");
      } catch (err) { toast(err.message, true); }
    };
    const candidates = (state.tasks || []).filter((candidate) =>
      candidate.id !== task.id &&
      !blockers.some((blocker) => blocker.id === candidate.id) &&
      candidate.status !== "done" && candidate.status !== "rejected");
    const picker = canEdit && isUnfinishedTask(task) && candidates.length
      ? el(
          "select",
          { "aria-label": "Blockierende Aufgabe wählen" },
          el("option", { value: "" }, "— Aufgabe wählen —"),
          ...candidates.map((candidate) =>
            el("option", { value: String(candidate.id) }, "#" + candidate.id + " " + candidate.title)),
        )
      : null;

    body.push(
      el(
        "div",
        { class: "card inset", style: "margin-top:16px" },
        el("h3", {}, "Blockiert durch"),
        blockers.length || hiddenBlockers.length
          ? el(
              "div",
              { class: "dep-list" },
              ...blockers.map((blocker) =>
                el(
                  "div",
                  { class: "dep-item" + (blocker.status === "done" || blocker.status === "rejected" ? " resolved" : "") },
                  el("span", { class: "dep-title" }, "#" + blocker.id + " " + blocker.title),
                  statusPill(blocker.status),
                  canEdit
                    ? el("button", {
                        class: "ghost small",
                        title: "Blockierung entfernen",
                        "aria-label": "Blockierung entfernen: #" + blocker.id,
                        onclick: () => removeBlocker(blocker.id),
                      }, "✕")
                    : null,
                ),
              ),
              ...hiddenBlockers.map((blocker) =>
                el(
                  "div",
                  { class: "dep-item" },
                  el("span", { class: "dep-title" }, "Aufgabe #" + blocker.id + " · außerhalb deiner Sicht"),
                  el("span", { class: "pill waiting" }, "blockiert"),
                  canEdit
                    ? el("button", {
                        class: "ghost small",
                        title: "Blockierung entfernen",
                        "aria-label": "Blockierung entfernen: #" + blocker.id,
                        onclick: () => removeBlocker(blocker.id),
                      }, "✕")
                    : null,
                ),
              ),
            )
          : el("div", { class: "muted small" }, "Nicht blockiert."),
        hiddenBlockers.length
          ? el("div", { class: "muted small", style: "margin-top:8px" },
              "Diese Blockierung liegt außerhalb deiner Sicht. Als Bearbeiter kannst du sie hier entfernen.")
          : null,
        (task.status === "done" || task.status === "rejected") && hasOpenBlockers
          ? el("div", { class: "muted small", style: "margin-top:8px" },
              "Die Aufgabe ist bereits abgeschlossen. Diese Blockierungen greifen erst, wenn sie wieder geöffnet wird.")
          : null,
        picker
          ? el(
              "div",
              { class: "check-add", style: "margin-top:10px" },
              picker,
              el("button", {
                class: "small",
                "data-focus-key": "dep-add",
                onclick: async () => {
                  if (!picker.value) return;
                  try {
                    await api("/tasks/" + task.id + "/dependencies", {
                      method: "POST",
                      body: { depends_on_id: Number(picker.value) },
                    });
                    await refreshTasks();
                    await openTask(task.id, true, "dep-add");
                  } catch (err) { toast(err.message, true); }
                },
              }, "Hinzufügen"),
            )
          : null,
        el("div", { class: "muted small", style: "margin-top:8px" },
          "Eine blockierte Aufgabe kann erst erledigt werden, wenn alle blockierenden Aufgaben abgeschlossen oder abgelehnt sind."),
      ),
    );
  }

  // Kommentar + Arbeitsschritte
  const commentBox = el("textarea", { placeholder: "Kommentar schreiben…", "aria-label": "Kommentar" });

  const foot = [];
  // Eine wartende Aufgabe gehoert dem Owner – bis dahin gibt es hier nichts zu tun.
  if (canWork && task.status !== "done" && (task.status !== "waiting" || isOwner)) {
    foot.push(el("button", { onclick: () => changeStatus(task, "in_progress") }, "In Arbeit"));
    foot.push(el("button", { class: "primary", onclick: () => changeStatus(task, "done", "Erledigt.") }, "Erledigt"));
  }
  if (canWork && (task.status === "done" || task.status === "rejected")) {
    foot.push(el("button", {
      onclick: () => changeStatus(
        task,
        task.assignee_id || task.team_id ? "assigned" : task.personal === 1 ? "private" : "waiting",
      ),
    }, "Wieder öffnen"));
  }
  if (isOwner && task.status !== "waiting") {
    foot.push(el("button", { class: "ghost", onclick: () => changeStatus(task, "waiting") }, "Zurück in Warteliste"));
  }

  body.push(
    el("div", { class: "card inset", style: "margin-top:16px" },
      el("h3", {}, "Verlauf"),
      data.events.length
        ? el("div", { class: "timeline" }, ...data.events.map((e) =>
            el("div", { class: "timeline-item" },
              el("div", {}, el("b", {}, e.author), " ", EVENT_LABEL[e.kind] || e.kind,
                e.detail ? el("span", { class: "muted" }, " · ", e.detail) : null),
              el("div", { class: "when" }, when(e.created_at)),
            ),
          ))
        : el("div", { class: "muted small" }, "Noch nichts passiert."),
    ),
  );

  body.push(
    el("div", { class: "card inset", style: "margin-top:16px" },
      el("h3", {}, "Kommentare"),
      data.comments.length
        ? el("div", { class: "stack" }, ...data.comments.map((c) =>
            el("div", { class: "comment" },
              el("div", { class: "spread" },
                el("b", {}, c.author),
                el("span", { class: "muted small" }, when(c.created_at)),
              ),
              el("div", { style: "white-space:pre-wrap;margin-top:6px" }, c.body),
            ),
          ))
        : el("div", { class: "muted small", style: "margin-bottom:10px" }, "Noch keine Kommentare."),
      el("div", { style: "margin-top:10px" }, commentBox,
        el("button", {
          class: "small",
          style: "margin-top:8px",
          onclick: async () => {
            if (!commentBox.value.trim()) return;
            try {
              await api("/tasks/" + task.id + "/comments", { method: "POST", body: { body: commentBox.value } });
              await refreshTasks();
              await openTask(task.id, true);
            } catch (err) { toast(err.message, true); }
          },
        }, "Kommentar senden"),
      ),
    ),
  );

  if (canDelete) {
    foot.push(el("button", {
      class: "danger",
      onclick: async () => {
        if (!confirm("Aufgabe wirklich löschen?")) return;
        try {
          await api("/tasks/" + task.id, { method: "DELETE" });
          closeModal();
          await refreshTasks();
          render();
        } catch (err) { toast(err.message, true); }
      },
    }, "Löschen"));
  }

  return modalBox(task.title, body, foot);
}

/* ---------------- Modal: neue Aufgabe ---------------- */

function openCreateTask(preset = {}) {
  const boot = state.boot;
  const members = (boot.members || []).filter((m) => m.id !== boot.member.id);
  const teams = boot.all_teams || [];

  const title = el("input", { placeholder: "Kurz und klar: was ist zu tun?" });
  const description = el("textarea", { placeholder: "Details, Schritte zum Nachstellen, Links…" });
  const reporter = el("input", { placeholder: "Wer hat es gemeldet? (z. B. Member Alex)" });
  const ticket = el("input", { placeholder: "Ticket-/Anliegen-Nummer (optional)" });
  const due = el("input", { type: "date", "aria-label": "Fälligkeitsdatum" });
  const labels = el("input", {
    placeholder: "z. B. bug, backend",
    maxlength: "180",
    "aria-label": "Labels",
  });
  const category = el("select", {},
    ...["Allgemein", "Bug", "Feature", "Support", "Moderation", "Organisation"].map((c) => el("option", { value: c }, c)));
  const priority = el("select", {},
    ...[["niedrig", "Niedrig"], ["normal", "Normal"], ["hoch", "Hoch"], ["dringend", "Dringend"]]
      .map(([v, l]) => el("option", { value: v, selected: v === "normal" }, l)));

  const target = el("select", {},
    el("option", { value: "self" }, "Meine eigene ToDo (privat)"),
    el("option", { value: "owner" }, "An die Owner-Warteliste (Entscheidung nötig)"),
    el("optgroup", { label: "Direkt zuweisen (nur Owner)" },
      ...members.map((m) => el("option", { value: "m:" + m.id }, "Person: " + m.display_name)),
      ...teams.map((t) => el("option", { value: "t:" + t.id }, "Gruppe: " + t.name)),
    ),
  );

  if (!boot.is_owner) {
    // Nicht-Owner duerfen nur privat oder in die Warteliste
    target.querySelectorAll("optgroup").forEach((g) => g.remove());
  }
  if (preset.target) target.value = preset.target;

  state.modal = () => modalBox(
    "Neue Aufgabe",
    [
      field("Titel", title),
      field("Beschreibung", description),
      el("div", { class: "grid cols-2", style: "gap:12px" },
        field("Wohin?", target),
        field("Kategorie", category),
      ),
      el("div", { class: "grid cols-2", style: "gap:12px" },
        field("Priorität", priority),
        field("Gemeldet von", reporter),
      ),
      field("Ticket-Referenz", ticket),
      el("div", { class: "grid cols-2", style: "gap:12px" },
        field("Fällig am (optional)", due),
        field("Labels (Komma-getrennt, max. 6)", labels),
      ),
      el("div", { class: "muted small" },
        "Ablauf: Meldung aufnehmen → an Owner-Warteliste → Owner leitet an Person oder Gruppe weiter, die es in ihrer ToDo-Liste sieht."),
    ],
    [
      el("button", { class: "ghost", onclick: closeModal }, "Abbrechen"),
      el("button", {
        class: "primary",
        onclick: async () => {
          if (!title.value.trim()) return toast("Titel fehlt.", true);
          const body = {
            title: title.value,
            description: description.value,
            reporter: reporter.value,
            ticket: ticket.value,
            category: category.value,
            priority: priority.value,
            due_at: due.value,
            labels: labels.value.split(","),
          };
          const t = target.value;
          if (t === "owner") body.to_owner = true;
          else if (t.startsWith("m:")) body.assignee_id = Number(t.slice(2));
          else if (t.startsWith("t:")) body.team_id = Number(t.slice(2));
          try {
            const created = await api("/tasks", { method: "POST", body });
            // Spalten-Vorgabe (z. B. "In Bearbeitung") direkt anwenden. Ein Fehler
            // dabei darf das Anlegen nicht wiederholen lassen. Eine Zuweisung an
            // Person/Gruppe wird nie automatisch erledigt; nur eine private ToDo
            // darf direkt in "Abgeschlossen" starten. Die Warteliste bleibt waiting.
            const mayUseAfter = preset.after && t !== "owner" &&
              (preset.after !== "done" || t === "self");
            if (mayUseAfter && created && created.task) {
              try {
                await api("/tasks/" + created.task.id + "/status", {
                  method: "POST",
                  body: { status: preset.after },
                });
              } catch (err) {
                toast("Angelegt, aber Spaltenwechsel fehlgeschlagen: " + err.message, true);
              }
            }
            await closeModal();
            toast("Aufgabe angelegt.");
          } catch (err) { toast(err.message, true); }
        },
      }, "Anlegen"),
    ],
  );
  render();
}

/* ---------------- Teamprofile ---------------- */

function teamsView() {
  const data = { teams: state.teamsData || [] };
  const cards = data.teams.map((team) => {
    const teamTasks = state.tasks.filter((t) => t.team_id === team.id && (t.status === "assigned" || t.status === "in_progress"));
    return el(
      "div",
      { class: "card" },
      el("div", { class: "spread", style: "margin-bottom:12px" },
        el("h2", { style: "margin:0;display:flex;align-items:center;gap:8px" },
          el("span", { class: "dot", style: "background:" + team.color }), team.name),
        el("span", { class: "chip" }, team.members.length + " Mitglieder"),
      ),
      team.description ? el("p", { class: "muted small", style: "margin-top:0" }, team.description) : null,
      el("h3", { style: "margin-top:14px" }, "Mitglieder"),
      team.members.length
        ? el("div", { class: "list" }, ...team.members.map((m) =>
            el("div", { class: "row", style: "cursor:default" },
              el("div", { class: "avatar" }, initials(m.display_name)),
              el("div", { class: "grow" },
                el("div", { class: "title" }, m.display_name),
                el("div", { class: "meta" }, el("span", {}, "@" + m.username)),
              ),
              m.is_lead ? el("span", { class: "pill" }, "Leitung") : null,
              el("button", {
                class: "ghost small",
                onclick: () => openMemberProfile(m.id),
              }, "Profil"),
            ),
          ))
        : el("div", { class: "muted small" }, "Noch keine Mitglieder."),
      el("h3", { style: "margin-top:16px" }, "Offene Aufgaben der Gruppe"),
      teamTasks.length
        ? el("div", { class: "list" }, ...teamTasks.map(taskRow))
        : el("div", { class: "muted small" }, "Nichts offen."),
    );
  });

  const createCard = state.boot.is_owner
    ? (() => {
        const name = el("input", { placeholder: "z. B. Moderation" });
        const desc = el("input", { placeholder: "Kurzbeschreibung" });
        return el("div", { class: "card" },
          el("h2", {}, "Neue Gruppe anlegen"),
          field("Name", name),
          field("Beschreibung", desc),
          el("button", {
            class: "primary",
            onclick: async () => {
              if (!name.value.trim()) return toast("Name fehlt.", true);
              try {
                await api("/teams", { method: "POST", body: { name: name.value, description: desc.value } });
                toast("Gruppe angelegt.");
                await reload();
              } catch (err) { toast(err.message, true); }
            },
          }, "Anlegen"),
        );
      })()
    : null;

  return el("div", { class: "grid cols-2" }, ...cards, createCard);
}

async function openMemberProfile(id) {
  try {
    const data = await api("/members/" + id);
    const open = data.tasks.filter((t) => t.status === "assigned" || t.status === "in_progress");
    const done = data.tasks.filter((t) => t.status === "done");
    state.modal = () => modalBox(
      data.member.display_name,
      [
        el("div", { class: "inline", style: "margin-bottom:14px" },
          el("div", { class: "avatar", style: "width:44px;height:44px;font-size:16px" }, initials(data.member.display_name)),
          el("div", {},
            el("div", { style: "font-weight:700" }, data.member.display_name),
            el("div", { class: "muted small" }, "@" + data.member.username + (data.is_owner ? " · Owner" : "")),
          ),
        ),
        el("h3", {}, "Gruppen"),
        data.teams.length
          ? el("div", { class: "inline" }, ...data.teams.map((t) =>
              el("span", { class: "chip" }, el("span", { class: "dot", style: "background:" + t.color }), t.name)))
          : el("div", { class: "muted small" }, "Keine Gruppe."),
        el("h3", { style: "margin-top:16px" }, "Offene ToDos (" + open.length + ")"),
        open.length ? el("div", { class: "list" }, ...open.map(taskRow)) : el("div", { class: "muted small" }, "Nichts offen."),
        el("h3", { style: "margin-top:16px" }, "Erledigt (" + done.length + ")"),
        done.length ? el("div", { class: "list" }, ...done.slice(0, 8).map(taskRow)) : el("div", { class: "muted small" }, "Noch nichts erledigt."),
      ],
      [
        state.boot?.is_owner
          ? el("button", {
              class: "ghost",
              onclick: async () => {
                if (!confirm("Alle Sitzungen von " + data.member.display_name + " beenden?")) return;
                try {
                  await api("/members/" + id + "/sessions/revoke", { method: "POST" });
                  toast("Sitzungen beendet.");
                } catch (err) { toast(err.message, true); }
              },
            }, "Sitzungen beenden")
          : null,
        el("button", { class: "ghost", onclick: closeModal }, "Schließen"),
      ].filter(Boolean),
    );
    render();
  } catch (err) {
    toast(err.message, true);
  }
}

/* ---------------- Mitglieder ---------------- */

function membersView() {
  const data = { members: state.membersData || [] };
  const createCard = state.boot?.is_owner
    ? (() => {
        const display = el("input", { placeholder: "z. B. Alex", maxlength: "40" });
        const username = el("input", { placeholder: "z. B. alex", autocomplete: "off" });
        const password = el("input", {
          type: "password", placeholder: "mindestens 8 Zeichen", autocomplete: "new-password",
        });
        const team = el("select", {},
          el("option", { value: "" }, "Keine Gruppe"),
          ...(state.boot.all_teams || []).map((t) => el("option", { value: String(t.id) }, t.name)));
        return el("div", { class: "card" },
          el("h2", {}, "Mitglied anlegen"),
          field("Anzeigename", display),
          field("Benutzername", username),
          field("Passwort", password),
          field("Gruppe (optional)", team),
          el("button", {
            class: "primary",
            onclick: async () => {
              if (!display.value.trim()) return toast("Anzeigename fehlt.", true);
              if (password.value.length < 8) return toast("Das Passwort braucht mindestens 8 Zeichen.", true);
              try {
                await api("/members", {
                  method: "POST",
                  body: {
                    display_name: display.value,
                    username: username.value,
                    password: password.value,
                    team_id: team.value ? Number(team.value) : undefined,
                  },
                });
                await loadMembers();
                await loadTeams();
                toast("Mitglied angelegt.");
              } catch (err) { toast(err.message, true); }
            },
          }, "Anlegen"),
          el("div", { class: "muted small", style: "margin-top:12px" },
            "Lokaler Zugang für Teammitglieder. Discord-Konten entstehen beim ersten Discord-Login automatisch."),
        );
      })()
    : null;
  return el("div", { class: "grid cols-2" },
    el("div", { class: "card" },
      el("h2", {}, "Mitglieder (" + data.members.length + ")"),
      el("div", { class: "list" }, ...data.members.map((m) =>
        el("div", { class: "row", role: "button", tabindex: "0", onclick: () => openMemberProfile(m.id), onkeydown: keyActivate(() => openMemberProfile(m.id)) },
          el("div", { class: "avatar" }, initials(m.display_name)),
          el("div", { class: "grow" },
            el("div", { class: "title" }, m.display_name),
            el("div", { class: "meta" },
              el("span", {}, "@" + m.username),
              m.is_owner ? el("span", { class: "pill" }, "Owner") : null,
              m.teams.length ? el("span", {}, m.teams.map((t) => t.name).join(", ")) : el("span", {}, "keine Gruppe"),
            ),
          ),
        ),
      )),
    ),
    el("div", { class: "card" },
      el("h2", {}, "Regeln im Panel"),
      el("div", { class: "stack small muted" },
        el("div", {}, "• Jedes Mitglied kann eigene (private) ToDos anlegen."),
        el("div", {}, "• Meldungen landen in der Owner-Warteliste."),
        el("div", {}, "• Owner weisen Personen oder Gruppen zu."),
        el("div", {}, "• Zugewiesene Aufgaben sieht die Person oder die Gruppe."),
        el("div", {}, "• Alles wird im Verlauf der Aufgabe protokolliert."),
      ),
    ),
    createCard,
  );
}

/* ---------------- Besprechungen ---------------- */

function meetingsView() {
  const data = { meetings: state.meetingsData || [] };
  const meetings = data.meetings || [];
  return el("div", { class: "grid cols-2" },
    el("div", { class: "card" },
      el("h2", {}, "Kommende & vergangene Besprechungen"),
      meetings.length
        ? el("div", { class: "list" }, ...meetings.map((m) =>
            el("div", { class: "row", role: "button", tabindex: "0", onclick: () => openMeeting(m.id), onkeydown: keyActivate(() => openMeeting(m.id)) },
              el("div", { class: "grow" },
                el("div", { class: "title" }, m.title),
                el("div", { class: "meta" },
                  el("span", {}, new Date(m.starts_at).toLocaleString("de-DE")),
                  el("span", {}, "von " + m.creator),
                ),
              ),
            ),
          ))
        : el("div", { class: "empty" }, "Noch keine Besprechung geplant."),
    ),
    el("div", { class: "card" },
      el("h2", {}, "So läuft eine Besprechung"),
      el("div", { class: "flow" },
        el("span", { class: "step" }, "Termin anlegen"),
        "→",
        el("span", { class: "step" }, "Teilnahme eintragen"),
        "→",
        el("span", { class: "step" }, "Protokoll ergänzen"),
      ),
      el("p", { class: "muted small" }, "Anwesenheit wird pro Mitglied gespeichert; Owner können sie für andere setzen."),
    ),
  );
}

async function openMeeting(id) {
  try {
    const data = await api("/meetings/" + id);
    const m = data.meeting;
    const notes = el("textarea", { style: "min-height:140px", placeholder: "Protokoll, Beschlüsse, offene Punkte…", "aria-label": "Protokoll" });
    notes.value = m.notes || "";
    const isOwner = state.boot.is_owner;

    state.modal = () => modalBox(
      m.title,
      [
        el("div", { class: "muted small", style: "margin-bottom:14px" },
          new Date(m.starts_at).toLocaleString("de-DE"), " · von ", m.creator),
        el("h3", {}, "Anwesenheit"),
        el("div", { class: "list" }, ...data.attendance.map((a) =>
          el("div", { class: "row", style: "cursor:default" },
            el("div", { class: "avatar" }, initials(a.display_name)),
            el("div", { class: "grow" }, el("div", { class: "title" }, a.display_name)),
            (() => {
              const sel = el("select", { style: "width:auto", "aria-label": "Anwesenheit von " + a.display_name },
                ...["offen", "anwesend", "abgemeldet", "entschuldigt"].map((s) =>
                  el("option", { value: s, selected: a.status === s }, s)));
              sel.disabled = !(isOwner || a.member_id === state.boot.member.id);
              sel.addEventListener("change", async () => {
                try {
                  await api("/meetings/" + id + "/attendance", {
                    method: "POST",
                    body: { member_id: a.member_id, status: sel.value },
                  });
                  toast("Gespeichert.");
                } catch (err) { toast(err.message, true); }
              });
              return sel;
            })(),
          ),
        )),
        el("h3", { style: "margin-top:18px" }, "Protokoll"),
        notes,
      ],
      [
        el("button", { class: "ghost", onclick: closeModal }, "Schließen"),
        el("button", {
          class: "primary",
          onclick: async () => {
            try {
              await api("/meetings/" + id + "/notes", { method: "POST", body: { notes: notes.value } });
              toast("Protokoll gespeichert.");
            } catch (err) { toast(err.message, true); }
          },
        }, "Protokoll speichern"),
      ],
    );
    render();
  } catch (err) {
    toast(err.message, true);
  }
}

function openCreateMeeting() {
  const title = el("input", { placeholder: "z. B. Weekly Team-Meeting" });
  const starts = el("input", { type: "datetime-local" });
  const notes = el("textarea", { placeholder: "Agenda (optional)" });
  const memberChecks = (state.boot.members || []).map((m) => ({ id: m.id, node: el("input", { type: "checkbox", checked: "checked" }), name: m.display_name }));
  const attendees = memberChecks.length
    ? el("div", { class: "grid cols-2", style: "gap:6px" }, ...memberChecks.map((m) =>
        el("label", { style: "display:flex;align-items:center;gap:8px;color:var(--text);margin:0" }, m.node, m.name)))
    : el("div", { class: "muted small" }, "Noch keine Mitglieder.");

  state.modal = () => modalBox(
    "Neue Besprechung",
    [
      field("Titel", title),
      field("Termin", starts),
      el("div", { class: "field" }, el("div", { class: "field-label" }, "Teilnehmer"), attendees),
      field("Agenda / Notizen", notes),
    ],
    [
      el("button", { class: "ghost", onclick: closeModal }, "Abbrechen"),
      el("button", {
        class: "primary",
        onclick: async () => {
          if (!title.value.trim() || !starts.value) return toast("Titel und Termin sind Pflicht.", true);
          try {
            const created = await api("/meetings", {
              method: "POST",
              body: { title: title.value, starts_at: starts.value.replace("T", " "), notes: notes.value },
            });
            const ids = memberChecks.filter((m) => m.node.checked).map((m) => m.id);
            if (ids.length) {
              await api("/meetings/" + created.id + "/attendees", { method: "POST", body: { member_ids: ids } });
            }
            closeModal();
            toast("Besprechung angelegt.");
            await loadMeetings();
            render();
          } catch (err) { toast(err.message, true); }
        },
      }, "Anlegen"),
    ],
  );
  render();
}

/* ---------------- Fragen & Ideen ---------------- */

function questionsView() {
  const questions = state.questionsData || [];
  const posting = state.questionsPosting;
  const configured = Boolean(posting?.configured);
  const loadError = state.questionsError;
  const isPublic = configured && posting?.repo_private === false;
  const visibilityUnknown = configured && posting?.repo_private === null;
  const submitLabel = isPublic ? "Öffentlich posten" : "Frage posten";

  const draft = state.questionDraft || {};
  const titleInput = el("input", {
    id: "question-title",
    maxlength: "120",
    placeholder: "z. B. Wie sollen wir neue Mitglieder einarbeiten?",
    autocomplete: "off",
    value: draft.title || "",
  });
  const bodyInput = el("textarea", {
    id: "question-body",
    maxlength: "4000",
    placeholder: "Kontext, warum es wichtig ist, und was du dir wünschst …",
    value: draft.body || "",
  });
  const submit = el("button", { class: "primary", type: "submit" }, submitLabel);
  if (!configured || loadError) submit.disabled = true;

  const form = el(
    "form",
    {
      onsubmit: async (ev) => {
        ev.preventDefault();
        const title = titleInput.value.trim();
        const description = bodyInput.value.trim();
        // Der Toast rendert das Panel neu – der Entwurf überlebt den Fehler.
        state.questionDraft = { title, body: description };
        if (title.length < 3 || title.length > 120) {
          toast("Der Titel braucht 3–120 Zeichen.", true);
          setTimeout(() => document.getElementById("question-title")?.focus(), 0);
          return;
        }
        if (description.length < 5 || description.length > 4000) {
          toast("Die Beschreibung braucht 5–4000 Zeichen.", true);
          setTimeout(() => document.getElementById("question-body")?.focus(), 0);
          return;
        }
        submit.disabled = true;
        submit.textContent = "Wird gesendet …";
        try {
          await api("/questions", { method: "POST", body: { title, body: description } });
        } catch (err) {
          toast(err.message, true);
          submit.disabled = false;
          submit.textContent = submitLabel;
          return;
        }
        state.questionDraft = null;
        titleInput.value = "";
        bodyInput.value = "";
        try {
          await loadQuestions();
        } catch {
          // Die Frage ist angelegt; die Liste lädt beim nächsten Öffnen nach.
        }
        render();
        toast("Frage angelegt und als GitHub-Issue gespeichert.");
      },
    },
    field("Titel", titleInput),
    field("Beschreibung", bodyInput),
    el(
      "div",
      { class: "question-actions" },
      el("span", { class: "small muted" }, "Titel 3–120 Zeichen · Beschreibung 5–4000 Zeichen"),
      submit,
    ),
  );

  const formCard = el(
    "div",
    { class: "card" },
    el(
      "div",
      { class: "spread", style: "margin-bottom:12px" },
      el("h2", { style: "margin:0" }, "Frage stellen"),
      el(
        "span",
        { class: "pill " + (configured ? "assigned" : "waiting"), title: posting?.reason || "GitHub-Zugriff ist konfiguriert." },
        configured ? "GitHub verbunden" : "GitHub fehlt",
      ),
    ),
    configured
      ? el("p", { class: "muted small", style: "margin:0 0 14px" },
          "Deine Frage wird sofort als GitHub-Issue gespeichert. Dort kann das Team antworten und diskutieren.")
      : el("div", { class: "notice warn", style: "padding:12px 14px;margin-bottom:14px" },
          el("div", { class: "small" },
            posting?.reason || (loadError ? "Der GitHub-Status konnte nicht geladen werden." : "Der GitHub-Status wird geladen …")),
          el("div", { class: "small muted", style: "margin-top:6px" },
            "Nötig: ", el("code", {}, "GITHUB_TOKEN"),
            " mit Schreibrecht für Issues (issues:write oder repo) und ", el("code", {}, "GITHUB_REPO"), ".")),
    isPublic
      ? el("div", { class: "notice warn", style: "padding:12px 14px;margin-bottom:14px" },
          el("div", { class: "small" },
            el("b", {}, "Dieses Repository ist öffentlich. "),
            "Titel, Beschreibung, Panel-URL, Anzeigename und Benutzername erscheinen auf GitHub. Poste keine vertraulichen Inhalte."))
      : null,
    visibilityUnknown
      ? el("div", { class: "notice warn", style: "padding:12px 14px;margin-bottom:14px" },
          el("div", { class: "small" },
            "Die Sichtbarkeit des Repositories konnte nicht geprüft werden. Prüfe vor dem Posten, ob es öffentlich ist."))
      : null,
    form,
  );

  const howCard = questionsGuideCard(posting, loadError);

  const listCard = el(
    "div",
    { class: "card" },
    el("div", { class: "spread", style: "margin-bottom:14px" },
      el("h2", { style: "margin:0" }, loadError ? "Fragen" : "Fragen (" + questions.length + ")"),
      questions.length ? el("span", { class: "small muted" }, "Neueste zuerst") : null),
    questions.length
      ? el("div", { class: "question-list" }, ...questions.map(questionCard))
      : el("div", { class: "empty" }, loadError ? "Fragen konnten nicht geladen werden." : "Noch keine Frage. Stell die erste."),
  );

  return el("div", { class: "grid", style: "gap:20px" },
    loadError
      ? el("div", { class: "notice warn", style: "padding:14px 16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap" },
          el("div", { style: "flex:1;min-width:0" },
            el("div", { class: "small" }, el("b", {}, "Fragen konnten nicht geladen werden.")),
            el("div", { class: "small muted", style: "margin-top:4px" }, loadError)),
          el("button", {
            class: "small",
            onclick: async () => {
              try { await loadQuestions(); } catch { /* Fehler bleibt sichtbar. */ }
              render();
            },
          }, "Erneut laden"))
      : null,
    el("div", { class: "grid cols-2" }, formCard, howCard),
    listCard,
  );
}

function questionsGuideCard(posting, loadError) {
  const repo = posting?.repo || FALLBACK_QUESTION_REPO;
  const repoBase = "https://github.com/" + repo;

  // Ohne Token kann das Panel nichts anlegen – dann der direkte Weg in GitHub.
  const manualSteps = !posting?.configured && !loadError
    ? [
        "Das Panel kann gerade nicht selbst posten (GitHub-Zugriff fehlt). Öffne dann das Formular direkt auf GitHub und wähle das Label idea – im Panel erscheint dieser Eintrag dann nicht automatisch.",
      ]
    : [];

  const guide = el(
    "details",
    { class: "question-guide", id: ISSUE_GUIDE_ID },
    el("summary", {}, "Anleitung: Issue erstellen"),
    el("div", { class: "question-guide-body" },
      el("div", { class: "stack small" },
        el("div", { class: "muted" }, "So erstellst du ein Issue auf GitHub, Schritt für Schritt:"),
        ...[
          ["1.", "Melde dich bei GitHub an und öffne das Issue-Formular."],
          ["2.", "Titel: eine kurze Frage oder Idee in einem Satz. Beschreibung: Kontext, warum es wichtig ist, und was du dir wünschst."],
          ["3.", "Wähle rechts im Formular unter Labels den Eintrag idea – damit das Team die Frage findet."],
          ["4.", "Klicke auf Submit new issue. GitHub öffnet das neue Issue und gibt ihm eine Nummer, etwa #12."],
          ["5.", "Teile den Link zum Issue im Team, damit alle antworten können."],
        ].map(([step, text]) => el("div", { class: "guide-step" }, el("b", {}, step + " "), text)),
        ...manualSteps.map((text) => el("div", { class: "guide-step" }, text)),
        el("div", { class: "muted" }, "Tipp: Beantworte in der Beschreibung drei Punkte – Was möchtest du? Warum ist es wichtig? Was muss dabei beachtet werden?"),
      ),
      el("div", { class: "guide-links" },
        el("a", { class: "chip", href: repoBase + "/issues/new", target: "_blank", rel: "noopener noreferrer" }, "Issue direkt auf GitHub erstellen"),
        el("a", { class: "chip", href: repoBase + "/issues", target: "_blank", rel: "noopener noreferrer" }, "Alle Issues ansehen")),
    ),
  );

  return el(
    "div",
    { class: "card" },
    el("h2", {}, "So läuft es"),
    el("div", { class: "stack small muted" },
      el("div", {}, "1. Du formulierst die Frage hier im Panel."),
      el("div", {}, "2. Das Panel legt sie als GitHub-Issue mit den Labels idea und question an."),
      el("div", {}, "3. Antworten und Diskussion laufen im Issue; im Panel bleibt die Frage sichtbar."),
    ),
    guide,
    el("div", { class: "small muted", style: "margin-top:14px" },
      "Repository: ", el("code", {}, repo)),
    el("div", { class: "small muted", style: "margin-top:8px" },
      "Jedes angemeldete Mitglied kann Fragen stellen und alle Fragen lesen. Der Autor ist der angemeldete Panel-Account."),
  );
}

function questionCard(question) {
  return el(
    "article",
    { class: "question-item" },
    el(
      "div",
      { class: "question-top" },
      el(
        "div",
        { class: "grow" },
        el("div", { class: "question-title" }, question.title),
        el(
          "div",
          { class: "question-meta" },
          el("span", { class: "avatar avatar-mini" }, initials(question.author)),
          el("span", {}, question.author),
          el("span", { "aria-hidden": "true" }, "·"),
          el("span", {}, when(question.created_at)),
        ),
      ),
      question.issue_url
        ? el(
            "a",
            {
              class: "chip",
              href: question.issue_url,
              target: "_blank",
              rel: "noopener noreferrer",
              title: "Issue #" + question.issue_number + " auf GitHub öffnen",
            },
            "GitHub #" + question.issue_number,
          )
        : null,
    ),
    el("p", { class: "question-body" }, question.body),
  );
}

/* ---------------- Einstellungen ---------------- */

function settingsView() {
  const s = state.settings || {};
  const auth = s.auth || {};
  const nameInput = el("input", {
    id: "panel-name",
    value: s.panel_name || state.boot?.panel_name || "",
    maxlength: "60",
    required: "required",
  });

  const saveName = async (ev) => {
    const button = ev.currentTarget;
    button.disabled = true;
    try {
      const res = await api("/settings", { method: "POST", body: { panel_name: nameInput.value } });
      state.settings = { ...s, panel_name: res.panel_name };
      if (state.boot) state.boot.panel_name = res.panel_name;
      toast("Panel-Name gespeichert.");
    } catch (err) {
      toast(err.message, true);
      button.disabled = false;
    }
  };

  const unlinkDiscord = async () => {
    if (!confirm("Discord-Verknüpfung wirklich lösen? Danach gilt wieder der lokale Login.")) return;
    try {
      await api("/auth/discord/unlink", { method: "POST" });
      await loadSettings();
      await loadBoot();
      await loadAuthConfig();
      toast("Discord-Verknüpfung gelöst.");
    } catch (err) { toast(err.message, true); }
  };

  const statusRow = (label, value, ok) => el(
    "div",
    { class: "spread" },
    el("span", { class: "muted small" }, label),
    el("span", { class: "pill " + (ok ? "done" : "private") }, value),
  );

  const discordEnabled = Boolean(auth.discord_enabled);
  const linked = Boolean(auth.discord_linked);
  const redirectUri = auth.discord_redirect_uri || "https://dein-panel.example.com/api/auth/discord/callback";

  const discordCard = el(
    "div",
    { class: "card" },
    el("h2", {}, "Anmeldung"),
    el(
      "div",
      { class: "stack", style: "margin-top:14px" },
      statusRow("Discord OAuth", discordEnabled ? "aktiv" : "nicht konfiguriert", discordEnabled),
      statusRow("Lokaler Login", auth.password_login ? "aktiv" : "deaktiviert", Boolean(auth.password_login)),
      statusRow("Dein Discord-Konto", linked ? "verknüpft" : "nicht verknüpft", linked),
    ),
    discordEnabled
      ? el(
          "div",
          { class: "stack", style: "margin-top:16px" },
          linked
            ? el("div", { class: "stack" },
                el("div", { class: "notice ok" }, "Dein Konto ist mit Discord verbunden. Du kannst dich ab jetzt über Discord anmelden."),
                el("button", { class: "ghost", onclick: unlinkDiscord }, "Verknüpfung lösen"),
              )
            : el(
                "div",
                { class: "stack" },
                el("div", { class: "muted small" },
                  "Verknüpfe dein Discord-Konto, damit die Anmeldung über Discord zu diesem Owner-Konto führt."),
                el(
                  "button",
                  { class: "primary", onclick: () => { location.href = "/api/auth/discord?link=1"; } },
                  "Discord verknüpfen",
                ),
              ),
          !auth.password_login && !linked
            ? el(
                "div",
                { class: "card notice warn", style: "margin:0" },
                el("b", {}, "Wichtig: "),
                "Der lokale Login ist deaktiviert. Verknüpfe Discord jetzt – sonst kommst du nach dem Abmelden nicht mehr hinein. Notfall: ",
                el("code", {}, "AUTH_ALLOW_PASSWORD=1"),
                " setzen und den Server neu starten.",
              )
            : null,
          auth.password_login
            ? el("div", { class: "muted small" },
                auth.allow_password
                  ? "Der lokale Login ist dauerhaft als Notfall-Zugang aktiv (AUTH_ALLOW_PASSWORD=1)."
                  : "Der lokale Login bleibt aktiv, bis ein Owner mit Discord verknüpft ist.")
            : null,
        )
      : el(
          "div",
          { class: "stack", style: "margin-top:16px" },
          el(
            "div",
            { class: "card notice warn", style: "margin:0" },
            el("b", {}, "Noch nicht eingerichtet. "),
            "Bis dahin gilt der lokale Login. Sobald Discord konfiguriert ist, wird Discord der primäre Login.",
          ),
          el("div", { class: "small muted" },
            "1. Im Discord Developer Portal eine Application anlegen und unter OAuth2 die Redirect-URL eintragen:"),
          el("code", { class: "block-code" }, redirectUri),
          el("div", { class: "small muted" }, "2. Diese Variablen im Egg bzw. in der .env setzen:"),
          el(
            "div",
            { class: "stack small" },
            el("code", {}, "DISCORD_CLIENT_ID"),
            el("code", {}, "DISCORD_CLIENT_SECRET"),
            el("code", {}, "DISCORD_REDIRECT_URI"),
            el("code", {}, "DISCORD_GUILD_ID"),
            el("code", {}, "DISCORD_OWNER_ID"),
            el("code", {}, "AUTH_ALLOW_PASSWORD=1"),
          ),
          el("div", { class: "small muted" },
            "Nur Mitglieder des Servers DISCORD_GUILD_ID dürfen sich anmelden. DISCORD_OWNER_ID vergibt Owner-Rechte; AUTH_ALLOW_PASSWORD hält den lokalen Login als Notfall-Zugang offen."),
          auth.discord_missing && auth.discord_missing.length
            ? el("div", { class: "small", style: "color:var(--danger)" }, "Es fehlen noch: " + auth.discord_missing.join(", "))
            : null,
        ),
  );

  return el(
    "div",
    { class: "grid", style: "gap:20px" },
    el(
      "div",
      { class: "card" },
      el("h2", {}, "Panel"),
      el("p", { class: "muted small" },
        "Der Name erscheint im Login, in der Seitenleiste und auf der Übersicht. Er lässt sich jederzeit ändern."),
      el(
        "div",
        { class: "inline", style: "margin-top:14px;align-items:flex-end" },
        el(
          "div",
          { class: "field", style: "flex:1;min-width:220px;margin:0" },
          el("label", { for: "panel-name" }, "Panel-Name"),
          nameInput,
        ),
        el("button", { class: "primary", onclick: saveName }, "Speichern"),
      ),
    ),
    discordCard,
  );
}

/* ---------------- Admin ---------------- */

function adminView() {
  const boot = state.boot || {};
  const admin = boot.admin || {};
  const updateAvailable = Boolean(admin.update_available || state.update?.update_available);

  const jumpToUpdate = async () => {
    await loadUpdate();
    render();
    document.querySelector("#admin-update")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return el(
    "div",
    { class: "grid", style: "gap:20px" },
    el("div", { class: "card" },
      el("h2", { style: "margin-top:0" }, "Administration"),
      el("p", { class: "muted small" },
        "Alles, was nur Owner sehen: Anmeldung einrichten, das Panel aktualisieren und bald die Werkzeuge für Discord."),
      el("div", { class: "stats", style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-top:14px" },
        adminTile("Anmeldung", admin.discord_enabled ? "Discord aktiv" : "Lokal nur", Boolean(admin.discord_enabled),
          () => { document.querySelector("#admin-discord")?.scrollIntoView({ behavior: "smooth", block: "start" }); }),
        adminTile("Panel-Update", updateAvailable
          ? "v" + (admin.update_target || state.update?.target_version || "?") + " verfügbar"
          : "v" + (admin.update_current || boot.version || "–") + " aktuell", updateAvailable, jumpToUpdate),
        adminTile("Discord-Bot", "geplant", false, () => {
          document.querySelector("#admin-bot")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }),
      ),
    ),
    el("div", { id: "admin-discord" }, discordSetupCard()),
    el("div", { id: "admin-update" }, updatesView()),
    botPreviewCard(),
  );
}

function adminTile(label, value, warn, onclick) {
  return el(
    "button",
    { class: "card", style: "text-align:left;cursor:pointer;padding:14px 16px", onclick },
    el("div", { class: "stat-label" }, label),
    el("div", { style: "font-weight:700;margin-top:4px;display:flex;align-items:center;gap:8px" },
      el("span", { class: "dot", style: "background:" + (warn ? "var(--warning, #f0b429)" : "var(--subtle)") }),
      value),
  );
}

/** Discord-OAuth komplett im Panel einrichten – ohne Dateien oder Neustart. */
function discordSetupCard() {
  const d = state.discord || {};
  if (d.error) {
    return el("div", { class: "card notice warn" }, "Discord-Konfiguration nicht lesbar: " + d.error);
  }
  const fields = d.fields || {};
  const value = (key) => (fields[key] ? fields[key].value || "" : "");
  const sourceOf = (key) => (fields[key] ? fields[key].source : null);

  const input = (key, label, hint, attrs = {}) => {
    const control = el("input", { ...attrs, value: value(key), "aria-label": label });
    const source = sourceOf(key);
    return el(
      "div",
      { class: "field", style: "margin:0" },
      el("label", {}, label),
      control,
      source === "env"
        ? el("div", { class: "muted small" }, "Aus der Egg-Umgebung gesetzt – hat Vorrang vor dem Panel.")
        : hint ? el("div", { class: "muted small" }, hint) : null,
    );
  };

  const clientId = input("client_id", "Client-ID", "allgemein → OAuth2 → Client-ID", { inputmode: "numeric", maxlength: "20" });
  const redirect = input("redirect_uri", "Redirect-URL", "muss im Developer Portal unter OAuth2 → Redirects exakt so stehen");
  const guild = input("guild_id", "Server-ID", "nur Mitglieder dieses Discord-Servers kommen hinein", { inputmode: "numeric", maxlength: "20" });
  const owner = input("owner_id", "Owner-Discord-ID (optional)", "bekommt automatisch Owner-Rechte", { inputmode: "numeric", maxlength: "20" });
  const secret = input("client_secret", "Client-Secret", "wird verschlüsselt gespeichert und nie angezeigt", { type: "password", autocomplete: "off" });

  const fillRedirect = () => {
    if (!d.suggested_redirect_uri) return;
    redirect.querySelector("input").value = d.suggested_redirect_uri;
  };

  const copyRedirect = async () => {
    const text = redirect.querySelector("input").value || d.suggested_redirect_uri || "";
    try {
      await navigator.clipboard.writeText(text);
      toast("Redirect-URL kopiert.");
    } catch {
      toast("Kopieren nicht möglich – bitte markieren und kopieren.", true);
    }
  };

  const save = async (ev) => {
    const button = ev.currentTarget;
    button.disabled = true;
    button.textContent = "Speichern…";
    try {
      const body = {
        client_id: clientId.querySelector("input").value,
        redirect_uri: redirect.querySelector("input").value,
        guild_id: guild.querySelector("input").value,
        owner_id: owner.querySelector("input").value,
        client_secret: secret.querySelector("input").value,
      };
      state.discord = await api("/settings/discord", { method: "POST", body });
      await loadAuthConfig();
      if (state.discord.enabled) toast("Discord-Anmeldung ist aktiv.");
      else toast("Gespeichert. Es fehlen noch: " + (state.discord.missing || []).join(", "), true);
    } catch (err) {
      toast(err.message, true);
    } finally {
      button.disabled = false;
      button.textContent = "Speichern";
      render();
    }
  };

  const reset = async () => {
    if (!confirm("Im Panel gespeicherte Discord-Daten wirklich löschen? Egg-Variablen bleiben erhalten.")) return;
    try {
      state.discord = await api("/settings/discord/reset", { method: "POST" });
      await loadAuthConfig();
      toast("Gespeicherte Discord-Daten gelöscht.");
    } catch (err) { toast(err.message, true); }
    render();
  };

  const anyStored = ["client_id", "redirect_uri", "guild_id", "owner_id"].some((key) => sourceOf(key) === "panel") ||
    d.secret_source === "panel";

  return el(
    "div",
    { class: "card" },
    el("div", { class: "spread" },
      el("h2", { style: "margin:0" }, "Discord-Anmeldung (OAuth)"),
      el("span", { class: "pill " + (d.enabled ? "done" : "private") }, d.enabled ? "aktiv" : "inaktiv"),
    ),
    el("p", { class: "muted small" },
      "Einrichten direkt hier: Werte aus dem Discord Developer Portal eintragen und speichern – kein Neustart nötig. ",
      "Egg-Variablen (DISCORD_*) haben immer Vorrang."),
    (d.missing && d.missing.length)
      ? el("div", { class: "card notice warn", style: "margin:0 0 14px" }, "Es fehlen noch: " + d.missing.join(", "))
      : null,
    el("div", { class: "stack", style: "gap:14px" },
      el("div", { class: "card inset", style: "margin:0" },
        el("div", { class: "small muted", style: "margin-bottom:8px" },
          "1. Diese URL im Developer Portal unter OAuth2 → Redirects eintragen:"),
        el("div", { class: "inline", style: "gap:8px;flex-wrap:wrap" },
          el("code", { class: "block-code", style: "flex:1;min-width:220px;margin:0;word-break:break-all" },
            value("redirect_uri") || d.suggested_redirect_uri || "–"),
          el("button", { class: "small", onclick: copyRedirect }, "Kopieren"),
          el("button", { class: "ghost small", onclick: fillRedirect }, "Diesen Wert übernehmen"),
        ),
      ),
      el("div", { class: "small muted" }, "2. Werte eintragen und speichern:"),
      el("div", { class: "grid cols-2", style: "gap:12px" }, clientId, secret),
      redirect,
      el("div", { class: "grid cols-2", style: "gap:12px" }, guild, owner),
      el("div", { class: "inline", style: "gap:8px;flex-wrap:wrap" },
        el("button", { class: "primary", onclick: save }, "Speichern"),
        anyStored
          ? el("button", { class: "ghost", onclick: reset }, "Gespeicherte Discord-Daten löschen")
          : null,
      ),
    ),
    !d.can_store_secret
      ? el("div", { class: "card notice warn", style: "margin-top:14px" },
          el("b", {}, "Secret sicher speichern: "),
          "Setze im Egg ", el("code", {}, "TEAMPANEL_SECRET"),
          " (lange Zufallszeichenkette). Dann kann das Client-Secret verschlüsselt im Panel gespeichert werden. " +
            "Ohne diesen Schlüssel funktioniert nur die Egg-Variable DISCORD_CLIENT_SECRET.")
      : null,
    d.disabled
      ? el("div", { class: "muted small", style: "margin-top:12px" }, "Discord ist per DISCORD_DISABLED=1 ausgeschaltet.")
      : null,
    d.secret_set
      ? el("div", { class: "muted small", style: "margin-top:12px" },
          "Client-Secret ist gesetzt (" + (d.secret_source === "env" ? "Egg" : "verschlüsselt im Panel") +
            "). Leer lassen, um es nicht zu ändern.")
      : el("div", { class: "muted small", style: "margin-top:12px" }, "Noch kein Client-Secret hinterlegt."),
  );
}

/** Ankündigung – der Bot ist bewusst noch nicht eingebaut. */
function botPreviewCard() {
  return el(
    "div",
    { id: "admin-bot", class: "card" },
    el("div", { class: "spread" },
      el("h2", { style: "margin:0" }, "Discord-Bot"),
      el("span", { class: "pill private" }, "geplant"),
    ),
    el("p", { class: "muted small" },
      "Kommt in einem späteren Update: ein eingebauter Discord-Bot, der im Panel gestartet wird – ohne separaten Bot-Server."),
    el("div", { class: "stack small muted" },
      el("div", {}, "· Neue oder zugewiesene Aufgaben als Nachricht bzw. Ping an die zuständige Person oder Gruppe"),
      el("div", {}, "· Aufgaben direkt in Discord erledigen und kommentieren"),
      el("div", {}, "· Fällige und überfällige Aufgaben automatisch an bevorstehende Besprechungen erinnern"),
      el("div", {}, "· Rollen-Sync: Discord-Rollen als Panel-Gruppen übernehmen"),
    ),
    el("div", { class: "card notice", style: "margin-top:14px" }, "Noch nicht aktiv – dieser Bereich zeigt nur, was geplant ist."),
  );
}

/* ---------------- Update ---------------- */

function updatesView() {
  const u = state.update || {};
  const boot = state.boot || {};
  const current = u.current || boot.version || "–";
  const latest = u.latest || null;
  const available = Boolean(u.update_available);
  const repo = u.repo || null;
  const repoSource = u.repo_source;
  // Ziel = das, was der Knopf wirklich installiert (Branch-Stand bzw. Release).
  const targetVersion = u.target_version || (latest ? latest.version : null);
  const targetKind = u.target_kind;
  const targetRef = u.target_ref;
  const channel = u.channel === "beta" ? "beta" : "stable";
  const releases = Array.isArray(u.releases) ? u.releases : [];
  const gitCheckout = u.git_checkout !== false;
  const canInstall = (targetKind === "branch" || targetKind === "release") && gitCheckout;

  const runCheck = async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = "Suche…";
    try {
      state.update = await api("/update/check", { method: "POST" });
      state.updateLog = [];
      syncUpdateBadge();
      const u = state.update;
      toast(
        u.update_available
          ? "Neue Version v" + (u.target_version || u.latest?.version || "?") + " verfügbar."
          : u.status === "no-repo"
            ? "Kein GitHub-Repository konfiguriert (GITHUB_REPO setzen)."
            : u.status === "no-release"
              ? "Repo verbunden, aber noch keine Version gefunden."
              : u.status === "error"
                ? "Update-Check fehlgeschlagen."
                : "Das Panel ist aktuell.",
        u.status === "error",
      );
      render();
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false;
      btn.textContent = "Nach Updates suchen";
    }
  };

  const runApply = async (ev) => {
    const targetLabel = targetKind === "release" && targetRef ? `Version ${targetRef}` : "den neuesten Branch-Stand";
    if (!confirm(`Panel jetzt auf ${targetLabel} aktualisieren? Die Datenbank wird vorher gesichert.`)) return;
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = "Update läuft…";
    try {
      const res = targetKind === "release" && targetRef
        ? await api("/update/install", { method: "POST", body: { tag: targetRef } })
        : await api("/update/apply", { method: "POST" });
      state.updateLog = res.steps || [];
      toast(res.message);
      if (res.restart_required) {
        const seconds = (res.restart_in_seconds || 3) + 3;
        setTimeout(() => location.reload(), seconds * 1000);
        render();
      } else {
        await loadUpdate();
        await reload();
      }
    } catch (err) {
      // Fehlgeschlagene Updates liefern ihre Schritte mit – dauerhaft anzeigen.
      if (err.data && Array.isArray(err.data.steps)) state.updateLog = err.data.steps;
      toast(err.message, true);
      btn.disabled = false;
      btn.textContent = "Update installieren";
      render();
    }
  };

  const runInstallTag = async (tag, ev) => {
    if (!confirm(`Version ${tag} installieren? Die Datenbank wird vorher gesichert, das Panel startet danach neu.`)) return;
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = "Wird installiert…";
    try {
      const res = await api("/update/install", { method: "POST", body: { tag } });
      state.updateLog = res.steps || [];
      toast(res.message);
      if (res.restart_required) {
        const seconds = (res.restart_in_seconds || 3) + 3;
        setTimeout(() => location.reload(), seconds * 1000);
        render();
      } else {
        await loadUpdate();
        await reload();
      }
    } catch (err) {
      if (err.data && Array.isArray(err.data.steps)) state.updateLog = err.data.steps;
      toast(err.message, true);
      btn.disabled = false;
      btn.textContent = "Installieren";
      render();
    }
  };

  const runChannel = async (next, ev) => {
    if (next === channel) return;
    const label = next === "beta" ? "Beta" : "Stable";
    if (!confirm(`Auf den ${label}-Kanal wechseln? Die Update-Prüfung läuft danach neu.`)) return;
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = "Wird gewechselt…";
    try {
      state.update = await api("/update/channel", { method: "POST", body: { channel: next } });
      state.updateLog = [];
      toast(next === "beta" ? "Beta-Kanal aktiv. Vorabversionen werden angeboten." : "Stable-Kanal aktiv. Nur finale Versionen werden angeboten.");
      render();
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false;
      btn.textContent = label;
      render();
    }
  };

  const channelCard = el(
    "div",
    { class: "card" },
    el("div", { class: "spread" },
      el("h2", { style: "margin:0" }, "Update-Kanal"),
      el("span", { class: "pill " + (channel === "beta" ? "waiting" : "done") }, channel === "beta" ? "Beta" : "Stable"),
    ),
    el("p", { class: "muted small" },
      "Stable bekommt nur finale Versionen. Beta nimmt zusätzlich Vorabversionen (z. B. v0.7.0-beta.1) – praktisch zum Testen, aber nicht für den Alltag."),
    el("div", { class: "inline", style: "margin-top:10px" },
      el("button", { class: channel === "stable" ? "primary" : "ghost", onclick: (ev) => runChannel("stable", ev) }, "Stable"),
      el("button", { class: channel === "beta" ? "primary" : "ghost", onclick: (ev) => runChannel("beta", ev) }, "Beta"),
    ),
    !gitCheckout
      ? el("div", { class: "small muted", style: "margin-top:10px" }, "Kanal wechseln ist auch ohne Git-Checkout möglich; installieren lässt sich hier dann nichts.")
      : null,
  );

  const releasesCard = releases.length
    ? el(
        "div",
        { class: "card" },
        el("div", { class: "spread" },
          el("h2", { style: "margin:0" }, "Versionen"),
          el("span", { class: "small muted" }, channel === "beta" ? "Stable + Beta" : "Nur Stable"),
        ),
        el("p", { class: "muted small" },
          "Jede gelistete Version lässt sich installieren – auch eine ältere. Vorher wird die Datenbank gesichert; danach startet das Panel neu."),
        el("div", { class: "release-list" }, ...releases.map((r) => {
          const installed = r.version === current;
          return el(
            "div",
            { class: "release-row" },
            el("div", { class: "grow" },
              el("div", { class: "release-name" },
                "v" + r.version,
                r.prerelease ? el("span", { class: "pill waiting", style: "margin-left:7px" }, "Beta") : null),
              el("div", { class: "small muted" },
                r.published_at ? new Date(r.published_at).toLocaleDateString("de-DE") : "Tag",
                " · ", r.tag),
            ),
            installed
              ? el("span", { class: "pill done" }, "installiert")
              : el("button", {
                  class: "ghost small",
                  disabled: !gitCheckout,
                  title: gitCheckout ? "Version " + r.tag + " installieren" : "Nur mit Git-Checkout möglich",
                  onclick: (ev) => runInstallTag(r.tag, ev),
                }, "Installieren"),
          );
        })),
      )
    : null;

  return el(
    "div",
    { class: "grid", style: "gap:20px" },
    available
      ? el(
          "div",
          { class: "card notice ok" },
          el("h2", { style: "margin:0 0 6px" }, "Update verfügbar"),
          el("div", { class: "muted small" },
            "Installiert: v" + current + " · Verfügbar: v" + (targetVersion || "?") +
              (targetRef ? " (" + targetRef + ")" : "")),
        )
      : null,
    el(
      "div",
      { class: "grid cols-3" },
      el(
        "div",
        { class: "card" },
        el("div", { class: "stat-value" }, "v" + current),
        el("div", { class: "stat-label" }, "Installierte Version"),
      ),
      el(
        "div",
        { class: "card" },
        el("div", { class: "stat-value" }, targetVersion ? "v" + targetVersion : "–"),
        el("div", { class: "stat-label" },
          targetVersion
            ? targetKind === "branch"
              ? "Update-Ziel (" + (targetRef || "Branch") + ")"
              : "Neueste Version (Release)"
            : "Kein Update-Ziel gefunden"),
      ),
      el(
        "div",
        { class: "card" },
        el("div", { class: "stat-value", style: "font-family:var(--font-sans);font-size:14px;font-weight:600;word-break:break-all" }, repo || "nicht gesetzt"),
        el("div", { class: "stat-label" }, repoSource === "git" ? "Repository (aus Git-Remote)" : "Repository (GITHUB_REPO)"),
      ),
    ),
    channelCard,
    releasesCard,
    el(
      "div",
      { class: "card" },
      el(
        "div",
        { class: "spread" },
        el("h2", { style: "margin:0" }, "Aktionen"),
        el("span", { class: "muted small" },
          u.checked_at ? "Zuletzt geprüft: " + when(u.checked_at) : "Noch nicht geprüft"),
      ),
      el("div", { class: "inline", style: "margin-top:12px" },
        el("button", { onclick: runCheck }, "Nach Updates suchen"),
        available && canInstall
          ? el("button", { class: "primary", onclick: runApply }, "Update installieren")
          : null,
        repo
          ? el(
              "a",
              { class: "chip", href: "https://github.com/" + repo, target: "_blank", rel: "noreferrer" },
              "GitHub öffnen ↗",
            )
          : null,
      ),
      u.error ? el("div", { class: "muted small", style: "margin-top:12px;color:var(--danger)" }, u.error) : null,
      available && !canInstall
        ? el("div", { class: "muted small", style: "margin-top:12px" },
            "Dieses Update lässt sich nicht automatisch einspielen, weil kein Git-Checkout mit Upstream erkannt wurde. Bitte manuell aktualisieren: git pull && bun install, danach neu starten.")
        : null,
    ),
    latest && targetVersion && latest.version === targetVersion
      ? el(
          "div",
          { class: "card" },
          el("h2", {}, "Changelog " + latest.tag),
          el("div", { class: "muted small", style: "margin-bottom:10px" },
            latest.name,
            latest.published_at ? " · " + new Date(latest.published_at).toLocaleDateString("de-DE") : "",
            latest.prerelease ? " · Vorabversion" : "",
            latest.url
              ? el("a", { href: latest.url, target: "_blank", rel: "noreferrer", style: "margin-left:8px" }, "Release ansehen ↗")
              : null,
          ),
          el("pre", { class: "changelog" }, latest.notes || "Kein Changelog hinterlegt."),
        )
      : null,
    latest && targetVersion && latest.version !== targetVersion
      ? el(
          "div",
          { class: "card" },
          el("h2", {}, "Letztes GitHub-Release"),
          el("div", { class: "muted small" },
            "v" + latest.version + " ist nicht das Update-Ziel (installiert wird v" + targetVersion +
              ") – der Changelog wird deshalb nicht angezeigt.",
            latest.url
              ? el("a", { href: latest.url, target: "_blank", rel: "noreferrer", style: "margin-left:8px" }, "Release ansehen ↗")
              : null),
        )
      : null,
    state.updateLog && state.updateLog.length
      ? el(
          "div",
          { class: "card" },
          el("h2", {}, "Letztes Update"),
          el("div", { class: "timeline" }, ...state.updateLog.map((line) =>
            el("div", { class: "timeline-item" }, el("div", { class: "small" }, String(line))),
          )),
        )
      : null,
    !repo
      ? el(
          "div",
          { class: "card notice warn" },
          el("h2", {}, "Repository einrichten"),
          el("div", { class: "stack small muted" },
            el("div", {}, "Setze im Egg die Variable ", el("b", {}, "GITHUB_REPO=dein-name/team-panel"), "."),
            el("div", {}, "Verglichen wird der Upstream-Branch (z. B. origin/main) – GitHub-Releases liefern nur den Changelog."),
            el("div", {}, "Optional: ", el("b", {}, "GITHUB_TOKEN"), " für höhere API-Limits (60 Anfragen/Stunde ohne Token)."),
            el("div", {}, "Updates laufen über ", el("b", {}, "git pull --ff-only"), " – der Server muss also per Git-Repo installiert sein."),
          ),
        )
      : null,
    el(
      "div",
      { class: "card" },
      el("h2", {}, "So funktioniert das Selbst-Update"),
      el("div", { class: "stack small muted" },
        el("div", {}, "1. Beim Start und alle 6 Stunden prüft das Panel den Stand des Upstream-Branches und die Releases des gewählten Kanals."),
        el("div", {}, "2. Owner sehen hier Changelog, Kanalwahl und einen Update-Knopf."),
        el("div", {}, "3. Vor jedem Update – auch vor einem Downgrade – wird die Datenbank konsistent nach data/backups/ gesichert (die letzten 10 bleiben)."),
        el("div", {}, "4. Stable folgt dem Branch; Beta darf ein neueres Vorab-Release auschecken. Eine ältere Version lässt sich über die Versionsliste installieren."),
        el("div", {}, "5. Danach git pull bzw. git checkout; bei geänderter package.json werden Abhängigkeiten nachgezogen – schlägt das fehl, wird zurückgerollt."),
        el("div", {}, "6. Im Egg startet der Prozess neu – lokal bitte selbst neu starten. Ein ausgecheckter Tag führt über den Update-Knopf zurück auf den Branch."),
        el("div", {}, "Lokale Code-Änderungen blockieren das Update bewusst, damit nichts überschrieben wird."),
      ),
    ),
  );
}

/* ---------------- Über TeamPanel ---------------- */

function aboutPoint(icon, title, text) {
  return el(
    "div",
    { class: "about-point" },
    el("span", { class: "about-point-icon" }, pixelIcon(icon)),
    el("div", {}, el("div", { class: "about-point-title" }, title), el("div", { class: "small muted" }, text)),
  );
}

function aboutCompareRow(label, teamPanel, others) {
  return el(
    "div",
    { class: "about-rule" },
    el("span", { class: "about-rule-label" }, label),
    el("span", { class: "about-rule-yes" }, teamPanel),
    el("span", { class: "about-rule-no" }, others),
  );
}

function aboutView() {
  const version = state.boot?.version;

  return el(
    "div",
    { class: "about-page" },
    el(
      "section",
      { class: "card about-hero" },
      el("span", { class: "eyebrow" }, "WOFÜR DAS GANZE"),
      el("h2", { class: "about-title" }, "Ein Panel für dein Team. Selbst gehostet. Ohne Abo."),
      el("p", { class: "about-lead" },
        "TeamPanel organisiert alles, was ein kleines Team im Alltag braucht: Aufgaben, Gruppen und Besprechungen – an einem Ort, mit einer Anmeldung. Es läuft auf deinem eigenen Server und deine Daten bleiben dort."),
      installStatsBlock(),
      el("div", { class: "about-facts" },
        el("span", { class: "chip" }, "Eigener Server"),
        el("span", { class: "chip" }, "Daten bleiben bei dir"),
        el("span", { class: "chip" }, "Open Source · MIT"),
        el("span", { class: "chip" }, "Über GitHub pflegbar"),
        version ? el("span", { class: "chip" }, "Version v" + version) : null,
      ),
    ),
    el(
      "div",
      { class: "grid cols-2" },
      el(
        "div",
        { class: "card" },
        el("h2", {}, "Was TeamPanel ist"),
        el("div", { class: "about-points" },
          aboutPoint("board", "Board und Aufgaben", "Kanban-Board mit Drag & Drop, eigene To-dos, eine Warteliste für Owners und die Zuweisung an Personen oder Gruppen – inklusive Fälligkeiten, Labels, Checklisten und blockierenden Abhängigkeiten."),
          aboutPoint("teams", "Teamprofile", "Wer gehört zu welcher Gruppe? Teamprofile bündeln Mitglieder, damit die richtige Arbeit bei den richtigen Leuten landet."),
          aboutPoint("meetings", "Besprechungen", "Termine planen und festhalten, was beschlossen wurde – ohne das Protokoll in einem zweiten Werkzeug zu suchen."),
          aboutPoint("questions", "Fragen und Ideen", "Jede Frage aus dem Team wird als GitHub-Issue gespiegelt. Da, wo dein Team ohnehin arbeitet, und mit einer Anleitung im Tab."),
          aboutPoint("update", "Update-Check", "Das Panel schaut selbst nach, ob es eine neue Version gibt, und sichert vor dem Update die Datenbank."),
          aboutPoint("inbox", "Anmeldung wie im Team", "Discord-Login für den eigenen Server, lokale Konten als Fallback. Kein Passwort-Zoo für alle."),
        ),
      ),
      el(
        "div",
        { class: "card" },
        el("span", { class: "eyebrow" }, "WARUM WIR DAS BAUEN"),
        el("h2", {}, "Weil die bekannten Angebote Geld kosten"),
        el("div", { class: "about-text" },
          el("p", {}, "Fast alle brauchbaren Team-Plattformen – Projekt-Boards, Gruppenverwaltung, Terminplanung – laufen als Abo: pro Nutzer und Monat, gestaffelt in kleine und größere Tarife. Bei einem kleinen Team, einem Discord-Server oder einer Freizeit-Community steht das in keinem Verhältnis zum Nutzen."),
          el("p", {}, "Ältere, kostenlose Tools sind oft an ein einzelnes Werkzeug gebunden: eine Aufgaben-App hier, ein Terminplaner dort, ein Protokoll in Discord. Nichts kennt das andere, und am Ende sucht jeder alles doppelt."),
          el("p", {}, "TeamPanel ist der Versuch, genau das zu schließen: ein kleines, ehrliches Panel, das Aufgaben, Gruppen und Besprechungen zusammenbringt, auf einem Server läuft, den wir ohnehin haben, und dessen Code offen bleibt, weil es unter MIT-Lizenz steht."),
        ),
        el("div", { class: "about-compare" },
          el("div", { class: "about-rule head" },
            el("span", {}, ""),
            el("span", {}, "TeamPanel"),
            el("span", {}, "Gängige Anbieter"),
          ),
          aboutCompareRow("Kosten", "Nur der Server, den du schon hast", "Monatliches Abo pro Nutzer"),
          aboutCompareRow("Daten", "Bleiben auf deinem Server", "Liegen beim Anbieter"),
          aboutCompareRow("Anmeldung", "Discord oder lokales Konto", "Meist nur E-Mail"),
          aboutCompareRow("Anpassen", "Code offen, eigene Version möglich", "Nur so, wie der Anbieter es baut"),
          aboutCompareRow("Grenzen", "Wächst mit dem Team, keinen Seat", "Limit je Tarif"),
        ),
      ),
    ),
    el(
      "div",
      { class: "card" },
      el("h2", {}, "Ehrlich gesagt"),
      el("div", { class: "about-text" },
        el("p", {}, "TeamPanel ist kein fertiges Produkt mit Support-Vertrag. Es ist ein Panel, das für ein konkretes Team gebaut wird und mit ihm wächst. Wer es nutzt, sollte einen Server bedienen können – eine Bun-Installation im Pterodactyl-Egg oder ein kleiner Root-Server reicht."),
        el("p", {}, "Das GitHub von Fragen nutzt die ohnehin vorhandene Infrastruktur. Der Token für den Fragen-Tab muss auf dem Server gesetzt sein; ohne ihn bleibt der Tab lesbar, aber das Posten wird über die Anleitung direkt auf GitHub erledigt."),
        el("p", {}, "Wie viele Server das Panel nutzen, zählt jeder Server anonym mit: einmal pro Tag eine Zufalls-Kennung und die Version, keine IP, keine Adresse, keine Namen. Mit INSTALL_STATS_OPT_OUT=1 lässt sich das abschalten."),
      ),
      el("div", { class: "inline", style: "margin-top:14px" },
        el("a", { class: "chip", href: "https://github.com/" + FALLBACK_QUESTION_REPO, target: "_blank", rel: "noopener noreferrer" }, "Quellcode auf GitHub"),
        el("button", { class: "chip", onclick: () => openView("questions") }, "Zu Fragen & Ideen"),
      ),
    ),
    el("div", { class: "credit" }, "Made by ", creditLine()),
  );
}

/** Frische Zahl nachladen – der Server liefert den letzten bekannten Wert sofort. */
async function refreshInstallStats() {
  if (!state.auth?.installs?.enabled) return;
  try {
    const next = await api("/installs");
    if (!next?.online || !next.total) return;
    const before = state.auth.installs;
    if (before && before.total === next.total && before.active === next.active) return;
    state.auth.installs = next;
    // Auf der Über-Seite (oder im Login) erscheint die Zahl erst jetzt.
    if (state.me) {
      if (state.view === "about") render();
    } else {
      renderLogin();
    }
  } catch {
    /* Zählung ist optional */
  }
}

/**
 * Anonyme Installations-Zählung: jeder Server meldet einmal pro Tag nur eine
 * Zufalls-Kennung und seine Version – keine IP, keine Adresse, keine Namen.
 */
function installStatsBlock() {
  const stats = state.auth?.installs;
  if (!stats || !stats.enabled || !stats.online || !stats.total) return null;
  return el(
    "div",
    { class: "install-stats" },
    el("span", { class: "install-stats-number" }, stats.total),
    el("div", { class: "install-stats-text" },
      el("strong", {}, "Server nutzen TeamPanel"),
      el("span", {}, stats.active + " davon waren heute aktiv. Eigene Instanz meldet nur anonym – ohne IP und ohne Daten."),
    ),
  );
}

/* ---------------- Start ---------------- */

/** Welche Ansicht gehört zur aktuellen Adresse? Unbekannte Pfade sind die Übersicht. */
function initialView() {
  const params = new URLSearchParams(location.search);
  const legacy = params.get("view");
  if (legacy) return VIEW_ROUTES[legacy] ? legacy : "dashboard";
  // Unbekannte Pfade werden zur Übersicht umgeleitet, nicht als Ansicht behandelt.
  return viewFromPath() || "dashboard";
}

/** Server nicht erreichbar: kurze Seite statt der Fragebogen-/Login-Seite. */
function offlineView() {
  return el(
    "div",
    { class: "login-wrap" },
    el(
      "div",
      { class: "login-shell", style: "grid-template-columns:minmax(0, 460px);justify-content:center" },
      el(
        "div",
        { class: "login-card" },
        el("div", { class: "brand-name" }, state.auth?.panel_name || "TeamPanel"),
        el("h2", { class: "setup-title" }, "Server nicht erreichbar"),
        el("p", { class: "login-sub" },
          "Das Panel antwortet gerade nicht – meist, weil der Server neu startet. Deine Anmeldung bleibt dabei erhalten."),
        el("div", { class: "inline", style: "margin-top:14px" },
          el("button", { class: "primary", onclick: () => location.reload() }, "Erneut versuchen")),
        el("div", { class: "credit" }, "Made by ", creditLine()),
      ),
    ),
  );
}

/** Darf das aktuelle Konto diese Ansicht sehen? */
function canSeeView(view) {
  if (view === "settings" || view === "admin") return Boolean(state.boot?.is_owner);
  return Boolean(VIEW_ROUTES[view]);
}

/** Adressen wie /fragen ohne Login: nach dem Anmelden wieder dorthin. */
async function bootApp() {
  const params = new URLSearchParams(location.search);
  const authCode = params.get("auth");
  const target = initialView();
  const hasQuery = params.toString() !== "";
  if (hasQuery) history.replaceState({ view: target || "dashboard" }, "", (target && VIEW_ROUTES[target]) || location.pathname);

  await loadAuthConfig();
  let reachedServer = true;
  try {
    await loadBoot();
  } catch {
    state.me = null;
    reachedServer = false;
  }
  if (!state.me) {
    // Nicht abmelden, nur weil der Server kurz weg ist.
    if (!reachedServer && !authCode) {
      app.replaceChildren(offlineView());
      return;
    }
    const loginTarget = target === "dashboard" ? null : target;
          if (loginTarget && VIEW_ROUTES[loginTarget]) rememberPendingView(loginTarget);
    renderLogin();
    void refreshInstallStats();
    if (authCode) {
      const [message, isError] = AUTH_FLASH[authCode] || AUTH_FLASH.error;
      toast(message, isError);
    }
    return;
  }
  try {
    await refreshTasks();
  } catch {
    state.tasks = [];
  }
  // Ein gemerktes Login-Ziel nur nehmen, wenn die Adresse selbst nichts vorgibt.
  const pending = target === "dashboard" ? takePendingView() : null;
  // Die Adresse gewinnt, danach ein gemerktes Ziel aus der Anmeldung.
  const wanted = target && canSeeView(target)
    ? target
    : pending && canSeeView(pending)
      ? pending
      : "dashboard";
  await openView(wanted);
  void refreshInstallStats();
  if (authCode) {
    const [message, isError] = AUTH_FLASH[authCode] || AUTH_FLASH.error;
    toast(message, isError);
  }
}

function start() {
  bootApp();
}

start();

// Zurück/Vorwärts im Browser bleibt bei der jeweiligen Ansicht.
window.addEventListener("popstate", () => {
  if (!state.me) return;
  const view = viewFromPath() || "dashboard";
  if (view === state.view) return;
  const canSee = canSeeView(view);
  if (!canSee) {
    history.replaceState({ view: state.view }, "", VIEW_ROUTES[state.view] || "/");
    toast("Diesen Bereich gibt es für dein Konto nicht.", true);
    return;
  }
  openView(view);
});
