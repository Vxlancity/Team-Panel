/**
 * Wartungsseite, die ohne public/maintenance.html auskommt.
 *
 * Nach einem Update liegt unter /home/container/public/maintenance.html
 * manchmal keine Datei – dann zeigte /maintenance nur einen ENOENT-Fehler, und
 * die Seite, die den Update-Fortschritt anzeigen soll, war weg. Diese Fassung
 * steckt deshalb im Code des Servers selbst: Sie fragt denselben Status-Endpunkt
 * ab, ist ebenfalls zweisprachig und kann ein Update direkt starten.
 *
 * public/maintenance.html bleibt die Quelle der Wahrheit für Aussehen und
 * Ablauf; die Teile zwischen den tp:-Markern werden ebenfalls hier eingebettet
 * (geprüft in tests/static-pages.test.ts), damit beide Fassungen nicht
 * auseinanderlaufen.
 */

export const MAINTENANCE_PAGE_MARKUP = [
  "<div class=\"lang-switch\" role=\"group\" aria-label=\"Sprache / Language\">",
  "<button type=\"button\" data-lang=\"de\">DE</button>",
  "<button type=\"button\" data-lang=\"en\">EN</button>",
  "</div>",
  "<div class=\"eyebrow\" id=\"panel-name\">TeamPanel</div>",
  "<h1 id=\"title\">Panel wird aktualisiert</h1>",
  "<p id=\"lead\">Das Panel baut sich gerade neu auf. Die Seite aktualisiert sich von selbst, sobald alles bereit ist.</p>",
  "<p class=\"status\"><span id=\"phase\">Vorbereitung</span> · <span id=\"percent\">0&nbsp;%</span> · <span class=\"elapsed\" id=\"elapsed\">0:00</span></p>",
  "<section class=\"card\" aria-live=\"polite\">",
  "<div class=\"row\">",
  "<strong id=\"phase-row\">Vorbereitung</strong>",
  "<span class=\"count\"><span id=\"percent-row\">0&nbsp;%</span> · <span class=\"elapsed\" id=\"elapsed-row\">0:00</span></span>",
  "</div>",
  "<div class=\"bar\" role=\"progressbar\" aria-valuemin=\"0\" aria-valuemax=\"100\" aria-valuenow=\"0\" id=\"bar\"><i></i></div>",
  "<ul class=\"steps\" id=\"steps\"></ul>",
  "<p class=\"hint\" id=\"hint\">Datenbank wird gesichert, Code und Abhängigkeiten werden geholt, die Assets neu gebaut und ein Selbsttest gefahren. Das dauert meistens 30 bis 60 Sekunden.</p>",
  "</section>",
].join("\n");

export const MAINTENANCE_PAGE_STYLE = `
      :root {
        --bg: #0a0c0f;
        --card: #0e1116;
        --border: #232832;
        --text: #eef1f4;
        --soft: #c9d0d9;
        --muted: #98a1ae;
        --accent: #4ade80;
        --warn: #fcd34d;
        --bad: #f87171;
        color-scheme: dark;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 24px;
        background: radial-gradient(900px 420px at 50% -10%, rgba(74, 222, 128, .1), transparent 70%), var(--bg);
        color: var(--text);
        font-family: "Geist", "Segoe UI", system-ui, -apple-system, sans-serif;
        font-size: 14px;
        line-height: 1.5;
      }
      main { width: min(560px, 100%); }
      .eyebrow { color: var(--accent); font-size: 11px; letter-spacing: .16em; text-transform: uppercase; }
      h1 { margin: 8px 0 6px; font-size: 26px; letter-spacing: -.02em; }
      p { margin: 0; color: var(--soft); }
      .status { margin-top: 14px; font-weight: 600; }
      .card {
        margin-top: 18px;
        padding: 18px;
        border: 1px solid var(--border);
        border-radius: 16px;
        background: var(--card);
      }
      .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
      .count { font-variant-numeric: tabular-nums; color: var(--muted); font-size: 12px; }
      .bar { height: 8px; border-radius: 999px; background: #161b22; overflow: hidden; }
      .bar > i {
        display: block;
        height: 100%;
        width: 0;
        border-radius: 999px;
        background: linear-gradient(90deg, #22c55e, #4ade80);
        transition: width .6s ease;
      }
      .steps { list-style: none; margin: 16px 0 0; padding: 0; display: grid; gap: 8px; }
      .steps li { display: flex; gap: 10px; align-items: flex-start; color: var(--muted); font-size: 13px; }
      .steps li .mark {
        flex: 0 0 auto;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        border: 1px solid var(--border);
        display: grid;
        place-items: center;
        font-size: 11px;
        margin-top: 1px;
      }
      .steps li.done { color: var(--soft); }
      .steps li.done .mark { border-color: rgba(74, 222, 128, .5); background: rgba(74, 222, 128, .12); color: var(--accent); }
      .steps li.active { color: var(--text); }
      .steps li.active .mark { border-color: var(--accent); animation: pulse 1.2s ease-in-out infinite; }
      .steps li.failed { color: var(--bad); }
      .steps li.failed .mark { border-color: var(--bad); color: var(--bad); }
      .hint { margin-top: 16px; font-size: 12px; color: var(--muted); }
      .elapsed { font-variant-numeric: tabular-nums; }
      @keyframes pulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(74, 222, 128, .35); } 50% { box-shadow: 0 0 0 6px rgba(74, 222, 128, 0); } }
      .lang-switch {
        position: fixed;
        top: 16px;
        right: 16px;
        display: flex;
        gap: 4px;
        padding: 3px;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: rgba(14, 17, 22, .88);
      }
      .lang-switch button {
        padding: 3px 9px;
        border: 0;
        border-radius: 999px;
        background: transparent;
        color: var(--muted);
        font: inherit;
        font-size: 11px;
        font-weight: 600;
        letter-spacing: .04em;
        cursor: pointer;
      }
      .lang-switch button.is-active { background: rgba(255, 255, 255, .07); color: var(--text); }
      .lang-switch button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
      @media (prefers-reduced-motion: reduce) { .bar > i { transition: none; } .steps li.active .mark { animation: none; } }
`;

