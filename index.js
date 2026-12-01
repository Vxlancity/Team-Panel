// Dieses Panel braucht Bun: es nutzt bun:sqlite, Bun.serve, Bun.password und Bun.spawn.
// Unter Node laesst es sich nicht starten – dieser Einstiegspunkt sagt das nur deutlich,
// statt mit einem kryptischen Modul-Fehler abzubrechen.
console.error("TeamPanel braucht Bun. Start: `bun runtime.ts` (https://bun.sh)");
process.exit(1);
