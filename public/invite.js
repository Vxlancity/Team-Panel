import { LANGUAGES, getLang, setLang, initLang, t } from "./i18n.js";

initLang();

const root = document.getElementById("invite-app");
const token = new URLSearchParams(location.search).get("token") || "";
const state = { info: null, error: null };

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function field(labelText, control) {
  const wrapper = node("div", "field");
  const id = "invite-field-" + Math.random().toString(36).slice(2, 8);
  control.id = id;
  const label = node("label", null, labelText);
  label.htmlFor = id;
  wrapper.append(label, control);
  return wrapper;
}

function languageSwitch() {
  const index = LANGUAGES.findIndex((language) => language.code === getLang());
  const next = LANGUAGES[(index + 1) % LANGUAGES.length] || LANGUAGES[0];
  const button = node("button", "ghost small lang-switch", next.short);
  button.type = "button";
  button.title = t("Sprache wechseln");
  button.addEventListener("click", () => { setLang(next.code); render(); });
  return button;
}

function shell(...children) {
  const wrap = node("div", "login-wrap");
  const grid = node("div", "login-shell single");
  const card = node("div", "login-card");
  card.append(...children.filter((child) => child !== null && child !== undefined));
  grid.append(card);
  wrap.append(grid);
  return wrap;
}

function brand(panelName) {
  const row = node("div", "brand");
  const mark = node("div", "brand-mark");
  mark.setAttribute("aria-hidden", "true");
  const names = node("div");
  names.append(node("div", "brand-name", panelName), node("div", "brand-sub", "TeamPanel"));
  row.append(mark, names);
  return row;
}

function showError(message) {
  root.replaceChildren(shell(
    brand("TeamPanel"),
    node("h2", "setup-title", t("Link nicht verwendbar")),
    node("p", "login-sub", message),
    (() => {
      const link = node("a", "primary", t("Zur Anmeldung"));
      link.href = "/";
      link.style.display = "inline-block";
      link.style.marginTop = "14px";
      link.style.textDecoration = "none";
      return link;
    })(),
    languageSwitch(),
  ));
}

function renderForm() {
  const info = state.info;
  const isReset = info.kind === "reset";
  const display = document.createElement("input");
  display.value = info.display_name || "";
  display.maxLength = 40;
  display.autocomplete = "name";
  const password = document.createElement("input");
  password.type = "password";
  password.autocomplete = "new-password";
  password.minLength = 8;
  password.required = true;
  const confirm = document.createElement("input");
  confirm.type = "password";
  confirm.autocomplete = "new-password";
  confirm.minLength = 8;
  confirm.required = true;
  const error = node("div", "muted small");
  error.style.color = "#f87171";
  error.style.marginTop = "10px";

  const submit = node("button", "primary", isReset ? t("Neues Passwort speichern") : t("Konto erstellen"));
  submit.type = "submit";
  submit.style.marginTop = "6px";

  const form = node("form");
  form.append(...[
    isReset ? null : field(t("Anzeigename"), display),
    field(t("Passwort (mindestens 8 Zeichen)"), password),
    field(t("Passwort wiederholen"), confirm),
    error,
    submit,
  ].filter((child) => child !== null));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    if (password.value.length < 8) {
      error.textContent = t("Das Passwort braucht mindestens 8 Zeichen.");
      return;
    }
    if (password.value !== confirm.value) {
      error.textContent = t("Die Passwörter stimmen nicht überein.");
      return;
    }
    submit.disabled = true;
    submit.textContent = t("Speichern…");
    try {
      const res = await fetch("/api/invites/" + encodeURIComponent(token), {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: password.value, display_name: display.value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(t(data.error || "Das hat nicht funktioniert."));
      root.replaceChildren(shell(
        brand(info.panel_name || "TeamPanel"),
        node("h2", "setup-title", isReset ? t("Passwort gespeichert") : t("Konto erstellt")),
        node("p", "login-sub", t("Du wirst zur Anmeldung weitergeleitet…")),
      ));
      location.replace("/");
    } catch (err) {
      error.textContent = err.message;
      submit.disabled = false;
      submit.textContent = isReset ? t("Neues Passwort speichern") : t("Konto erstellen");
    }
  });

  root.replaceChildren(shell(
    brand(info.panel_name || "TeamPanel"),
    node("h2", "setup-title", isReset ? t("Neues Passwort setzen") : t("Willkommen im Team")),
    node("p", "login-sub", isReset
      ? t("Setze ein neues Passwort für dein Konto.")
      : t("Setze dein Passwort, um das Konto zu aktivieren.")),
    info.username ? node("div", "muted small", "@" + info.username) : null,
    form,
    node("div", "hero-hint", t("Der Link ist nur einmal verwendbar.")),
    languageSwitch(),
  ));
  setTimeout(() => password.focus(), 0);
}

function render() {
  if (state.error) return showError(state.error);
  if (state.info) return renderForm();
  root.replaceChildren(shell(
    brand("TeamPanel"),
    node("p", "login-sub", t("Link wird geprüft…")),
    languageSwitch(),
  ));
}

async function load() {
  if (!token) {
    state.error = t("Dieser Link ist ungültig.");
    return render();
  }
  render();
  try {
    const res = await fetch("/api/invites/" + encodeURIComponent(token));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      state.error = t(data.error || "Dieser Link ist ungültig.");
      return render();
    }
    state.info = data;
    render();
  } catch {
    state.error = t("Server nicht erreichbar.");
    render();
  }
}

void load();