export const MAINTENANCE_PAGE_SCRIPT = `
      // Statische Wartungsseite: läuft auch dann, wenn die Anwendung gerade ersetzt wird.
      // Zweisprachig ohne externe Datei, damit sie auch während des Neustarts funktioniert.
      var EN = {
        "TeamPanel · Wartung": "TeamPanel · Maintenance",
        "Panel wird aktualisiert": "Updating the panel",
        "Das Panel baut sich gerade neu auf. Die Seite aktualisiert sich von selbst, sobald alles bereit ist.":
          "The panel is rebuilding itself. The page refreshes automatically once everything is ready.",
        "Datenbank wird gesichert, Code und Abhängigkeiten werden geholt, die Assets neu gebaut und ein Selbsttest gefahren. Das dauert meistens 30 bis 60 Sekunden.":
          "The database is backed up, code and dependencies are fetched, assets are rebuilt and a self-test runs. This usually takes 30 to 60 seconds.",
        "Vorbereitung": "Preparing",
        "Fertig": "Done",
        "Abgebrochen": "Stopped",
        "Update fehlgeschlagen": "Update failed",
        "Update fertig": "Update complete",
        "Das Update konnte nicht abgeschlossen werden.": "The update could not be completed.",
        "Das Panel wurde auf die vorherige Version zurückgerollt und startet gerade neu. Diese Seite leitet dich in wenigen Sekunden weiter.":
          "The panel was rolled back to the previous version and is restarting. This page redirects you in a few seconds.",
        "Die Datenbank ist gesichert. Starte den Server neu – er läuft mit der vorherigen Version weiter.":
          "The database is backed up. Restart the server – it keeps running the previous version.",
        "Das Panel läuft wieder": "The panel is running again",
        ". Du wirst weitergeleitet.": ". You are being redirected.",
        "Noch kein Update gestartet.": "No update started yet.",
        "Für diesen Link läuft gerade kein Update.": "No update is running for this link.",
        "Update starten": "Start update",
        "Gestartet…": "Started…",
        "Der Start ist fehlgeschlagen.": "Starting failed.",
        "Server nicht erreichbar – bitte erneut versuchen.": "Server unreachable – please try again.",
        "Repo-Stand holen": "Fetch repository state",
        "Datenbank sichern": "Back up database",
        "Versionsstand wechseln": "Switch version",
        "Abhängigkeiten installieren": "Install dependencies",
        "Assets neu bauen und prüfen": "Rebuild and check assets",
        "Panel neu starten": "Restart panel",
        "nicht nötig": "not needed",
        "Version ist bereits installiert": "version already installed",
        "gesichert": "backed up",
        "keine Datenbank vorhanden": "no database present",
        "Wartungsstatus zurückgesetzt": "maintenance state reset",
      };
      var lang = "de";
      try {
        var savedLang = localStorage.getItem("tp_lang");
        lang = savedLang === "en" || savedLang === "de" ? savedLang : (String(navigator.language || "").toLowerCase().indexOf("de") === 0 ? "de" : "en");
      } catch (error) { lang = "de"; }
      function tr(text) { return lang === "en" && EN[text] ? EN[text] : text; }

      var q = new URLSearchParams(location.search);
      var token = q.get("t") || "";
      // Panelschluss-Zeichen entfernen: so sieht die eingebettete Fassung aus.
      var panelName = String(q.get("name") || "").replace(/[<>]/g, "").trim();
      if (panelName) document.getElementById("panel-name").textContent = panelName;
      // Der Button auf der Update-Seite startet den Lauf schon; die Seite bietet nur
      // dann einen eigenen Start an, wenn sie direkt (ohne laufenden Lauf) geöffnet wird.
      if (q.get("start")) {
        fetch("/api/update/install", { method: "POST", headers: { "content-type": "application/json" }, body: "{}", cache: "no-store" }).catch(function () {});
      }
      var started = Date.now();
      var last = null;
      var wasUp = false;
      var finished = false;

      function elapsedLabel(ms) {
        var s = Math.max(0, Math.floor(ms / 1000));
        return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
      }

      function setText(id, text) {
        var node = document.getElementById(id);
        if (node) node.textContent = text;
      }

      function setPercent(percent) {
        setText("percent", percent + "%");
        setText("percent-row", percent + "%");
        var bar = document.getElementById("bar");
        if (!bar) return;
        bar.setAttribute("aria-valuenow", String(percent));
        if (bar.firstElementChild) bar.firstElementChild.style.width = percent + "%";
      }

      function setPhase(text) {
        setText("phase", text);
        setText("phase-row", text);
      }

      function setElapsed(ms) {
        var label = elapsedLabel(ms);
        setText("elapsed", label);
        setText("elapsed-row", label);
      }

      function render(status) {
        if (last && last.step_index != null && status.step_index != null && last.step_index > status.step_index) {
          // Die neue Anwendung lebt schon, meldet aber noch keine erfolgten Schritte.
          return;
        }
        last = status;
        var steps = status.steps || [];
        var total = steps.length || 1;
        var doneCount = steps.filter(function (s) { return s.state === "done" || s.state === "failed"; }).length;
        var running = steps.findIndex(function (s) { return s.state === "running"; });
        var percent = Math.round(((running === -1 ? doneCount : running + 0.5) / total) * 100);
        if (status.state === "ready" || status.state === "failed") percent = 100;
        setPercent(percent);
        setPhase(tr(
          status.state === "ready" ? "Fertig" :
          status.state === "failed" ? "Abgebrochen" :
          (steps[running] && steps[running].label) || "Vorbereitung"));
        setElapsed(typeof status.elapsed_ms === "number" ? status.elapsed_ms : Date.now() - started);

        var list = document.getElementById("steps");
        if (list) {
          list.replaceChildren();
          steps.forEach(function (s) {
            var li = document.createElement("li");
            li.className = s.state === "done" ? "done" : s.state === "running" ? "active" : s.state === "failed" ? "failed" : "";
            var mark = document.createElement("span");
            mark.className = "mark";
            mark.textContent = s.state === "done" ? "✓" : s.state === "failed" ? "!" : s.state === "running" ? "•" : "";
            var text = document.createElement("span");
            text.textContent = tr(s.label) + (s.detail ? " – " + tr(s.detail) : "");
            li.append(mark, text);
            list.append(li);
          });
        }

        if (status.state === "failed") {
          finished = true;
          setText("title", tr("Update fehlgeschlagen"));
          setText("lead", tr(status.error || "Das Update konnte nicht abgeschlossen werden."));
          setText("hint", status.rollback === true
            ? tr("Das Panel wurde auf die vorherige Version zurückgerollt und startet gerade neu. Diese Seite leitet dich in wenigen Sekunden weiter.")
            : tr("Die Datenbank ist gesichert. Starte den Server neu – er läuft mit der vorherigen Version weiter."));
          setTimeout(poll, 4000);
          return;
        }

        if (status.state !== "running" && !status.token) {
          // Noch kein Lauf: entweder wartet der Server auf den Start, oder es läuft schon
          // ein anderer (Timeout). Ein Knopf ersetzt das Raten.
          showStart(status.error || null);
          return;
        }

        if (status.state === "ready") {
          finished = true;
          setText("title", tr("Update fertig"));
          setText("lead", tr("Das Panel läuft wieder") +
            (status.version ? (lang === "en" ? " – version v" : " – Version v") + status.version : "") +
            tr(". Du wirst weitergeleitet."));
          setTimeout(function () { location.replace("/"); }, 900);
        }
      }

      function showStart(message) {
        var old = document.getElementById("start-block");
        if (old) { if (message) old.querySelector(".hint").textContent = message; return; }
        var card = document.querySelector(".card");
        if (!card) return;
        var box = document.createElement("div");
        box.id = "start-block";
        box.setAttribute("data-message", message || "");
        var hint = document.createElement("p");
        hint.className = "hint";
        hint.textContent = tr(message || "Noch kein Update gestartet.");
        var btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = tr("Update starten");
        btn.style.marginTop = "12px";
        btn.onclick = function () {
          btn.disabled = true;
          btn.textContent = tr("Gestartet…");
          fetch("/api/update/install", { method: "POST", headers: { "content-type": "application/json" }, body: "{}", cache: "no-store" })
            .then(function (res) { return res.json(); })
            .then(function (data) {
              if (data && data.maintenance_url) { location.replace(data.maintenance_url); return; }
              hint.textContent = (data && (data.message || data.error)) || tr("Der Start ist fehlgeschlagen.");
              btn.disabled = false;
              btn.textContent = tr("Update starten");
            })
            .catch(function () {
              hint.textContent = tr("Server nicht erreichbar – bitte erneut versuchen.");
              btn.disabled = false;
              btn.textContent = tr("Update starten");
            });
        };
        box.append(hint, btn);
        card.append(box);
      }

      function poll() {
        var ctl = new AbortController();
        var timer = setTimeout(function () { ctl.abort(); }, 6000);
        fetch("/api/update/status?t=" + encodeURIComponent(token), { cache: "no-store", signal: ctl.signal })
          .then(function (res) { clearTimeout(timer); return res.json().then(function (data) { return { ok: res.ok, data: data }; }); })
          .then(function (r) {
            if (r.ok && r.data && !r.data.state) { showStart(r.data.error || null); return; }
            if (!r.ok || !r.data || !r.data.state) return;
            wasUp = true;
            render(r.data);
            if (!finished) {
              // Während des Neuaufbaus geduldig weiterfragen.
              setTimeout(poll, last.state === "running" ? 1500 : 700);
            }
          })
          .catch(function () {
            // Anwendung ist gerade weg (Neustart) – weiter warten.
            setPhase(tr("Vorbereitung"));
            setElapsed(Date.now() - started);
            if (!finished) setTimeout(poll, 800);
          });
      }
      function applyLang() {
        document.documentElement.lang = lang;
        document.title = tr("TeamPanel · Wartung");
        setText("title", tr("Panel wird aktualisiert"));
        setText("lead", tr("Das Panel baut sich gerade neu auf. Die Seite aktualisiert sich von selbst, sobald alles bereit ist."));
        setText("hint", tr("Datenbank wird gesichert, Code und Abhängigkeiten werden geholt, die Assets neu gebaut und ein Selbsttest gefahren. Das dauert meistens 30 bis 60 Sekunden."));
        setText("phase", tr("Vorbereitung"));
        setText("phase-row", tr("Vorbereitung"));
        document.querySelectorAll("[data-lang]").forEach(function (button) {
          button.classList.toggle("is-active", button.getAttribute("data-lang") === lang);
        });
        if (last) render(last);
        var block = document.getElementById("start-block");
        if (block) {
          var message = block.getAttribute("data-message") || "";
          block.remove();
          showStart(message || null);
        }
      }
      document.querySelectorAll("[data-lang]").forEach(function (button) {
        button.addEventListener("click", function () {
          lang = button.getAttribute("data-lang") === "en" ? "en" : "de";
          try { localStorage.setItem("tp_lang", lang); } catch (error) { /* optional */ }
          applyLang();
        });
      });
      applyLang();
      poll();
      // Die verstrichene Zeit läuft auch weiter, wenn gerade niemand antwortet.
      setInterval(function () { if (!finished && !last) setElapsed(Date.now() - started); }, 1000);
`;

/** Vollständige Seite mit Inline-Styles und -Skript – kein externes Asset nötig. */
export function maintenancePageHtml(): string {
  return `<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#0a0c0f" />
    <meta name="color-scheme" content="dark" />
    <meta name="robots" content="noindex" />
    <title>TeamPanel · Wartung</title>
    <style>${MAINTENANCE_PAGE_STYLE}</style>
  </head>
  <body>
    <main>
${MAINTENANCE_PAGE_MARKUP}
    </main>
    <script>${MAINTENANCE_PAGE_SCRIPT}</script>
  </body>
</html>
`;
}
