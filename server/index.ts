import { existsSync, statSync } from "node:fs";
import { join, normalize } from "node:path";
import { handleApi } from "./api.ts";
import { db } from "./db.ts";
import { hashPassword } from "./auth.ts";
import { LOCAL_VERSION, startAutoCheck } from "./update.ts";

const PUBLIC_DIR = join(import.meta.dir, "..", "public");

async function seed() {
  const count = db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM members").get();
  if (count && count.n > 0) return;

  const ownerName = process.env.SEED_OWNER_NAME || "owner";
  const ownerPass = process.env.SEED_OWNER_PASSWORD || "changeme123";
  const ownerId = Number(
    db.query("INSERT INTO members (username, password, display_name) VALUES (?, ?, ?)")
      .run(ownerName.toLowerCase(), await hashPassword(ownerPass), "Owner").lastInsertRowid,
  );

  const devId = Number(
    db.query("INSERT INTO members (username, password, display_name) VALUES (?, ?, ?)")
      .run("dev", await hashPassword("dev12345"), "Dev Nova").lastInsertRowid,
  );
  const supportId = Number(
    db.query("INSERT INTO members (username, password, display_name) VALUES (?, ?, ?)")
      .run("support", await hashPassword("support123"), "Support Kim").lastInsertRowid,
  );
  Number(
    db.query("INSERT INTO members (username, password, display_name) VALUES (?, ?, ?)")
      .run("member", await hashPassword("member123"), "Member Alex").lastInsertRowid,
  );

  const teams: [string, string, string][] = [
    ["Owner", "#f59e0b", "Teamleitung und Entscheidungen"],
    ["Support", "#0ea5e9", "Nimmt Meldungen auf"],
    ["Development", "#22c55e", "Entwickelt Fixes und Features"],
  ];
  const teamIds: Record<string, number> = {};
  for (const [name, color, description] of teams) {
    teamIds[name] = Number(
      db.query("INSERT INTO teams (name, color, description) VALUES (?, ?, ?)").run(name, color, description)
        .lastInsertRowid,
    );
  }

  db.query("INSERT INTO team_members (team_id, member_id, is_lead) VALUES (?, ?, 1)")
    .run(teamIds["Owner"], ownerId);
  db.query("INSERT INTO team_members (team_id, member_id, is_lead) VALUES (?, ?, 1)")
    .run(teamIds["Development"], devId);
  db.query("INSERT INTO team_members (team_id, member_id, is_lead) VALUES (?, ?, 1)")
    .run(teamIds["Support"], supportId);

  console.log(`[seed] Demo-Accounts angelegt:`);
  console.log(`[seed]   Owner   ${ownerName.toLowerCase()} / ${ownerPass}`);
  console.log(`[seed]   Support support / support123`);
  console.log(`[seed]   Dev     dev / dev12345`);
  console.log(`[seed]   Member  member / member123`);
}

async function serveStatic(pathname: string): Promise<Response> {
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const candidate = normalize(join(PUBLIC_DIR, rel));
  if (!candidate.startsWith(normalize(PUBLIC_DIR))) {
    return new Response("Forbidden", { status: 403 });
  }
  if (existsSync(candidate) && statSync(candidate).isFile()) {
    return new Response(Bun.file(candidate));
  }
  // SPA-Fallback
  return new Response(Bun.file(join(PUBLIC_DIR, "index.html")));
}

await seed();

const port = Number(process.env.PORT || process.env.SERVER_PORT || 3000);

const server = Bun.serve({
  port,
  hostname: "0.0.0.0",
  async fetch(req) {
    const url = new URL(req.url);
    const path = url.pathname;

    try {
      if (path.startsWith("/api")) {
        const res = await handleApi(req, path);
        return res;
      }
      if (path.startsWith("/health")) {
        return new Response(JSON.stringify({ ok: true }), {
          headers: { "content-type": "application/json" },
        });
      }
      return await serveStatic(path);
    } catch (err) {
      const status = (err as { status?: number }).status ?? 500;
      const message = err instanceof Error ? err.message : "Unbekannter Fehler";
      if (status === 500) console.error(err);
      return new Response(JSON.stringify({ error: message }), {
        status,
        headers: { "content-type": "application/json" },
      });
    }
  },
});

// Update-Check: beim Start und danach alle 6 Stunden.
startAutoCheck();

// Damit das Panel den Server im Egg als "running" erkennt.
console.log(`[team-panel] TeamPanel v${LOCAL_VERSION} listening on ${server.hostname}:${server.port}`);
console.log("TeamPanel started");

process.on("SIGINT", () => {
  console.log("TeamPanel stopping");
  process.exit(0);
});
