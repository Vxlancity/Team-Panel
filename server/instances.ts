import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { db } from "./db.ts";
import { getSetting, setSetting } from "./settings.ts";

/**
 * Zählt, wie viele Server das Panel weltweit nutzen.
 *
 * Jeder Server meldet sich einmal pro Tag anonym: nur Version und eine Zufalls-Kennung,
 * keine IP, keine Adresse, keine Namen. Der Zähler speichert einen Hash der Kennung.
 * Die Summe liegt in einer öffentlichen JSON-Datei; das Panel holt sie von dort.
 * Ohne INSTALL_STATS_URL passiert nichts, und INSTALL_STATS_OPT_OUT=1 schaltet ab.
 */

// Ohne eigene Adresse bleibt der Zähler aus: keine Meldung, keine Zahl. Eine
// öffentlich erreichbare Installation kann als Zähler dienen (siehe stats.ts),
// dann steht ihre Adresse in INSTALL_STATS_URL – nicht im Code und nicht im README.
const DEFAULT_STATS_URL = "";
const REPORT_INTERVAL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8_000;
const THROTTLE_MS = 60 * 1000;

export type InstallStats = {
  /** Server, die heute erreichbar waren. */
  active: number;
  /** Server, die in den letzten 30 Tagen da waren. */
  total: number;
  updated_at: string | null;
};

export type InstallStatsView = InstallStats & {
  enabled: boolean;
  /** false, wenn die Summe noch nie geladen werden konnte. */
  online: boolean;
};

function statsUrl(): string | null {
  if (process.env.INSTALL_STATS_OPT_OUT === "1") return null;
  const url = (process.env.INSTALL_STATS_URL ?? "").trim() || DEFAULT_STATS_URL;
  return url ? url.replace(/\/+$/, "") : null;
}

export function installStatsEnabled(): boolean {
  return statsUrl() !== null;
}

/** Zufalls-Kennung dieses Servers; entsteht beim ersten Start und bleibt gleich. */
function instanceId(): string {
  let id = getSetting("install_id");
  if (!id) {
    id = crypto.randomUUID();
    setSetting("install_id", id);
  }
  return id;
}

function localVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version?: unknown };
    return String(pkg.version ?? "0.0.0");
  } catch {
    return "0.0.0";
  }
}

let cached: InstallStats | null = null;
let lastFetch = 0;
let fetching: Promise<InstallStats | null> | null = null;
let reportedAt = 0;

/** Lädt die Summe; höchstens einmal pro Minute neu, sonst aus dem Speicher. */
export async function fetchInstallStats(force = false): Promise<InstallStats | null> {
  const base = statsUrl();
  if (!base) return null;
  if (!force && cached && Date.now() - lastFetch < THROTTLE_MS) return cached;
  if (fetching) return fetching;

  fetching = (async () => {
    try {
      const res = await fetch(`${base}/stats`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { active?: unknown; total?: unknown; updated_at?: unknown };
      const active = Number(data.active);
      const total = Number(data.total);
      if (!Number.isFinite(active) || !Number.isFinite(total)) throw new Error("Unerwartete Antwort");
      cached = {
        active: Math.max(0, Math.round(active)),
        total: Math.max(0, Math.round(total)),
        updated_at: typeof data.updated_at === "string" ? data.updated_at : null,
      };
      lastFetch = Date.now();
      return cached;
    } catch {
      // Ausfall der Zählung darf das Panel nie stören – wir zeigen den letzten Stand.
      return cached;
    }
  })().finally(() => {
    fetching = null;
  });

  return fetching;
}

/** Stand für die Oberfläche: sofort der letzte bekannte Wert, neu laden im Hintergrund. */
export function installStats(): InstallStatsView {
  if (!cached && statsUrl()) void fetchInstallStats();
  return {
    active: cached?.active ?? 0,
    total: cached?.total ?? 0,
    updated_at: cached?.updated_at ?? null,
    enabled: installStatsEnabled(),
    online: cached !== null,
  };
}

async function ping(rawId: string): Promise<boolean> {
  const base = statsUrl();
  if (!base) return false;
  const id = createHash("sha256").update(rawId).digest("hex").slice(0, 32);
  const res = await fetch(`${base}/ping`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, version: localVersion() }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  return res.ok;
}

/**
 * Meldet diesen Server höchstens einmal pro Tag. Läuft beim Start und alle sechs
 * Stunden; ob heute schon gemeldet wurde, merkt sich die settings-Tabelle.
 */
export function registerInstance() {
  if (!statsUrl()) {
    setSetting("install_report_hint", "off");
    return;
  }
  void reportIfDue();
}

async function reportIfDue(force = false) {
  const last = getSetting("install_last_report");
  if (!force && last && Date.now() - Date.parse(last) < REPORT_INTERVAL_MS) return;
  if (!force && reportedAt && Date.now() - reportedAt < REPORT_INTERVAL_MS) return;
  reportedAt = Date.now();
  try {
    // Erst melden (setzt diesen Server auf „aktiv“), dann die neue Summe laden.
    // Meldet sich der Zähler nicht, wird es am nächsten Start erneut versucht.
    const ok = await ping(instanceId());
    if (!ok) return;
  } catch {
    return;
  }
  setSetting("install_last_report", new Date().toISOString());
  await fetchInstallStats(true);
}

/** Nach einem Update sofort mit der neuen Version melden (für Zählung und Badge). */
export function reportInstanceNow() {
  if (!statsUrl()) return;
  void reportIfDue(true);
}
