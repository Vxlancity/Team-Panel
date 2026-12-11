/**
 * Seite für unbekannte Adressen und für fehlende Dateien.
 *
 * Die Teile style, markup und script stehen auch in public/404.html zwischen
 * tp:-Markern. Der Test tests/static-pages.test.ts hält beide Fassungen gleich.
 * Ein optionaler Hinweis (z. B. „app.js fehlt“) kommt als Parameter mit.
 */

export const NOT_FOUND_PAGE_STYLE = `:root {
        --bg: #07090c;
        --card: #0d1116;
        --border: #232a34;
        --text: #eef1f4;
        --soft: #c3ccd6;
        --muted: #8d97a4;
        --accent: #4ade80;
        --accent-soft: rgba(74, 222, 128, .12);
        --violet: #8b7bff;
        color-scheme: dark;
      }
      * { box-sizing: border-box; }
      html, body { height: 100%; }
      body {
        margin: 0;
        display: grid;
        place-items: center;
        padding: 24px;
        overflow: hidden;
        background:
          radial-gradient(1000px 520px at 50% -4%, rgba(74, 222, 128, .10), transparent 66%),
          radial-gradient(760px 420px at 88% 108%, rgba(139, 123, 255, .10), transparent 70%),
          var(--bg);
        color: var(--text);
        font-family: "Geist", "Segoe UI", system-ui, -apple-system, sans-serif;
        font-size: 14px;
        line-height: 1.55;
      }
      /* feines Raster + Scanline, ohne das Lesen zu stören */
      body::before {
        content: "";
        position: fixed;
        inset: 0;
        pointer-events: none;
        background-image:
          linear-gradient(rgba(255, 255, 255, .022) 1px, transparent 1px),
          linear-gradient(90deg, rgba(255, 255, 255, .022) 1px, transparent 1px);
        background-size: 44px 44px;
        mask-image: radial-gradient(ellipse at 50% 45%, #000 20%, transparent 78%);
      }
      body::after {
        content: "";
        position: fixed;
        inset: 0;
        pointer-events: none;
        background: repeating-linear-gradient(to bottom, rgba(0, 0, 0, .16) 0 1px, transparent 1px 3px);
        opacity: .35;
      }
      main {
        position: relative;
        z-index: 1;
        width: min(640px, 100%);
        text-align: center;
        animation: rise .5s cubic-bezier(.2, .8, .2, 1) both;
      }
      @keyframes rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }

      .eyebrow {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 5px 11px;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: rgba(255, 255, 255, .02);
        color: var(--muted);
        font-size: 10.5px;
        letter-spacing: .18em;
        text-transform: uppercase;
      }
      .live-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--accent);
        box-shadow: 0 0 0 4px var(--accent-soft);
        animation: blink 2.4s ease-in-out infinite;
      }
      @keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }

      .glitch {
        position: relative;
        display: block;
        width: max-content;
        max-width: 100%;
        margin: 14px auto 0;
        font-size: clamp(96px, 26vw, 188px);
        font-weight: 800;
        letter-spacing: -.07em;
        line-height: .9;
        color: var(--text);
        text-shadow: 0 0 42px rgba(74, 222, 128, .14);
      }
      .glitch::before,
      .glitch::after {
        content: attr(data-text);
        position: absolute;
        inset: 0;
        pointer-events: none;
      }
      .glitch::before {
        color: var(--accent);
        clip-path: inset(12% 0 58% 0);
        transform: translate(-3px, -2px);
        animation: slice 5.2s steps(1, end) infinite;
        opacity: .55;
      }
      .glitch::after {
        color: var(--violet);
        clip-path: inset(62% 0 8% 0);
        transform: translate(3px, 2px);
        animation: slice 4.1s steps(1, end) infinite reverse;
        opacity: .5;
      }
      @keyframes slice {
        0%, 92%, 100% { transform: translate(-3px, -2px); }
        93% { transform: translate(6px, -1px); }
        95% { transform: translate(-7px, 2px); }
        97% { transform: translate(2px, 1px); }
      }

      h1 { margin: 10px 0 6px; font-size: clamp(22px, 4.4vw, 30px); letter-spacing: -.025em; }
      h1 .accent { color: var(--accent); }
      .lead { margin: 0 auto; max-width: 46ch; color: var(--soft); }
      .quip {
        min-height: 22px;
        margin-top: 8px;
        color: var(--muted);
        font-size: 12.5px;
        font-style: italic;
      }
      .quip::before { content: "„"; }
      .quip::after { content: "“"; }

      .actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-top: 22px; }
      a.btn {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 10px 18px;
        border: 1px solid var(--border);
        border-radius: 10px;
        background: #141922;
        color: var(--text);
        font-weight: 600;
        font-size: 13px;
        text-decoration: none;
        transition: transform .15s ease, border-color .15s ease, background .15s ease;
      }
      a.btn:hover { transform: translateY(-1px); border-color: #38414f; background: #182029; }
      a.btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      a.btn.primary {
        border-color: rgba(74, 222, 128, .4);
        background: var(--accent);
        color: #08120c;
      }
      a.btn.primary:hover { background: #5eea90; border-color: #5eea90; }

      .trail {
        display: flex;
        justify-content: center;
        gap: 9px;
        margin-top: 30px;
        opacity: .5;
      }
      .trail span {
        width: 7px;
        height: 7px;
        border-radius: 1px;
        background: var(--accent);
        animation: hop 1.6s ease-in-out infinite;
      }
      .trail span:nth-child(2) { animation-delay: .12s; background: #b7f7cd; }
      .trail span:nth-child(3) { animation-delay: .24s; background: #86e6a6; }
      .trail span:nth-child(4) { animation-delay: .36s; background: #5edb8b; opacity: .7; }
      .trail span:nth-child(5) { animation-delay: .48s; background: #3fc873; opacity: .45; }
      .trail span:nth-child(6) { animation-delay: .6s; background: #2aa85c; opacity: .25; }
      @keyframes hop { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }

      .hint { margin-top: 18px; color: var(--muted); font-size: 11.5px; }
      kbd {
        padding: 1px 6px;
        border: 1px solid var(--border);
        border-bottom-width: 2px;
        border-radius: 5px;
        background: rgba(255, 255, 255, .04);
        color: var(--soft);
        font: inherit;
        font-size: 11px;
      }
      .foot {
        display: flex;
        justify-content: center;
        gap: 14px;
        margin-top: 26px;
        color: var(--muted);
        font-size: 11px;
      }
      .foot a { color: var(--muted); text-decoration: none; border-bottom: 1px dotted transparent; }
      .foot a:hover { color: var(--soft); border-bottom-color: var(--border); }

      .lang-switch {
        position: fixed;
        top: 16px;
        right: 16px;
        z-index: 2;
        display: flex;
        gap: 4px;
        padding: 3px;
        border: 1px solid var(--border);
        border-radius: 999px;
        background: rgba(13, 17, 22, .85);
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

      @media (prefers-reduced-motion: reduce) {
        *, *::before, *::after { animation: none !important; transition: none !important; }
      }`;

