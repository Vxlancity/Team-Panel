# TeamPanel

Eigenes Team-Panel für dein Team: Kanban-Board und Aufgaben mit Routing (eigene ToDos →
Owner-Warteliste → Zuweisung an Person oder Gruppe), Teamprofile, Besprechungen und ein
automatischer Update-Check gegen GitHub. Läuft als ein einziger **Bun**-Prozess mit SQLite
(Node reicht nicht: `bun:sqlite`, `Bun.serve`, `Bun.password`) und läuft im
Pterodactyl/FeatherPanel-Bun-Egg.

Lizenz: MIT – das Panel darf frei genutzt, verändert und weitergegeben werden.

## Lokal starten

```bash
bun run start        # oder direkt: bun runtime.ts
```

Für den Typecheck einmal `bun install` (nur Dev-Abhängigkeiten; zum Starten nicht nötig).

Panel: http://127.0.0.1:3000

Einstellungen stehen in `.env` (wird von Bun automatisch gelesen), Vorlage ist
`.env.example`. Echte Umgebungsvariablen haben Vorrang.

Beim ersten Start werden Demo-Accounts angelegt:

| Rolle | Login | Passwort |
|---|---|---|
| Owner | `owner` | `changeme123` |
| Support | `support` | `support123` |
| Dev | `dev` | `dev12345` |
| Member | `member` | `member123` |

Nach dem ersten Login bitte Passwörter ändern bzw. `SEED_OWNER_PASSWORD` setzen.

## Im Pterodactyl/FeatherPanel

Egg: **Bun** – `https://eggs.pterodactyl.io/egg/generic-bun`
(Image `ghcr.io/ptero-eggs/yolks:bun_latest`). Das Egg startet `bun run {{MAIN_FILE}}`, ein
eigenes Startup Command ist nicht nötig.

| Variable | Wert |
|---|---|
| Git Repository Address (`GIT_ADDRESS`) | `https://github.com/Vxlancity/Team-Panel.git` |
| Git Branch (`BRANCH`) | `main` |
| Main file (`MAIN_FILE`) | `runtime.ts` |
| Auto Update (`AUTO_UPDATE`) | `1` – zieht beim Start zusätzlich die neueste Version |
| User Uploaded Files (`USER_UPLOAD`) | `0` (Git-Clone) |

Server-Variablen ergänzen (Startup-Seite des Servers):

| Variable | Zweck |
|---|---|
| `PORT` / `SERVER_PORT` | Port, auf dem das Panel lauscht (muss eine Allocation sein) |
| `DATA_DIR` | z. B. `/home/container/data` – dort liegt `panel.db` |
| `PANEL_NAME` | Anzeigename im Board-Header (Standard: `Team`) |
| `GITHUB_REPO` | `Vxlancity/Team-Panel` für den Update-Check |
| `GITHUB_TOKEN` | optional, hebt das GitHub-API-Limit von 60 Anfragen/Stunde an |

