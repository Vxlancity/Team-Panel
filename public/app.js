import { LANGUAGES, getLang, setLang, initLang, localeTag, t, tFormat } from "./i18n.js";

// Welche Oberfläche der Browser geladen hat. Der Server prüft das und tauscht
// eine veraltete Datei beim nächsten Start aus (siehe server/assets.ts).
const APP_VERSION = "0.9.14";

// Vor dem ersten Render: gespeicherte Sprache oder Browsersprache.
initLang();

const app = document.getElementById("app");

const state = {
  me: null,
  boot: null,
  view: "dashboard",
  tasks: [],
  filter: "assigned",
  search: "",
  labelFilter: "",
  modal: null,
  taskId: null,
  taskPushed: false,
  modalReturnFocus: null,
  modalReturnFocusDescriptor: null,
  modalFocusPending: false,
  teamsData: [],
  membersData: [],
  meetingsData: [],
  update: null,
  maintenance: false,
  auth: null,
  settings: null,
  bot: null,
  memberAudit: [],
  searchOpen: false,
  searchQuery: "",
  searchResults: null,
  searchItems: [],
  searchIndex: 0,
  searchSeq: 0,
  searchBusy: false,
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
      renderLogin();
    }
    // Server-Fehler tragen ihre Erklärung in `message` (Update) oder `error`.
    const error = new Error(t(data.message || data.error || "Anfrage fehlgeschlagen (" + res.status + ")"));
    error.data = data;
    throw error;
  }
  return data;
}

/** Attribute, in denen nutzersichtbarer Text steckt (nicht Werte oder URLs). */
const I18N_ATTRS = new Set(["title", "placeholder", "aria-label", "alt"]);

/**
 * Nutzerdaten (Titel, Namen, Kommentare) dürfen nie durch das Wörterbuch gehen:
 * Eine Aufgabe namens „Speichern“ bleibt „Speichern“, auch in Englisch.
 */
