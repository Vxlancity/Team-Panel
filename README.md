# TeamPanel

Eigenes Team-Panel für dein Team: Kanban-Board und Aufgaben mit Routing (eigene ToDos →
Owner-Warteliste → Zuweisung an Person oder Gruppe), Fälligkeiten, Labels, Checklisten und
blockierenden Abhängigkeiten, Teamprofile, Besprechungen und ein automatischer Update-Check
gegen GitHub. Läuft als ein einziger **Bun**-Prozess mit SQLite
(Node reicht nicht: `bun:sqlite`, `Bun.serve`, `Bun.password`) und läuft im
Pterodactyl/FeatherPanel-Bun-Egg.

Lizenz: MIT – das Panel darf frei genutzt, verändert und weitergegeben werden.

[![Lizenz: MIT](https://img.shields.io/badge/Lizenz-MIT-3fb950)](LICENSE)

## Lokal starten

```bash
bun run start        # oder direkt: bun runtime.ts
bun run index.js     # gleicher Start – so ruft FeatherPanel es auf
```

Für den Typecheck einmal `bun install` (nur Dev-Abhängigkeiten; zum Starten nicht nötig).

Panel: http://127.0.0.1:3000

Für einen rein lokalen Testserver lässt sich die Bindung mit `BIND_HOST=127.0.0.1`
einschränken (Standard: `0.0.0.0`, damit Container und Egg das Panel erreichen).

Einstellungen stehen in `.env` (wird von Bun automatisch gelesen), Vorlage ist
`.env.example`. Echte Umgebungsvariablen haben Vorrang.

## Ersteinrichtung

Beim ersten Start ist noch niemand angelegt. Das Panel zeigt stattdessen die Einrichtung:
Panel-Name, Anzeigename, Benutzername und Passwort. Dieses Konto wird **Owner** und hat alle
Rechte. Es werden keine Demo-Konten mehr angelegt. Weitere lokale Zugänge legst du als Owner
unter **Mitglieder → Mitglied anlegen** an; mit Discord entstehen Konten später automatisch.

Rollen vergibst du direkt beim Anlegen oder später im Mitgliederprofil über **Bearbeiten**:
**Owner** hat alle Rechte und verwaltet Mitglieder, Rollen und Gruppen, **Mitglied** sieht eigene
ToDos und zugewiesene Aufgaben. Die Teamleitung einer Gruppe ist davon getrennt und verwaltet
nur diese Gruppe. Mindestens ein aktives Owner-Konto bleibt immer bestehen.

Bei bestehenden Installationen wird die bisherige Gruppe „Owner“ beim ersten Start in die
Owner-Rolle übernommen und danach entfernt; Aufgaben, die nur an dieser Gruppe hingen, landen
wieder in der Owner-Warteliste.

Den Panel-Namen kannst du später unter **Einstellungen** ändern. Bei bestehenden
Installationen mit Mitgliedern in `panel.db` erscheint die Einrichtung nicht – die Konten
bleiben unverändert.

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
| `PANEL_NAME` | Fallback-Anzeigename, falls bei der Einrichtung keiner gesetzt wurde |
| `GITHUB_REPO` | `Vxlancity/Team-Panel` – Update-Check und Ideen-Tab |
| `GITHUB_TOKEN` | optional für den Update-Check (für Issues nicht mehr nötig) |
| `INSTALL_STATS_OPT_OUT` | `1` schaltet die anonyme Installations-Zählung ab (siehe unten) |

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

## Discord-Login (optional)

Ohne Discord bleibt der lokale Login aktiv. Sobald Client-ID, Secret, Redirect-URI und
Server-ID gesetzt sind, wird Discord der primäre Login. Der lokale Login bleibt so lange
aktiv, bis ein Owner sein Discord-Konto verknüpft hat – so kannst du dich beim Umschalten
nicht aussperren. Danach ist er standardmäßig deaktiviert, außer du setzt
`AUTH_ALLOW_PASSWORD=1`.

1. Im [Discord Developer Portal](https://discord.com/developers/applications) eine
   Application anlegen.
2. Unter **OAuth2 → Redirects** die exakte Rücksprung-URL eintragen:
   `https://panel.example.com/api/auth/discord/callback`.
3. Diese Variablen setzen:

| Variable | Zweck |
|---|---|
| `DISCORD_CLIENT_ID` | Client-ID der Application |
| `DISCORD_CLIENT_SECRET` | Client-Secret der Application |
| `DISCORD_REDIRECT_URI` | exakt die eingetragene Redirect-URL |
| `DISCORD_GUILD_ID` | nur Mitglieder dieses Discord-Servers dürfen ins Panel |
| `DISCORD_OWNER_ID` | optional: diese Discord-User-ID bekommt Owner-Rechte |
| `DISCORD_BOT_TOKEN` | optional: Bot-Token für Discord-DMs und Rollen-Sync |
| `ROLE_SYNC_MINUTES` | optional: Abstand des automatischen Rollen-Abgleichs (Standard 10, `0` = aus) |
| `AUTH_ALLOW_PASSWORD` | optional: `1` behält den lokalen Login als Notfall-Zugang |

Der Ablauf: Discord-Login → Rücksprung ins Panel → Prüfung der Server-Mitgliedschaft über
den OAuth-Scope `guilds` → Konto anlegen bzw. verknüpfen → Session. Wer nicht auf dem
freigegebenen Server ist, wird abgewiesen. Ein Bot muss dafür nicht im Server sein.

Für DMs und den Rollen-Sync kommt optional `DISCORD_BOT_TOKEN` dazu. Den Bot im Developer
Portal anlegen, unter **Bot → Privileged Gateway Intents** die **Server Members Intent**
aktivieren und ihn mit `bot`-Scope auf den Server einladen. Ohne Token läuft alles andere
normal weiter; Discord-Hinweise werden dann einfach nicht zugestellt.

DMs gehen als **Embed** raus: Titel, Text, ein Farbstreifen nach Art des Hinweises und – bei
Aufgaben – ein Link, der die Aufgabe im Panel öffnet. Erwähnungen (`@`) im Aufgabentext lösen
keinen Ping aus.

Ob die DMs wirklich ankommen, prüft **Admin → Discord-Bot → „Test-DM an mich“**. Der Knopf
schickt eine Nachricht an das eigene verknüpfte Konto und nennt den Grund von Discord, wenn es
nicht geht (z. B. `401` = Token ungültig, `403` = Person erlaubt keine DMs von Server-Mitgliedern).

### Discord-Anmeldung im Panel einrichten

Die Werte lassen sich direkt im Panel eintragen: **Admin → Discord-Anmeldung (OAuth)**. Dort
stehen auch die exakte Redirect-URL zum Kopieren und ein Formular für Client-ID, Secret,
Redirect-URL, Server-ID und optional die Owner-Discord-ID. Änderungen gelten sofort – kein
Neustart nötig. Egg-Variablen (`DISCORD_*`) haben immer Vorrang vor den Panel-Werten.

Das Client-Secret wird **verschlüsselt** in der Datenbank abgelegt und nie wieder angezeigt.
Dafür muss einmalig `TEAMPANEL_SECRET` (beliebige lange Zufallszeichenkette) im Egg bzw. in der
`.env` gesetzt sein; ohne diesen Schlüssel lässt sich nur `DISCORD_CLIENT_SECRET` aus der
Umgebung verwenden. „Gespeicherte Discord-Daten löschen“ entfernt nur die Panel-Werte.

## Adressen und "Über"

Jede Ansicht hat eine eigene URL. Ein Reload bleibt auf der Ansicht, und Links lassen sich
direkt teilen:

| Ansicht | Adresse |
|---|---|
| Übersicht | `/` |
| Board | `/board` |
| Aufgaben | `/aufgaben` |
| Teamprofile | `/teamprofile` |
| Besprechungen | `/besprechungen` |
| Ideen | `/fragen` |
| Mitglieder | `/mitglieder` |
| Einstellungen (Owner) | `/einstellungen` |
| Administration (Owner) | `/admin` |
| Über TeamPanel | `/ueber` |

Unbekannte Adressen liefern eine eigene, gestaltete **404-Seite** mit Link zurück ins Panel –
kein weißer Bildschirm und kein falsches Weiterleiten auf die Übersicht.

Die alten Links `/?view=fragen` funktionieren weiter. Wer eine geschützte Adresse ohne Login
öffnet, landet nach der Anmeldung wieder dort. Die Seite **Über** (im Seitenmenü, oben in der
Kopfzeile und mobil als „?"-Knopf) erklärt in Kürze, was das Panel ist und warum es gebaut
wird: selbst gehostet statt Abo pro Nutzer.

## Wer nutzt TeamPanel

Die Seite **Über** zeigt, auf wie vielen Servern das Panel läuft. Jeder Server meldet sich
höchstens einmal pro Tag beim Zähler – gesendet wird nur ein SHA-256-Hash einer beim ersten
Start zufällig erzeugten Kennung (`settings.install_id`) und die installierte Version. Keine
IP, keine Adresse, keine Namen, keine Paneldaten; der Zähler speichert nur den Hash.

- Gezählt werden Server, die sich in den letzten 30 Tagen gemeldet haben (die Seite zeigt
  zusätzlich, wie viele heute aktiv waren).
- Abschalten: `INSTALL_STATS_OPT_OUT=1` im Egg bzw. in der `.env`. Anderer Zähler:
  `INSTALL_STATS_URL=https://…`.
- Ist der Zähler nicht erreichbar, zeigt das Panel einfach keine Zahl – sonst ändert sich nichts.
- Ohne `INSTALL_STATS_URL` ist der Zähler aus: nichts wird gesendet, „Über“ zeigt keine Zahl.
  Wer die Summe zentral sammeln will, setzt die Variable auf eine öffentlich erreichbare
  Installation. Das README selbst nennt bewusst keine Adresse.

Den Zähler bringt jede Installation mit, ein fremder Dienst ist nicht nötig: `POST /ping` zählt
einen Server, `GET /stats` liefert `active`/`total`, `GET /versions` die Versionen und `GET
/shields` ein shields.io-Badge. Gespeichert wird in `install_servers` in `panel.db` – nur Hash,
Version und Tag. Der Cloudflare-Worker in `stats/` bleibt als Alternative, wenn man den Zähler
getrennt betreiben will (Deploy: `npx wrangler deploy` in `stats/`).

## Ideen-Tab

Unter **Ideen** auf der Seite **Über TeamPanel** (direkt unter der Versionsanzeige; frühere Adresse `/fragen`) gibt es kein eigenes Fragen-Formular mehr. Was am Panel fehlt
oder nervt, wird im GitHub-Repository als Issue eingetragen – dort wird es beantwortet und
umgesetzt. Der Tab erklärt das in zwei Karten:

- **Panel-Idee als Issue** mit der aufklappbaren Anleitung *Anleitung: Issue auf GitHub
  erstellen* und Direktlinks zu `…/issues/new` und `…/issues` (Repository: `GITHUB_REPO`,
  sonst `Vxlancity/Team-Panel`). Die Anleitung nennt Titel, Beschreibung, Labels `idea` und
  `question` sowie **Submit new issue** und das Teilen des Links im Team.
- **Eine gute Panel-Idee**: Was fehlt, warum es wichtig ist, wo im Panel und was nachher
  passieren soll – damit aus der Idee eine machbare Aufgabe wird.

Oben im Tab steht außerdem die Bitte um einen **Stern** auf GitHub (`…/stargazers`) –
ein Stern hilft, dass andere das Projekt finden; derselbe Link steht auch in der
Issue-Anleitung.

Ein GitHub-Token braucht der Tab dafür nicht mehr; ein fehlendes GitHub-Konto ist kein
Problem, die Idee kann direkt ans Team gehen.

## Administration

**Admin** (nur Owner) bündelt die Verwaltung:

- **Update**: installierte Version, Update-Ziel, Changelog und der Knopf **Update installieren**.
  „Update verfügbar“ heißt, dass der Upstream-Branch (bzw. ein Release) neuer ist als die
  installierte `version` in `package.json`.
- **Discord-Anmeldung**: OAuth wie oben beschrieben.
- **Discord-Bot**: angekündigt, noch nicht eingebaut – der Bereich zeigt nur, was geplant ist.

## Hintergrund: `bun run index.js`

FeatherPanel/Pterodactyl starten mit `bun run index.js bun runtime.ts`. `index.js` startet das
Panel in diesem Fall selbst; der Hinweis „TeamPanel braucht Bun“ erscheint nur, wenn Bun fehlt.

Bestehende Konten verknüpfst du unter **Einstellungen → Anmeldung → Discord verknüpfen**.
Aktiviere Discord auf einem bestehenden Panel deshalb erst, nachdem du dein Konto verknüpft
hast – oder setze `DISCORD_OWNER_ID` auf deine Discord-User-ID. Eine falsche Verknüpfung
lässt sich dort wieder lösen. Ist der lokale Login deaktiviert, verknüpfe Discord **bevor**
du dich abmeldest – sonst kommst du nicht mehr hinein. Notfall: `AUTH_ALLOW_PASSWORD=1`
setzen und den Server neu starten.

Die Server-Mitgliedschaft wird beim Login geprüft. Sessions laufen serverseitig nach 30
Tagen ab. Owner können im Mitgliederprofil alle Sitzungen eines Mitglieds sofort beenden –
zum Beispiel nach dem Entfernen aus dem Discord-Server.

Ein Konto entfernst du im Mitgliederprofil über **Entfernen**. Es wird deaktiviert: keine
Anmeldung mehr, Sitzungen enden sofort. Aufgaben, die nur an diesem Konto hängen, gehen zurück
in die Owner-Warteliste; hängt eine Aufgabe an mehreren Zielen, bleibt sie beim restlichen Ziel.
Gruppen und Verlauf bleiben erhalten. Unter **Entfernte Konten** lässt es sich jederzeit
wiederherstellen; der Benutzername bleibt bis dahin belegt und lässt sich im entfernten Konto
über **Bearbeiten** ändern.

Cookies werden automatisch mit `Secure` gesetzt, wenn `DISCORD_REDIRECT_URI` mit `https://`
beginnt. `PANEL_SECURE_COOKIES=1` erzwingt das auch bei anderer Konfiguration.

## Repository

Upstream ist **https://github.com/Vxlancity/Team-Panel**. Der Branch `main` ist gepusht und
lässt sich direkt klonen:

```bash
git clone https://github.com/Vxlancity/Team-Panel.git
```

Damit der Update-Knopf funktioniert, muss der Server im Egg **als Git-Checkout** laufen
(„Git Repo Address" oben) – nur dann kann das Panel `git pull` ausführen. Ein per Datei-Upload
installiertes Panel zeigt Updates an, installiert sie aber nicht selbst.

### Update-Kanal und Downgrade

Im Admin-Bereich lässt sich zwischen **Stable** und **Beta** wechseln. Stable sieht nur
finale Releases; Beta nimmt zusätzlich Vorabversionen (z. B. `v0.7.0-beta.1`). Die Wahl
liegt in der `settings`-Tabelle und gilt sofort für die nächste Prüfung.

Die Karte **Versionen** listet die Releases des gewählten Kanals. Jede gelistete Version
lässt sich installieren – auch eine ältere. Der Server sichert vorher die Datenbank, checkt
den Tag aus, zieht bei geänderter `package.json` die Abhängigkeiten nach und startet neu.
Schlägt das fehl, wird auf den vorherigen Stand zurückgerollt. Ein ausgecheckter Tag ist
detached; der normale **Update installieren**-Knopf führt über den gemerkten Branch
(z. B. `main`) zurück auf den Branch-Stand.

**Grenzen:** Ein Downgrade kann Datenbankfelder einer neueren Version nicht rückgängig
machen – deshalb immer das automatische Backup behalten. Tags müssen im Git-Checkout
vorhanden sein (`git fetch --tags`); ohne Git-Checkout lässt sich nur der Kanal wechseln,
keine Version installieren.

Neue Version veröffentlichen:

1. `version` in `package.json` erhöhen (z. B. `0.6.0` → `0.6.1`).
2. Committen und pushen (`git push origin main`).
3. Optional in GitHub ein Release mit Tag `vX.Y.Z` und Changelog anlegen – der Branch muss auf
demselben Stand sein, sonst zeigt das Panel weiter den Branch-Stand. Für Beta-Kanäle das
Release als **Pre-release** markieren; es erscheint dann nur bei Beta.

## Automatischer Update-Check

Das Panel prüft beim Start und danach alle sechs Stunden die neueste Version auf GitHub.
Owner sehen unter **Admin** (früher „Update“) die installierte Version, das neueste Release samt Changelog
und einen Update-Knopf. Ist ein Update verfügbar, erscheint zusätzlich ein Hinweis auf der
Übersicht und ein Badge in der Seitenleiste.

Ein Selbst-Update läuft absichtlich **30 bis 60 Sekunden**: Die Arbeit ist oft schneller fertig,
aber die Wartungsseite zeigt jeden Schritt (Stand holen, sichern, bauen, prüfen, Neustart) in
Ruhe, damit der Neustart nicht wie ein Absturz wirkt. Fehler brechen den Lauf sofort ab, und
bei einem fehlgeschlagenen Build wird auf den vorherigen Stand zurückgerollt.

**Woher die Version kommt**

- Die lokale Version steht in `package.json` (`version`).
- **Verglichen wird der Stand des Upstream-Branches** – also `package.json` auf `origin/main`.
  Das ist genau das, was der Update-Knopf per `git pull` installiert, deshalb können Badge und
  Knopf nicht auseinanderlaufen.
- **GitHub-Releases** (`/repos/:repo/releases`, ersatzweise Tags) liefern nur den Changelog.
  Ohne Git-Checkout wird das Release zwar als Ziel angezeigt, aber nicht automatisch installiert.
- `GITHUB_REPO` hat Vorrang; ohne die Variable liest das Panel `origin` aus dem Git-Checkout.
- Ein Release erstellen: in GitHub → Releases → „Draft a new release" → Tag `vX.Y.Z` setzen,
  Changelog eintragen, veröffentlichen. Wichtig: den Branch (z. B. `main`) auf denselben Stand
  bringen, sonst bleibt die Anzeige beim Branch-Stand.
- Beispiel: `version` auf `0.6.1` erhöhen, committen, pushen, Release mit Tag `v0.6.1` anlegen.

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
6. Baut die Assets neu (`server/build.ts`): jede Datei unter `public/` mit `.js` wird per
   `bun build` gebündelt, dazu wird geprüft, dass `index.html`, `app.js`, `styles.css` und
   `runtime.ts` da sind. Das Ergebnis landet mit Fingerabdruck in `.freebuff/build/manifest.json`.
   Schlägt der Bau fehl (oder fehlt eine Kerndatei), wird auf den vorherigen Commit
   zurückgerollt – eine halbfertige Version startet so nie.
7. Startet den Prozess neu – im Egg automatisch, lokal weist das Panel darauf hin.

Ein Update von Hand ist genauso möglich: `git pull && bun install` und Server neu starten.

**Wartungsmodus während des Updates**

Der Update-Knopf öffnet zuerst eine eigene Wartungsseite (`/maintenance`). Sie liegt als
statische Datei in `public/` und ist deshalb auch dann erreichbar, wenn das Panel gerade
alles neu aufbaut oder zwischen zwei Starts kurz weg ist. Die Seite zeigt die sechs Schritte
(Repo-Stand, Datenbank sichern, Version wechseln, Abhängigkeiten, Assets bauen, Neustart)
und den Fortschritt live über `GET /api/update/status?t=<Token>` – ohne Login, der Token
gilt nur für diesen einen Lauf.

Der eigentliche Lauf passiert im Hintergrund; ab dem Start bis zum Neustart ist das Panel
bewusst für ca. 30–60 s in Wartung (je nach Leitung und Abhängigkeiten). Meldet sich das
Panel danach wieder, springt die Seite automatisch auf die neue Version.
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
**Abgeschlossen**. Karten lassen sich per Drag & Drop verschieben; die Rechte prüft der Server.
Verschieben darf nur das Ziel (die zugewiesene Person oder ein Mitglied der Zielgruppe) und der
Owner; persönliche ToDos ohne Ziel gehören ihrem Ersteller. Eine erledigte Aufgabe kann nur das
zuständige Ziel, ein Owner oder der Ersteller einer persönlichen ToDo wieder öffnen – nicht der
bloße Ersteller einer Wartelisten-Meldung.
Eine Karte aus dem Eingang muss zuerst eine Person oder Gruppe bekommen – beim Ziehen öffnet sich
dafür der Zuweisungsdialog, und eine Zuweisung startet immer als **Zugewiesen**, nie als erledigt.
„+ Neue Aufgabe“ gibt es in allen Spalten: In **Abgeschlossen** entsteht damit eine private,
bereits erledigte ToDo; sobald eine Person oder Gruppe als Ziel gewählt wird, startet sie als
**Zugewiesen** und nie direkt als erledigt.

## Planung: Fälligkeiten, Labels, Checklisten

Jede Aufgabe kann ein **Fälligkeitsdatum**, bis zu **6 Labels** und eine **Checkliste**
tragen. Fällige und überfällige Aufgaben sind in Liste und Board farbig markiert; der Tab
**Überfällig** in **Aufgaben** sammelt alles, dessen Datum vorbei ist, und auf der Übersicht
erscheint ein Hinweis. Erledigte und abgelehnte Aufgaben werden nicht mehr als überfällig
geführt – auch private ToDos und wartende Meldungen zählen mit.

- **Labels** werden klein geschrieben gespeichert (Buchstaben, Zahlen, Leerzeichen, `_` und
  `-`, max. 24 Zeichen; ein führendes `#` wird ignoriert) und lassen sich in **Aufgaben**
  über das Label-Feld filtern. Ein **Katalog fürs ganze Team** gibt jedem Label eine Farbe:
  Owner legen Labels unter **Einstellungen → Labels** an, benennen sie um, ändern die Farbe
  oder löschen sie. Beim Umbenennen folgen alle Aufgaben dem neuen Namen; beim Löschen wird
  das Label von allen Aufgaben entfernt. Beim Anlegen und Planen einer Aufgabe erscheinen
  die Labels als Chips zum Antippen. Eine vorhandene Datenbank bekommt ihren Katalog beim
  Start aus den schon benutzten Labels.
- **Checklisten** zeigen ihren Fortschritt als `☑ 2/5` auf Karte und Zeile. Ein Haken setzt
  den Punkt sofort, der Fortschrittsbalken sitzt im Aufgabendialog. Max. 50 Punkte.
- **Blockierende Abhängigkeiten**: Eine Aufgabe kann auf andere warten (max. 10). Solange
  eine blockierende Aufgabe nicht erledigt oder abgelehnt ist, verweigert der Server das
  Abhaken mit einer klaren Meldung. Kreise und Selbstblockierungen werden abgelehnt.

## Öffentliche Adresse (https-URL)

Unter **Einstellungen → Öffentliche Adresse** (nur Owner) steht die feste Adresse des Panels,
z. B. `https://beispiel.domain.de`. Sie gilt für Einladungs- und Passwort-Links und für den
Discord-Redirect-Vorschlag.

Die Adresse ist **immer https**: Wer `beispiel.domain.de` oder `http://beispiel.domain.de`
einträgt, bekommt automatisch `https://beispiel.domain.de` gespeichert. Auch die Oberfläche
zeigt die Adresse nach dem Verlassen des Feldes schon mit `https://`. Erlaubt ist nur der
Rechnername mit Punkt, ohne Pfad, ohne Query und ohne Raute; maximal 200 Zeichen, ein
Endschrägstrich fällt weg. Bleibt das Feld leer, nimmt das Panel die Adresse aus dem Aufruf im
Browser (auch hinter einem Reverse-Proxy über `x-forwarded-proto` und `x-forwarded-host`).

Planung, Checkliste und Abhängigkeiten dürfen Owner, die zugewiesene Person und Mitglieder der
Zielgruppe ändern; persönliche ToDos ohne Ziel und wartende Meldungen darf ihr Ersteller bearbeiten.
Nach einer Zuweisung verliert der Ersteller dieses Recht, sofern er nicht selbst zum Ziel gehört.
Fälligkeit, Labels und
Blockierungen sowie neue oder gelöschte Checklisten-Punkte stehen im Verlauf der Aufgabe;
das Abhaken eines Punktes nicht. Bestehende Datenbanken bekommen die neuen Spalten und
Tabellen beim Start automatisch; vorhandene Aufgaben bleiben inhaltlich unverändert, private
ToDos werden als persönlich markiert.

## Benachrichtigungen

Zuweisungen, Statuswechsel, Kommentare und die nächste Ausgabe einer wiederkehrenden Aufgabe
landen als Hinweis unter der **Glocke** oben rechts. Jede Person schaltet in **Einstellungen →
Benachrichtigungen** getrennt, ob Hinweise im Panel und per Discord-DM ankommen. DMs gibt es nur
mit verknüpftem Discord-Konto und gesetztem `DISCORD_BOT_TOKEN`.

## Gruppen sortieren

Unter **Teamprofile** zieht ein Owner eine Gruppen-Karte am Griff `⠿` oben rechts auf eine andere
Karte. Die Karte landet in der oberen Hälfte davor, in der unteren danach. Die Reihenfolge gilt
überall: Teamprofile, Gruppen-Auswahl und „Deine Gruppen“. Sie liegt in `teams.sort_order` in der
Datenbank.

## Meine Aufgaben

**Meine Woche** in der Seitenleiste sammelt alles, was dir gehört – als Person, über eine Gruppe
oder als eigene ToDo – und sortiert es nach **Überfällig**, **Heute**, **Diese Woche** und
**Später & ohne Datum**. Derselbe Aufbau steckt als erster Tab in **Aufgaben**; das Suchfeld dort
durchsucht Titel, Beschreibung, Melder, Kategorie und Labels.

Aufgaben haben teilbare Adressen: `/aufgaben?task=42` öffnet die Aufgabe direkt. Im Dialog lässt
sich der Link kopieren; `Esc` und der Zurück-Knopf des Browsers schließen ihn wieder.

**Globale Suche** mit `Strg/Cmd + K` (oder dem Knopf in der Kopfzeile) sucht gleichzeitig in
Aufgaben, Kommentaren, Besprechungen und Personen. Die Treffer öffnen direkt die Aufgabe, den
Kommentar, die Besprechung oder das Profil. Die Rechteprüfung läuft serverseitig: Was du nicht
sehen darfst, taucht auch nicht als Treffer auf.

## Mehrere Ziele, Wiederholung, Anhänge

- **Mehrere Ziele**: Owner können eine Aufgabe an bis zu 10 Personen und Gruppen gleichzeitig
  geben. Jedes Ziel sieht sie in „Meine Aufgaben“ und darf sie bearbeiten. Die erste Person bzw.
  Gruppe bleibt als Primärziel gespeichert; wird das letzte Ziel entfernt, geht die Aufgabe
  zurück in den Eingang.
- **Wiederkehrend**: täglich, wöchentlich oder monatlich. Beim Abhaken legt das Panel automatisch
  die nächste Ausgabe mit demselben Ziel und dem nächsten Fälligkeitsdatum an; der Verlauf
  verweist auf die ursprüngliche Aufgabe.
- **Anhänge**: Links (nur http/https) und Dateien bis 5 MB. Uploads liegen in `data/uploads/`,
  der Download läuft über das Panel und prüft die Sichtbarkeit der Aufgabe.

## Besprechungen: Agenda und Beschluss

Jede Besprechung hat eine **Agenda** mit Uhrzeiten und Häkchen; aus einem Punkt lässt sich mit
einem Klick eine Aufgabe machen, die im Eingang landet. Das Feld **Beschluss** hält das Ergebnis
fest. Agenda und Beschluss ändern Owner und Ersteller der Besprechung.

## Admin: Backups, Daten und Discord-Rollen

Unter **Admin → Daten & Backups** lassen sich jederzeit Snapshots anlegen und herunterladen; vor
jedem Selbst-Update wird automatisch gesichert, die letzten 10 bleiben erhalten. **Discord-Rollen
→ Gruppen** verknüpft Rollen-IDs mit Panel-Gruppen: Beim Discord-Login, alle 10 Minuten im
Hintergrund (`ROLE_SYNC_MINUTES`) und über „Jetzt synchronisieren“ werden nur gemappte Gruppen
angewendet. Dafür wird `DISCORD_BOT_TOKEN` benötigt; ohne Token bleibt das Panel voll nutzbar.

## Rechte & Ablauf

- **Eigene ToDos**: jedes Mitglied, nur für sich sichtbar.
- **Owner-Warteliste**: sichtbar für Owner (und Supporter), landet dort über „An die Owner-Warteliste".
- **Zuweisung**: nur Owner, an eine Person oder eine Gruppe → Aufgabe erscheint als **Zugewiesen**
  in deren ToDo-Liste; eine Team-Zuweisung ist nie sofort erledigt.
- **Erledigen/In Arbeit/Verschieben**: zugewiesene Person, Mitglieder der Zielgruppe oder Owner.
  Persönliche ToDos ohne Ziel darf ihr Ersteller bearbeiten; wartende Meldungen nur der Owner.
- **Erledigte Aufgabe wieder öffnen**: das zuständige Ziel, ein Owner oder der Ersteller einer
  persönlichen ToDo. Der Ersteller einer Wartelisten-Meldung kann sie nach dem Abschluss nicht
  wieder auf „In Arbeit“ setzen.
- **Löschen**: Owner, außerdem der Ersteller einer persönlichen ToDo oder einer noch offenen
  Wartelisten-Meldung. Nach dem Abschluss einer Wartelisten-Meldung löschen nur noch Owner;
  Zielgruppen bearbeiten Aufgaben, löschen sie aber nicht.
- Status, Kommentare und Planungsänderungen werden im Verlauf der Aufgabe protokolliert.
- **Owner** ist eine Rolle am Konto, keine Gruppe. Owner können jedes Mitglied bearbeiten, die
  Rolle ändern, Gruppen zuweisen und Konten entfernen; Teamleitung einer Gruppe gibt keine
  Owner-Rechte. Das eigene Konto und das letzte aktive Owner-Konto lassen sich nicht entfernen
  oder herabstufen.
- **Einladen**: Owner erzeugen unter **Mitglieder** einen Einladungslink (7 Tage gültig,
  einmal verwendbar). Die eingeladene Person setzt ihr Passwort selbst; das Konto entsteht erst
  dabei. Ein **Reset-Link** (3 Tage) setzt ein neues Passwort und beendet alle alten Sitzungen.
- **Verlauf**: Anlegen, Rollen- und Namensänderungen, Entfernen, Wiederherstellen sowie
  Gruppen- und Leitungsänderungen stehen für Owner unter **Mitglieder → Letzte Änderungen**.

## Sprachen

Deutsch und Englisch sind eingebaut. Deutsch ist die Quellsprache im Code, Englisch liegt als
Wörterbuch daneben; fehlt eine Übersetzung, bleibt der deutsche Satz stehen.

- **Erkennung**: gespeicherte Wahl im Browser (`localStorage.tp_lang`), sonst die Browsersprache –
  Deutsch bei `de`, alles andere Englisch. Nach dem Login gewinnt die im Konto gespeicherte Sprache.
- **Umschalten**: oben in der Kopfzeile, auf der Login-/Einrichtungsseite und unter
  Einstellungen → Sprache. Die Wahl wird pro Mitglied über `POST /api/me/language` gespeichert.
- **Statische Seiten**: `public/404.html` und `public/maintenance.html` haben ein kleines eigenes
  Wörterbuch, damit sie auch während eines Updates ohne Server funktionieren.

Eine weitere Sprache braucht keinen Umbau der Ansichten:

1. `public/i18n.js`: neuen Block neben `EN` anlegen, in `DICTS` eintragen und in `LANGUAGES`
   mit Code und Locale ergänzen. Der Topbar-Knopf schaltet der Reihe nach durch alle Einträge.
2. Die Texte aus `EN` übernehmen und übersetzen; Regeln für dynamische Sätze stehen in `RULES`.
3. Für die beiden statischen Seiten die kleinen Wörterbücher dort ergänzen (nur nötig, wenn die
   Sprache auch bei 404 und Wartung erscheinen soll).

Der Server prüft nur das Format des Sprachcodes (z. B. `de`, `en`, `fr`), keine feste Liste –
weitere Sprachen brauchen deshalb keine Änderung an `server/api.ts`.

## Design

Das Panel nutzt einen dunklen, an Minecraft-Serverlisten angelehnten Look: Pixel-Terrain,
Grasblock-Logo, Monocraft für Zahlen und Akzente, Bricolage Grotesque/Geist für Text. Alle
Schriften liegen lokal unter `public/fonts/` (SIL OFL 1.1, Lizenztexte daneben) – das Panel
lädt keine Fonts von externen CDNs.

## Projektstruktur

```
server/db.ts        SQLite-Schema
server/api.ts       HTTP-Endpunkte
server/tasks.ts     Aufgabenlogik, Sichtbarkeit, Ziele, Planung, Checklisten, Blocker, Wiederholung
server/notify.ts    Panel-Hinweise, Discord-DM-Warteschlange, Zielgruppen
server/attachments.ts  Links und Datei-Uploads zu Aufgaben
server/meetings.ts  Besprechungs-Agenda, Beschlüsse, Punkt → Aufgabe
server/settings.ts  Panel-Name und Ersteinrichtung
server/discord.ts   Discord-OAuth, Guild-Prüfung, Konto-Verknüpfung
server/discord-bot.ts  DMs und Rollen-Sync über den optionalen Bot-Token
server/backup.ts    Konsistente Datenbank-Backups, Rotation, Download-Pfad
server/update.ts    GitHub-Update-Check, Selbst-Update und Wartungsstatus
server/build.ts     Assets-Neubau und Prüfung beim Update
server/index.ts     Bun-Server, statische Dateien, 404-Seite
public/             Frontend (Vanilla JS, kein Build-Schritt)
public/maintenance.html  Wartungsseite während des Updates
public/404.html     eigene Seite für unbekannte Adressen
public/invite.html  Einladung und Passwort-Reset (ohne Login)
public/invite.js    Formular für Einladungs- und Reset-Links
runtime.ts          Einstieg für `bun runtime.ts`
```

## Noch nicht drin

- FeatherPanel-Anbindung (Server-Daten über API-Key)