export const NOT_FOUND_PAGE_MARKUP = `<div class="lang-switch" role="group" aria-label="Sprache / Language">
        <button type="button" data-lang="de">DE</button>
        <button type="button" data-lang="en">EN</button>
      </div>
      <span class="eyebrow"><span class="live-dot"></span><span id="eyebrow">Seite nicht gefunden</span></span>
      <div class="glitch" data-text="404" aria-hidden="true">404</div>
      <h1 id="headline">Diese Seite ist <span class="accent">verschwunden</span>.</h1>
      <p class="lead" id="lead">
        Vielleicht wurde sie umbenannt, gelöscht oder hat sich einfach in einem anderen
        Browser-Tab versteckt. Das Panel selbst läuft weiter – hier geht es zurück.
      </p>
      <p class="quip" id="quip">Ich schwöre, sie war eben noch da.</p>

      <div class="actions">
        <a class="btn primary" href="/" id="back-link">← Zurück zum Panel</a>
        <a class="btn" href="/board" id="board-link">Zum Board</a>
        <a class="btn" href="/aufgaben" id="tasks-link">Aufgaben</a>
      </div>

      <div class="trail" aria-hidden="true">
        <span></span><span></span><span></span><span></span><span></span><span></span>
      </div>

      <p class="hint" id="hint">Tipp: <kbd>Alt</kbd> + <kbd>←</kbd> bringt dich einen Schritt zurück.</p>

      <div class="foot">
        <a href="/ueber" id="about-link">Über TeamPanel</a>
        <span>·</span>
        <a href="https://github.com/Vxlancity/Team-Panel" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
      </div>`;