const RAW_TEXT = Symbol("rawText");
function rawText(value) {
  return { [RAW_TEXT]: value === null || value === undefined ? "" : String(value) };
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
    else if (I18N_ATTRS.has(k)) node.setAttribute(k, t(v));
    else node.setAttribute(k, v);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === "object" && RAW_TEXT in child) {
      node.append(document.createTextNode(child[RAW_TEXT]));
      continue;
    }
    node.append(child instanceof Node ? child : document.createTextNode(t(String(child))));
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
  if (diff < 60) return t("gerade eben");
  if (diff < 3600) return t(Math.floor(diff / 60) + " Min.");
  if (diff < 86400) return t(Math.floor(diff / 3600) + " Std.");
  if (diff < 604800) {
    const days = Math.floor(diff / 86400);
    return t(days + (days === 1 ? " Tag" : " Tagen"));
  }
  return d.toLocaleDateString(localeTag());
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
  const dateLabel = target.toLocaleDateString(localeTag(), {
    day: "2-digit",
    month: "2-digit",
    year: target.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
  if (days < 0) {
    const n = Math.abs(days);
    return { label: t(n === 1 ? "Gestern fällig" : "Überfällig · " + n + " Tage"), cls: "due-late" };
  }
  if (days === 0) return { label: t("Heute fällig"), cls: "due-today" };
  if (days === 1) return { label: t("Morgen fällig"), cls: "due-soon" };
  if (days <= 7) return { label: t("In " + days + " Tagen"), cls: "due-soon" };
  return { label: t("Fällig ") + dateLabel, cls: "due-date" };
}

function dueChip(task) {
  const info = dueInfo(task.due_at);
  if (!info) return null;
  const closed = task.status === "done" || task.status === "rejected";
  if (closed) {
    const target = new Date(task.due_at + "T00:00:00");
    const label = target.toLocaleDateString(localeTag(), {
      day: "2-digit",
      month: "2-digit",
      year: target.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    });
    return el("span", { class: "due-chip due-date", title: t("Fällig am ") + task.due_at }, t("Fällig ") + label);
  }
  return el("span", { class: "due-chip " + info.cls, title: t("Fällig am ") + task.due_at }, info.label);
}

/** Farbe eines Labels aus dem Katalog (state.boot.labels). */
function labelColor(name) {
  const found = (state.boot?.labels || []).find((label) => label.name === name);
  return found?.color || "";
}

/** Label-Chips mit Farbe aus dem Katalog. */
function labelChips(task) {
  return (task.labels || []).map((label) => {
    const color = labelColor(label);
    return el(
      "span",
      { class: "label-chip" + (color ? " colored" : ""), title: "Label: " + label,
        style: color ? "--label-color:" + color : undefined },
      "#" + label,
    );
  });
}

/**
 * Auswahl für die Labels einer Aufgabe: Chips aus dem Katalog zum An- und
 * Abwählen, dazu ein freies Feld für neue Namen. Liefert `{ node, value }`;
 * value() gibt die gewählten Namen als Liste zurück.
 */
function labelPicker(selected = [], id = "labels") {
  const chosen = new Set(selected);
  const catalog = (state.boot?.labels || []).map((label) => label.name);
  const extra = el("input", {
    placeholder: "neues Label, mit Komma getrennt",
    maxlength: "180",
    "aria-label": "Neue Labels",
  });
  extra.value = selected.filter((name) => !catalog.includes(name)).join(", ");
  const boxes = catalog.length
    ? el("div", { class: "stack small", style: "gap:6px" },
        el("div", { class: "muted small" }, t("Labels")),
        el("div", { class: "label-pick", id },
          ...(state.boot?.labels || []).map((label) => {
            const box = el("input", {
              type: "checkbox",
              checked: chosen.has(label.name) ? "checked" : undefined,
              onchange: (ev) => {
                if (ev.target.checked) chosen.add(label.name);
                else chosen.delete(label.name);
              },
            });
            return el("label", {
              class: "label-pick-item" + (chosen.has(label.name) ? " on" : ""),
              style: "--label-color:" + label.color,
            }, box, el("span", {}, "#" + label.name));
          }),
        ),
      )
    : null;
  const node = el("div", { class: "stack small", style: "gap:6px" }, boxes, extra);
  return {
    node,
    value: () => [...chosen, ...extra.value.split(",").map((s) => s.trim()).filter(Boolean)],
  };
}

function checklistChip(task) {
  if (!task.checklist_total) return null;
  const complete = task.checklist_done === task.checklist_total;
  return el(
    "span",
    { class: "check-chip" + (complete ? " complete" : ""), title: t("Checkliste: " + task.checklist_done + " von " + task.checklist_total) },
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

let toastTimer = null;

/** Statusmeldung ohne Re-Render: Ansicht, Scrollposition und Fokus bleiben stehen. */
function toast(message, isError = false) {
  const text = t(message);
  const node = el(
    "div",
    { class: "toast" + (isError ? " error" : ""), role: "status", "aria-live": "polite" },
    rawText(text),
  );
  // Alte Meldungen blenden kurz aus, statt zu verschwinden.
  document.querySelectorAll(".toast").forEach((old) => {
    old.classList.add("leaving");
    setTimeout(() => old.remove(), 180);
  });
  document.body.append(node);
  const live = document.getElementById("live-status");
  if (live) live.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.remove(), 3200);
}

/** Semantischer Alias für Rückmeldungen aus Dialogen. */
function notify(message, isError = false) {
  toast(message, isError);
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
  anhang: "hat einen Anhang hinzugefügt",
  anhang_entfernt: "hat einen Anhang entfernt",
  ziel_entfernt: "hat ein Ziel entfernt",
  wiederholung: "ist die nächste Ausgabe von",
  wiederholt: "wiederholt als",
};

const REPEAT_EN = { täglich: "daily", wöchentlich: "weekly", monatlich: "monthly" };

/** Verlaufsdetails sind teils zusammengesetzt; gezielt übersetzen statt blind zu ersetzen. */
function eventDetail(e) {
  if (!e.detail) return null;
  if (e.kind === "status") return STATUS_LABEL[e.detail] || e.detail;
  if (getLang() !== "en") return e.detail;
  const detail = e.detail;
  let match = detail.match(/^an (.+) und Gruppe (.+)$/);
  if (match) return `to ${match[1]} and group ${match[2]}`;
  match = detail.match(/^an Gruppe (.+)$/);
  if (match) return `to group ${match[1]}`;
  match = detail.match(/^an (.+)$/);
  if (match) return `to ${match[1]}`;
  match = detail.match(/^fällig (.+) · wiederholt sich (täglich|wöchentlich|monatlich)$/);
  if (match) return `due ${match[1]} · repeats ${REPEAT_EN[match[2]]}`;
  match = detail.match(/^fällig (.+)$/);
  if (match) return `due ${match[1]}`;
  match = detail.match(/^#(\d+) am (.+)$/);
  if (match) return `#${match[1]} on ${match[2]}`;
  match = detail.match(/^Wiederholung aus #(\d+)$/);
  if (match) return `Repeat of #${match[1]}`;
  match = detail.match(/^aus #(\d+)$/);
  if (match) return `from #${match[1]}`;
  return t(detail);
}

function statusPill(status) {
  return el("span", { class: "pill " + status }, STATUS_LABEL[status] || status);
}

const PRIORITY_LABEL = { niedrig: "Niedrig", normal: "Normal", hoch: "Hoch", dringend: "Dringend" };

function priorityPill(p) {
  if (p === "normal" || p === "niedrig") return null;
  return el("span", { class: "pill " + p }, PRIORITY_LABEL[p] || p);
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
  removed: ["Dein Konto wurde entfernt. Bitte wende dich an einen Owner.", true],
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
      el("div", { class: "brand-name", title: panel }, rawText(panel)),
      el("div", { class: "brand-sub" }, "Team-Organisation & Aufgaben"),
    ),
  );
}

function authShell(card) {
  return el(
    "div",
    { class: "login-wrap" },
    authLangSwitch(),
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
              const pendingTask = takePendingTask();
              if (pendingTask) await openTask(pendingTask);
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
            render();
            toast("Panel eingerichtet.");
          } else {
            state.view = viewFromPath() || "dashboard";
            syncViewUrl();
            render();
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
        : "Den Panel-Namen änderst du später in den Einstellungen; die Discord-Anmeldung richtest du unter Admin ein.",
    ),
  );

  app.replaceChildren(authShell(form));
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
  // Die Sprache aus dem Konto gewinnt gegen die Browsersprache – aber nur, wenn
  // die Person je eine gewählt hat. Sonst bleibt die automatische Erkennung.
  if (data.member.language) setLang(data.member.language);
  state.boot = await api("/bootstrap?today=" + todayIso());
  if (state.boot?.member?.language) setLang(state.boot.member.language);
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
  if (!boot.member) return false;
  if (task.assignee_id === boot.member.id) return true;
  const myTeams = (boot.teams || []).map((t) => t.id);
  if (task.team_id !== null && task.team_id !== undefined && myTeams.includes(task.team_id)) return true;
  return (task.targets || []).some((target) =>
    target.member_id === boot.member.id ||
    (target.team_id !== null && target.team_id !== undefined && myTeams.includes(target.team_id)));
}

/** Hat die Aufgabe ein Ziel (Person oder Gruppe)? */
function hasTaskTarget(task) {
  return (task.targets || []).length > 0 ||
    (task.assignee_id !== null && task.assignee_id !== undefined) ||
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
  if (isMine(task)) return true;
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
    case "mine_open":
      return list.filter((t) => isUnfinishedTask(t) &&
        (isMine(t) || (t.personal === 1 && t.creator_id === boot.member?.id)));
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

async function reload(options = {}) {
  await loadBoot();
  if (!state.me) return renderLogin();
  // Die Teamprofile lesen teamsData, nicht boot.all_teams – nach dem Anlegen
  // einer Gruppe muss diese Liste mit neu geladen werden.
  if (state.view === "teams") await loadTeams();
  await refreshTasks();
  if (options.focus) renderKeepingPlace(options.focus);
  else render();
}

async function loadTeams() {
  const data = await api("/teams");
  state.teamsData = data.teams;
}

async function loadMembers() {
  const data = await api("/members");
  state.membersData = data.members;
  if (state.boot?.is_owner) {
    try {
      state.memberAudit = (await api("/members/audit?limit=30")).events;
    } catch {
      state.memberAudit = [];
    }
  } else {
    state.memberAudit = [];
  }
}

async function loadMeetings() {
  const data = await api("/meetings");
  state.meetingsData = data.meetings;
}

/* ---------------- URLs ---------------- */

/**
 * Jede Ansicht hat eine eigene Adresse. Ein Reload bleibt so auf der Ansicht
 * und Links wie /fragen lassen sich direkt teilen.
 */
const VIEW_ROUTES = {
  dashboard: "/",
  week: "/meine-woche",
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
  if (!route) return;
  const query = state.taskId ? "?task=" + encodeURIComponent(String(state.taskId)) : "";
  if (location.pathname === route && location.search === query) return;
  try {
    history.replaceState({ view: state.view }, "", route + query + location.hash);
  } catch {
    // Wenn History blockiert ist, bleibt die Seite einfach ohne URL-Update.
  }
}

/** Aufgaben-ID aus einer teilbaren Adresse wie /aufgaben?task=42. */
function taskIdFromUrl(search = location.search) {
  const raw = new URLSearchParams(search).get("task");
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Adresse der offenen Aufgabe – die aktuelle Ansicht bleibt im Hintergrund erhalten. */
function taskUrl(id) {
  const route = VIEW_ROUTES[state.view] || "/aufgaben";
  return route + "?task=" + encodeURIComponent(String(id));
}

const PENDING_TASK_KEY = "tp_pending_task";
const PENDING_TASK_COOKIE = "tp_pending_task";

function setPendingTaskCookie(id) {
  try {
    document.cookie = PENDING_TASK_COOKIE + "=" + encodeURIComponent(String(id)) +
      "; Path=/; Max-Age=600; SameSite=Lax";
  } catch {
    // ignorieren
  }
}

function readPendingTaskCookie() {
  try {
    for (const part of document.cookie.split(";")) {
      const [name, value] = part.trim().split("=");
      if (name !== PENDING_TASK_COOKIE || !value) continue;
      const id = Number(decodeURIComponent(value));
      if (Number.isInteger(id) && id > 0) return id;
    }
  } catch {
    // ignorieren
  }
  return null;
}

function clearPendingTaskCookie() {
  try {
    document.cookie = PENDING_TASK_COOKIE + "=; Path=/; Max-Age=0; SameSite=Lax";
  } catch {
    // ignorieren
  }
}

/** Deep-Link über den Login hinweg merken – sessionStorage mit Cookie als Fallback. */
function rememberPendingTask(id) {
  if (!Number.isInteger(id) || id <= 0) return;
  try {
    sessionStorage.setItem(PENDING_TASK_KEY, String(id));
  } catch {
    // Storage blockiert: Cookie unten übernimmt.
  }
  setPendingTaskCookie(id);
}

function clearPendingTask() {
  try {
    sessionStorage.removeItem(PENDING_TASK_KEY);
  } catch {
    // ignorieren
  }
  clearPendingTaskCookie();
}

function takePendingTask() {
  try {
    const raw = sessionStorage.getItem(PENDING_TASK_KEY);
    const id = Number(raw);
    if (Number.isInteger(id) && id > 0) {
      clearPendingTask();
      return id;
    }
  } catch {
    // Storage blockiert: Cookie unten prüfen.
  }
  const fromCookie = readPendingTaskCookie();
  clearPendingTask();
  return fromCookie;
}

/** Entfernt ?task=… aus der Adresszeile, ohne einen History-Eintrag zu öffnen. */
function clearTaskUrl() {
  const route = VIEW_ROUTES[state.view] || location.pathname;
  try {
    history.replaceState({ view: state.view }, "", route);
  } catch {
    // ignorieren
  }
}

const FALLBACK_QUESTION_REPO = "Vxlancity/Team-Panel";
const ISSUE_GUIDE_ID = "issue-guide";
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

/** Öffnet eine Ansicht, die über ihre URL aufgerufen wurde (Start oder Vor/Zurück). */
async function openView(view) {
  state.view = view || "dashboard";
  syncViewUrl();
  try {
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
  await Promise.all([loadUpdate(), loadDiscordSettings(), loadBotSettings()]);
}

async function loadDiscordSettings() {
  try {
    state.discord = await api("/settings/discord");
  } catch (err) {
    state.discord = { error: err.message };
  }
}

async function loadBotSettings() {
  try {
    state.bot = await api("/settings/discord/bot");
  } catch (err) {
    state.bot = { error: err.message };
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

const NAV = [
  { id: "dashboard", icon: "dashboard", label: "Übersicht" },
  { id: "week", icon: "todos", label: "Meine Woche" },
  { id: "board", icon: "board", label: "Board" },
  { id: "todos", icon: "todos", label: "Aufgaben" },
  { id: "teams", icon: "teams", label: "Teamprofile" },
  { id: "meetings", icon: "meetings", label: "Besprechungen" },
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
        el("div", { class: "brand-name", title: boot?.panel_name || "TeamPanel" }, rawText(boot?.panel_name || "TeamPanel")),
        el("div", { class: "brand-sub" }, rawText(boot?.member?.display_name || "")),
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
            if (item.id === "week") { await refreshTasks(); render(); }
            if (item.id === "todos") await reload();
            if (item.id === "teams") { await loadTeams(); render(); }
            if (item.id === "meetings") { await loadMeetings(); render(); }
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
        el("div", { class: "who-name" }, rawText(boot?.member?.display_name || "")),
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
  week: "TEAMPANEL · MEINE WOCHE",
  board: "TEAMPANEL · BOARD",
  todos: "TEAMPANEL · AUFGABEN",
  teams: "TEAMPANEL · GRUPPEN",
  meetings: "TEAMPANEL · BESPRECHUNGEN",
  questions: "TEAMPANEL · IDEEN",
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
    searchTrigger(),
    languageSwitch(),
    notifyBell(),
    el(
      "button",
      { class: "ghost" + (state.view === "about" ? " is-active" : ""), type: "button", title: "Über TeamPanel", onclick: () => openView("about") },
      "Über",
    ),
    ...actions,
  );
}

/** Wechselt die Ansicht, blendet der Inhalt kurz ein (nicht bei jedem Re-Render). */
let lastRenderedView = null;

function render() {
  if (!state.me) return renderLogin();
  const view = state.view;
  const viewChanged = lastRenderedView !== view;
  lastRenderedView = view;
  const actions = view === "todos" || view === "week"
    ? [el("button", { class: "primary", onclick: () => openCreateTask() }, "+ Neue Aufgabe")]
    : view === "meetings"
      ? [el("button", { class: "primary", onclick: () => openCreateMeeting() }, "+ Besprechung")]
      : view === "questions"
        ? [el("a", { class: "ghost", href: "https://github.com/" + FALLBACK_QUESTION_REPO + "/issues/new", target: "_blank", rel: "noopener noreferrer" }, "Issue erstellen ↗")]
        : [];

  const title = {
    dashboard: "Übersicht",
    week: "Meine Woche",
    board: "Board",
    todos: "Aufgaben",
    teams: "Teamprofile",
    meetings: "Besprechungen",
    questions: "Ideen",
    about: "Über TeamPanel",
    members: "Mitglieder",
    settings: "Einstellungen",
    admin: "Administration",
  }[view];

  syncViewUrl();
  app.replaceChildren(
    el("div", { class: "shell" }, sidebar(), el("main", { class: "main" }, topbar(title, actions),
      el("div", { class: "content" + (viewChanged ? " view-enter" : "") }, viewContent()))),
  );
  if (state.modal) {
    const overlay = state.modal();
    // Nur beim Öffnen einblenden – ein Re-Render (z. B. nach dem Speichern)
    // soll den Dialog nicht erneut aufspringen lassen.
    if (state.modalEnter) overlay.classList.add("enter");
    state.modalEnter = false;
    app.append(overlay);
  }
  if (state.searchOpen) app.append(searchOverlay());
}

/**
 * Neuaufbau nach einer Erfolgsmeldung: Scrollposition und Fokus bleiben stehen.
 * focusTarget benennt das Element, das den Fokus nach dem Render bekommt.
 */
function renderKeepingPlace(focusTarget = null) {
  const scrollY = window.scrollY || 0;
  render();
  window.scrollTo(0, scrollY);
  const target = focusTarget ? document.querySelector(focusTarget) : null;
  if (target) target.focus({ preventScroll: true });
}

function viewContent() {
  switch (state.view) {
    case "dashboard": return dashboardView();
    case "week": return weekView();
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
  const openTasks = allTasks.filter((t) => t.status !== "done" && t.status !== "rejected").length;
  // Team-Level zählt alle Aufgaben im Panel (Werte kommen vom Server, damit
  // jedes Mitglied dasselbe Level sieht). Pro Level sind 5 erledigte Aufgaben nötig.
  const PER_LEVEL = 5;
  const doneTasks = Number((boot.stats || {}).done_total || 0);
  const totalTasks = Number((boot.stats || {}).task_total || 0);
  const level = 1 + Math.floor(doneTasks / PER_LEVEL);
  const inLevel = doneTasks % PER_LEVEL;
  const levelPercent = Math.round((inLevel / PER_LEVEL) * 100);
  const nextLevel = level + 1;
  const levelTitle = "Team-Level " + level + " · " + inLevel + " von " + PER_LEVEL +
    " Aufgaben bis Level " + nextLevel + " · " + doneTasks + " von " + totalTasks + " Aufgaben erledigt";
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
          { class: "level", title: levelTitle },
          el("span", { class: "level-badge" }, "TEAM LVL " + level),
          el(
            "div",
            {
              class: "level-bar",
              role: "progressbar",
              "aria-label": "Fortschritt bis zum nächsten Level",
              "aria-valuemin": "0",
              "aria-valuemax": String(PER_LEVEL),
              "aria-valuenow": String(inLevel),
              "aria-valuetext": doneTasks + " von " + totalTasks + " Aufgaben erledigt",
            },
            el("div", { class: "level-fill", style: "width:" + levelPercent + "%" }),
          ),
          el("span", { class: "level-text" }, inLevel + "/" + PER_LEVEL + " bis LVL " + nextLevel),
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
      { class: "card mini-stats" },
      el("div", { class: "mini-stat" }, el("b", {}, String(boot.stats?.done_7d || 0)), el("span", {}, "in den letzten 7 Tagen erledigt")),
      el("div", { class: "mini-stat" }, el("b", {}, String(boot.stats?.open_total || 0)), el("span", {}, "offen im ganzen Panel")),
      el(
        "div",
        { class: "mini-stat" },
        el("b", {}, boot.stats?.oldest_waiting_at ? when(boot.stats.oldest_waiting_at) : "–"),
        el("span", {}, "älteste Meldung in der Warteliste"),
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
    el("div", { class: "bcard-title" }, rawText(task.title)),
    el(
      "div",
      { class: "bcard-meta" },
      dueChip(task),
      blockedChip(task),
      checklistChip(task),
      el("span", { class: "mini-chip" }, task.category),
      task.priority === "hoch" || task.priority === "dringend"
        ? el("span", { class: "mini-chip prio-" + task.priority }, PRIORITY_LABEL[task.priority] || task.priority)
        : null,
      ...labelChips(task),
      task.team ? el("span", { class: "mini-chip" }, rawText(task.team)) : null,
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
            el("span", { class: "name" }, t("von ") + task.creator),
          ),
      el("span", { class: "spacer" }),
      el(
        "span",
        { class: "bcard-time" },
        (task.comment_count ? t(task.comment_count + " Komm.") + " · " : "") + when(task.updated_at),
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
    ["mine_open", "Meine Aufgaben"],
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
  // Filter aus dem Team-Katalog; Labels, die nur an Aufgaben hängen, kommen dazu.
  const catalogNames = (state.boot?.labels || []).map((label) => label.name);
  const allLabels = [...new Set([...catalogNames, ...(state.tasks || []).flatMap((t) => t.labels || [])])]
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
        if (state.filter === "mine_open") return myTasksGroups(list);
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
    { class: "row", role: "button", tabindex: "0", "data-task-id": task.id, onclick: () => openTask(task.id), onkeydown: keyActivate(() => openTask(task.id)) },
    el(
      "div",
      { class: "grow" },
      el("div", { class: "title" }, rawText(task.title)),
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
        (task.targets || []).length > 1
          ? el("span", {}, "→ " + task.targets.map((t) => t.name).join(", "))
          : task.assignee ? el("span", {}, "→ " + task.assignee) : null,
        (task.targets || []).length > 1 ? null : task.team ? el("span", {}, "→ " + task.team) : null,
        task.reporter ? el("span", {}, t("gemeldet von ") + task.reporter) : null,
        el("span", {}, t("von ") + task.creator),
        task.comment_count
          ? el("span", {}, t(task.comment_count + (task.comment_count === 1 ? " Kommentar" : " Kommentare")))
          : null,
        el("span", {}, when(task.updated_at)),
      ),
    ),
  );
}

/* ---------------- Modal: Aufgabe ---------------- */

let modalSeq = 0;

function showModal(factory, options = {}) {
  // Vor dem Render sichern: der geklickte Knopf wird beim Neuaufbau ersetzt.
  if (!state.modalReturnFocus && document.activeElement && document.activeElement !== document.body) {
    state.modalReturnFocus = document.activeElement;
    state.modalReturnFocusDescriptor = describeFocus(document.activeElement);
  }
  // Ein anderer Dialog ersetzt die Aufgabe: dann darf kein Aufgabenlink am falschen
  // Dialog hängen bleiben (z. B. Suche → Besprechung bei offener Aufgabe).
  if (!options.task && state.taskId !== null) {
    state.taskId = null;
    state.taskPushed = false;
    clearTaskUrl();
  }
  state.modal = factory;
  // keepFocus heißt: derselbe Dialog wird nur aufgefrischt (z. B. nach dem
  // Speichern). Dann nicht erneut einblenden.
  state.modalEnter = !options.keepFocus;
  state.modalFocusPending = !options.keepFocus;
}

function describeFocus(node) {
  if (!node || node === document.body) return null;
  const key = node.getAttribute && node.getAttribute("data-focus-key");
  if (key) return { key };
  const label = node.getAttribute && node.getAttribute("aria-label");
  if (label) return { label };
  const text = (node.textContent || "").trim().replace(/\s+/g, " ");
  if (!text) return null;
  return text.length <= 80 ? { text } : { textPrefix: text.slice(0, 60) };
}

function findDescribedFocus(descriptor) {
  if (!descriptor) return null;
  if (descriptor.key) {
    return document.querySelector('[data-focus-key="' + CSS.escape(descriptor.key) + '"]');
  }
  const candidates = [...document.querySelectorAll('button, a[href], [role="button"]')]
    .filter((node) => node.getClientRects().length > 0);
  if (descriptor.label) {
    return candidates.find((node) => node.getAttribute("aria-label") === descriptor.label) || null;
  }
  if (descriptor.text) {
    const normalize = (value) => (value || "").trim().replace(/\s+/g, " ");
    return candidates.find((node) => normalize(node.textContent) === descriptor.text) || null;
  }
  if (descriptor.textPrefix) {
    const normalize = (value) => (value || "").trim().replace(/\s+/g, " ");
    return candidates.find((node) => normalize(node.textContent).startsWith(descriptor.textPrefix)) || null;
  }
  return null;
}

function modalBox(title, bodyNodes, footNodes, options = {}) {
  const isTask = Boolean(options.task && state.taskId);
  const titleId = "modal-title-" + (++modalSeq);
  const heading = el("h2", { id: titleId }, title);
  heading.title = title && typeof title === "object" && RAW_TEXT in title
    ? title[RAW_TEXT]
    : t(String(title));
  const modal = el(
    "div",
    {
      class: "modal",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": titleId,
      tabindex: "-1",
    },
    el(
      "div",
      { class: "modal-head" },
      heading,
      el(
        "div",
        { class: "modal-head-actions" },
        isTask
          ? el(
              "button",
              {
                class: "ghost small",
                type: "button",
                title: "Link zur Aufgabe kopieren",
                "aria-label": "Link zur Aufgabe kopieren",
                onclick: copyTaskLink,
              },
              "Link kopieren",
            )
          : null,
        el(
          "button",
          {
            class: "ghost small",
            type: "button",
            title: "Schließen",
            "aria-label": "Schließen",
            onclick: () => closeModal(),
          },
          "✕",
        ),
      ),
    ),
    el("div", { class: "modal-body" }, ...bodyNodes),
    footNodes ? el("div", { class: "modal-foot" }, ...footNodes) : null,
  );
  // Beim ersten Öffnen (und beim Wechsel in einen anderen Dialog) Fokus in den
  // Dialog holen; bei einem Re-Render bleibt der Fokus, wo er ist.
  if (state.modalFocusPending) {
    state.modalFocusPending = false;
    queueMicrotask(() => {
      if (!state.modal) return;
      const current = document.querySelector(".modal");
      if (!current) return;
      const field = current.querySelector(
        ".modal-body input:not([disabled]), .modal-body textarea:not([disabled]), .modal-body select:not([disabled])",
      );
      const bodyButton = current.querySelector(".modal-body button:not([disabled])");
      const footButton = current.querySelector(".modal-foot button:not([disabled])");
      const target = options.task ? current : (field || bodyButton || footButton || current);
      target.focus({ preventScroll: true });
    });
  }
  return el(
    "div",
    {
      class: "overlay",
      onclick: (ev) => {
        if (ev.target === ev.currentTarget) closeModal();
      },
    },
    modal,
  );
}

function modalFocusables() {
  const modal = document.querySelector(".modal");
  if (!modal) return [];
  return [...modal.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )].filter((node) => node.getClientRects().length > 0);
}

/** Hält Tab/Shift+Tab im offenen Dialog. */
function trapModalFocus(ev) {
  const modal = document.querySelector(".modal");
  if (!modal) return;
  const items = modalFocusables();
  if (!items.length) {
    ev.preventDefault();
    modal.focus({ preventScroll: true });
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (!modal.contains(active)) {
    ev.preventDefault();
    first.focus({ preventScroll: true });
    return;
  }
  if (ev.shiftKey && (active === first || active === modal)) {
    ev.preventDefault();
    last.focus({ preventScroll: true });
  } else if (!ev.shiftKey && active === last) {
    ev.preventDefault();
    first.focus({ preventScroll: true });
  }
}

function legacyCopy(text) {
  const previous = document.activeElement;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "-1000px";
  area.style.opacity = "0";
  try {
    document.body.append(area);
    area.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
    if (previous && previous !== document.body && previous.isConnected) {
      previous.focus({ preventScroll: true });
    }
  }
}

async function copyTaskLink() {
  if (!state.taskId) return;
  const url = new URL(taskUrl(state.taskId), location.origin).href;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      notify("Link kopiert.");
      return;
    }
  } catch {
    // Kein Zugriff auf die Zwischenablage (unsicherer Kontext, Berechtigung) – Fallback unten.
  }
  if (legacyCopy(url)) {
    notify("Link kopiert.");
    return;
  }
  notify("Link konnte nicht kopiert werden.", true);
}

async function closeModal(options = {}) {
  // Ein selbst geöffneter Eintrag wird zurückgenommen; popstate räumt den Dialog auf.
  if (!options.fromHistory && state.taskId !== null && state.taskPushed) {
    state.taskPushed = false;
    try {
      history.back();
      return;
    } catch {
      // Ohne History unten normal schließen.
    }
  }
  const wasTask = state.taskId !== null;
  const closedTaskId = state.taskId;
  state.modal = null;
  state.taskId = null;
  state.taskPushed = false;
  state.modalFocusPending = false;
  if (wasTask) clearTaskUrl();
  const returnFocus = state.modalReturnFocus;
  const returnDescriptor = state.modalReturnFocusDescriptor;
  state.modalReturnFocus = null;
  state.modalReturnFocusDescriptor = null;
  try {
    if (state.me) await refreshTasks();
  } catch {
    /* Daten bleiben vom letzten Stand */
  }
  render();
  // Nach dem Neuladen ist der ursprüngliche Knoten weg – dann dieselbe Aufgabe
  // an ihrer neuen Stelle fokussieren, statt den Fokus ans Body-Element zu verlieren.
  const fallback = closedTaskId
    ? document.querySelector('[data-task-id="' + closedTaskId + '"], [data-id="' + closedTaskId + '"]')
    : null;
  const described = returnFocus && returnFocus !== document.body && returnFocus.isConnected
    ? null
    : findDescribedFocus(returnDescriptor);
  const target = returnFocus && returnFocus !== document.body && returnFocus.isConnected
    ? returnFocus
    : (described || fallback);
  if (target) target.focus({ preventScroll: true });
}

async function openTask(id, keepPosition = false, focusKey = null, fromHistory = false) {
  // Ein alter Login-Merker darf nicht später eine andere Aufgabe aufpoppen lassen.
  clearPendingTask();
  // Bei Aktionen im Dialog (Haken, Checkliste, Blocker) Scrollposition und
  // Fokus retten – sonst springt der lange Dialog nach jeder Änderung nach oben.
  const bodyBefore = keepPosition ? document.querySelector(".modal .modal-body") : null;
  const scrollTop = bodyBefore ? bodyBefore.scrollTop : 0;
  const active = keepPosition ? document.activeElement : null;
  const focusLabel = active && active.getAttribute ? active.getAttribute("aria-label") : null;
  const activeKey = active && active.getAttribute ? active.getAttribute("data-focus-key") : null;
  try {
    const data = await api("/tasks/" + id);
    const alreadyInUrl = taskIdFromUrl() === id;
    if (!fromHistory && !alreadyInUrl) {
      const url = taskUrl(id);
      try {
        if (!keepPosition && !state.taskPushed) {
          history.pushState({ view: state.view }, "", url);
          state.taskPushed = true;
        } else {
          history.replaceState({ view: state.view }, "", url);
        }
      } catch {
        // render()/syncViewUrl versucht die Adresse erneut zu setzen.
      }
    }
    state.taskId = id;
    if (!keepPosition && !state.modalReturnFocus && document.activeElement !== document.body) {
      state.modalReturnFocus = document.activeElement;
      state.modalReturnFocusDescriptor = describeFocus(document.activeElement);
    }
    showModal(() => taskModal(data), { task: true, keepFocus: keepPosition });
    render();
    if (keepPosition) {
      const bodyAfter = document.querySelector(".modal .modal-body");
      if (bodyAfter) bodyAfter.scrollTop = scrollTop;
      const wantedKey = focusKey || activeKey;
      let focused = false;
      if (wantedKey) {
        const target = document.querySelector('.modal [data-focus-key="' + CSS.escape(String(wantedKey)) + '"]');
        if (target) { target.focus({ preventScroll: true }); focused = true; }
      }
      if (!focused && focusLabel) {
        const target = [...document.querySelectorAll(".modal [aria-label]")]
          .find((node) => node.getAttribute("aria-label") === focusLabel);
        if (target) { target.focus({ preventScroll: true }); focused = true; }
      }
      if (!focused) {
        const modal = document.querySelector(".modal");
        const footerAction = modal?.querySelector(".modal-foot button:not([disabled])");
        (footerAction || modal)?.focus({ preventScroll: true });
      }
    } else {
      document.querySelector(".modal")?.focus({ preventScroll: true });
    }
  } catch (err) {
    if (!state.modal && taskIdFromUrl() === id) clearTaskUrl();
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
      el("span", { class: "chip" }, t("von ") + task.creator),
      task.assignee ? el("span", { class: "chip" }, "→ " + task.assignee) : null,
      task.team ? el("span", { class: "chip" }, t("→ Gruppe ") + task.team) : null,
    ),
    task.description ? el("p", { style: "white-space:pre-wrap;line-height:1.55" }, rawText(task.description)) : el("p", { class: "muted" }, "Keine Beschreibung."),
    task.reporter ? el("p", { class: "muted small" }, t("Gemeldet von: "), el("b", {}, rawText(task.reporter))) : null,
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
        el("option", { value: "m:" + m.id, selected: task.assignee_id === m.id }, rawText(m.display_name)))),
      el("optgroup", { label: "Gruppe" }, ...teams.map((t) =>
        el("option", { value: "t:" + t.id, selected: task.team_id === t.id }, rawText(t.name)))),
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
            "data-focus-key": "assign-save",
            onclick: async () => {
              const value = assignTo.value;
              if (!value) return toast("Bitte ein Ziel auswählen.", true);
              const [kind, id] = value.split(":");
              try {
                await api("/tasks/" + task.id + "/assign", {
                  method: "POST",
                  body: kind === "m" ? { member_id: Number(id) } : { team_id: Number(id) },
                });
                notify("Weitergeleitet.");
                await refreshTasks();
                await openTask(task.id, true, "assign-save");
              } catch (err) { toast(err.message, true); }
            },
          }, "Zuweisen"),
        ),
        el("div", { class: "muted small", style: "margin-top:8px" },
          "Zuweisen schickt die Aufgabe aus der Warteliste in die ToDo-Liste. Die Person bzw. Gruppe wird im Panel benachrichtigt, mit Bot auch per Discord."),
      ),
    );

    // Mehrere Ziele gleichzeitig: Personen und Gruppen gemischt.
    const currentTargets = task.targets || [];
    const memberChoices = members.map((m) => ({
      id: m.id,
      name: m.display_name,
      node: el("input", { type: "checkbox", checked: currentTargets.some((t) => t.member_id === m.id) ? "checked" : undefined }),
    }));
    const teamChoices = teams.map((t) => ({
      id: t.id,
      name: t.name,
      node: el("input", { type: "checkbox", checked: currentTargets.some((tt) => tt.team_id === t.id) ? "checked" : undefined }),
    }));
    body.push(
      el(
        "div",
        { class: "card inset", style: "margin-top:12px" },
        el("h3", {}, "Mehrere Ziele"),
        el("div", { class: "muted small" },
          "Eine Aufgabe kann gleichzeitig an mehrere Personen und Gruppen gehen. Jedes Ziel sieht sie unter „Meine Aufgaben“."),
        memberChoices.length
          ? el("div", { class: "pick-list" }, el("div", { class: "field-label" }, "Personen"),
              ...memberChoices.map((c) => el("label", { class: "pick" }, c.node, c.name)))
          : null,
        teamChoices.length
          ? el("div", { class: "pick-list" }, el("div", { class: "field-label" }, "Gruppen"),
              ...teamChoices.map((c) => el("label", { class: "pick" }, c.node, c.name)))
          : null,
        el("button", {
          class: "small",
          "data-focus-key": "target-save",
          onclick: async () => {
            const member_ids = memberChoices.filter((c) => c.node.checked).map((c) => c.id);
            const team_ids = teamChoices.filter((c) => c.node.checked).map((c) => c.id);
            if (!member_ids.length && !team_ids.length) return toast("Mindestens ein Ziel wählen.", true);
            try {
              await api("/tasks/" + task.id + "/targets", { method: "POST", body: { member_ids, team_ids } });
              notify("Ziele gespeichert.");
              await refreshTasks();
              await openTask(task.id, true, "target-save");
            } catch (err) { toast(err.message, true); }
          },
        }, "Ziele speichern"),
      ),
    );
  }

  // ---------- Planung ----------
  if (canEdit) {
    const dueInput = el("input", { type: "date", value: task.due_at || "", "aria-label": "Fälligkeitsdatum" });
    const labelsInput = labelPicker(task.labels || [], "task-labels");
    const repeatSel = el("select", { "aria-label": "Wiederholung" },
      el("option", { value: "" }, "Keine Wiederholung"),
      el("option", { value: "daily", selected: task.repeat_rule === "daily" ? "selected" : undefined }, "Täglich"),
      el("option", { value: "weekly", selected: task.repeat_rule === "weekly" ? "selected" : undefined }, "Wöchentlich"),
      el("option", { value: "monthly", selected: task.repeat_rule === "monthly" ? "selected" : undefined }, "Monatlich"),
    );
    body.push(
      el(
        "div",
        { class: "card inset", style: "margin-top:16px" },
        el("h3", {}, "Planung"),
        el(
          "div",
          { class: "grid cols-2", style: "gap:12px" },
          field("Fällig am", dueInput),
          labelsInput.node,
          field("Wiederholen", repeatSel),
        ),
        el("div", { class: "muted small", style: "margin-bottom:10px" },
          "Beim Abhaken einer wiederkehrenden Aufgabe legt das Panel automatisch die nächste Ausgabe an."),
        el("button", {
          class: "small",
          "data-focus-key": "plan-save",
          onclick: async (ev) => {
            const button = ev.currentTarget;
            button.disabled = true;
            try {
              await api("/tasks/" + task.id + "/plan", {
                method: "POST",
                body: { due_at: dueInput.value, labels: labelsInput.value(), repeat_rule: repeatSel.value },
              });
              notify("Planung gespeichert.");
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
                "aria-label": t("Punkt erledigt: ") + item.body,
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
              el("span", { class: "check-body" }, rawText(item.body)),
              canEdit
                ? el("button", {
                    class: "ghost small check-del",
                    title: "Punkt löschen",
                    "aria-label": t("Punkt löschen: ") + item.body,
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

  // ---------- Anhänge & Links ----------
  {
    const attachments = data.attachments || [];
    const mayAttach = canEdit || canWork;
    const reloadTask = async () => { await openTask(task.id, true); };
    const linkLabel = el("input", { placeholder: "Beschreibung (optional)", maxlength: "80" });
    const linkUrl = el("input", { placeholder: "https://…", inputmode: "url" });
    const fileInput = el("input", { type: "file", "aria-label": "Datei auswählen" });
    const addLink = async () => {
      if (!linkUrl.value.trim()) return toast("Link fehlt.", true);
      try {
        await api("/tasks/" + task.id + "/attachments", {
          method: "POST",
          body: { label: linkLabel.value, url: linkUrl.value },
        });
        await reloadTask();
      } catch (err) { toast(err.message, true); }
    };
    const uploadFile = async (ev) => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return toast("Bitte eine Datei auswählen.", true);
      const button = ev.currentTarget;
      button.disabled = true;
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/tasks/" + task.id + "/attachments/file", {
          method: "POST",
          credentials: "same-origin",
          body: form,
        });
        const result = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(result.error || "Upload fehlgeschlagen.");
        await reloadTask();
      } catch (err) {
        toast(err.message, true);
        button.disabled = false;
      }
    };
    body.push(
      el(
        "div",
        { class: "card inset", style: "margin-top:16px" },
        el("h3", {}, "Anhänge & Links"),
        attachments.length
          ? el("div", { class: "attach-list" }, ...attachments.map((a) =>
              el(
                "div",
                { class: "attach" },
                a.kind === "link"
                  ? el("a", { class: "attach-name", href: a.url, target: "_blank", rel: "noopener noreferrer" }, rawText(a.label || a.url), " ↗")
                  : el("a", { class: "attach-name", href: "/api/attachments/" + task.id + "/" + a.id },
                      rawText(a.label || a.name),
                      el("span", { class: "muted small" }, " · " + formatBytes(a.size))),
                el("span", { class: "muted small" }, a.created_by + " · " + when(a.created_at)),
                mayAttach
                  ? el("button", {
                      class: "ghost small",
                      title: "Anhang entfernen",
                      "aria-label": "Anhang entfernen: " + (a.label || a.name),
                      onclick: async () => {
                        if (!confirm(t("Anhang wirklich entfernen?"))) return;
                        try {
                          await api("/tasks/" + task.id + "/attachments/" + a.id, { method: "DELETE" });
                          await reloadTask();
                        } catch (err) { toast(err.message, true); }
                      },
                    }, "✕")
                  : null,
              ),
            ))
          : el("div", { class: "muted small" }, "Noch keine Anhänge."),
        mayAttach
          ? el("div", { class: "stack", style: "gap:8px;margin-top:12px" },
              el("div", { class: "inline" }, linkLabel, linkUrl, el("button", { class: "small", onclick: addLink }, "Link hinzufügen")),
              el("div", { class: "inline" }, fileInput, el("button", { class: "small", onclick: uploadFile }, "Datei hochladen")),
              el("div", { class: "muted small" }, "Dateien bis 5 MB. Herunterladen darf nur, wer die Aufgabe sehen kann."),
            )
          : null,
      ),
    );
  }

  // Kommentar + Arbeitsschritte
  const commentBox = el("textarea", { placeholder: "Kommentar schreiben…", "aria-label": "Kommentar" });

  const foot = [];
  // Eine wartende Aufgabe gehoert dem Owner – bis dahin gibt es hier nichts zu tun.
  if (canWork && task.status !== "done" && (task.status !== "waiting" || isOwner)) {
    foot.push(el("button", { "data-focus-key": "status-in_progress", onclick: () => changeStatus(task, "in_progress") }, "In Arbeit"));
    foot.push(el("button", { class: "primary", "data-focus-key": "status-done", onclick: () => changeStatus(task, "done", "Erledigt.") }, "Erledigt"));
  }
  if (canWork && (task.status === "done" || task.status === "rejected")) {
    foot.push(el("button", {
      "data-focus-key": "status-reopen",
      onclick: () => changeStatus(
        task,
        task.assignee_id || task.team_id ? "assigned" : task.personal === 1 ? "private" : "waiting",
      ),
    }, "Wieder öffnen"));
  }
  if (isOwner && task.status !== "waiting") {
    foot.push(el("button", { class: "ghost", "data-focus-key": "status-waiting", onclick: () => changeStatus(task, "waiting") }, "Zurück in Warteliste"));
  }

  body.push(
    el("div", { class: "card inset", style: "margin-top:16px" },
      el("h3", {}, "Verlauf"),
      data.events.length
        ? el("div", { class: "timeline" }, ...data.events.map((e) =>
            el("div", { class: "timeline-item" },
              el("div", {}, el("b", {}, rawText(e.author)), " ", EVENT_LABEL[e.kind] || e.kind,
                eventDetail(e) ? el("span", { class: "muted" }, " · ", eventDetail(e)) : null),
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
              el("div", { style: "white-space:pre-wrap;margin-top:6px" }, rawText(c.body)),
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
        if (!confirm(t("Aufgabe wirklich löschen?"))) return;
        try {
          await api("/tasks/" + task.id, { method: "DELETE" });
          await closeModal();
        } catch (err) { toast(err.message, true); }
      },
    }, "Löschen"));
  }

  return modalBox(rawText(task.title), body, foot, { task: true });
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
  const labels = labelPicker([], "new-task-labels");
  const repeat = el("select", { "aria-label": "Wiederholung" },
    el("option", { value: "" }, "Einmalig"),
    el("option", { value: "daily" }, "Täglich"),
    el("option", { value: "weekly" }, "Wöchentlich"),
    el("option", { value: "monthly" }, "Monatlich"),
  );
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
      ...teams.map((team) => el("option", { value: "t:" + team.id }, t("Gruppe: ") + team.name)),
    ),
  );

  if (!boot.is_owner) {
    // Nicht-Owner duerfen nur privat oder in die Warteliste
    target.querySelectorAll("optgroup").forEach((g) => g.remove());
  }
  if (preset.target) target.value = preset.target;

  showModal(() => modalBox(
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
        labels.node,
        field("Wiederholen", repeat),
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
            labels: labels.value(),
            repeat_rule: repeat.value || null,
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
  ));
  render();
}

/* ---------------- Teamprofile ---------------- */

/** Gruppe, die gerade mit der Maus gezogen wird (null = keine). */
let draggedTeamId = null;

/**
 * Macht eine Gruppen-Karte ziehbar. Abgelegt wird auf einer anderen Karte;
 * die neue Reihenfolge speichert der Server. Nur Owner sehen den Griff.
 */
function makeTeamDraggable(card, teamId) {
  card.draggable = true;
  card.dataset.teamId = String(teamId);
  card.addEventListener("dragstart", (ev) => {
    draggedTeamId = teamId;
    card.classList.add("dragging");
    ev.dataTransfer.effectAllowed = "move";
    try { ev.dataTransfer.setData("text/plain", String(teamId)); } catch { /* egal */ }
  });
  card.addEventListener("dragend", () => {
    draggedTeamId = null;
    card.classList.remove("dragging");
    document.querySelectorAll(".team-card.drag-over").forEach((node) => node.classList.remove("drag-over"));
  });
  card.addEventListener("dragover", (ev) => {
    if (draggedTeamId === null || draggedTeamId === teamId) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "move";
    card.classList.add("drag-over");
  });
  card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
  card.addEventListener("drop", (ev) => {
    ev.preventDefault();
    card.classList.remove("drag-over");
    const source = draggedTeamId ?? Number(ev.dataTransfer.getData("text/plain"));
    if (!source || source === teamId) return;
    // Obere Hälfte der Karte = davor, untere Hälfte = danach.
    const rect = card.getBoundingClientRect();
    void moveTeam(source, teamId, ev.clientY > rect.top + rect.height / 2);
  });
}

/** Neue Reihenfolge sofort anzeigen und beim Server speichern. */
async function moveTeam(sourceId, targetId, after) {
  const order = (state.teamsData || []).map((t) => t.id).filter((id) => id !== sourceId);
  const at = order.indexOf(targetId);
  if (at < 0) return;
  order.splice(after ? at + 1 : at, 0, sourceId);
  try {
    await api("/teams/reorder", { method: "POST", body: { ids: order } });
    await reload();
    toast("Reihenfolge gespeichert.");
  } catch (err) {
    toast(err.message, true);
  }
}

function teamsView() {
  const data = { teams: state.teamsData || [] };
  const owner = Boolean(state.boot?.is_owner);
  const refreshTeams = async () => {
    await loadTeams();
    await loadBoot();
    render();
  };
  const cards = data.teams.map((team) => {
    const teamTasks = state.tasks.filter((t) => t.team_id === team.id && (t.status === "assigned" || t.status === "in_progress"));
    // Leitung einer Gruppe darf die eigene Gruppe verwalten, Owner jede.
    const myLead = (state.boot?.teams || []).some((t) => t.id === team.id && t.is_lead);
    const canManage = owner || myLead;
    const available = (state.boot?.members || []).filter((m) => !team.members.some((tm) => tm.id === m.id));
    const addMember = canManage && available.length
      ? (() => {
          const pick = el("select", {}, ...available.map((m) => el("option", { value: String(m.id) }, rawText(m.display_name))));
          return el("div", { class: "inline", style: "margin-top:8px" },
            pick,
            el("button", {
              class: "small",
              onclick: async () => {
                if (!pick.value) return;
                try {
                  await api("/teams/" + team.id + "/members", { method: "POST", body: { member_id: Number(pick.value) } });
                  await refreshTeams();
                } catch (err) { toast(err.message, true); }
              },
            }, "Hinzufügen"),
          );
        })()
      : null;
    const card = el(
      "div",
      { class: "card team-card" },
      el("div", { class: "spread", style: "margin-bottom:12px" },
        el("h2", { style: "margin:0;display:flex;align-items:center;gap:8px" },
          el("span", { class: "dot", style: "background:" + team.color }), rawText(team.name)),
        el("div", { class: "inline", style: "align-items:center;gap:8px" },
          el("span", { class: "chip" }, team.members.length + " Mitglieder"),
          owner
            ? el("span", { class: "team-drag-handle", title: t("Ziehen zum Sortieren"), "aria-hidden": "true" }, "⠿")
            : null,
        ),
      ),
      team.description ? el("p", { class: "muted small", style: "margin-top:0" }, rawText(team.description)) : null,
      el("h3", { style: "margin-top:14px" }, "Mitglieder"),
      team.members.length
        ? el("div", { class: "list" }, ...team.members.map((m) =>
            el("div", { class: "row", style: "cursor:default" },
              el("div", { class: "avatar" }, initials(m.display_name)),
              el("div", { class: "grow" },
                el("div", { class: "title" }, rawText(m.display_name)),
                el("div", { class: "meta" }, el("span", {}, "@" + m.username)),
              ),
              m.is_lead ? el("span", { class: "pill" }, "Leitung") : null,
              owner
                ? el("button", {
                    class: "ghost small",
                    onclick: async () => {
                      try {
                        await api("/teams/" + team.id + "/members", {
                          method: "POST",
                          body: { member_id: m.id, is_lead: !m.is_lead },
                        });
                        await refreshTeams();
                      } catch (err) { toast(err.message, true); }
                    },
                  }, m.is_lead ? "Leitung entziehen" : "Zur Leitung")
                : null,
              canManage
                ? el("button", {
                    class: "ghost small",
                    onclick: async () => {
                      try {
                        await api("/teams/" + team.id + "/members/" + m.id, { method: "DELETE" });
                        await refreshTeams();
                      } catch (err) { toast(err.message, true); }
                    },
                  }, "Entfernen")
                : null,
              el("button", {
                class: "ghost small",
                onclick: () => openMemberProfile(m.id),
              }, "Profil"),
            ),
          ))
        : el("div", { class: "muted small" }, "Noch keine Mitglieder."),
      addMember,
      el("h3", { style: "margin-top:16px" }, "Offene Aufgaben der Gruppe"),
      teamTasks.length
        ? el("div", { class: "list" }, ...teamTasks.map(taskRow))
        : el("div", { class: "muted small" }, "Nichts offen."),
    );
    if (owner) makeTeamDraggable(card, team.id);
    return card;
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
            "data-focus-key": "team-create",
            onclick: async () => {
              if (!name.value.trim()) return toast("Name fehlt.", true);
              try {
                await api("/teams", { method: "POST", body: { name: name.value, description: desc.value } });
                // Die Gruppe ist angelegt; ein fehlgeschlagener Nachladeversuch
                // darf die Erfolgsmeldung nicht in einen Fehler verwandeln.
                try { await reload({ focus: '[data-focus-key="team-create"]' }); } catch { /* beim nächsten Öffnen aktuell */ }
                toast("Gruppe angelegt.");
              } catch (err) { toast(err.message, true); }
            },
          }, "Anlegen"),
        );
      })()
    : null;

  return el("div", { class: "grid cols-2" }, ...cards, createCard);
}

