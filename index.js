// Einstiegspunkt fuer Pterodactyl/FeatherPanel: `bun run index.js` (auch mit
// zusaetzlichen Argumenten wie `bun runtime.ts` dahinter).
// Das Panel nutzt bun:sqlite, Bun.serve, Bun.password und bun install auf der
// Host-Seite bringt Bun schon mit – es fehlt also nichts. Unter Node laesst es
// sich nicht starten; dann gibt es eine deutliche Meldung statt eines
// kryptischen Modul-Fehlers. TeamPanel braucht Bun: https://bun.sh
if (typeof Bun === "undefined" || !Bun.serve) {
  console.error("TeamPanel braucht Bun. Start: `bun runtime.ts` (https://bun.sh)");
  process.exit(1);
}

try {
  await import("./runtime.ts");
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  // Ohne SQLite-Unterstuetzung (z. B. Node mit Bun-Typen) ist das ein echter
  // Konfigurationsfehler und kein gewolltes "bitte Bun verwenden".
  if (/Cannot find module ['"]bun:/.test(message) || /bun:sqlite/.test(message)) {
    console.error("TeamPanel braucht Bun. Start: `bun runtime.ts` (https://bun.sh)");
    process.exit(1);
  }
  throw err;
}
