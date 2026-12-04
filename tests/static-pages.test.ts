/**
 * Hält die eingebauten Seiten (server/*-page.ts) und ihre Dateien in public/
 * zusammen. Die eingebauten Fassungen greifen nur dann, wenn die Datei fehlt
 * (z. B. nach einem Update im Container) – sie dürfen deshalb nicht
 * auseinanderlaufen.
 *
 * Start: bun test
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { invitePageHtml, INVITE_PAGE_HEAD, INVITE_PAGE_MARKUP } from "../server/invite-page.ts";
import { maintenancePageHtml, MAINTENANCE_PAGE_MARKUP, MAINTENANCE_PAGE_SCRIPT, MAINTENANCE_PAGE_STYLE } from "../server/maintenance-page.ts";
import { notFoundPageHtml, NOT_FOUND_PAGE_MARKUP, NOT_FOUND_PAGE_SCRIPT, NOT_FOUND_PAGE_STYLE } from "../server/not-found-page.ts";

const PUBLIC_DIR = join(import.meta.dir, "..", "public");

type Pair = {
  name: string;
  file: string;
  html: string;
  sections: { marker: string; value: string; start: string; end?: string }[];
};

function readPage(file: string): string {
  return readFileSync(join(PUBLIC_DIR, file), "utf8");
}

/** Whitespace-Unterschiede (Einrückung, Zeilenumbrüche) zählen dabei nicht. */
function flat(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Inhalt zwischen den tp:-Markern, ohne die Kommentar-Zeilen der Seite. */
function between(html: string, name: string): string {
  const start = html.indexOf(`tp:${name}:start`);
  const end = html.indexOf(`tp:${name}:end`);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`tp:${name}:start/end fehlen in der Datei`);
  }
  const open = html.indexOf("\n", start) + 1;
  return html.slice(open, html.lastIndexOf("\n", end)).replace(/<!--[^]*?-->\n?/g, "").trim();
}

const PAGES: Pair[] = [
  {
    name: "maintenance",
    file: "maintenance.html",
    html: maintenancePageHtml(),
    sections: [
      { marker: "style", value: MAINTENANCE_PAGE_STYLE, start: "<style>", end: "</style>" },
      { marker: "script", value: MAINTENANCE_PAGE_SCRIPT, start: "<script>", end: "</script>" },
    ],
  },
  {
    name: "404",
    file: "404.html",
    html: notFoundPageHtml(),
    sections: [
      { marker: "style", value: NOT_FOUND_PAGE_STYLE, start: "<style>", end: "</style>" },
      { marker: "markup", value: NOT_FOUND_PAGE_MARKUP, start: "<main>", end: "</main>" },
      { marker: "script", value: NOT_FOUND_PAGE_SCRIPT, start: "<script>", end: "</script>" },
    ],
  },
  {
    name: "invite",
    file: "invite.html",
    html: invitePageHtml(),
    sections: [
      { marker: "head", value: INVITE_PAGE_HEAD },
      { marker: "markup", value: INVITE_PAGE_MARKUP },
    ],
  },
];

describe("eingebaute Seiten", () => {
  for (const page of PAGES) {
    test(`${page.name}: markerteile gleich public/${page.file}`, () => {
      const source = readPage(page.file);
      for (const section of page.sections) {
        expect(flat(between(source, section.marker)), `tp:${section.marker}:start/end in public/${page.file}`).toBe(flat(section.value));
      }
    });

    test(`${page.name}: eingebaute Seite enthält alle Teile`, () => {
      for (const section of page.sections) {
        // Im HTML steht der Teil ggf. in <style>…</style> oder <main>…</main>.
        const body = page.html.replace(/<!--[^]*?-->/g, "");
        // In der Seite stehen die Marker innerhalb von <style>…</style> bzw. <main>…</main>.
        const wrapped = section.start ? `${section.start}\n${section.value}\n${section.end}` : section.value;
        expect(flat(body), `tp:${section.marker} fehlt in der eingebauten Seite`).toContain(flat(wrapped));
      }
    });
  }

  test("keine schließenden Kommentar-Tags in den eingebetteten Teilen", () => {
    // In public/ stehen die Werte innerhalb von <!-- -->-Markern.
    for (const page of PAGES) {
      const source = readPage(page.file);
      for (const section of page.sections) {
        expect(between(source, section.marker), `${section.marker} in ${page.file}`).not.toContain("-->");
      }
    }
  });
});