async function restoreMember(id) {
  try {
    await api("/members/" + id + "/restore", { method: "POST" });
    await loadMembers();
    await loadBoot();
    state.modal = null;
    render();
    toast("Konto wiederhergestellt.");
  } catch (err) { toast(err.message, true); }
}

/** Zeigt einen erzeugten Link mit Kopierknopf – für Einladung und Reset. */
function showLinkModal(title, url, hint) {
  const input = el("input", {
    value: url,
    readonly: "readonly",
    onclick: (ev) => ev.target.select(),
  });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      notify("Link kopiert.");
    } catch {
      input.select();
      try { document.execCommand("copy"); toast("Link kopiert."); }
      catch { notify("Link markiert – bitte selbst kopieren.", true); }
    }
  };
  showModal(() => modalBox(title, [
    field("Link", input),
    el("div", { class: "muted small", style: "margin-top:10px" }, hint),
  ], [
    el("button", { class: "primary", onclick: copy }, "Kopieren"),
    el("button", { class: "ghost", onclick: closeModal }, "Schließen"),
  ]));
  render();
  setTimeout(() => { input.focus(); input.select(); }, 0);
}

async function openInviteLink(display, username, role, teamId) {
  if (!display.trim()) return toast("Anzeigename fehlt.", true);
  try {
    const res = await api("/members/invites", {
      method: "POST",
      body: {
        display_name: display.trim(),
        username: username.trim(),
        role,
        team_id: teamId ? Number(teamId) : undefined,
      },
    });
    showLinkModal("Einladungslink", res.url, "Der Link ist 7 Tage gültig. Die Person setzt ihr Passwort selbst.");
    // Nur die Verlaufsliste aktualisieren: ein voller Render würde das
    // Mitglieder-Formular und den Fokus der Person verwerfen.
    try {
      await loadMembers();
      if (state.view === "members") {
        const card = document.getElementById("member-audit");
        if (card) card.replaceWith(auditCard());
      }
    } catch { /* Liste bleibt beim letzten Stand */ }
  } catch (err) { toast(err.message, true); }
}