export const NOT_FOUND_PAGE_SCRIPT = `(function () {
        var STRINGS = {
          de: {
            title: "404 · Diese Seite hat sich verlaufen",
            eyebrow: "Seite nicht gefunden",
            headline: 'Diese Seite ist <span class="accent">verschwunden</span>.',
            lead: "Vielleicht wurde sie umbenannt, gelöscht oder hat sich einfach in einem anderen Browser-Tab versteckt. Das Panel selbst läuft weiter – hier geht es zurück.",
            back: "← Zurück zum Panel",
            board: "Zum Board",
            tasks: "Aufgaben",
            hint: 'Tipp: <kbd>Alt</kbd> + <kbd>←</kbd> bringt dich einen Schritt zurück.',
            about: "Über TeamPanel",
            quips: [
              "Ich schwöre, sie war eben noch da.",
              "Diese URL hat sich einfach aus dem Staub gemacht.",
              "404: Seite nicht gefunden. Vibe trotzdem intakt.",
              "Vielleicht war es ein Tippfehler – vielleicht Schicksal.",
              "Nicht jeder Link führt ans Ziel. Dieser hier führt nirgendwohin.",
              "Der Pixel-Läufer hat sich verlaufen. Bitte nicht füttern.",
            ],
          },
          en: {
            title: "404 · This page got lost",
            eyebrow: "Page not found",
            headline: 'This page has <span class="accent">vanished</span>.',
            lead: "Maybe it was renamed, deleted, or simply hid in another browser tab. The panel keeps running – head back here.",
            back: "← Back to the panel",
            board: "To the board",
            tasks: "Tasks",
            hint: 'Tip: <kbd>Alt</kbd> + <kbd>←</kbd> takes you back one step.',
            about: "About TeamPanel",
            quips: [
              "I swear it was here a moment ago.",
              "This URL simply made a run for it.",
              "404: page not found. Vibe still intact.",
              "Maybe a typo – maybe fate.",
              "Not every link leads somewhere. This one leads nowhere.",
              "The pixel runner got lost. Please don't feed it.",
            ],
          },
        };
        var lang = "de";
        try {
          var saved = localStorage.getItem("tp_lang");
          lang = saved === "en" || saved === "de" ? saved : (String(navigator.language || "").toLowerCase().indexOf("de") === 0 ? "de" : "en");
        } catch (error) {
          lang = "de";
        }
        var i = 0;
        var node = document.getElementById("quip");
        function copy() { return STRINGS[lang] || STRINGS.de; }
        function apply() {
          var s = copy();
          document.documentElement.lang = lang;
          document.title = s.title;
          document.getElementById("eyebrow").textContent = s.eyebrow;
          document.getElementById("headline").innerHTML = s.headline;
          document.getElementById("lead").textContent = s.lead;
          document.getElementById("back-link").textContent = s.back;
          document.getElementById("board-link").textContent = s.board;
          document.getElementById("tasks-link").textContent = s.tasks;
          document.getElementById("hint").innerHTML = s.hint;
          document.getElementById("about-link").textContent = s.about;
          if (node) node.textContent = s.quips[i % s.quips.length];
          document.querySelectorAll("[data-lang]").forEach(function (button) {
            button.classList.toggle("is-active", button.getAttribute("data-lang") === lang);
          });
        }
        document.querySelectorAll("[data-lang]").forEach(function (button) {
          button.addEventListener("click", function () {
            lang = button.getAttribute("data-lang") === "en" ? "en" : "de";
            try { localStorage.setItem("tp_lang", lang); } catch (error) { /* optional */ }
            apply();
          });
        });
        apply();
        if (node) {
          setInterval(function () {
            i = (i + 1) % copy().quips.length;
            node.textContent = copy().quips[i];
          }, 4200);
        }
        // Kleiner Spaß: Klick auf die 404 wirbelt Pixel auf.
        var glitch = document.querySelector(".glitch");
        if (glitch) {
          glitch.style.cursor = "pointer";
          glitch.addEventListener("click", function (ev) {
            var cx = ev.clientX || innerWidth / 2;
            var cy = ev.clientY || innerHeight / 2;
            for (var n = 0; n < 12; n += 1) {
              (function (index) {
                var dot = document.createElement("span");
                dot.style.cssText =
                  "position:fixed;z-index:5;width:5px;height:5px;background:" +
                  (index % 2 ? "#8b7bff" : "#4ade80") +
                  ";left:" + cx + "px;top:" + cy + "px;" +
                  "pointer-events:none;transition:transform .7s ease-out,opacity .7s ease-out;";
                document.body.appendChild(dot);
                var dx = (Math.random() - 0.5) * 260;
                var dy = (Math.random() - 0.5) * 220 - 40;
                requestAnimationFrame(function () {
                  dot.style.transform = "translate(" + dx + "px," + dy + "px) scale(.2)";
                  dot.style.opacity = "0";
                });
                setTimeout(function () { dot.remove(); }, 800);
              })(n);
            }
          });
        }
      })();`;

export function notFoundPageHtml(hint = ""): string {
  const reason = escapeHtml(hint);
  const notice = reason
    ? `<div data-hint style="position:relative;z-index:1;max-width:min(640px,100%);margin:0 auto 14px;padding:10px 14px;border:1px solid var(--border);border-radius:10px;background:rgba(255,255,255,.03);color:var(--soft);font-size:12.5px;text-align:left"><strong>Hinweis:</strong> ${reason}</div>`
    : "";
  return `<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#0a0c0f" />
    <meta name="color-scheme" content="dark" />
    <meta name="robots" content="noindex" />
    <title>404 · Diese Seite hat sich verlaufen</title>
    <style>
${NOT_FOUND_PAGE_STYLE}
    </style>
  </head>
  <body>
    ${notice}
    <main>
${NOT_FOUND_PAGE_MARKUP}
    </main>
    <script>
${NOT_FOUND_PAGE_SCRIPT}
    </script>
  </body>
</html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
