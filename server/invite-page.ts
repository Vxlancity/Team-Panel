/**
 * Einladungsseite, die ohne public/invite.html auskommt.
 *
 * Fehlt die Datei nach einem Update im Container, scheiterte /invite mit
 * ENOENT. Diese Fassung ist bewusst winzig: Sie lädt dieselben Assets
 * (/invite.js, /styles.css) und zeigt ohne JavaScript einen Hinweis.
 *
 * public/invite.html bleibt die Quelle der Wahrheit; die Teile zwischen den
 * tp:-Markern werden ebenfalls hier eingebettet (geprüft in
 * tests/static-pages.test.ts), damit beide Fassungen nicht auseinanderlaufen.
 */

export const INVITE_PAGE_HEAD = [
  '<link rel="icon" type="image/svg+xml" href="/img/grass-block.svg" />',
  '<link rel="preload" href="/fonts/geist-latin.woff2" as="font" type="font/woff2" crossorigin />',
  '<link rel="preload" href="/fonts/bricolage-latin.woff2" as="font" type="font/woff2" crossorigin />',
  '<link rel="stylesheet" href="/styles.css" />',
].join("\n");

export const INVITE_PAGE_MARKUP = [
  "<noscript>",
  '  <p style="max-width: 34rem; margin: 15vh auto 0; padding: 0 24px; color: #c3ccd6; font-family: system-ui, sans-serif; line-height: 1.6;">',
  "    Für die Einladung braucht dein Browser JavaScript. Öffne den Link bitte in einem",
  "    Browser, der JavaScript erlaubt – oder frage die Person, die dich eingeladen hat.<br />",
  "    This invite needs JavaScript. Please open the link in a browser that allows it.",
  "  </p>",
  "</noscript>",
].join("\n");

/** Vollständige Seite mit denselben Assets wie public/invite.html. */
export function invitePageHtml(): string {
  return `<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#0a0c0f" />
    <meta name="color-scheme" content="dark" />
    <meta name="robots" content="noindex" />
    <title>TeamPanel · Einladung</title>
${INVITE_PAGE_HEAD}
  </head>
  <body>
    <div id="invite-app"></div>
    <script type="module" src="/invite.js"></script>
${INVITE_PAGE_MARKUP}
  </body>
</html>`;
}