function roleLabel(role) {
  return role === "owner" ? t("Owner") : t("Mitglied");
}

/** Verlaufszeile: strukturierte Details werden hier übersetzt, nie roh gezeigt. */
function auditText(event) {
  let detail = {};
  try { detail = JSON.parse(event.detail || "{}"); } catch { detail = {}; }
  switch (event.kind) {
    case "created":
      return t("Konto angelegt") + (event.target ? " · " + event.target : "") +
        (detail.role ? " · " + roleLabel(detail.role) : "");
    case "joined":
      return t("Konto über Einladung angelegt");
    case "updated":
      return (detail.changes || []).map((change) => {
        if (change.field === "password") return t("Passwort geändert");
        if (change.field === "role") {
          return tFormat("Rolle geändert: {from} → {to}", { from: roleLabel(change.from), to: roleLabel(change.to) });
        }
        if (change.field === "username") {
          return tFormat("Benutzername geändert: {from} → {to}", { from: change.from, to: change.to });
        }
        return tFormat("Name geändert: {from} → {to}", { from: change.from, to: change.to });
      }).join(" · ");
    case "removed":
      return t("Konto entfernt") + (detail.tasks_returned
        ? " · " + tFormat("{n} Aufgabe(n) in die Warteliste", { n: detail.tasks_returned })
        : "") + (event.target ? " · " + event.target : "");
    case "restored":
      return t("Konto wiederhergestellt") + (event.target ? " · " + event.target : "");
    case "team_add":
      return tFormat("Zu Gruppe {team} hinzugefügt", { team: detail.team || "" }) +
        (event.target ? " · " + event.target : "");
    case "team_remove":
      return tFormat("Aus Gruppe {team} entfernt", { team: detail.team || "" }) +
        (event.target ? " · " + event.target : "");
    case "lead_on":
      return tFormat("Teamleitung von {team}", { team: detail.team || "" }) +
        (event.target ? " · " + event.target : "");
    case "lead_off":
      return tFormat("Teamleitung von {team} entzogen", { team: detail.team || "" }) +
        (event.target ? " · " + event.target : "");
    case "invite":
      return tFormat("Einladung für @{username} erstellt", { username: detail.username || "" });
    case "reset_link":
      return t("Reset-Link erstellt") + (event.target ? " · " + event.target : "");
    case "password_reset":
      return t("Passwort per Link zurückgesetzt") + (event.target ? " · " + event.target : "");
    default:
      return event.kind;
  }
}

function auditCard() {
  const events = state.memberAudit || [];
  return el("div", { id: "member-audit", class: "card", style: "grid-column:1/-1" },
    el("div", { class: "spread" },
      el("h2", { style: "margin:0" }, "Letzte Änderungen"),
      el("span", { class: "muted small" }, "Nur für Owner sichtbar"),
    ),
    events.length
      ? el("div", { class: "audit-list" }, ...events.map((event) =>
          el("div", { class: "audit-row" },
            el("div", { class: "audit-what" }, auditText(event)),
            el("div", { class: "audit-who" }, rawText(event.actor + " · " + when(event.created_at))),
          )))
      : el("div", { class: "muted small" }, "Noch keine Änderungen."),
  );
}

async function openMemberEdit(id) {
  try {
    const [data, teamsData] = await Promise.all([api("/members/" + id), api("/teams")]);
    const member = data.member;
    const memberActive = member.active !== 0;
    const memberTeams = new Set((data.teams || []).map((t) => t.id));
    const display = el("input", { value: member.display_name, maxlength: "40" });
    const username = el("input", { value: member.username, autocomplete: "off" });
    const password = el("input", {
      type: "password", placeholder: "leer lassen zum Behalten", autocomplete: "new-password",
    });
    const role = el("select", {},
      el("option", { value: "member", selected: (member.role || "member") !== "owner" }, "Mitglied"),
      el("option", { value: "owner", selected: member.role === "owner" }, "Owner"));
    const teams = (teamsData.teams || []).map((team) => ({
      team,
      box: el("input", { type: "checkbox", checked: memberTeams.has(team.id) }),
    }));
    const save = async () => {
      if (!display.value.trim()) return toast("Anzeigename fehlt.", true);
      if (password.value && password.value.length < 8) {
        return toast("Das Passwort braucht mindestens 8 Zeichen.", true);
      }
      try {
        await api("/members/" + id, {
          method: "PATCH",
          body: {
            display_name: display.value,
            username: username.value,
            role: role.value,
            ...(password.value ? { password: password.value } : {}),
          },
        });
        if (memberActive) {
          for (const { team, box } of teams) {
            const had = memberTeams.has(team.id);
            if (box.checked && !had) {
              await api("/teams/" + team.id + "/members", { method: "POST", body: { member_id: id } });
            } else if (!box.checked && had) {
              await api("/teams/" + team.id + "/members/" + id, { method: "DELETE" });
            }
          }
        }
        await loadMembers();
        await loadTeams();
        await loadBoot();
        toast("Mitglied gespeichert.");
        await openMemberProfile(id);
      } catch (err) { toast(err.message, true); }
    };
    showModal(() => modalBox(
      "Mitglied bearbeiten",
      [
        field("Anzeigename", display),
        field("Benutzername", username),
        field("Neues Passwort", password),
        field("Rolle", role),
        memberActive
          ? el("div", {},
              el("h3", { style: "margin-top:16px" }, "Gruppen"),
              teams.length
                ? el("div", { class: "pick-list" }, ...teams.map(({ team, box }) =>
                    el("label", { class: "pick" }, box, rawText(team.name))))
                : el("div", { class: "muted small" }, "Noch keine Gruppe angelegt."))
          : el("div", { class: "muted small", style: "margin-top:12px" },
              "Gruppen lassen sich erst nach dem Wiederherstellen ändern."),
        el("div", { class: "muted small", style: "margin-top:12px" },
          "Owner haben alle Rechte. Mitglieder sehen eigene ToDos und ihnen zugewiesene Aufgaben."),
      ],
      [
        el("button", { class: "ghost", onclick: () => openMemberProfile(id) }, "Abbrechen"),
        el("button", { class: "primary", onclick: save }, "Speichern"),
      ],
    ));
    render();
  } catch (err) { toast(err.message, true); }
}

async function openMemberProfile(id) {
  try {
    const data = await api("/members/" + id);
    const owner = Boolean(state.boot?.is_owner);
    const removed = data.member.active === 0;
    const open = data.tasks.filter((t) => t.status === "assigned" || t.status === "in_progress");
    const done = data.tasks.filter((t) => t.status === "done");
    showModal(() => modalBox(
      rawText(data.member.display_name),
      [
        el("div", { class: "inline", style: "margin-bottom:14px" },
          el("div", { class: "avatar", style: "width:44px;height:44px;font-size:16px" }, initials(data.member.display_name)),
          el("div", {},
            el("div", { style: "font-weight:700" },
              rawText(data.member.display_name),
              removed ? el("span", { class: "pill private", style: "margin-left:8px" }, "Entfernt") : null),
            el("div", { class: "muted small" }, "@" + data.member.username),
            el("div", { class: "muted small" },
              data.member.role === "owner" ? "Rolle: Owner" : "Rolle: Mitglied"),
          ),
        ),
        el("h3", {}, "Gruppen"),
        data.teams.length
          ? el("div", { class: "inline" }, ...data.teams.map((t) =>
              el("span", { class: "chip" }, el("span", { class: "dot", style: "background:" + t.color }), rawText(t.name))))
          : el("div", { class: "muted small" }, "Keine Gruppe."),
        el("h3", { style: "margin-top:16px" }, "Offene ToDos (" + open.length + ")"),
        open.length ? el("div", { class: "list" }, ...open.map(taskRow)) : el("div", { class: "muted small" }, "Nichts offen."),
        el("h3", { style: "margin-top:16px" }, "Erledigt (" + done.length + ")"),
        done.length ? el("div", { class: "list" }, ...done.slice(0, 8).map(taskRow)) : el("div", { class: "muted small" }, "Noch nichts erledigt."),
      ],
      [
        owner && !removed
          ? el("button", { class: "primary", onclick: () => openMemberEdit(id) }, "Bearbeiten")
          : null,
        owner && !removed
          ? el("button", {
              class: "ghost",
              onclick: async () => {
                try {
                  const res = await api("/members/" + id + "/reset-link", { method: "POST" });
                  showLinkModal("Passwort zurücksetzen", res.url, "Der Link ist 3 Tage gültig und nur einmal verwendbar.");
                } catch (err) { toast(err.message, true); }
              },
            }, "Reset-Link")
          : null,
        owner && removed
          ? el("button", { class: "primary", onclick: () => restoreMember(id) }, "Wiederherstellen")
          : null,
        owner && removed
          ? el("button", { class: "ghost", onclick: () => openMemberEdit(id) }, "Bearbeiten")
          : null,
        owner && !removed
          ? el("button", {
              class: "ghost",
              onclick: async () => {
                if (!confirm(t("Konto wirklich entfernen? Aufgaben, die nur an diesem Konto hängen, gehen zurück in die Warteliste; der Verlauf bleibt erhalten."))) return;
                try {
                  const res = await api("/members/" + id, { method: "DELETE" });
                  state.modal = null;
                  await loadMembers();
                  await loadBoot();
                  // Freigegebene Aufgaben stehen jetzt in der Warteliste – die
                  // Ansichten lesen state.tasks und müssen mitziehen.
                  try { await refreshTasks(); } catch { /* Aufgabenliste bleibt beim letzten Stand */ }
                  render();
                  toast(res.tasks_returned
                    ? "Konto entfernt. " + res.tasks_returned + " Aufgabe(n) zurück in der Warteliste."
                    : "Konto entfernt.");
                } catch (err) { toast(err.message, true); }
              },
            }, "Entfernen")
          : null,
        owner && !removed
          ? el("button", {
              class: "ghost",
              onclick: async () => {
                if (!confirm(t("Alle Sitzungen von " + data.member.display_name + " beenden?"))) return;
                try {
                  await api("/members/" + id + "/sessions/revoke", { method: "POST" });
                  toast("Sitzungen beendet.");
                } catch (err) { toast(err.message, true); }
              },
            }, "Sitzungen beenden")
          : null,
        el("button", { class: "ghost", onclick: closeModal }, "Schließen"),
      ].filter(Boolean),
    ));
    render();
  } catch (err) {
    toast(err.message, true);
  }
}

/* ---------------- Mitglieder ---------------- */