**Start-Erkennung** (Startup-Seite, „Running when the console shows"):

```
{"done": ["TeamPanel started"]}
```

Stop-Kommando: `^^C` (das Egg sendet SIGINT – das Panel fängt es ab).

**Node-Egg als Fallback:** Das generische Node-Egg ruft bei `MAIN_FILE=runtime.ts`
`ts-node --esm runtime.ts` auf und startet das Panel **nicht** – es braucht Bun
(`bun:sqlite`, `Bun.serve`, `Bun.password`). Wer trotzdem beim Node-Egg bleiben will, muss das
Startup Command überschreiben und Bun im Container haben
(`curl -fsSL https://bun.sh/install | bash`):

```bash
export PATH="$HOME/.bun/bin:$PATH"; \
if [[ -d .git ]] && [[ {{AUTO_UPDATE}} == "1" ]]; then git pull --ff-only; fi; \
bun /home/container/runtime.ts
```

**Vor das Panel gehört ein Reverse-Proxy** (Nginx/Caddy/Cloudflare Tunnel), weil das Egg
kein HTTPS und keine Domain liefert. Beispiel Nginx:

```nginx
server {
    listen 443 ssl http2;
    server_name team.example.com;
    ssl_certificate     /etc/letsencrypt/live/team.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/team.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

**Backups:** Pterodactyl-Backups decken das Server-Verzeichnis ab – `data/panel.db` ist
damit enthalten. Wichtig, weil die Datei alle Aufgaben, Mitglieder und Protokolle enthält.

## Repository

Upstream ist **https://github.com/Vxlancity/Team-Panel**. Der Branch `main` ist gepusht und
lässt sich direkt klonen:

```bash
git clone https://github.com/Vxlancity/Team-Panel.git
```

Damit der Update-Knopf funktioniert, muss der Server im Egg **als Git-Checkout** laufen
(„Git Repo Address" oben) – nur dann kann das Panel `git pull` ausführen. Ein per Datei-Upload
installiertes Panel zeigt Updates an, installiert sie aber nicht selbst.

Neue Version veröffentlichen:

1. `version` in `package.json` erhöhen (z. B. `0.3.0` → `0.3.1`).
2. Committen und pushen (`git push origin main`).
3. Optional in GitHub ein Release mit Tag `v0.3.1` und Changelog anlegen – der Branch muss auf
demselben Stand sein, sonst zeigt das Panel weiter den Branch-Stand.

## Automatischer Update-Check

Das Panel prüft beim Start und danach alle sechs Stunden die neueste Version auf GitHub.
Owner sehen im Menü **Update** die installierte Version, das neueste Release samt Changelog
und einen Update-Knopf. Ist ein Update verfügbar, erscheint zusätzlich ein Hinweis auf der
Übersicht und ein Badge in der Seitenleiste.

**Woher die Version kommt**

- Die lokale Version steht in `package.json` (`version`).
- **Verglichen wird der Stand des Upstream-Branches** – also `package.json` auf `origin/main`.
  Das ist genau das, was der Update-Knopf per `git pull` installiert, deshalb können Badge und
  Knopf nicht auseinanderlaufen.
- **GitHub-Releases** (`/repos/:repo/releases`, ersatzweise Tags) liefern nur den Changelog.
  Ohne Git-Checkout wird das Release zwar als Ziel angezeigt, aber nicht automatisch installiert.
- `GITHUB_REPO` hat Vorrang; ohne die Variable liest das Panel `origin` aus dem Git-Checkout.
- Ein Release erstellen: in GitHub → Releases → „Draft a new release" → Tag `v0.3.1` setzen,
  Changelog eintragen, veröffentlichen. Wichtig: den Branch (z. B. `main`) auf denselben Stand
  bringen, sonst bleibt die Anzeige beim Branch-Stand.
- Beispiel: `version` auf `0.3.1` erhöhen, committen, pushen, Release mit Tag `v0.3.1` anlegen.

**Was der Update-Knopf macht**

1. Prüft, ob der Ordner ein Git-Checkout ist und ob es lokale Änderungen an versionierten
   Dateien gibt (dann Abbruch, damit nichts überschrieben wird). Ungetrackte Dateien wie
   die lokale `.env` stören nicht.
2. Holt die Änderungen und bricht ab, wenn bereits alles aktuell ist (dann kein Backup).
3. Sichert die Datenbank mit `VACUUM INTO` nach `data/backups/panel-<Zeitstempel>.db`.
   Das ist ein konsistenter Snapshot inklusive aller noch im WAL liegenden Daten – eine
   reine Dateikopie würde die verlieren. Die letzten 10 Backups bleiben erhalten.
4. `git pull --ff-only`.
5. Installiert Abhängigkeiten nach, wenn sich `package.json` geändert hat. Schlägt das fehl,
   wird der Commit zurückgerollt, damit das Panel startfähig bleibt.
6. Startet den Prozess neu – im Egg automatisch, lokal weist das Panel darauf hin.

Ein Update von Hand ist genauso möglich: `git pull && bun install` und Server neu starten.
Die Version wird nicht in der Datenbank gespeichert, ein Update verliert also keine Daten.

**Backup zurückspielen**

```bash
# Panel stoppen, dann:
cp data/backups/panel-2026-12-01T14-33-35.db data/panel.db
rm -f data/panel.db-wal data/panel.db-shm
# Panel starten
```

**Gut zu wissen:** Der Update-Knopf folgt dem **Branch** (z. B. `main`), nicht dem Tag. Ein
Release, das nur als Tag existiert, installiert das Panel also nicht automatisch.

## Board

Das Board zeigt die Aufgaben in vier Spalten: **Eingang** (Owner-Warteliste, nur für Owner und
Support sichtbar), **Offen** (zugewiesen oder eigene ToDo), **In Bearbeitung** und
**Abgeschlossen**. Karten lassen sich per Drag & Drop verschieben; die Rechte prüft der Server
(Zugewiesene, Teammitglieder und Owner dürfen den Status ändern). Eine Karte aus dem Eingang
muss zuerst eine Person oder Gruppe bekommen – beim Ziehen nach „Offen" öffnet sich dafür der
Zuweisungsdialog. „+ Neue Aufgabe" legt eine Aufgabe direkt in der jeweiligen Spalte an.

## Rechte & Ablauf

- **Eigene ToDos**: jedes Mitglied, nur für sich sichtbar.
- **Owner-Warteliste**: sichtbar für Owner (und Supporter), landet dort über „An die Owner-Warteliste".
- **Zuweisung**: nur Owner, an eine Person oder eine Gruppe → Aufgabe erscheint in deren ToDo-Liste.
- **Erledigen/In Arbeit**: Zugewiesene Person, Mitglieder der Zielgruppe oder Owner.
- Jede Änderung wird im Verlauf der Aufgabe protokolliert.
- Owner = Leitung der Gruppe „Owner". Teamleitung einer anderen Gruppe gibt keine Owner-Rechte.

## Design

Das Panel nutzt einen dunklen, an Minecraft-Serverlisten angelehnten Look: Pixel-Terrain,
Grasblock-Logo, Monocraft für Zahlen und Akzente, Bricolage Grotesque/Geist für Text. Alle
Schriften liegen lokal unter `public/fonts/` (SIL OFL 1.1, Lizenztexte daneben) – das Panel
lädt keine Fonts von externen CDNs.

## Projektstruktur

```
server/db.ts        SQLite-Schema
server/api.ts       HTTP-Endpunkte
server/tasks.ts     Aufgabenlogik, Sichtbarkeit, Zuweisung
server/update.ts    GitHub-Update-Check und Selbst-Update
server/index.ts     Bun-Server, Seed-Daten, statische Dateien
public/             Frontend (Vanilla JS, kein Build-Schritt)
runtime.ts          Einstieg für `bun runtime.ts`
```

## Noch nicht drin

- Discord-Login (aktuell Benutzername/Passwort)
- Discord-Bot für DMs bei neuen ToDos
- FeatherPanel-Anbindung (Server-Daten über API-Key)