function membersView() {
  const data = { members: state.membersData || [] };
  const owner = Boolean(state.boot?.is_owner);
  const active = data.members.filter((m) => m.active !== 0);
  const removed = data.members.filter((m) => m.active === 0);
  const refreshMembers = async (focusTarget = null) => {
    await loadMembers();
    await loadBoot();
    renderKeepingPlace(focusTarget);
  };
  const createCard = owner
    ? (() => {
        const display = el("input", { placeholder: "z. B. Alex", maxlength: "40" });
        const username = el("input", { placeholder: "z. B. alex", autocomplete: "off" });
        const password = el("input", {
          type: "password", placeholder: "mindestens 8 Zeichen", autocomplete: "new-password",
        });
        const role = el("select", {},
          el("option", { value: "member" }, "Mitglied"),
          el("option", { value: "owner" }, "Owner"));
        const team = el("select", {},
          el("option", { value: "" }, "Keine Gruppe"),
          ...(state.boot.all_teams || []).map((t) => el("option", { value: String(t.id) }, rawText(t.name))));
        return el("div", { class: "card" },
          el("h2", {}, "Mitglied anlegen"),
          field("Anzeigename", display),
          field("Benutzername", username),
          field("Passwort", password),
          field("Rolle", role),
          field("Gruppe (optional)", team),
          el("button", {
            class: "primary",
            "data-focus-key": "member-create",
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
                    role: role.value,
                    team_id: team.value ? Number(team.value) : undefined,
                  },
                });
                await refreshMembers('[data-focus-key="member-create"]');
                toast("Mitglied angelegt.");
              } catch (err) { toast(err.message, true); }
            },
          }, "Anlegen"),
          el("button", {
            class: "ghost",
            style: "margin-top:10px",
            onclick: () => openInviteLink(display.value, username.value, role.value, team.value),
          }, "Einladungslink statt Passwort"),
          el("div", { class: "muted small", style: "margin-top:12px" },
            "Owner haben alle Rechte. Mitglieder sehen eigene ToDos und ihnen zugewiesene Aufgaben."),
          el("div", { class: "muted small", style: "margin-top:6px" },
            "Discord-Konten entstehen beim ersten Discord-Login automatisch."),
        );
      })()
    : null;
  return el("div", { class: "grid cols-2" },
    el("div", { class: "card" },
      el("h2", {}, "Mitglieder (" + active.length + ")"),
      el("div", { class: "list" }, ...active.map((m) =>
        el("div", { class: "row", role: "button", tabindex: "0", onclick: () => openMemberProfile(m.id), onkeydown: keyActivate(() => openMemberProfile(m.id)) },
          el("div", { class: "avatar" }, initials(m.display_name)),
          el("div", { class: "grow" },
            el("div", { class: "title" }, rawText(m.display_name)),
            el("div", { class: "meta" },
              el("span", {}, "@" + m.username),
              m.is_owner ? el("span", { class: "pill" }, "Owner") : el("span", {}, "Mitglied"),
              m.teams.length
                ? el("span", {}, rawText(m.teams.map((t) => t.name).join(", ")))
                : el("span", {}, "keine Gruppe"),
            ),
          ),
        ),
      )),
      removed.length
        ? el("div", {},
            el("h3", { style: "margin-top:18px" }, "Entfernte Konten (" + removed.length + ")"),
            el("div", { class: "list" }, ...removed.map((m) =>
              el("div", { class: "row", role: "button", tabindex: "0", style: "cursor:pointer;opacity:.75", onclick: () => openMemberProfile(m.id), onkeydown: keyActivate(() => openMemberProfile(m.id)) },
                el("div", { class: "avatar" }, initials(m.display_name)),
                el("div", { class: "grow" },
                  el("div", { class: "title" }, rawText(m.display_name)),
                  el("div", { class: "meta" },
                    el("span", {}, "@" + m.username),
                    el("span", {}, "entfernt")),
                ),
                el("button", { class: "ghost small", onclick: (ev) => { ev.stopPropagation(); restoreMember(m.id); } }, "Wiederherstellen"),
              ),
            )),
          )
        : null,
    ),
    el("div", { class: "card" },
      el("h2", {}, "Rollen im Panel"),
      el("div", { class: "stack small muted" },
        el("div", {}, "• Owner: alle Rechte, verwaltet Mitglieder, Rollen und Gruppen."),
        el("div", {}, "• Mitglied: eigene ToDos und zugewiesene Aufgaben."),
        el("div", {}, "• Teamleitung: verwaltet die eigene Gruppe."),
        el("div", {}, "• Meldungen landen in der Owner-Warteliste; Owner weisen zu."),
        el("div", {}, "• Entfernte Konten verlieren den Zugang, der Verlauf bleibt erhalten."),
      ),
    ),
    owner ? auditCard() : null,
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
                el("div", { class: "title" }, rawText(m.title)),
                el("div", { class: "meta" },
                  el("span", {}, new Date(m.starts_at).toLocaleString(localeTag())),
                  el("span", {}, t("von ") + m.creator),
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
    const notes = el("textarea", { style: "min-height:140px", placeholder: t("Protokoll, Beschlüsse, offene Punkte…"), "aria-label": t("Protokoll") });
    notes.value = m.notes || "";
    const isOwner = state.boot.is_owner;
    const mayEditAgenda = isOwner || m.created_by === state.boot.member.id;

    showModal(() => modalBox(
      rawText(m.title),
      [
        el("div", { class: "muted small", style: "margin-bottom:14px" },
          new Date(m.starts_at).toLocaleString(localeTag()), " · ", t("von "), m.creator),
        el("h3", {}, "Anwesenheit"),
        el("div", { class: "list" }, ...data.attendance.map((a) =>
          el("div", { class: "row", style: "cursor:default" },
            el("div", { class: "avatar" }, initials(a.display_name)),
            el("div", { class: "grow" }, el("div", { class: "title" }, rawText(a.display_name))),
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
        el("h3", { style: "margin-top:18px" }, "Agenda"),
        ...(function () {
          const items = data.items || [];
          const titleInput = el("input", { placeholder: "Neuer Punkt…", maxlength: "200" });
          const timeInput = el("input", { placeholder: "HH:MM", style: "width:88px;flex:none", "aria-label": t("Uhrzeit") });
          const reload = async () => { await openMeeting(id); };
          const add = async () => {
            if (!titleInput.value.trim()) return toast("Titel fehlt.", true);
            try {
              await api("/meetings/" + id + "/items", { method: "POST", body: { title: titleInput.value, at_time: timeInput.value } });
              await reload();
            } catch (err) { toast(err.message, true); }
          };
          titleInput.addEventListener("keydown", (ev) => {
            if (ev.key === "Enter") { ev.preventDefault(); add(); }
          });
          const decision = el("textarea", { placeholder: "Was wurde entschieden?", style: "min-height:80px", "aria-label": "Beschluss" });
          decision.value = m.decision || "";
          decision.disabled = !mayEditAgenda;
          return [
            items.length
              ? el("div", { class: "agenda" }, ...items.map((item) =>
                  el("div", { class: "agenda-row" + (item.done ? " done" : "") },
                    el("input", {
                      type: "checkbox",
                      checked: item.done ? "checked" : undefined,
                      disabled: mayEditAgenda ? undefined : "disabled",
                      "aria-label": "Punkt erledigt: " + item.title,
                      onchange: async (ev) => {
                        try {
                          await api("/meetings/" + id + "/items/" + item.id, { method: "POST", body: { done: ev.currentTarget.checked } });
                          await reload();
                        } catch (err) { toast(err.message, true); }
                      },
                    }),
                    item.at_time ? el("span", { class: "agenda-time" }, item.at_time) : null,
                    el("span", { class: "agenda-title" }, rawText(item.title)),
                    item.task_id ? el("span", { class: "chip" }, t("Aufgabe #") + item.task_id) : null,
                    mayEditAgenda
                      ? el("button", {
                          class: "ghost small",
                          title: t("Aufgabe daraus machen"),
                          onclick: async () => {
                            try {
                              const res = await api("/meetings/" + id + "/items/" + item.id + "/task", { method: "POST" });
                              toast(t("Aufgabe #" + res.task_id + " liegt im Eingang."));
                              await refreshTasks();
                              await reload();
                            } catch (err) { toast(err.message, true); }
                          },
                        }, "→ Aufgabe")
                      : null,
                    mayEditAgenda
                      ? el("button", {
                          class: "ghost small",
                          title: t("Punkt löschen"),
                          onclick: async () => {
                            try {
                              await api("/meetings/" + id + "/items/" + item.id, { method: "DELETE" });
                              await reload();
                            } catch (err) { toast(err.message, true); }
                          },
                        }, "✕")
                      : null,
                  )))
              : el("div", { class: "muted small" }, "Noch keine Punkte."),
            mayEditAgenda
              ? el("div", { class: "check-add" }, titleInput, timeInput, el("button", { class: "small", onclick: add }, "Punkt hinzufügen"))
              : null,
            el("h3", { style: "margin-top:18px" }, "Beschluss"),
            decision,
            mayEditAgenda
              ? el("button", {
                  class: "small",
                  style: "margin-top:8px",
                  onclick: async () => {
                    try {
                      await api("/meetings/" + id + "/decision", { method: "POST", body: { decision: decision.value } });
                      toast("Beschluss gespeichert.");
                    } catch (err) { toast(err.message, true); }
                  },
                }, "Beschluss speichern")
              : null,
          ];
        })(),
        el("h3", { style: "margin-top:18px" }, "Protokoll"),
        notes,
      ],
      [
        mayEditAgenda
          ? el("button", {
              class: "ghost danger",
              onclick: async () => {
                if (!confirm(tFormat("Besprechung „{title}“ wirklich löschen? Anwesenheit und Agenda werden mitgelöscht.", { title: m.title }))) return;
                try {
                  await api("/meetings/" + id, { method: "DELETE" });
                  await loadMeetings();
                  state.modal = null;
                  render();
                  toast("Besprechung gelöscht.");
                } catch (err) { toast(err.message, true); }
              },
            }, "Besprechung löschen")
          : null,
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
      ].filter(Boolean),
    ));
    render();
  } catch (err) {
    toast(err.message, true);
  }
}

function openCreateMeeting() {
  const title = el("input", { placeholder: t("z. B. Weekly Team-Meeting") });
  const starts = el("input", { type: "datetime-local" });
  const notes = el("textarea", { placeholder: "Agenda (optional)" });
  const memberChecks = (state.boot.members || []).map((m) => ({ id: m.id, node: el("input", { type: "checkbox", checked: "checked" }), name: m.display_name }));
  const attendees = memberChecks.length
    ? el("div", { class: "grid cols-2", style: "gap:6px" }, ...memberChecks.map((m) =>
        el("label", { style: "display:flex;align-items:center;gap:8px;color:var(--text);margin:0" }, m.node, rawText(m.name))))
    : el("div", { class: "muted small" }, "Noch keine Mitglieder.");

  showModal(() => modalBox(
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
  ));
  render();
}

/* ---------------- Ideen & GitHub-Issues ---------------- */

/** Statt Fragen im Panel: Anleitung, wie eine Panel-Idee als GitHub-Issue landet. */
function questionsView() {
  return ideasSection();
}

/** Ideen & GitHub: Stern-Bitte oben, darunter die Anleitung und der Tipp. */
function ideasSection() {
  return el("div", { class: "grid ideas-grid", id: "about-ideas", style: "gap:16px" },
    questionsStarCard(),
    el("div", { class: "grid cols-2" }, questionsGuideCard(), questionsIdeaCard()));
}

/** Bitte um einen Stern: hilft dem Projekt sichtbar zu werden. */
function questionsStarCard() {
  const repo = FALLBACK_QUESTION_REPO;
  const repoBase = "https://github.com/" + repo;
  return el("div", { class: "card star-card" },
    el("div", { class: "star-copy" },
      el("span", { class: "eyebrow" }, "HILFT DEM PROJEKT"),
      el("h2", {}, "Star geben"),
      el("p", { class: "muted small", style: "margin:0" },
        "Ein Stern auf GitHub hilft, dass andere das Panel finden und es weiterentwickelt wird. Klicken, Sternchen setzen – fertig."),
    ),
    el("a", { class: "button primary star-button", href: repoBase, target: "_blank", rel: "noopener noreferrer" },
      "★ Auf GitHub Stern geben"),
  );
}

/** Was eine gute Panel-Idee mitbringt, damit daraus eine machbare Aufgabe wird. */
function questionsIdeaCard() {
  return el("div", { class: "card" },
    el("h2", {}, "Eine gute Panel-Idee"),
    el("p", { class: "muted small" },
      "In einem Issue liegt am Ende ein Umsetzungsplan – lieber eine klare Idee als eine große Sammlung."),
    el("div", { class: "stack small" },
      ...[
        ["Was fehlt dir?", "Zum Beispiel: Aufgaben sollen einem Team zugewiesen werden können."],
        ["Warum ist es wichtig?", "Was ist heute nervig oder geht nicht? Ein Beispiel aus dem Alltag hilft mehr als eine Beschreibung."],
        ["Wo ist es?", "Welcher Tab oder Knopf – etwa Admin → Update, Aufgaben oder Mitglieder."],
        ["Was soll nachher passieren?", "In einem Satz: was sich ändern soll und was gleich bleiben muss."],
        ["Wie groß ist es?", "Kleine Fixes sind sofort machbar, größere Ideen lieber als eigene Idee aufmachen."],
      ].map(([head, text]) => el("div", { class: "guide-step" }, el("b", {}, head + " "), text)),
    ),
    el("div", { class: "small muted", style: "margin-top:14px" },
      "Kein GitHub-Konto? Dann gib die Idee direkt an das Team weiter – das Team trägt sie im Issue ein."),
  );
}

/** Anleitung, wie aus einer Panel-Idee ein GitHub-Issue wird. */
function questionsGuideCard() {
  const repo = FALLBACK_QUESTION_REPO;
  const repoBase = "https://github.com/" + repo;

  const guide = el(
    "details",
    { class: "question-guide" },
    el("summary", {}, "Anleitung: Issue auf GitHub erstellen"),
    el("div", { class: "question-guide-body" },
      el("div", { class: "stack small" },
        el("div", { class: "muted" }, "Eine Idee fürs Panel ist ein GitHub-Issue. So legst du es an:"),
        ...[
          ["1.", "Melde dich bei GitHub an und öffne das Issue-Formular (Knopf unten)."],
          ["2.", "Titel in einem Satz, z. B. „Board-Filter soll nach Reload bleiben“."],
          ["3.", "Beschreibung: Was fehlt, wo im Panel, und was nachher passieren soll – gern mit Beispiel."],
          ["4.", "Rechts unter Labels idea und question wählen, damit das Team die Idee findet."],
          ["5.", "Submit new issue klicken. GitHub vergibt eine Nummer, etwa #12 – den Link ins Team teilen."],
        ].map(([step, text]) => el("div", { class: "guide-step" }, el("b", {}, step + " "), text)),
        el("div", { class: "muted" }, "Im Issue geht es weiter: Antworten des Teams, die Entscheidung und der Link zum fertigen Stand."),
      ),
      el("div", { class: "muted small", style: "margin-top:10px" },
        "Wenn dir das Panel hilft: auf der GitHub-Seite einen ★ Stern geben – das hilft bei der Verbreitung."),
      el("div", { class: "guide-links" },
        el("a", { class: "chip", href: repoBase + "/issues/new", target: "_blank", rel: "noopener noreferrer" }, "Issue direkt auf GitHub erstellen"),
        el("a", { class: "chip", href: repoBase + "/issues", target: "_blank", rel: "noopener noreferrer" }, "Alle Issues ansehen"),
        el("a", { class: "chip", href: repoBase, target: "_blank", rel: "noopener noreferrer" }, "★ Stern geben")),
    ),
  );

  return el(
    "div",
    { class: "card" },
    el("h2", {}, "Panel-Idee als Issue"),
    el("p", { class: "muted small" },
      "Was am Panel fehlt oder nervt, kommt als Issue ins Repository – dort wird es beantwortet und umgesetzt."),
    guide,
    el("div", { class: "small muted", style: "margin-top:14px" },
      "Repository: ", el("code", {}, repo)),
  );
}

/* ---------------- Einstellungen ---------------- */

/**
 * Macht aus einer Eingabe eine https-Adresse, so wie es der Server tut:
 * fehlendes Schema ergänzen, http zu https heben. Leer bleibt leer.
 */
function httpsAddress(value) {
  const text = (value || "").trim();
  if (!text) return "";
  if (/^https:\/\//i.test(text)) return text;
  if (/^http:\/\//i.test(text)) return "https://" + text.slice(7);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return text;
  return "https://" + text.replace(/^\/+/, "");
}

function settingsView() {
  const s = state.settings || {};
  const nameInput = el("input", {
    id: "panel-name",
    value: s.panel_name || state.boot?.panel_name || "",
    maxlength: "60",
    required: "required",
  });

  const urlInput = el("input", {
    id: "public-url",
    value: s.public_url || "",
    maxlength: "200",
    placeholder: "https://beispiel.domain.de",
    inputmode: "url",
    autocomplete: "off",
    // Beim Verlassen des Feldes steht schon https da – was der Server ohnehin tun würde.
    onblur: () => { urlInput.value = httpsAddress(urlInput.value); },
  });

  const saveUrl = async (ev) => {
    const button = ev.currentTarget;
    button.disabled = true;
    try {
      const res = await api("/settings", { method: "POST", body: { public_url: httpsAddress(urlInput.value) } });
      state.settings = { ...(state.settings || {}), public_url: res.public_url };
      urlInput.value = res.public_url;
      toast(res.public_url ? "Öffentliche Adresse gespeichert." : "Öffentliche Adresse entfernt – es gilt der Aufruf im Browser.");
    } catch (err) {
      toast(err.message, true);
    }
    button.disabled = false;
  };

  const saveName = async (ev) => {
    const button = ev.currentTarget;
    button.disabled = true;
    try {
      const res = await api("/settings", { method: "POST", body: { panel_name: nameInput.value } });
      state.settings = { ...s, panel_name: res.panel_name };
      if (state.boot) state.boot.panel_name = res.panel_name;
      // Gezielt die Seitenleiste aktualisieren: ein voller Render würde
      // ungespeicherte Nachbarfelder (z. B. Benachrichtigungen) verwerfen.
      const brand = document.querySelector(".sidebar .brand-name");
      if (brand) {
        brand.textContent = res.panel_name;
        brand.title = res.panel_name;
      }
      button.disabled = false;
      toast("Panel-Name gespeichert.");
    } catch (err) {
      toast(err.message, true);
      button.disabled = false;
    }
  };

  const unlinkDiscord = async () => {
    if (!confirm(t("Discord-Verknüpfung wirklich lösen? Danach gilt wieder der lokale Login."))) return;
    try {
      const res = await api("/auth/discord/unlink", { method: "POST" });
      if (!state.settings) state.settings = {};
      state.settings.auth = {
        ...(state.settings.auth || {}),
        discord_linked: false,
        password_login: Boolean(res.password_login),
      };
      // Nur die Discord-Karte ersetzen, damit andere ungespeicherte Felder bleiben.
      const card = document.getElementById("settings-discord");
      if (card) card.replaceWith(buildDiscordCard());
      document.querySelector('[data-focus-key="discord-link"]')?.focus({ preventScroll: true });
      toast("Discord-Verknüpfung gelöst.");
      void loadAuthConfig();
    } catch (err) { toast(err.message, true); }
  };

  const statusRow = (label, value, ok) => el(
    "div",
    { class: "spread" },
    el("span", { class: "muted small" }, label),
    el("span", { class: "pill " + (ok ? "done" : "private") }, value),
  );

  /** Baut die Discord-Karte neu – gezieltes Update ohne die ganze Ansicht. */
  const buildDiscordCard = () => {
    const auth = state.settings?.auth || {};
    const discordEnabled = Boolean(auth.discord_enabled);
    const linked = Boolean(auth.discord_linked);
    const redirectUri = auth.discord_redirect_uri || t("https://dein-panel.example.com/api/auth/discord/callback");
    return el(
    "div",
    { id: "settings-discord", class: "card" },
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
                  { class: "primary", "data-focus-key": "discord-link", onclick: () => { location.href = "/api/auth/discord?link=1"; } },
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
            el("b", {}, t("Noch nicht eingerichtet. ")),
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
  };
  const discordCard = buildDiscordCard();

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
    el(
      "div",
      { class: "card" },
      el("h2", {}, "Öffentliche Adresse"),
      el("p", { class: "muted small" },
        "Die Adresse, unter der das Panel erreichbar ist. Sie steht in Einladungs- und Passwort-Links. Bleibt das Feld leer, nimmt das Panel die Adresse, mit der der Browser das Panel aufruft."),
      el(
        "div",
        { class: "inline", style: "margin-top:14px;align-items:flex-end" },
        el(
          "div",
          { class: "field", style: "flex:1;min-width:220px;margin:0" },
          el("label", { for: "public-url" }, "Öffentliche Adresse"),
          urlInput,
        ),
        el("button", { class: "primary", onclick: saveUrl }, "Speichern"),
      ),
      el("div", { class: "muted small", style: "margin-top:8px" },
        "Das Panel macht aus jeder Eingabe eine https-Adresse: „beispiel.domain.de“ und „http://…“ werden zu https://. Nur der Rechnername, ohne Pfad. Aktuell im Browser: " +
          (s.request_host || location.origin)),
      domainCard(urlInput),
    ),
    labelsCard(),
    languageCard(),
    notifySettingsCard(),
    discordCard,
  );
}

/**
 * Domain verbinden: sagt genau, welchen DNS-Eintrag die eingetragene Adresse
 * in Cloudflare braucht. Eintragen, Knopf drücken, CNAME/A-Record übernehmen.
 */
function domainCard(urlInput) {
  if (!state.boot?.is_owner) return null;
  const box = el("div", { class: "stack small", style: "gap:8px;margin-top:14px" });
  const copyBox = el("input", { readonly: "readonly", "aria-label": "Zum Kopieren", class: "sr-only" });

  const copy = async (text) => {
    try {
      copyBox.value = text;
      copyBox.select();
      await navigator.clipboard.writeText(text);
      toast("Kopiert: " + text);
    } catch {
      toast("Kopieren ging nicht – bitte von Hand eintragen: " + text, true);
    }
  };

  const check = async (ev) => {
    const button = ev.currentTarget;
    const address = httpsAddress(urlInput.value);
    if (!address) return toast("Bitte zuerst die öffentliche Adresse eintragen.", true);
    button.disabled = true;
    try {
      const d = await api("/settings/domain", { method: "POST", body: { public_url: address } });
      box.replaceChildren(
        el("div", { class: "notice ok" },
          t("Adresse"), " ", el("b", {}, "https://" + d.host), " ", t("für die Zone"), " ", el("b", {}, d.zone)),
        el("div", { class: "inline", style: "gap:8px" },
          el("span", { class: "muted small" }, t("Name im Eintrag:")),
          el("code", {}, d.record_name),
          el("span", { class: "muted small" }, t("Ziel:")),
          el("code", {}, d.target),
          el("button", { class: "small ghost", type: "button", onclick: () => copy(d.record_name) }, "Name kopieren"),
          d.cname_target
            ? el("button", { class: "small ghost", type: "button", onclick: () => copy(d.cname_target) }, t("CNAME kopieren"))
            : null,
        ),
        el("ol", { class: "domain-steps" }, ...(d.steps || []).map((step) => el("li", {}, step))),
      );
    } catch (err) {
      toast(err.message, true);
    }
    button.disabled = false;
  };

  return el(
    "div",
    { style: "margin-top:16px;padding-top:14px;border-top:1px solid var(--border)" },
    el("div", { class: "spread" },
      el("b", {}, "Domain verbinden"),
      el("button", { class: "small primary", type: "button", onclick: check }, "Cloudflare-Eintrag zeigen"),
    ),
    el("div", { class: "muted small", style: "margin-top:6px" },
      "Adresse oben eintragen, dann zeigt das Panel den genauen DNS-Eintrag für Cloudflare – ohne Umleitung und ohne Regeln, solange das Panel auf Port 443 erreichbar ist."),
    copyBox,
    box,
  );
}

/** Label-Verwaltung (nur Owner): anlegen, umbenennen, färben, löschen. */
function labelsCard() {
  const isOwner = Boolean(state.boot?.is_owner);
  const nameInput = el("input", { placeholder: "z. B. bug", maxlength: "24", "aria-label": "Neues Label" });
  const colorInput = el("input", { type: "color", value: "#8b5cf6", "aria-label": "Farbe" });

  const after = (res) => {
    if (state.boot) state.boot.labels = res.labels || [];
    render();
  };

  const add = async () => {
    const name = nameInput.value.trim();
    if (!name) return toast("Label-Name fehlt.", true);
    try {
      after(await api("/labels", { method: "POST", body: { name, color: colorInput.value } }));
      toast("Label angelegt.");
    } catch (err) { toast(err.message, true); }
  };

  const rename = async (label) => {
    const next = prompt(t("Neuer Name für #" + label.name + ":"), label.name);
    if (next === null || !next.trim() || next.trim().toLowerCase() === label.name) return;
    try {
      after(await api("/labels/" + encodeURIComponent(label.name), {
        method: "PATCH", body: { name: next.trim() },
      }));
      toast("Label umbenannt – auch an den Aufgaben.");
    } catch (err) { toast(err.message, true); }
  };

  const recolor = async (label, color) => {
    try {
      after(await api("/labels/" + encodeURIComponent(label.name), { method: "PATCH", body: { color } }));
    } catch (err) { toast(err.message, true); }
  };

  const remove = async (label) => {
    const question = label.count
      ? tFormat("Label #{name} löschen? Es wird von {n} Aufgaben entfernt.", { name: label.name, n: label.count })
      : t("Label #{name} löschen?").replace("{name}", label.name);
    if (!confirm(question)) return;
    try {
      after(await api("/labels/" + encodeURIComponent(label.name), { method: "DELETE" }));
      toast("Label gelöscht.");
    } catch (err) { toast(err.message, true); }
  };

  const labels = [...(state.boot?.labels || [])].sort((a, b) =>
    a.position - b.position || a.name.localeCompare(b.name, "de"));
  const rows = labels.length
    ? labels.map((label) => el(
        "div",
        { class: "spread label-row", style: "--label-color:" + label.color },
        el("span", { class: "label-chip colored" }, "#" + label.name),
        el("span", { class: "muted small" },
          label.count === 1 ? t("1 Aufgabe") : t(label.count + " Aufgaben")),
        el("span", { class: "inline", style: "gap:8px" },
          el("input", {
            type: "color",
            value: label.color,
            class: "label-color",
            title: t("Farbe"),
            "aria-label": t("Farbe") + " #" + label.name,
            onchange: (ev) => recolor(label, ev.target.value),
          }),
          el("button", { class: "small ghost", onclick: () => rename(label) }, "Umbenennen"),
          el("button", { class: "small ghost danger", onclick: () => remove(label) }, "Löschen"),
        ),
      ))
    : [el("div", { class: "muted small" }, "Noch keine Labels.")];

  return el(
    "div",
    { class: "card" },
    el("h2", {}, "Labels"),
    el("p", { class: "muted small" },
      "Labels gelten fürs ganze Team. An einer Aufgabe lassen sich bis zu 6 wählen; die Farbe erscheint überall im Panel."),
    el("div", { class: "stack small", style: "gap:8px;margin-top:12px" }, ...rows),
    isOwner
      ? el("div", { class: "label-add" },
          el("label", { class: "label-color-field" },
            el("span", { class: "muted small" }, t("Farbe")), colorInput),
          nameInput,
          el("button", { class: "primary", onclick: add }, "Label anlegen"))
      : el("div", { class: "muted small", style: "margin-top:12px" }, "Nur Owner ändern Labels."),
  );
}

/* ---------------- Admin ---------------- */

function adminView() {
  const boot = state.boot || {};
  const admin = boot.admin || {};
  // state.update ist nach Prüfung/Kanalwechsel die frischeste Quelle; boot.admin
  // dient nur als Rückfall, wenn noch keine Update-Abfrage geladen ist.
  const live = state.update || {};
  const updateAvailable = Boolean(live.update_available ?? admin.update_available);
  const updateTarget = live.target_version || admin.update_target;
  const updateCurrent = live.current || admin.update_current || boot.version;

  const jumpToUpdate = () => {
    document.querySelector("#admin-update")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return el(
    "div",
    { class: "grid", style: "gap:20px" },
    el("div", { class: "card" },
      el("h2", { style: "margin-top:0" }, "Administration"),
      el("p", { class: "muted small" },
        "Alles, was nur Owner sehen: Anmeldung einrichten, das Panel aktualisieren und die Discord-Werkzeuge verwalten."),
      el("div", { class: "stats", style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-top:14px" },
        adminTile("Anmeldung", admin.discord_enabled ? "Discord aktiv" : "Lokal nur", Boolean(admin.discord_enabled),
          () => { document.querySelector("#admin-discord")?.scrollIntoView({ behavior: "smooth", block: "start" }); }),
        adminTile("Panel-Update", updateAvailable
          ? "v" + (updateTarget || "?") + " verfügbar"
          : "v" + (updateCurrent || "–") + " aktuell", updateAvailable, jumpToUpdate),
        adminTile("Discord-Bot", admin.bot_ready ? "verbunden" : "Token fehlt", !admin.bot_ready, () => {
          document.querySelector("#admin-bot")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }),
        adminTile("Backups", (admin.backups || []).length + " vorhanden", !(admin.backups || []).length, () => {
          document.querySelector("#admin-data")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, "admin-tile-backups"),
      ),
    ),
    el("div", { id: "admin-discord" }, discordSetupCard()),
    el("div", { id: "admin-update" }, updatesView()),
    botPreviewCard(),
    adminRolesCard(),
    adminDataCard(),
  );
}

function adminTile(label, value, warn, onclick, id = null) {
  return el(
    "button",
    { ...(id ? { id } : {}), class: "card", style: "text-align:left;cursor:pointer;padding:14px 16px", onclick },
    el("div", { class: "stat-label" }, label),
    el("div", { class: "admin-tile-value", style: "font-weight:700;margin-top:4px;display:flex;align-items:center;gap:8px" },
      el("span", { class: "dot", style: "background:" + (warn ? "var(--warning, #f0b429)" : "var(--subtle)") }),
      value),
  );
}

/** Discord-OAuth komplett im Panel einrichten – ohne Dateien oder Neustart. */
function discordSetupCard() {
  const d = state.discord || {};
  if (d.error) {
    return el("div", { class: "card notice warn" }, t("Discord-Konfiguration nicht lesbar: ") + d.error);
  }
  const fields = d.fields || {};
  const value = (key) => (fields[key] ? fields[key].value || "" : "");
  const sourceOf = (key) => (fields[key] ? fields[key].source : null);

  const input = (key, label, hint, attrs = {}) => {
    const control = el("input", { ...attrs, value: value(key), "aria-label": label });
    const source = sourceOf(key);
    // Egg-Werte sind gesperrt, damit nicht versehentlich ein Panel-Wert gespeichert wird, der nie greift.
    if (source === "env") control.readOnly = true;
    return el(
      "div",
      { class: "field", style: "margin:0" },
      el("label", {}, label),
      control,
      source === "env"
        ? el("div", { class: "muted small" },
            "Aus der Egg-Umgebung gesetzt – hat Vorrang vor dem Panel. Eintrag gesperrt; nach Entfernen der Egg-Variable frei.")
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
      if (state.boot?.admin) {
        state.boot.admin.discord_enabled = Boolean(state.discord.enabled);
      }
      renderKeepingPlace('[data-focus-key="discord-save"]');
      if (state.discord.enabled) toast("Discord-Anmeldung ist aktiv.");
      else toast(t("Gespeichert. Es fehlen noch: " + (state.discord.missing || []).join(", ")), true);
    } catch (err) {
      toast(err.message, true);
      button.disabled = false;
      button.textContent = "Speichern";
    }
  };

  const reset = async () => {
    if (!confirm(t("Im Panel gespeicherte Discord-Daten wirklich löschen? Egg-Variablen bleiben erhalten."))) return;
    try {
      state.discord = await api("/settings/discord/reset", { method: "POST" });
      await loadAuthConfig();
      if (state.boot?.admin) {
        state.boot.admin.discord_enabled = Boolean(state.discord.enabled);
      }
      renderKeepingPlace('[data-focus-key="discord-save"]');
      toast("Gespeicherte Discord-Daten gelöscht.");
    } catch (err) { toast(err.message, true); }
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
      t("Einrichten direkt hier: Werte aus dem Discord Developer Portal eintragen und speichern – kein Neustart nötig. "),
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
        el("button", { class: "primary", "data-focus-key": "discord-save", onclick: save }, "Speichern"),
        anyStored
          ? el("button", { class: "ghost", onclick: reset }, "Gespeicherte Discord-Daten löschen")
          : null,
      ),
    ),
    !d.can_store_secret
      ? el("div", { class: "card notice warn", style: "margin-top:14px" },
          el("b", {}, "Secret sicher speichern: "),
          tFormat("Der Server konnte den Schlüssel nicht neben der Datenbank ablegen ({dir}). Bitte dort Schreibrechte prüfen oder TEAMPANEL_SECRET im Egg setzen.",
            { dir: d.data_dir || "DATA_DIR" }))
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

/** Discord-Bot: Token direkt im Admin-Bereich eintragen, verschlüsselt gespeichert. */
function botPreviewCard() {
  const bot = state.bot || {};
  const ready = Boolean(bot.ready ?? state.boot?.admin?.bot_ready);
  const tokenInput = el("input", {
    type: "password",
    autocomplete: "off",
    placeholder: bot.set ? t("Neuen Token eintragen (leer lassen = unverändert)") : "Bot-Token einfügen",
    "aria-label": "Bot-Token",
  });

  const save = async (ev) => {
    const button = ev.currentTarget;
    const token = tokenInput.value.trim();
    if (!token) return toast("Bitte den Bot-Token eintragen.", true);
    button.disabled = true;
    try {
      state.bot = await api("/settings/discord/bot", { method: "POST", body: { token } });
      tokenInput.value = "";
      await loadBotSettings();
      renderKeepingPlace();
      toast(state.bot.ready ? "Bot-Token gespeichert – der Bot ist verbunden." : "Bot-Token gespeichert. Es fehlt noch die Server-ID.", !state.bot.ready);
    } catch (err) {
      toast(err.message, true);
      button.disabled = false;
    }
  };

  // Prüft den ganzen Weg bis Discord und nennt den Grund, wenn es klemmt.
  const testDm = async (ev) => {
    const button = ev.currentTarget;
    button.disabled = true;
    try {
      await api("/settings/discord/bot/test", { method: "POST" });
      toast("Test-DM ist raus – schau in Discord nach.");
    } catch (err) {
      toast(err.message, true);
    } finally {
      button.disabled = false;
    }
  };

  const reset = async () => {
    if (!confirm(t("Im Panel gespeicherten Bot-Token löschen? Die Egg-Variable bleibt."))) return;
    try {
      state.bot = await api("/settings/discord/bot/reset", { method: "POST" });
      await loadBotSettings();
      renderKeepingPlace();
      toast("Gespeicherter Bot-Token gelöscht.");
    } catch (err) { toast(err.message, true); }
  };

  return el(
    "div",
    { id: "admin-bot", class: "card" },
    el("div", { class: "spread" },
      el("h2", { style: "margin:0" }, "Discord-Bot"),
      el("span", { class: "pill " + (ready ? "done" : "private") }, ready ? "verbunden" : "Token fehlt"),
    ),
    el("p", { class: "muted small" },
      "Token hier eintragen – er wird verschlüsselt gespeichert und nie angezeigt. Wer stattdessen die Egg-Variable setzt, hat Vorrang. Ohne Token laufen DMs und Rollen-Sync nicht; das Panel schon."),
    bot.set
      ? el("div", { class: "card notice ok", style: "margin:0 0 14px" },
          "Token ist gesetzt (" + (bot.source === "env" ? "Egg-Variable" : "verschlüsselt im Panel") + "). " +
            (ready ? "Der Bot ist verbunden." : "Es fehlt noch die Server-ID unter Discord-Anmeldung."))
      : null,
    el("div", { class: "inline", style: "align-items:flex-end;gap:8px" },
      el("div", { class: "field", style: "flex:1;min-width:220px;margin:0" }, tokenInput),
      el("button", { class: "primary", "data-focus-key": "bot-ok", onclick: save }, "Token speichern"),
      el("button", { class: "ghost", onclick: testDm }, "Test-DM an mich"),
      bot.source === "panel" ? el("button", { class: "ghost", onclick: reset }, "Löschen") : null),
    bot.source === "env"
      ? el("div", { class: "muted small", style: "margin-top:8px" },
          "Hinweis: Die Egg-Variable DISCORD_BOT_TOKEN hat Vorrang. Der Token hier wird gespeichert, greift aber erst, wenn die Egg-Variable entfernt ist.")
      : null,
    bot.set && bot.can_store === false
      ? el("div", { class: "muted small", style: "margin-top:8px" }, "Der Schlüssel ließ sich neben der Datenbank nicht ablegen – bitte Schreibrechte prüfen oder TEAMPANEL_SECRET setzen.")
      : null,
    el("div", { class: "stack small muted", style: "margin-top:14px" },
      el("div", {}, "1. Bot im Discord Developer Portal anlegen und unter Bot den Token kopieren."),
      el("div", {}, "2. Bot mit der Berechtigung „Nachrichten senden“ auf den Server einladen."),
      el("div", {}, "3. Token hier einfügen. DMs und Rollen-Sync gehen dann über den Bot."),
    ),
  );
}

/* ---------------- Update ---------------- */

/* ---------------- Update ---------------- */

/**
 * Wartungsseite: der Server schreibt seinen Fortschritt fort und die Seite fragt ihn
 * ab. Sie wird vor dem Update geöffnet, damit niemand in eine gerade abbrechende
 * Anwendung schaut, während Code und Assets neu gebaut werden.
 */
function openMaintenance(url) {
  if (!url || state.maintenance) return;
  state.maintenance = true;
  location.href = new URL(url, location.origin).toString();
}

/** Stößt einen Versionswechsel an (Branch-Stand oder konkrete Version). */
async function startUpdate(tag) {
  const label = tag ? tFormat("Version {tag}", { tag }) : t("den neuesten Branch-Stand");
  const ok = confirm(
    tFormat("Panel jetzt auf {label} aktualisieren?", { label }) + "\n\n" +
      t("· Datenbank wird vorher gesichert") + "\n" +
      t("· Code und Assets werden neu gebaut") + "\n" +
      t("· Das Panel startet danach neu (meist 30–60 Sekunden)"),
  );
  if (!ok) return;
  try {
    // Folgeseite öffnen, bevor der Neuaufbau beginnt.
    const startUrl = await api("/update/maintenance", { method: "POST" });
    const res = await api(tag ? "/update/install" : "/update/apply", { method: "POST", body: tag ? { tag } : {} });
    if (res.mode === "maintenance") {
      openMaintenance(res.maintenance_url || startUrl.url);
      return;
    }
    openMaintenance(startUrl.url);
  } catch (err) {
    toast(err.message, true);
    state.maintenance = false;
    render();
  }
}

/** Rein numerischer Versionsvergleich für die Reihenfolge in der Liste. */
function compareVersionStrings(a, b) {
  const pa = String(a).split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const left = pa[i] ?? 0;
    const right = pb[i] ?? 0;
    if (left !== right) return left > right ? 1 : -1;
  }
  return 0;
}

const UPDATE_FLOW = [
  ["Stand holen", "git fetch und git pull – nur der Code, die Datenbank bleibt."],
  ["Datenbank sichern", "Konsistenter Snapshot nach data/backups/ (die letzten 10 bleiben)."],
  ["Abhängigkeiten", "Nur bei geänderter package.json: bun install."],
  ["Assets neu bauen", "Alle Skripte werden gebündelt und geprüft. Baut etwas nicht, wird zurückgerollt."],
  ["Neustart", "Der Prozess startet neu und die Wartungsseite leitet zurück ins Panel."],
];

function updatesView() {
  const u = state.update || {};
  const boot = state.boot || {};
  const current = u.current || boot.version || "–";
  const latest = u.latest || null;
  const available = Boolean(u.update_available);
  const targetVersion = u.target_version || null;
  const targetKind = u.target_kind;
  const channel = u.channel === "beta" ? "beta" : "stable";
  const releases = Array.isArray(u.releases) ? u.releases : [];
  const gitCheckout = u.git_checkout !== false;
  const canInstall = gitCheckout && targetKind !== null;

  const changeChannel = async (next, ev) => {
    if (next === channel) return;
    const button = ev.currentTarget;
    button.disabled = true;
    try {
      state.update = await api("/update/channel", { method: "POST", body: { channel: next } });
      syncUpdateBadge();
      toast(next === "beta" ? "Beta-Kanal aktiv – Vorabversionen werden angeboten." : "Stable-Kanal aktiv – nur finale Versionen.");
    } catch (err) {
      toast(err.message, true);
    }
    renderKeepingPlace('[data-focus-key="update-channel-' + next + '"]');
  };

  const checkNow = async () => {
    try {
      state.update = await api("/update/check", { method: "POST" });
      syncUpdateBadge();
      toast(state.update.update_available
        ? "Neue Version v" + state.update.target_version + " verfügbar."
        : "Das Panel ist aktuell.");
    } catch (err) {
      toast(err.message, true);
    }
    renderKeepingPlace('[data-focus-key="update-check"]');
  };

  const installTag = (ev) => {
    const tag = ev.currentTarget.getAttribute("data-tag");
    if (tag) startUpdate(tag);
  };

  // ---------- Kopf: Version, Status, Hauptaktion ----------
  const header = el(
    "div",
    { class: "card up-head" },
    el(
      "div",
      { class: "up-head-main" },
      el("div", { class: "up-version" }, "v" + current),
      el("div", { class: "up-meta" },
        el("span", { class: "pill " + (available ? "waiting" : "done") },
          available ? "v" + (targetVersion || "?") + " verfügbar" : "aktuell"),
        el("span", { class: "muted small" }, u.checked_at ? t("zuletzt geprüft ") + when(u.checked_at) : t("noch nicht geprüft")),
        el("span", { class: "muted small" }, channel === "beta" ? "Beta-Kanal" : "Stable-Kanal"),
        el("span", { class: "muted small" }, u.repo || "kein Repository"),
      ),
      el("div", { class: "muted small" },
        gitCheckout
          ? "Vor dem Update wird die Datenbank gesichert. Danach bauen Code und Assets neu, das Panel startet automatisch neu."
          : "Kein Git-Checkout erkannt – Updates lassen sich hier nur ansehen. Manuell: git pull && bun install, danach neu starten."),
    ),
    el(
      "div",
      { class: "up-actions" },
      available && canInstall
        ? el("button", { class: "primary", onclick: () => startUpdate(null) }, "Auf v" + targetVersion + " aktualisieren")
        : el("button", { class: "primary", disabled: canInstall ? undefined : true, onclick: () => startUpdate(null) }, "Update installieren"),
      el("button", { class: "ghost", "data-focus-key": "update-check", onclick: checkNow }, "Nach Updates suchen"),
      u.repo
        ? el("a", { class: "chip", href: "https://github.com/" + u.repo, target: "_blank", rel: "noreferrer" }, "GitHub ↗")
        : null,
    ),
  );

  // ---------- Was beim Update passiert ----------
  const flowCard = el(
    "div",
    { class: "card" },
    el("h2", { class: "up-title" }, "Was beim Update passiert"),
    el("ol", { class: "up-flow" },
      ...UPDATE_FLOW.map(([title, text], index) =>
        el("li", {},
          el("span", { class: "up-flow-index" }, index + 1),
          el("div", {},
            el("strong", {}, title),
            el("div", { class: "muted small" }, text))))),
  );

  // ---------- Kanal ----------
  const channelCard = el(
    "div",
    { class: "card" },
    el("div", { class: "spread" },
      el("h2", { class: "up-title" }, "Kanal"),
      el("span", { class: "pill " + (channel === "beta" ? "waiting" : "done") }, channel === "beta" ? "Beta" : "Stable")),
    el("div", { class: "up-segment" },
      el("button", { class: channel === "stable" ? "active" : "", "data-focus-key": "update-channel-stable", onclick: (ev) => changeChannel("stable", ev) }, "Stable"),
      el("button", { class: channel === "beta" ? "active" : "", "data-focus-key": "update-channel-beta", onclick: (ev) => changeChannel("beta", ev) }, "Beta")),
    el("div", { class: "muted small", style: "margin-top:10px" },
      channel === "beta"
        ? "Beta nimmt zusätzlich Vorabversionen (z. B. v0.7.0-beta.1) – zum Testen, nicht für den Alltag."
        : "Stable bekommt nur finale Versionen."),
  );

  // ---------- Versionen ----------
  const versionList = el("div", { class: "up-list" },
    ...releases.map((r) => {
      const installed = r.version === current;
      const newer = !installed && compareVersionStrings(r.version, current) > 0;
      return el("div", { class: "up-version-row" + (installed ? " is-installed" : "") },
        el("div", { class: "up-version-mark" }, installed ? "●" : ""),
        el("div", { class: "up-version-info" },
          el("div", { class: "up-version-name" },
            "v" + r.version,
            r.prerelease ? el("span", { class: "pill waiting" }, "Beta") : null,
            newer ? el("span", { class: "pill" }, "neuer") : null),
          el("div", { class: "muted small" },
            r.published_at ? new Date(r.published_at).toLocaleDateString(localeTag()) : "Git-Tag")),
        el("div", { class: "up-version-action" },
          installed
            ? el("span", { class: "small muted" }, "installiert")
            : el("button", {
                class: "ghost small",
                disabled: gitCheckout ? undefined : true,
                "data-tag": r.tag,
                onclick: installTag,
              }, "Installieren")));
    }));

  const versionsCard = el(
    "div",
    { class: "card" },
    el("div", { class: "spread" },
      el("h2", { class: "up-title" }, "Versionen"),
      el("span", { class: "muted small" }, channel === "beta" ? "Stable + Beta" : "nur Stable")),
    gitCheckout
      ? el("p", { class: "muted small" }, "Jede Version lässt sich installieren – auch eine ältere (Downgrade). Danach baut sich das Panel neu.")
      : el("p", { class: "muted small" }, "Liste nur zur Anzeige – installieren geht nur im Git-Checkout."),
    !releases.length
      ? el("div", { class: "muted small" }, "Noch keine Versionen – „Nach Updates suchen“ startet eine Prüfung.")
      : releases.length > 3
        ? el("details", { class: "up-versions" },
            el("summary", {}, "Alle " + releases.length + " Versionen anzeigen"),
            versionList)
        : versionList,
  );

  // ---------- Changelog ----------
  const notesCard = latest
    ? el("div", { class: "card" },
        el("div", { class: "spread" },
          el("h2", { class: "up-title" }, "Release " + latest.tag),
          latest.url ? el("a", { class: "small", href: latest.url, target: "_blank", rel: "noreferrer" }, "auf GitHub ↗") : null),
        el("div", { class: "muted small" },
          latest.name + (latest.published_at ? " · " + new Date(latest.published_at).toLocaleDateString(localeTag()) : "")),
        el("div", { class: "up-notes" }, latest.notes || "Kein Changelog hinterlegt."))
    : null;

  return el("div", { class: "up-page" },
    header,
    u.error ? el("div", { class: "card notice warn" }, u.error) : null,
    el("div", { class: "up-cols" },
      el("div", { class: "up-col" }, flowCard, channelCard, versionsCard),
      el("div", { class: "up-col" }, notesCard)),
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
    ideasSection(),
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
          aboutPoint("questions", "Ideen fürs Panel", "Was am Panel fehlt, wird als GitHub-Issue eingetragen – mit einer Schritt-für-Schritt-Anleitung hier auf der Seite."),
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
        el("p", {}, "Ideen für das Panel laufen über das GitHub-Repository: Oben auf dieser Seite steht Schritt für Schritt, wie daraus ein Issue wird – dort wird es beantwortet und umgesetzt."),
        el("p", {}, "Wie viele Server das Panel nutzen, zählt jeder Server anonym mit: einmal pro Tag eine Zufalls-Kennung und die Version, keine IP, keine Adresse, keine Namen. Mit INSTALL_STATS_OPT_OUT=1 lässt sich das abschalten."),
      ),
      el("div", { class: "inline", style: "margin-top:14px" },
        el("a", { class: "chip", href: "https://github.com/" + FALLBACK_QUESTION_REPO, target: "_blank", rel: "noopener noreferrer" }, "Quellcode auf GitHub"),
        el("button", { class: "chip", onclick: () => document.getElementById("about-ideas")?.scrollIntoView({ behavior: "smooth", block: "start" }) }, "Zu Ideen"),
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
      el("span", {}, tFormat("{active} davon waren heute aktiv. Die eigene Instanz meldet einmal täglich nur eine Zufallskennung und die Version – ohne IP und ohne Daten.", { active: stats.active })),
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
  // Vor dem Aufräumen der Query merken: /aufgaben?task=42 soll auch nach dem Login öffnen.
  const initialTask = taskIdFromUrl(location.search);
  if (initialTask) rememberPendingTask(initialTask);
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
      toast(t(message), isError);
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
  const pendingTask = takePendingTask();
  if (pendingTask) await openTask(pendingTask);
  void refreshInstallStats();
  if (authCode) {
    const [message, isError] = AUTH_FLASH[authCode] || AUTH_FLASH.error;
    toast(message, isError);
  }
}

/* ---------------- Benachrichtigungen, Ziele, Anhänge, Admin-Daten ---------------- */

/** Kleiner Umschalter in der Kopfzeile: zeigt die Sprache, auf die gewechselt wird. */
function languageSwitch() {
  const index = LANGUAGES.findIndex((language) => language.code === getLang());
  const next = LANGUAGES[(index + 1) % LANGUAGES.length] || LANGUAGES[0];
  return el(
    "button",
    {
      class: "ghost lang-switch",
      type: "button",
      title: t("Sprache wechseln") + " · " + next.label,
      "aria-label": t("Sprache wechseln") + " · " + next.label,
      onclick: () => changeLanguage(next.code),
    },
    next.short,
  );
}

/** Sprache wechseln: sofort im UI, im Hintergrund im Konto gespeichert. */
async function changeLanguage(code) {
  const language = setLang(code);
  if (state.me) {
    state.me.language = language;
    if (state.boot?.member) state.boot.member.language = language;
    try {
      await api("/me/language", { method: "POST", body: { language } });
    } catch (err) {
      toast(err.message, true);
    }
  }
  render();
}

function languageCard() {
  const select = el(
    "select",
    { id: "language-select", onchange: (ev) => changeLanguage(ev.target.value) },
    ...LANGUAGES.map((language) =>
      el("option", { value: language.code, selected: language.code === getLang() ? "selected" : undefined }, language.label)),
  );
  return el(
    "div",
    { class: "card" },
    el("h2", {}, "Sprache"),
    el("p", { class: "muted small" },
      "Deutsch und Englisch sind eingebaut. Weitere Sprachen lassen sich über public/i18n.js ergänzen – ohne Änderungen an den Ansichten."),
    el("div", { style: "max-width:280px;margin-top:12px" }, field("Sprache der Oberfläche", select)),
  );
}

function authLangSwitch() {
  return el(
    "div",
    { class: "auth-lang", role: "group", "aria-label": t("Sprache wechseln") },
    ...LANGUAGES.map((language) =>
      el("button", {
        class: "ghost small" + (language.code === getLang() ? " is-active" : ""),
        type: "button",
        title: language.label,
        onclick: () => changeLanguage(language.code),
      }, language.short)),
  );
}

function notifyBell() {
  const unread = state.boot?.notifications?.unread || 0;
  return el(
    "button",
    {
      class: "ghost bell" + (unread ? " has-unread" : ""),
      type: "button",
      title: unread ? t(unread + " neue Hinweise") : t("Benachrichtigungen"),
      "aria-label": t(unread ? "Benachrichtigungen, " + unread + " neu" : "Benachrichtigungen"),
      onclick: () => openNotifications(),
    },
    el("span", { class: "bell-glyph", "aria-hidden": "true" }),
    unread ? el("span", { class: "bell-count" }, unread > 9 ? "9+" : String(unread)) : null,
  );
}

async function openNotifications() {
  let data;
  try {
    data = await api("/notifications");
  } catch (err) {
    return toast(err.message, true);
  }
  const settings = data.settings || {};
  const list = data.notifications || [];
  const panelToggle = el("input", { type: "checkbox", checked: settings.panel ? "checked" : undefined });
  const discordToggle = el("input", {
    type: "checkbox",
    checked: settings.discord ? "checked" : undefined,
    disabled: settings.discord_linked ? undefined : "disabled",
  });
  const saveSettings = async () => {
    try {
      const res = await api("/notifications/settings", {
        method: "POST",
        body: { panel: panelToggle.checked, discord: discordToggle.checked },
      });
      if (state.boot) {
        state.boot.notifications = { ...(state.boot.notifications || {}), settings: res.settings, bot_ready: res.bot_ready };
      }
      toast("Benachrichtigungen gespeichert.");
    } catch (err) { toast(err.message, true); }
  };

  const rows = list.map((n) =>
    el(
      "div",
      {
        class: "notif" + (n.read_at ? "" : " unread"),
        role: n.task_id ? "button" : undefined,
        tabindex: n.task_id ? "0" : undefined,
        onclick: async () => {
          if (!n.task_id) return;
          try {
            if (!n.read_at) await api("/notifications/read", { method: "POST", body: { ids: [n.id] } });
          } catch { /* bleibt ungelesen */ }
          state.modal = null;
          await openTask(n.task_id);
        },
        onkeydown: n.task_id
          ? keyActivate(async () => {
              try {
                if (!n.read_at) await api("/notifications/read", { method: "POST", body: { ids: [n.id] } });
              } catch { /* bleibt ungelesen */ }
              state.modal = null;
              await openTask(n.task_id);
            })
          : undefined,
      },
      el("div", { class: "spread" },
        el("b", {}, n.title),
        el("span", { class: "when" }, when(n.created_at)),
      ),
      n.body ? el("div", { class: "muted small", style: "margin-top:3px" }, n.body) : null,
    ),
  );

  showModal(() => modalBox(
    "Benachrichtigungen",
    [
      el(
        "div",
        { class: "card inset" },
        el("h3", {}, "Zustellung"),
        el("label", { class: "pick" }, panelToggle, "Im Panel anzeigen"),
        el("label", { class: "pick" }, discordToggle, "Per Discord-DM"),
        el("div", { class: "muted small", style: "margin:8px 0" },
          data.bot_ready
            ? "Discord-Bot ist eingerichtet. DMs kommen nur, wenn dein Konto verknüpft ist."
            : "Ohne DISCORD_BOT_TOKEN gibt es keine Discord-DMs – Panel-Hinweise funktionieren trotzdem."),
        el("button", { class: "small", onclick: saveSettings }, "Speichern"),
      ),
      list.length
        ? el("div", { class: "notif-list" }, ...rows)
        : el("div", { class: "empty" }, "Noch keine Hinweise. Sobald dir etwas zugewiesen wird, steht es hier."),
    ],
    [
      list.some((n) => !n.read_at)
        ? el("button", {
            class: "ghost",
            onclick: async () => {
              try {
                const res = await api("/notifications/read", { method: "POST", body: {} });
                if (state.boot) state.boot.notifications = { ...(state.boot.notifications || {}), unread: res.unread };
                state.modal = null;
                await loadBoot();
                render();
              } catch (err) { toast(err.message, true); }
            },
          }, "Alle als gelesen")
        : null,
      el("button", { class: "primary", onclick: () => closeModal() }, "Schließen"),
    ].filter(Boolean),
  ));
  render();
}

function notifySettingsCard() {
  const settings = state.boot?.notifications?.settings || {};
  const panel = el("input", { type: "checkbox", checked: settings.panel ? "checked" : undefined });
  const discord = el("input", {
    type: "checkbox",
    checked: settings.discord ? "checked" : undefined,
    disabled: settings.discord_linked ? undefined : "disabled",
  });
  const save = async () => {
    try {
      const res = await api("/notifications/settings", {
        method: "POST",
        body: { panel: panel.checked, discord: discord.checked },
      });
      if (state.boot) state.boot.notifications = { ...(state.boot.notifications || {}), settings: res.settings };
      toast("Benachrichtigungen gespeichert.");
    } catch (err) { toast(err.message, true); }
  };
  return el(
    "div",
    { class: "card" },
    el("h2", {}, "Benachrichtigungen"),
    el("p", { class: "muted small" },
      "Hinweise landen oben unter der Glocke. Discord-DMs gibt es nur mit verknüpftem Konto und laufendem Bot."),
    el("div", { class: "stack", style: "gap:8px;margin-top:12px" },
      el("label", { class: "pick" }, panel, "Im Panel anzeigen"),
      el("label", { class: "pick" }, discord,
        settings.discord_linked ? "Per Discord-DM" : "Per Discord-DM (Konto nicht verknüpft)"),
    ),
    el("button", { class: "small primary", style: "margin-top:12px", onclick: save }, "Speichern"),
  );
}

/** „Meine Aufgaben“: nach Dringlichkeit gruppiert statt einer endlosen Liste. */
/* ---------------- Meine Woche ---------------- */

function weekView() {
  const boot = state.boot || {};
  const today = todayIso();
  const list = (state.tasks || []).filter((task) => isUnfinishedTask(task) &&
    (isMine(task) || (task.personal === 1 && task.creator_id === boot.member?.id)));
  const overdue = list.filter((task) => task.due_at && task.due_at < today).length;
  const openLabel = list.length === 1 ? t("1 offene Aufgabe") : tFormat("{n} offene Aufgaben", { n: list.length });
  return el("div", { class: "stack", style: "gap:16px" },
    el("div", { class: "card spread" },
      el("div", {},
        el("h2", { style: "margin:0" }, "Meine Woche"),
        el("div", { class: "muted small" },
          openLabel + (overdue ? " · " + tFormat("{n} überfällig", { n: overdue }) : "")),
      ),
      el("button", { class: "ghost", onclick: openSearch }, "Suchen (Strg+K)"),
    ),
    el("div", { class: "card" }, myTasksGroups(list)),
  );
}

/* ---------------- Globale Suche ---------------- */

const SEARCH_GROUP_LABEL = {
  tasks: "Aufgaben",
  comments: "Kommentare",
  meetings: "Besprechungen",
  members: "Personen",
};

function searchTrigger() {
  return el("button", {
    class: "ghost search-trigger",
    type: "button",
    title: "Suchen (Strg+K)",
    "aria-label": "Suchen (Strg+K)",
    onclick: openSearch,
  }, el("span", { class: "search-trigger-label" }, "Suchen"), el("kbd", { class: "search-kbd" }, "Strg K"));
}

function openSearch() {
  if (!state.me) return;
  state.searchOpen = true;
  state.searchQuery = "";
  state.searchResults = null;
  state.searchItems = [];
  state.searchIndex = 0;
  state.searchBusy = false;
  render();
  renderSearchResults();
  setTimeout(() => document.getElementById("global-search")?.focus(), 0);
}

function closeSearch() {
  if (!state.searchOpen) return;
  state.searchOpen = false;
  state.searchQuery = "";
  state.searchResults = null;
  state.searchItems = [];
  render();
}

function searchOverlay() {
  const input = el("input", {
    id: "global-search",
    class: "search-input",
    type: "search",
    placeholder: "Aufgaben, Kommentare, Besprechungen, Personen…",
    autocomplete: "off",
    "aria-label": "Globale Suche",
    value: state.searchQuery,
    oninput: (ev) => { state.searchQuery = ev.target.value; scheduleSearch(); },
    onkeydown: (ev) => {
      const items = state.searchItems || [];
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        state.searchIndex = Math.min(state.searchIndex + 1, Math.max(items.length - 1, 0));
        highlightSearch();
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        state.searchIndex = Math.max(state.searchIndex - 1, 0);
        highlightSearch();
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        runSearchItem(state.searchIndex);
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        closeSearch();
      }
    },
  });
  return el("div", {
    class: "search-overlay",
    onclick: (ev) => { if (ev.target === ev.currentTarget) closeSearch(); },
  },
    el("div", { class: "search-panel", role: "dialog", "aria-modal": "true", "aria-label": "Suche" },
      el("div", { class: "search-head" },
        input,
        el("button", { class: "ghost small", onclick: closeSearch, title: "Schließen", "aria-label": "Suche schließen" }, "✕"),
      ),
      el("div", { id: "search-results", class: "search-results" }),
      el("div", { class: "search-foot" },
        el("span", {}, "↑ ↓ wählen"),
        el("span", {}, "↵ öffnen"),
        el("span", {}, "Esc schließen"),
      ),
    ),
  );
}

function searchItems(data) {
  const items = [];
  if (!data) return items;
  for (const task of data.tasks || []) {
    items.push({
      group: "tasks",
      title: task.title,
      meta: t(STATUS_LABEL[task.status] || task.status) + (task.due_at ? " · " + task.due_at : ""),
      run: () => openTask(task.id),
    });
  }
  for (const comment of data.comments || []) {
    items.push({
      group: "comments",
      title: comment.title,
      meta: "@" + comment.author + " · " + comment.body,
      run: () => openTask(comment.task_id),
    });
  }
  for (const meeting of data.meetings || []) {
    items.push({ group: "meetings", title: meeting.title, meta: when(meeting.starts_at), run: () => openMeeting(meeting.id) });
  }
  for (const member of data.members || []) {
    items.push({ group: "members", title: member.display_name, meta: "@" + member.username, run: () => openMemberProfile(member.id) });
  }
  return items;
}

function renderSearchResults() {
  const box = document.getElementById("search-results");
  if (!box) return;
  const query = state.searchQuery.trim();
  if (query.length < 2) {
    state.searchItems = [];
    box.replaceChildren(el("div", { class: "search-empty" }, "Mindestens zwei Zeichen eingeben."));
    return;
  }
  if (state.searchBusy && !state.searchResults) {
    box.replaceChildren(el("div", { class: "search-empty" }, "Suche…"));
    return;
  }
  const data = state.searchResults;
  const items = searchItems(data);
  state.searchItems = items;
  if (!items.length) {
    box.replaceChildren(el("div", { class: "search-empty" }, "Nichts gefunden."));
    return;
  }
  let lastGroup = null;
  const nodes = [];
  items.forEach((item, index) => {
    if (item.group !== lastGroup) {
      nodes.push(el("div", { class: "search-group" }, SEARCH_GROUP_LABEL[item.group] || item.group));
      lastGroup = item.group;
    }
    nodes.push(el("button", {
      class: "search-item" + (index === state.searchIndex ? " active" : ""),
      type: "button",
      onclick: () => runSearchItem(index),
      onmousemove: () => {
        if (state.searchIndex === index) return;
        state.searchIndex = index;
        highlightSearch();
      },
    }, el("span", { class: "search-title" }, rawText(item.title)), el("span", { class: "search-meta" }, rawText(item.meta))));
  });
  box.replaceChildren(...nodes);
}

function highlightSearch() {
  const box = document.getElementById("search-results");
  if (!box) return;
  [...box.querySelectorAll(".search-item")].forEach((node, index) => {
    node.classList.toggle("active", index === state.searchIndex);
    if (index === state.searchIndex) node.scrollIntoView({ block: "nearest" });
  });
}

function runSearchItem(index) {
  const item = (state.searchItems || [])[index];
  if (!item) return;
  closeSearch();
  item.run();
}

let searchTimer = null;

function scheduleSearch() {
  const value = state.searchQuery.trim();
  state.searchIndex = 0;
  clearTimeout(searchTimer);
  if (value.length < 2) {
    state.searchResults = null;
    state.searchBusy = false;
    renderSearchResults();
    return;
  }
  state.searchBusy = true;
  if (!state.searchResults) renderSearchResults();
  searchTimer = setTimeout(async () => {
    const seq = ++state.searchSeq;
    try {
      const data = await api("/search?q=" + encodeURIComponent(value));
      if (seq !== state.searchSeq) return;
      state.searchResults = data;
    } catch {
      if (seq !== state.searchSeq) return;
      state.searchResults = { tasks: [], comments: [], meetings: [], members: [] };
    }
    state.searchBusy = false;
    renderSearchResults();
  }, 180);
}

function myTasksGroups(list) {
  const today = todayIso();
  const weekEnd = new Date();
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weekIso = weekEnd.toISOString().slice(0, 10);
  const sorted = list.slice().sort((a, b) =>
    String(a.due_at || "9999-12-31").localeCompare(String(b.due_at || "9999-12-31")) || a.id - b.id);
  const overdue = [];
  const todayList = [];
  const week = [];
  const later = [];
  for (const task of sorted) {
    if (task.due_at && task.due_at < today) overdue.push(task);
    else if (task.due_at === today) todayList.push(task);
    else if (task.due_at && task.due_at <= weekIso) week.push(task);
    else later.push(task);
  }
  const group = (title, rows, warn) => rows.length
    ? el(
        "div",
        { class: "my-group" },
        el("div", { class: "my-group-head" },
          el("h3", {}, title),
          el("span", { class: "badge" + (warn ? " badge-warn" : "") }, rows.length),
        ),
        el("div", { class: "list" }, ...rows.map(taskRow)),
      )
    : null;
  const groups = [
    group("Überfällig", overdue, true),
    group("Heute", todayList, true),
    group("Diese Woche", week, false),
    group("Später & ohne Datum", later, false),
  ].filter(Boolean);
  return groups.length
    ? el("div", { class: "stack", style: "gap:16px" }, ...groups)
    : el("div", { class: "empty" }, "Nichts für dich offen. Stark.");
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  const number = (amount) => amount.toLocaleString(localeTag(), { maximumFractionDigits: 1 });
  if (value < 1024) return number(value) + " B";
  if (value < 1024 * 1024) return number(value / 1024) + " KB";
  return number(value / (1024 * 1024)) + " MB";
}

function adminDataCard() {
  const list = el("div", { class: "stack", style: "gap:8px" }, el("div", { class: "muted small" }, "Lade Backups…"));
  const info = el("div", { class: "muted small" });
  const load = async () => {
    try {
      const data = await api("/admin/data");
      info.textContent = "Uploads: " + data.uploads.count + " Dateien · " + formatBytes(data.uploads.bytes) +
        " · Datenbank: " + formatBytes(data.db_size);
      list.replaceChildren(
        ...(data.backups.length
          ? data.backups.map((backup) =>
              el("div", { class: "attach" },
                el("span", { class: "attach-name" }, backup.name),
                el("span", { class: "muted small" }, formatBytes(backup.size) + " · " + when(backup.modified_at)),
                el("a", { class: "ghost small", href: "/api/admin/data/backups/" + encodeURIComponent(backup.name) }, "Herunterladen"),
              ))
          : [el("div", { class: "muted small" }, "Noch kein Backup. Beim nächsten Update wird automatisch eins angelegt.")]),
      );
    } catch (err) {
      list.replaceChildren(el("div", { class: "muted small" }, t("Backups nicht lesbar: ") + err.message));
    }
  };
  const card = el(
    "div",
    { id: "admin-data", class: "card" },
    el("div", { class: "spread" },
      el("h2", { style: "margin:0" }, "Daten & Backups"),
      el("button", {
        class: "primary small",
        "data-focus-key": "admin-backup",
        onclick: async (ev) => {
          const button = ev.currentTarget;
          button.disabled = true;
          try {
            const res = await api("/admin/data/backup", { method: "POST" });
            if (state.boot?.admin) state.boot.admin.backups = res.backups;
            const count = (res.backups || []).length;
            const tile = document.getElementById("admin-tile-backups");
            if (tile) {
              tile.replaceWith(adminTile(
                "Backups",
                count + " vorhanden",
                !count,
                () => { document.querySelector("#admin-data")?.scrollIntoView({ behavior: "smooth", block: "start" }); },
                "admin-tile-backups",
              ));
            }
            toast("Backup angelegt.");
            await load();
          } catch (err) {
            toast(err.message, true);
          } finally {
            button.disabled = false;
          }
        },
      }, "Backup jetzt anlegen"),
    ),
    el("p", { class: "muted small" },
      "Vor jedem Update wird automatisch gesichert. Die letzten 10 Backups bleiben erhalten; Download nur für Owner."),
    info,
    list,
  );
  void load();
  return card;
}

function adminRolesCard() {
  const roleInput = el("input", { placeholder: "Discord-Rollen-ID (nur Zahlen)", inputmode: "numeric" });
  const teamSel = el("select", {},
    el("option", { value: "" }, "— Gruppe wählen —"),
    ...(state.boot?.all_teams || []).map((t) => el("option", { value: String(t.id) }, t.name)));
  const mappingList = el("div", { class: "stack", style: "gap:8px" }, el("div", { class: "muted small" }, "Lade Zuordnungen…"));
  const status = el("div", { class: "muted small" });
  const showMappings = (items) => {
    const rows = (items || []).map((mapping) =>
      el("div", { class: "mapping" },
        el("code", {}, mapping.role_id),
        el("span", { class: "muted" }, "→"),
        el("span", { class: "chip" }, rawText(mapping.team_name)),
        el("button", {
          class: "ghost small",
          title: "Zuordnung entfernen",
          onclick: async () => {
            try {
              const res = await api("/admin/roles/" + encodeURIComponent(mapping.role_id), { method: "DELETE" });
              showMappings(res.mappings);
            } catch (err) { toast(err.message, true); }
          },
        }, "✕"),
      ));
    mappingList.replaceChildren(...(rows.length ? rows : [el("div", { class: "muted small" }, "Noch keine Rolle mit einer Gruppe verknüpft.")]));
  };
  const load = async () => {
    try {
      const data = await api("/admin/roles");
      showMappings(data.mappings);
      const sync = data.last_sync || {};
      const auto = sync.at
        ? tFormat("Letzter automatischer Abgleich: {when} – {n} Konten geprüft, {c} geändert.", {
            when: new Date(sync.at).toLocaleString(localeTag()),
            n: String(sync.members ?? 0),
            c: String(sync.changed ?? 0),
          })
        : t("Automatischer Abgleich: alle 10 Minuten, sobald Bot und Zuordnung stehen.");
      status.textContent = data.bot_ready
        ? t("Bot verbunden.") + " " + auto
        : t("Ohne DISCORD_BOT_TOKEN wird nur die Zuordnung gespeichert – der Sync braucht den Bot.");
    } catch (err) {
      status.textContent = t("Rollen nicht lesbar: ") + err.message;
    }
  };
  const card = el(
    "div",
    { id: "admin-roles", class: "card" },
    el("div", { class: "spread" },
      el("h2", { style: "margin:0" }, "Discord-Rollen → Gruppen"),
      el("button", {
        class: "ghost small",
        "data-focus-key": "admin-sync",
        onclick: async (ev) => {
          const button = ev.currentTarget;
          button.disabled = true;
          try {
            const res = await api("/admin/roles/sync", { method: "POST" });
            const changed = Number(res.changed || 0);
            showMappings(res.mappings);
            await load();
            try {
              await loadBoot();
              await refreshTasks();
            } catch { /* Mitglieder- und Aufgabendaten bleiben beim letzten Stand */ }
            toast(changed
              ? (changed === 1 ? "Sync fertig – 1 Mitglied angepasst." : "Sync fertig – " + changed + " Mitglieder angepasst.")
              : "Sync fertig – nichts zu ändern.");
          } catch (err) {
            toast(err.message, true);
          } finally {
            button.disabled = false;
          }
        },
      }, "Jetzt synchronisieren"),
    ),
    el("p", { class: "muted small" },
      "Nur gemappte Rollen werden angewendet – andere Gruppen bleiben unangetastet. Rollen-IDs stehen in Discord unter Servereinstellungen → Rollen."),
    el("p", { class: "muted small" },
      "Der Abgleich läuft automatisch alle 10 Minuten und zusätzlich beim Discord-Login. ROLE_SYNC_MINUTES ändert das Intervall, 0 schaltet ihn ab."),
    el("div", { class: "inline", style: "margin-bottom:12px" }, roleInput, teamSel,
      el("button", {
        class: "small",
        onclick: async () => {
          if (!roleInput.value.trim() || !teamSel.value) return toast("Rollen-ID und Gruppe wählen.", true);
          try {
            const res = await api("/admin/roles", {
              method: "POST",
              body: { role_id: roleInput.value.trim(), team_id: Number(teamSel.value) },
            });
            roleInput.value = "";
            showMappings(res.mappings);
            toast("Zuordnung gespeichert.");
          } catch (err) { toast(err.message, true); }
        },
      }, "Verknüpfen")),
    mappingList,
    status,
  );
  void load();
  return card;
}

function start() {
  bootApp();
}

start();

// Zurück/Vorwärts: Ansicht wechseln oder die offene Aufgabe schließen.
window.addEventListener("popstate", () => {
  if (!state.me) return;
  const taskId = taskIdFromUrl();
  if (taskId && taskId !== state.taskId) {
    openTask(taskId, false, null, true);
    return;
  }
  if (state.modal && state.taskId) {
    const view = viewFromPath() || "dashboard";
    if (canSeeView(view)) state.view = view;
    closeModal({ fromHistory: true });
    return;
  }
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

// Globale Suche: Strg/Cmd+K öffnet, Escape schließt. Modals schließen mit Escape.
window.addEventListener("keydown", (ev) => {
  if (!state.me) return;
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k") {
    ev.preventDefault();
    if (state.searchOpen) closeSearch(); else openSearch();
  } else if (ev.key === "Escape" && state.searchOpen) {
    closeSearch();
  } else if (ev.key === "Escape" && state.modal) {
    ev.preventDefault();
    closeModal();
  } else if (ev.key === "Tab" && state.modal && !state.searchOpen) {
    trapModalFocus(ev);
  }
});
