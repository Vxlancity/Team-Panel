/**
 * Sprachen für die Oberfläche.
 *
 * Deutsch ist die Quellsprache: Jeder Text steht im Code auf Deutsch. Für
 * Englisch (und jede weitere Sprache) übersetzt dieses Wörterbuch den fertigen
 * Text. Fehlt ein Eintrag, bleibt der deutsche Satz stehen – nie ein leerer
 * Bildschirm.
 *
 * Eine neue Sprache = ein neuer Block in `DICTS` plus ein Eintrag in
 * `LANGUAGES`. Es müssen keine Komponenten angefasst werden.
 */

export const LANGUAGES = [
  { code: "de", label: "Deutsch", short: "DE", locale: "de-DE" },
  { code: "en", label: "English", short: "EN", locale: "en-GB" },
];

const STORAGE_KEY = "tp_lang";

/** Englisch: deutscher Quelltext → englischer Text. */
const EN = {
  // Allgemein
  "Speichern": "Save",
  "Abbrechen": "Cancel",
  "Schließen": "Close",
  "Löschen": "Delete",
  "Entfernen": "Remove",
  "Hinzufügen": "Add",
  "Anlegen": "Create",
  "Anmelden": "Sign in",
  "Abmelden": "Sign out",
  "Suchen": "Search",
  "Alle": "All",
  "Keine": "None",
  "Ja": "Yes",
  "Nein": "No",
  "Zurück": "Back",
  "Weiter": "Next",
  "Öffnen": "Open",
  "Bearbeiten": "Edit",
  "Aktualisieren": "Refresh",
  "Kopieren": "Copy",
  "Gespeichert.": "Saved.",
  "Gespeichert": "Saved",
  "Bitte warten…": "Please wait…",

  // Seitenleiste und Kopfzeile
  "Übersicht": "Overview",
  "Aufgaben": "Tasks",
  "Teamprofile": "Team profiles",
  "Besprechungen": "Meetings",
  "Mitglieder": "Members",
  "Einstellungen": "Settings",
  "Admin": "Admin",
  "Administration": "Administration",
  "Ideen": "Ideas",
  "Über": "About",
  "Benachrichtigungen": "Notifications",
  "Benachrichtigungen, 1 neu": "Notifications, 1 new",
  "Team-Organisation & Aufgaben": "Team organisation & tasks",

  // Status und Prioritäten
  "Eigene": "Personal",
  "Warteliste": "Queue",
  "Zugewiesen": "Assigned",
  "In Arbeit": "In progress",
  "Erledigt": "Done",
  "Abgelehnt": "Rejected",
  "Niedrig": "Low",
  "Normal": "Normal",
  "Hoch": "High",
  "Dringend": "Urgent",

  // Login
  "Benutzername": "Username",
  "Passwort": "Password",
  "oder lokal anmelden": "or sign in locally",
  "Mit Discord anmelden": "Sign in with Discord",
  "Dein Team. ": "Your team. ",
  "Alles im Blick.": "Everything at a glance.",
  "Aufgaben, Gruppen und Besprechungen – ein Login für alles, was euer Team bewegt.":
    "Tasks, groups and meetings – one login for everything your team is working on.",
  "Eigene To-dos und Owner-Warteliste": "Personal to-dos and the owner queue",
  "Kanban-Board mit Drag & Drop": "Kanban board with drag & drop",
  "Update-Check direkt im Panel": "Update check right in the panel",
  "SELF-HOSTED · TEAM PANEL": "SELF-HOSTED · TEAM PANEL",

  // Übersicht
  "Willkommen zurück,": "Welcome back,",
  "TEAM ONLINE": "TEAM ONLINE",
  "Deine nächsten Aufgaben": "Your next tasks",
  "Nichts offen. Gute Arbeit.": "Nothing open. Nice work.",
  "Alle anzeigen →": "Show all →",
  "Warten auf Entscheidung": "Waiting for a decision",
  "Die Warteliste ist leer.": "The queue is empty.",
  "Deine Gruppen": "Your groups",
  "Du bist in keiner Gruppe.": "You are not in a group.",
  "Support legt an": "Support files it",
  "Owner entscheidet": "Owner decides",
  "Dev bekommt ToDo": "Dev gets a to-do",
  "in den letzten 7 Tagen erledigt": "completed in the last 7 days",
  "offen im ganzen Panel": "open across the panel",
  "älteste Meldung in der Warteliste": "oldest item in the queue",
  "TEAM LVL ": "TEAM LVL ",
  "Abgeschlossene Aufgaben": "Completed tasks",
  "Fortschritt bis zum nächsten Level": "Progress to the next level",
  "kein Datum": "no date",
  "niemand": "nobody",
  "Von": "From",
  "Aufgabe": "Task",
  "Status": "Status",
  "Priorität": "Priority",
  "Fällig": "Due",
  "Ziel": "Assigned to",
  "Beschreibung": "Description",
  "In Bearbeitung": "In progress",
  "Im Eingang": "In inbox",
  "Privat": "Private",
  "Niedrig": "Low",
  "Hoch": "High",
  "Dringend": "Urgent",

  // Aufgaben
  "+ Neue Aufgabe": "+ New task",
  "Meine Aufgaben": "My tasks",
  "Mir zugewiesen": "Assigned to me",
  "Überfällig": "Overdue",
  "Owner-Warteliste": "Owner queue",
  "Meine eigenen": "My own",
  "Alle sichtbaren": "All visible",
  "Keine Aufgaben in dieser Liste.": "No tasks in this list.",
  "Heute": "Today",
  "Diese Woche": "This week",
  "Später & ohne Datum": "Later & no date",
  "Nichts für dich offen. Stark.": "Nothing open for you. Solid.",
  "So funktioniert es": "How it works",
  "1. Eigene ToDo oder Meldung an Owner": "1. Your own to-do or a report to the owner",
  "2. Owner-Warteliste": "2. Owner queue",
  "3. Owner weist Person oder Gruppe zu": "3. Owner assigns a person or group",
  "4. Erledigt": "4. Done",
  "Jedes Mitglied kann eigene ToDos anlegen und Aufgaben an die Owner-Warteliste schicken. Nur Owner leiten daraus zugewiesene Aufgaben weiter.":
    "Every member can create personal to-dos and send tasks to the owner queue. Only owners turn them into assigned tasks.",

  // Aufgabendialog
  "Wohin?": "Where to?",
  "Kategorie": "Category",
  "Priorität": "Priority",
  "Gemeldet von": "Reported by",
  "Ticket-Referenz": "Ticket reference",
  "Fällig am (optional)": "Due (optional)",
  "Fällig am": "Due",
  "Labels (Komma-getrennt, max. 6)": "Labels (comma-separated, max. 6)",
  "Wiederholen": "Repeat",
  "Wiederholung": "Repeat",
  "Einmalig": "Once",
  "Täglich": "Daily",
  "Wöchentlich": "Weekly",
  "Monatlich": "Monthly",
  "Keine Wiederholung": "No repeat",
  "Beschreibung": "Description",
  "Titel": "Title",
  "Neue Aufgabe": "New task",
  "Kurz und klar: was ist zu tun?": "Short and clear: what needs doing?",
  "Details, Schritte zum Nachstellen, Links…": "Details, reproduction steps, links…",
  "Wer hat es gemeldet? (z. B. Member Alex)": "Who reported it? (e.g. Member Alex)",
  "Ticket-/Anliegen-Nummer (optional)": "Ticket / request number (optional)",
  "z. B. bug, backend": "e.g. bug, backend",
  "Meine eigene ToDo (privat)": "My own to-do (private)",
  "An die Owner-Warteliste (Entscheidung nötig)": "To the owner queue (decision needed)",
  "Direkt zuweisen (nur Owner)": "Assign directly (owners only)",
  "Ablauf: Meldung aufnehmen → an Owner-Warteliste → Owner leitet an Person oder Gruppe weiter, die es in ihrer ToDo-Liste sieht.":
    "Flow: record the report → owner queue → the owner assigns it to a person or group, who then see it in their to-do list.",
  "Planung": "Planning",
  "Planung speichern": "Save planning",
  "Checkliste": "Checklist",
  "Neuer Punkt…": "New item…",
  "Noch keine Punkte.": "No items yet.",
  "Blockiert durch": "Blocked by",
  "Nicht blockiert.": "Not blocked.",
  "Anhänge & Links": "Attachments & links",
  "Noch keine Anhänge.": "No attachments yet.",
  "Link hinzufügen": "Add link",
  "Datei hochladen": "Upload file",
  "Beschreibung (optional)": "Description (optional)",
  "Dateien bis 5 MB. Herunterladen darf nur, wer die Aufgabe sehen kann.":
    "Files up to 5 MB. Only people who can see the task can download them.",
  "Verlauf": "History",
  "Noch nichts passiert.": "Nothing has happened yet.",
  "Kommentare": "Comments",
  "Noch keine Kommentare.": "No comments yet.",
  "Kommentar schreiben…": "Write a comment…",
  "Kommentar senden": "Send comment",
  "Weiterleiten (Owner)": "Forward (owner)",
  "Mehrere Ziele": "Multiple targets",
  "Personen": "People",
  "Gruppen": "Groups",
  "Ziele speichern": "Save targets",
  "— Ziel auswählen —": "— Choose a target —",
  "Zuweisen": "Assign",
  "Ziel auswählen": "Choose a target",
  "Wieder öffnen": "Reopen",
  "Zurück in Warteliste": "Back to the queue",
  "Kein Zugriff.": "No access.",
  "Keine Beschreibung.": "No description.",
  "von ": "by ",
  "gemeldet von ": "reported by ",
  "→ Gruppe ": "→ group ",
  "→ Aufgabe": "→ Task",
  "Ticket: ": "Ticket: ",

  // Benachrichtigungen
  "Zustellung": "Delivery",
  "Im Panel anzeigen": "Show in the panel",
  "Per Discord-DM": "By Discord DM",
  "Alle als gelesen": "Mark all as read",
  "Noch keine Hinweise. Sobald dir etwas zugewiesen wird, steht es hier.":
    "No notifications yet. As soon as something is assigned to you, it shows up here.",
  "Ohne DISCORD_BOT_TOKEN gibt es keine Discord-DMs – Panel-Hinweise funktionieren trotzdem.":
    "Without DISCORD_BOT_TOKEN there are no Discord DMs – panel notifications still work.",
  "Discord-Bot ist eingerichtet. DMs kommen nur, wenn dein Konto verknüpft ist.":
    "The Discord bot is set up. DMs only arrive if your account is linked.",

  // Besprechungen
  "+ Besprechung": "+ Meeting",
  "Kommende & vergangene Besprechungen": "Upcoming & past meetings",
  "Noch keine Besprechung geplant.": "No meeting scheduled yet.",
  "So läuft eine Besprechung": "How a meeting works",
  "Termin anlegen": "Create meeting",
  "Teilnahme eintragen": "Record attendance",
  "Protokoll ergänzen": "Add notes",
  "Neue Besprechung": "New meeting",
  "Termin": "Date",
  "Teilnehmer": "Participants",
  "Agenda / Notizen": "Agenda / notes",
  "Anwesenheit": "Attendance",
  "Agenda": "Agenda",
  "Beschluss": "Decision",
  "Protokoll": "Notes",
  "Protokoll speichern": "Save notes",
  "Besprechung löschen": "Delete meeting",
  "Besprechung gelöscht.": "Meeting deleted.",
  "Nur Owner oder Ersteller löschen die Besprechung.": "Only owners or the creator may delete the meeting.",
  "Besprechung „{title}“ wirklich löschen? Anwesenheit und Agenda werden mitgelöscht.":
    "Really delete the meeting “{title}”? Attendance and agenda are deleted with it.",
  "Punkt hinzufügen": "Add item",
  "Neuer Punkt (z. B. offene Fragen)": "New item (e.g. open questions)",
  "Beschluss speichern": "Save decision",
  "Was wurde entschieden?": "What was decided?",
  "offen": "open",
  "anwesend": "present",
  "abgemeldet": "absent",
  "entschuldigt": "excused",
  "Titel und Termin sind Pflicht.": "Title and date are required.",
  "Titel fehlt.": "Title is missing.",
  "Punkt fehlt.": "Item is missing.",

  // Einstellungen
  "Panel": "Panel",
  "Panel-Name": "Panel name",
  "Anmeldung": "Sign-in",
  "Sprache": "Language",
  "Per Discord-DM (Konto nicht verknüpft)": "By Discord DM (account not linked)",
  "Konto": "Account",
  "Verknüpfung lösen": "Unlink",
  "Discord verknüpfen": "Link Discord",
  "Discord OAuth": "Discord OAuth",
  "Lokaler Login": "Local login",
  "Dein Discord-Konto": "Your Discord account",
  "aktiv": "active",
  "deaktiviert": "disabled",
  "nicht konfiguriert": "not configured",
  "verknüpft": "linked",
  "nicht verknüpft": "not linked",

  // Admin
  "Panel-Update": "Panel update",
  "Discord-Bot": "Discord bot",
  "Daten & Backups": "Data & backups",
  "Discord-Rollen → Gruppen": "Discord roles → groups",
  "Backup jetzt anlegen": "Create backup now",
  "Backup angelegt.": "Backup created.",
  "Herunterladen": "Download",
  "Noch kein Backup. Beim nächsten Update wird automatisch eins angelegt.":
    "No backup yet. One is created automatically with the next update.",
  "Jetzt synchronisieren": "Sync now",
  "Verknüpfen": "Link",
  "Rollen-ID und Gruppe wählen.": "Choose a role ID and a group.",
  "Discord-Rollen-ID (nur Zahlen)": "Discord role ID (numbers only)",
  "— Gruppe wählen —": "— Choose a group —",
  "Noch keine Rolle mit einer Gruppe verknüpft.": "No role is linked to a group yet.",
  "Backups": "Backups",
  "verbunden": "connected",
  "Token fehlt": "Token missing",
  "Datenbank": "Database",
  "Uploads": "Uploads",
  "Vor jedem Update wird automatisch gesichert. Die letzten 10 Backups bleiben erhalten; Download nur für Owner.":
    "A backup is taken automatically before every update. The last 10 are kept; download is owner-only.",

  // Häufige Server-Meldungen
  "Nur Owner können Aufgaben zuweisen.": "Only owners can assign tasks.",
  "Nur Owner können Ziele entfernen.": "Only owners can remove targets.",
  "Nur Owner.": "Owners only.",
  "Kein Zugriff auf die Anhänge.": "No access to the attachments.",
  "Mitglied nicht gefunden.": "Member not found.",
  "Gruppe nicht gefunden.": "Group not found.",
  "Aufgabe nicht gefunden.": "Task not found.",
  "Besprechung nicht gefunden.": "Meeting not found.",
  "Anhang nicht gefunden.": "Attachment not found.",
  "Datei nicht gefunden.": "File not found.",
  "Datei fehlt.": "File is missing.",
  "Die Datei ist leer.": "The file is empty.",
  "Dateien bis 5 MB.": "Files up to 5 MB.",
  "Link fehlt.": "Link is missing.",
  "Der Link ist keine gültige Adresse (mit https:// beginnen).":
    "The link is not a valid address (start with https://).",
  "Nur http- und https-Links sind erlaubt.": "Only http and https links are allowed.",
  "Höchstens 10 Ziele pro Aufgabe.": "At most 10 targets per task.",
  "Ziel fehlt.": "Target is missing.",
  "Ziel nicht gefunden.": "Target not found.",
  "Ungültige ID.": "Invalid ID.",
  "Nicht angemeldet.": "Not signed in.",
  "Diese Sprache wird nicht unterstützt.": "This language is not supported.",
  "Zu viele Anfragen. Bitte kurz warten.": "Too many requests. Please wait a moment.",
  "Bitte melde dich zuerst an.": "Please sign in first.",
  "Bitte schließe zuerst die Einrichtung ab.": "Please finish the setup first.",
  "Nur Mitglieder des Servers dürfen sich anmelden.": "Only members of the server may sign in.",
  "Benutzername oder Passwort ist falsch.": "Username or password is incorrect.",

  // Zeitangaben
  "gerade eben": "just now",

  // Leerzustände
  "Lade…": "Loading…",
  "Wird geladen…": "Loading…",
  "Noch keine Mitglieder.": "No members yet.",
  "Keine Einträge.": "No entries.",
  "Sprache der Oberfläche": "Interface language",
  "Sprache wechseln": "Switch language",
  "Deutsch und Englisch sind eingebaut. Weitere Sprachen lassen sich über public/i18n.js ergänzen – ohne Änderungen an den Ansichten.":
    "German and English are built in. More languages can be added in public/i18n.js without touching the views.",
  "Gestern fällig": "Due yesterday",
  "Heute fällig": "Due today",
  "Morgen fällig": "Due tomorrow",

  // Kopfzeile, Kennzahlen, Kategorien
  "TEAMPANEL · ÜBERSICHT": "TEAMPANEL · OVERVIEW",
  "TEAMPANEL · BOARD": "TEAMPANEL · BOARD",
  "TEAMPANEL · AUFGABEN": "TEAMPANEL · TASKS",
  "TEAMPANEL · GRUPPEN": "TEAMPANEL · GROUPS",
  "TEAMPANEL · BESPRECHUNGEN": "TEAMPANEL · MEETINGS",
  "TEAMPANEL · IDEEN": "TEAMPANEL · IDEAS",
  "TEAMPANEL · MITGLIEDER": "TEAMPANEL · MEMBERS",
  "TEAMPANEL · EINSTELLUNGEN": "TEAMPANEL · SETTINGS",
  "TEAMPANEL · ÜBER": "TEAMPANEL · ABOUT",
  "Ansehen": "View",
  "Eigene ToDos": "Personal to-dos",
  "· Leitung": "· Lead",
  "Über TeamPanel": "About TeamPanel",
  "Panel erreichbar": "Panel reachable",
  "Vxlancity (@craftcore14) auf Discord": "Vxlancity (@craftcore14) on Discord",
  "Allgemein": "General",
  "Besprechung": "Meeting",
  "Organisation": "Organisation",
  "Moderation": "Moderation",
  "Kommentar": "comment",
  "Anhang wirklich entfernen?": "Remove this attachment?",
  "Aufgabe wirklich löschen?": "Delete this task?",
  "Discord-Verknüpfung wirklich lösen? Danach gilt wieder der lokale Login.":
    "Unlink Discord? The local login will apply again afterwards.",
  "Im Panel gespeicherte Discord-Daten wirklich löschen? Egg-Variablen bleiben erhalten.":
    "Delete the Discord data stored in the panel? Egg variables are kept.",

  // Board und Gruppen
  "Startseite": "Home",
  "Liste": "List",
  "Eingang": "Inbox",
  "Offen": "Open",
  "Abgeschlossen": "Completed",
  "Keine offenen Meldungen.": "No open reports.",
  "Nichts offen.": "Nothing open.",
  "Nichts in Arbeit.": "Nothing in progress.",
  "Noch nichts abgeschlossen.": "Nothing completed yet.",
  "Nichts hier.": "Nothing here.",
  "eigenes": "personal",
  "abgelehnt": "rejected",
  "Komm.": "comm.",
  "offen / gesamt": "open / total",
  "Nur die zugewiesene Person oder Gruppe kann diese Aufgabe verschieben.":
    "Only the assigned person or group can move this task.",
  "Diese Aufgabe kann nur ein Owner verschieben.": "Only an owner can move this task.",
  "Leitung": "Lead",
  "Profil": "Profile",
  "Offene Aufgaben der Gruppe": "Open tasks for this group",
  "Neue Gruppe anlegen": "Create a new group",
  "z. B. Moderation": "e.g. Moderation",
  "Kurzbeschreibung": "Short description",
  "Name fehlt.": "Name is missing.",
  "Gruppe angelegt.": "Group created.",
  "Anwesenheit wird pro Mitglied gespeichert; Owner können sie für andere setzen.":
    "Attendance is stored per member; owners can set it for others.",
  "Suchen (Titel, Beschreibung, Melder)…": "Search (title, description, reporter)…",
  "Aufgaben durchsuchen": "Search tasks",

  // Mitglieder
  "keine Gruppe": "no group",
  "Regeln im Panel": "Rules in the panel",
  "• Jedes Mitglied kann eigene (private) ToDos anlegen.": "• Every member can create personal (private) to-dos.",
  "• Meldungen landen in der Owner-Warteliste.": "• Reports land in the owner queue.",
  "• Owner weisen Personen oder Gruppen zu.": "• Owners assign people or groups.",
  "• Zugewiesene Aufgaben sieht die Person oder die Gruppe.": "• Assigned tasks are visible to that person or group.",
  "• Alles wird im Verlauf der Aufgabe protokolliert.": "• Everything is recorded in the task history.",
  "Mitglied anlegen": "Create member",
  "Anzeigename": "Display name",
  "Gruppe (optional)": "Group (optional)",
  "Gruppe: ": "Group: ",
  "Keine Gruppe": "No group",
  "Keine Gruppe.": "No group.",
  "Noch nichts erledigt.": "Nothing done yet.",
  "Lokaler Zugang für Teammitglieder. Discord-Konten entstehen beim ersten Discord-Login automatisch.":
    "Local access for team members. Discord accounts are created automatically on first Discord login.",
  "z. B. Alex": "e.g. Alex",
  "z. B. alex": "e.g. alex",
  "mindestens 8 Zeichen": "at least 8 characters",
  "Mitglied": "Member",
  "Rolle": "Role",
  "Rolle: Owner": "Role: Owner",
  "Rolle: Mitglied": "Role: Member",
  "Mitglied bearbeiten": "Edit member",
  "Neues Passwort": "New password",
  "leer lassen zum Behalten": "leave blank to keep",
  "Wiederherstellen": "Restore",
  "Entfernt": "Removed",
  "entfernt": "removed",
  "Entfernte Konten": "Removed accounts",
  "Konto wiederhergestellt.": "Account restored.",
  "Mitglied gespeichert.": "Member saved.",
  "Konto entfernt.": "Account removed.",
  "Konto entfernt": "Account removed",
  "Sitzungen beendet.": "Sessions ended.",
  "Rollen im Panel": "Roles in the panel",
  "Leitung entziehen": "Remove lead",
  "Reihenfolge gespeichert.": "Order saved.",
  "Test-DM an mich": "Test DM to me",
  "Test-DM ist raus – schau in Discord nach.": "Test DM is sent – check Discord.",
  "Dein Konto hat noch kein Discord. Verknüpfe es zuerst unter Einstellungen → Discord.":
    "Your account has no Discord yet. Link it first under Settings → Discord.",
  "Ziehen zum Sortieren": "Drag to sort",
  "Nur Owner dürfen die Reihenfolge ändern.": "Only owners may change the order.",
  "Die Liste der Gruppen passt nicht.": "The list of groups does not match.",
  "Zur Leitung": "Make lead",
  "Noch keine Gruppe angelegt.": "No group created yet.",
  "Gruppen lassen sich erst nach dem Wiederherstellen ändern.":
    "Groups can only be changed after restoring the account.",
  "Owner haben alle Rechte. Mitglieder sehen eigene ToDos und ihnen zugewiesene Aufgaben.":
    "Owners have all rights. Members see their own to-dos and tasks assigned to them.",
  "Discord-Konten entstehen beim ersten Discord-Login automatisch.":
    "Discord accounts are created automatically on first Discord login.",
  "• Owner: alle Rechte, verwaltet Mitglieder, Rollen und Gruppen.":
    "• Owner: all rights, manages members, roles and groups.",
  "• Mitglied: eigene ToDos und zugewiesene Aufgaben.":
    "• Member: own to-dos and assigned tasks.",
  "• Teamleitung: verwaltet die eigene Gruppe.":
    "• Team lead: manages their own group.",
  "• Meldungen landen in der Owner-Warteliste; Owner weisen zu.":
    "• Reports land in the owner inbox; owners assign them.",
  "• Entfernte Konten verlieren den Zugang, der Verlauf bleibt erhalten.":
    "• Removed accounts lose access; the history stays.",
  "Konto wirklich entfernen? Aufgaben, die nur an diesem Konto hängen, gehen zurück in die Warteliste; der Verlauf bleibt erhalten.":
    "Really remove this account? Tasks that depend only on this account return to the inbox; the history stays.",
  "Dein Konto wurde entfernt. Bitte wende dich an einen Owner.":
    "Your account was removed. Please contact an owner.",
  "Dieses Konto wurde entfernt. Bitte wende dich an einen Owner.":
    "This account was removed. Please contact an owner.",
  "Du kannst dein eigenes Konto nicht entfernen.": "You cannot remove your own account.",
  "Mindestens ein aktives Owner-Konto muss bleiben.": "At least one active owner account must remain.",
  "Unbekannte Rolle.": "Unknown role.",
  "Nur Owner oder Teamleitung.": "Owners or team leads only.",
  "Nur Owner dürfen Mitglieder bearbeiten.": "Only owners may edit members.",
  "Nur Owner dürfen Mitglieder entfernen.": "Only owners may remove members.",
  "Nur Owner dürfen Konten wiederherstellen.": "Only owners may restore accounts.",
  "Nur Owner dürfen Teamleitungen bestimmen.": "Only owners may set team leads.",
  "Der Anzeigename braucht 1–40 Zeichen.": "The display name needs 1–40 characters.",
  "Das Passwort braucht 8–200 Zeichen.": "The password needs 8–200 characters.",

  // Einstellungen
  "Der Name erscheint im Login, in der Seitenleiste und auf der Übersicht. Er lässt sich jederzeit ändern.":
    "The name appears in the login, sidebar and overview. You can change it at any time.",
  "Hinweise landen oben unter der Glocke. Discord-DMs gibt es nur mit verknüpftem Konto und laufendem Bot.":
    "Notifications appear under the bell at the top. Discord DMs require a linked account and a running bot.",
  "Noch nicht eingerichtet.": "Not set up yet.",
  "Bis dahin gilt der lokale Login. Sobald Discord konfiguriert ist, wird Discord der primäre Login.":
    "The local login applies until then. Once Discord is configured, it becomes the primary sign-in.",
  "1. Im Discord Developer Portal eine Application anlegen und unter OAuth2 die Redirect-URL eintragen:":
    "1. Create an application in the Discord Developer Portal and add the redirect URL under OAuth2:",
  "2. Diese Variablen im Egg bzw. in der .env setzen:": "2. Set these variables in the egg or in .env:",
  "Nur Mitglieder des Servers DISCORD_GUILD_ID dürfen sich anmelden. DISCORD_OWNER_ID vergibt Owner-Rechte; AUTH_ALLOW_PASSWORD hält den lokalen Login als Notfall-Zugang offen.":
    "Only members of DISCORD_GUILD_ID may sign in. DISCORD_OWNER_ID grants owner rights; AUTH_ALLOW_PASSWORD keeps the local login as an emergency fallback.",

  // Administration / Discord
  "Alles, was nur Owner sehen: Anmeldung einrichten, das Panel aktualisieren und die Discord-Werkzeuge verwalten.":
    "Everything only owners see: set up sign-in, update the panel and manage the Discord tools.",
  "Lokal nur": "Local only",
  "Discord-Anmeldung (OAuth)": "Discord sign-in (OAuth)",
  "inaktiv": "inactive",
  "Einrichten direkt hier: Werte aus dem Discord Developer Portal eintragen und speichern – kein Neustart nötig.":
    "Set it up right here: enter the values from the Discord Developer Portal and save – no restart needed.",
  "Egg-Variablen (DISCORD_*) haben immer Vorrang.": "Egg variables (DISCORD_*) always take precedence.",
  "1. Diese URL im Developer Portal unter OAuth2 → Redirects eintragen:":
    "1. Add this URL under OAuth2 → Redirects in the Developer Portal:",
  "Diesen Wert übernehmen": "Use this value",
  "2. Werte eintragen und speichern:": "2. Enter the values and save:",
  "allgemein → OAuth2 → Client-ID": "General → OAuth2 → Client ID",
  "Client-Secret": "Client secret",
  "wird verschlüsselt gespeichert und nie angezeigt": "stored encrypted and never shown",
  "Redirect-URL": "Redirect URL",
  "muss im Developer Portal unter OAuth2 → Redirects exakt so stehen":
    "must be listed exactly like this under OAuth2 → Redirects in the Developer Portal",
  "Server-ID": "Server ID",
  "nur Mitglieder dieses Discord-Servers kommen hinein": "only members of this Discord server get in",
  "Owner-Discord-ID (optional)": "Owner Discord ID (optional)",
  "bekommt automatisch Owner-Rechte": "automatically receives owner rights",
  "Secret sicher speichern:": "Store the secret safely:",
  "Setze im Egg": "Set in the egg",
  "(lange Zufallszeichenkette). Dann kann das Client-Secret verschlüsselt im Panel gespeichert werden. Ohne diesen Schlüssel funktioniert nur die Egg-Variable DISCORD_CLIENT_SECRET.":
    "(a long random string). The client secret can then be stored encrypted in the panel. Without this key only the egg variable DISCORD_CLIENT_SECRET works.",
  "Noch kein Client-Secret hinterlegt.": "No client secret stored yet.",
  "Client-ID": "Client ID",
  "Beta-Kanal": "Beta channel",
  "Vor dem Update wird die Datenbank gesichert. Danach bauen Code und Assets neu, das Panel startet automatisch neu.":
    "The database is backed up before the update. Code and assets are rebuilt, then the panel restarts automatically.",
  "Nach Updates suchen": "Check for updates",
  "Was beim Update passiert": "What happens during an update",
  "Stand holen": "Fetch code",
  "git fetch und git pull – nur der Code, die Datenbank bleibt.": "git fetch and git pull – code only, the database stays.",
  "Datenbank sichern": "Back up database",
  "Konsistenter Snapshot nach data/backups/ (die letzten 10 bleiben).":
    "Consistent snapshot into data/backups/ (the last 10 are kept).",
  "Abhängigkeiten": "Dependencies",
  "Nur bei geänderter package.json: bun install.": "Only when package.json changed: bun install.",
  "Assets neu bauen": "Rebuild assets",
  "Alle Skripte werden gebündelt und geprüft. Baut etwas nicht, wird zurückgerollt.":
    "All scripts are bundled and checked. If the build fails, the update is rolled back.",
  "Neustart": "Restart",
  "Der Prozess startet neu und die Wartungsseite leitet zurück ins Panel.":
    "The process restarts and the maintenance page redirects back to the panel.",
  "Kanal": "Channel",
  "Beta nimmt zusätzlich Vorabversionen (z. B. v0.7.0-beta.1) – zum Testen, nicht für den Alltag.":
    "Beta also includes pre-releases (e.g. v0.7.0-beta.1) – for testing, not for daily use.",
  "Versionen": "Versions",
  "Jede Version lässt sich installieren – auch eine ältere (Downgrade). Danach baut sich das Panel neu.":
    "Any version can be installed – including an older one (downgrade). The panel rebuilds afterwards.",
  "neuer": "newer",
  "Installieren": "Install",
  "Für DMs und Rollen-Sync fehlt DISCORD_BOT_TOKEN. Bot im Discord Developer Portal anlegen, auf den Server einladen und den Token als Umgebungsvariable setzen – ohne Token läuft das Panel normal weiter.":
    "DMs and role sync need DISCORD_BOT_TOKEN. Create a bot in the Discord Developer Portal, invite it to the server and set the token as an environment variable – the panel works normally without it.",
  "· Benachrichtigungen: Panel und Discord pro Person in den Einstellungen schaltbar":
    "· Notifications: panel and Discord can be toggled per person in settings",
  "· Rollen-Sync: Discord-Rollen werden beim Login auf gemappte Gruppen angewendet":
    "· Role sync: Discord roles are applied to mapped groups on sign-in",
  "Nur gemappte Rollen werden angewendet – andere Gruppen bleiben unangetastet. Rollen-IDs stehen in Discord unter Servereinstellungen → Rollen.":
    "Only mapped roles are applied – other groups are left untouched. Role IDs are listed in Discord under Server Settings → Roles.",
  "Ohne DISCORD_BOT_TOKEN wird nur die Zuordnung gespeichert – der Sync braucht den Bot.":
    "Without DISCORD_BOT_TOKEN only the mapping is saved – syncing needs the bot.",

  // Aufgaben-Modal
  "hat die Aufgabe erstellt": "created the task",
  "in die Warteliste gelegt": "moved to the queue",
  "weitergeleitet": "forwarded",
  "zurück in die Warteliste": "back to the queue",
  "Status geändert": "changed the status",
  "kommentiert": "commented",
  "bearbeitet": "edited",
  "hat die Planung geändert": "changed the planning",
  "hat die Checkliste geändert": "changed the checklist",
  "blockiert durch": "blocked by",
  "Blockierung entfernt": "blocking removed",
  "hat einen Anhang hinzugefügt": "added an attachment",
  "hat einen Anhang entfernt": "removed an attachment",
  "hat ein Ziel entfernt": "removed a target",
  "ist die nächste Ausgabe von": "is the next instance of",
  "wiederholt als": "repeats as",
  "Zuweisen schickt die Aufgabe aus der Warteliste in die ToDo-Liste. Die Person bzw. Gruppe wird im Panel benachrichtigt, mit Bot auch per Discord.":
    "Assigning moves the task from the queue into the to-do list. The person or group is notified in the panel, and via Discord when the bot is running.",
  "Eine Aufgabe kann gleichzeitig an mehrere Personen und Gruppen gehen. Jedes Ziel sieht sie unter „Meine Aufgaben“.":
    "A task can go to several people and groups at once. Each target sees it under “My tasks”.",
  "Beim Abhaken einer wiederkehrenden Aufgabe legt das Panel automatisch die nächste Ausgabe an.":
    "When you complete a repeating task, the panel automatically creates the next instance.",
  "Eine blockierte Aufgabe kann erst erledigt werden, wenn alle blockierenden Aufgaben abgeschlossen oder abgelehnt sind.":
    "A blocked task can only be completed once all blocking tasks are done or rejected.",
  "Fälligkeitsdatum": "Due date",
  "Neuer Checklisten-Punkt": "New checklist item",
  "Datei auswählen": "Choose file",
  "Anhang entfernen": "Remove attachment",

  // Besprechungen
  "Aufgabe daraus machen": "Turn into a task",
  "Punkt löschen": "Delete item",
  "Uhrzeit": "Time",
  "Protokoll, Beschlüsse, offene Punkte…": "Notes, decisions, open items…",
  "z. B. Weekly Team-Meeting": "e.g. Weekly team meeting",
  "Aufgabe #": "Task #",
  "Sitzungen beenden": "End sessions",

  // Login und Einrichtung
  "{active} davon waren heute aktiv. Die eigene Instanz meldet einmal täglich nur eine Zufallskennung und die Version – ohne IP und ohne Daten.":
    "{active} of them were active today. This instance reports only a random ID and the version once a day – no IP, no data.",
  "Aufgabe aus der Warteliste braucht ein Ziel – bitte im Dialog zuweisen.":
    "A task from the queue needs a target – assign one in the dialog.",
  "Aus der Egg-Umgebung gesetzt – hat Vorrang vor dem Panel.":
    "Set in the egg environment – takes precedence over the panel.",
  "Beta-Kanal aktiv – Vorabversionen werden angeboten.": "Beta channel active – pre-releases are offered.",
  "Stable-Kanal aktiv – nur finale Versionen.": "Stable channel active – final releases only.",
  "Redirect-URL kopiert.": "Redirect URL copied.",
  "Bitte ein Ziel auswählen.": "Choose a target.",
  "Bitte eine Datei auswählen.": "Choose a file.",
  "Blockierende Aufgabe wählen": "Choose a blocking task",
  "Bot verbunden. Der Sync läuft beim Discord-Login und über den Knopf unten.":
    "Bot connected. Sync runs on Discord login and via the button below.",
  "Bot verbunden.": "Bot connected.",
  "Automatischer Abgleich: alle 10 Minuten, sobald Bot und Zuordnung stehen.":
    "Automatic sync: every 10 minutes, once the bot and a mapping exist.",
  "Letzter automatischer Abgleich: {when} – {n} Konten geprüft, {c} geändert.":
    "Last automatic sync: {when} – {n} accounts checked, {c} changed.",
  "Der Abgleich läuft automatisch alle 10 Minuten und zusätzlich beim Discord-Login. ROLE_SYNC_MINUTES ändert das Intervall, 0 schaltet ihn ab.":
    "The sync runs automatically every 10 minutes and also on Discord login. ROLE_SYNC_MINUTES changes the interval, 0 turns it off.",
  "Sync fertig – 1 Mitglied angepasst.": "Sync done – 1 member updated.",
  "Sync fertig – nichts zu ändern.": "Sync done – nothing to change.",
  "Das Fälligkeitsdatum ist überschritten. Jetzt priorisieren.":
    "The due date has passed. Prioritise it now.",
  "Das Panel ist aktuell.": "The panel is up to date.",
  "Dein Konto ist mit Discord verbunden. Du kannst dich ab jetzt über Discord anmelden.":
    "Your account is linked to Discord. You can now sign in with Discord.",
  "Der lokale Login bleibt aktiv, bis ein Owner mit Discord verknüpft ist.":
    "The local login stays active until an owner is linked to Discord.",
  "Der lokale Login ist dauerhaft als Notfall-Zugang aktiv (AUTH_ALLOW_PASSWORD=1).":
    "The local login is permanently active as an emergency fallback (AUTH_ALLOW_PASSWORD=1).",
  "Die Aufgabe ist bereits abgeschlossen. Diese Blockierungen greifen erst, wenn sie wieder geöffnet wird.":
    "The task is already completed. These blockers take effect once it is reopened.",
  "Diese Aufgabe ist einer anderen Person oder Gruppe zugewiesen. Nur das Ziel kann sie bearbeiten.":
    "This task is assigned to another person or group. Only the target can edit it.",
  "Diese Aufgabe kann erst erledigt werden, wenn die Aufgaben unter „Blockiert durch“ abgeschlossen sind.":
    "This task can only be completed once the tasks under “Blocked by” are done.",
  "Diese Aufgabe wurde abgeschlossen. Nur Owner können sie wieder öffnen.":
    "This task was completed. Only owners can reopen it.",
  "Diese Blockierung liegt außerhalb deiner Sicht. Als Bearbeiter kannst du sie hier entfernen.":
    "This blocker is outside your view. As the assignee you can remove it here.",
  "Diesen Bereich gibt es für dein Konto nicht.": "This area does not exist for your account.",
  "Discord ist per DISCORD_DISABLED=1 ausgeschaltet.": "Discord is disabled via DISCORD_DISABLED=1.",
  "Discord-Anmeldung ist aktiv.": "Discord sign-in is active.",
  "Discord-Verknüpfung gelöst.": "Discord link removed.",
  "Durch eine Aufgabe außerhalb deiner Sicht blockiert.":
    "Blocked by a task outside your view.",
  "Gespeicherte Discord-Daten gelöscht.": "Stored Discord data deleted.",
  "Gespeicherte Discord-Daten löschen": "Delete stored Discord data",
  "Kopieren nicht möglich – bitte markieren und kopieren.":
    "Copy not possible – please select and copy manually.",
  "Liste nur zur Anzeige – installieren geht nur im Git-Checkout.":
    "List is read-only – installing is only possible in a Git checkout.",
  "Mindestens ein Ziel wählen.": "Choose at least one target.",
  "Noch keine Versionen – „Nach Updates suchen“ startet eine Prüfung.":
    "No versions yet – “Check for updates” starts a check.",
  "Nur Owner können Aufgaben aus der Warteliste zuweisen.":
    "Only owners can assign tasks from the queue.",
  "Nur Owner können Aufgaben in die Warteliste legen.":
    "Only owners can move tasks to the queue.",
  "Ohne diesen Schlüssel funktioniert nur die Egg-Variable DISCORD_CLIENT_SECRET.":
    "Without this key only the egg variable DISCORD_CLIENT_SECRET works.",
  "Sync fertig – nichts zu ändern.": "Sync complete – nothing to change.",
  "Mitglied angelegt.": "Member created.",
  "Panel-Name gespeichert.": "Panel name saved.",
  "1 Aufgabe": "1 task",
  "Der Schlüssel ließ sich neben der Datenbank nicht ablegen – bitte Schreibrechte prüfen oder TEAMPANEL_SECRET setzen.":
    "The key could not be written next to the database – check write permissions or set TEAMPANEL_SECRET.",
  "Der Server konnte den Schlüssel nicht neben der Datenbank ablegen ({dir}). Bitte dort Schreibrechte prüfen oder TEAMPANEL_SECRET im Egg setzen.":
    "The server could not write the key next to the database ({dir}). Check write permissions there or set TEAMPANEL_SECRET in the egg.",
  "Aus der Egg-Umgebung gesetzt – hat Vorrang vor dem Panel. Eintrag gesperrt; nach Entfernen der Egg-Variable frei.":
    "Set in the egg environment – takes priority over the panel. The field is locked; it opens once the egg variable is removed.",
  "Hinweis: Die Egg-Variable DISCORD_BOT_TOKEN hat Vorrang. Der Token hier wird gespeichert, greift aber erst, wenn die Egg-Variable entfernt ist.":
    "Note: the egg variable DISCORD_BOT_TOKEN takes priority. The token here is saved but only takes effect once the egg variable is removed.",
  "Bot-Token": "Bot token",
  "Bot-Token speichern": "Save bot token",
  "Token speichern": "Save token",
  "Bot-Token einfügen": "Paste bot token",
  "Neuen Token eintragen (leer lassen = unverändert)": "Enter a new token (leave empty to keep)",
  "Bitte den Bot-Token eintragen.": "Enter the bot token.",
  "Bot-Token gespeichert – der Bot ist verbunden.": "Bot token saved – the bot is connected.",
  "Bot-Token gespeichert. Es fehlt noch die Server-ID.":
    "Bot token saved. The server ID is still missing.",
  "Gespeicherter Bot-Token gelöscht.": "Saved bot token deleted.",
  "Im Panel gespeicherten Bot-Token löschen? Die Egg-Variable bleibt.":
    "Delete the saved bot token? The egg variable stays.",
  "Domain verbinden": "Connect a domain",
  "Cloudflare-Eintrag zeigen": "Show Cloudflare record",
  "CNAME kopieren": "Copy CNAME",
  "Name kopieren": "Copy name",
  "Name im Eintrag:": "Name in the record:",
  "Ziel:": "Target:",
  "Adresse": "Address",
  "für die Zone": "for zone",
  "Bitte zuerst die öffentliche Adresse eintragen.": "Enter the public address first.",
  // Labels und öffentliche Adresse
  "Öffentliche Adresse": "Public address",
  "Öffentliche Adresse gespeichert.": "Public address saved.",
  "Öffentliche Adresse entfernt – es gilt der Aufruf im Browser.":
    "Public address removed – the browser address is used again.",
  "Die Adresse, unter der das Panel erreichbar ist. Sie steht in Einladungs- und Passwort-Links. Bleibt das Feld leer, nimmt das Panel die Adresse, mit der der Browser das Panel aufruft.":
    "The address where the panel is reachable. It is used in invite and password links. If the field is empty, the panel uses the address the browser opened it with.",
  "Das Panel macht aus jeder Eingabe eine https-Adresse: „beispiel.domain.de“ und „http://…“ werden zu https://. Nur der Rechnername, ohne Pfad. Aktuell im Browser: ":
    "The panel turns every entry into an https address: \"beispiel.domain.de\" and \"http://…\" become https://. Only the host name, no path. Currently in the browser: ",
  "Öffentliche Adresse gespeichert.": "Public address saved.",
  "Labels": "Labels",
  "Neue Labels": "New labels",
  "Label anlegen": "Create label",
  "Neues Label": "New label",
  "Label angelegt.": "Label created.",
  "Label gelöscht.": "Label deleted.",
  "Label umbenannt – auch an den Aufgaben.": "Label renamed – on tasks too.",
  "Label-Name fehlt.": "Label name is missing.",
  "Farbe": "Color",
  "Umbenennen": "Rename",
  "Labels gelten fürs ganze Team. An einer Aufgabe lassen sich bis zu 6 wählen; die Farbe erscheint überall im Panel.":
    "Labels apply to the whole team. Each task can have up to 6; the color shows everywhere in the panel.",
  "Nur Owner ändern Labels.": "Only owners change labels.",
  "Noch keine Labels.": "No labels yet.",
  "neues Label, mit Komma getrennt": "new label, comma-separated",
  "Benachrichtigungen gespeichert.": "Notification settings saved.",
  "Zuordnung gespeichert.": "Mapping saved.",
  "Verknüpfe dein Discord-Konto, damit die Anmeldung über Discord zu diesem Owner-Konto führt.":
    "Link your Discord account so Discord sign-in leads to this owner account.",
  "dein Team": "your team",
  "noch nicht geprüft": "not checked yet",
  "verschlüsselt im Panel": "encrypted in the panel",
  "Gemeldet von: ": "Reported by: ",
  "Fällig ": "Due ",
  "Fällig am ": "Due on ",
  "Noch nicht eingerichtet. ": "Not set up yet. ",
  "Einrichten direkt hier: Werte aus dem Discord Developer Portal eintragen und speichern – kein Neustart nötig. ":
    "Set it up right here: enter the values from the Discord Developer Portal and save – no restart needed. ",
  "Setze im Egg ": "Set in the egg ",
  "zuletzt geprüft ": "last checked ",
  "Backups nicht lesbar: ": "Could not read backups: ",
  "Rollen nicht lesbar: ": "Could not read roles: ",
  "Discord-Konfiguration nicht lesbar: ": "Could not read the Discord configuration: ",
  "Bitte die Einstellungen über das Panel speichern.": "Please save the settings through the panel.",
  "Der lokale Login ist deaktiviert, weil ein anderer Owner mit Discord verknüpft ist. Setze AUTH_ALLOW_PASSWORD=1, um die Verknüpfung zu lösen.":
    "Local login is disabled because another owner is linked to Discord. Set AUTH_ALLOW_PASSWORD=1 to remove the link.",
  "Der lokale Login ist deaktiviert. Bitte über Discord anmelden.":
    "Local login is disabled. Please sign in with Discord.",
  "Fälligkeit entfernt": "Due date removed",
  "Für das Speichern des Secrets fehlt TEAMPANEL_SECRET (beliebige lange Zufallszeichenkette) im Egg bzw. in der .env. Alternativ DISCORD_CLIENT_SECRET setzen.":
    "Saving the secret needs TEAMPANEL_SECRET (any long random string) in the egg or .env. Alternatively set DISCORD_CLIENT_SECRET.",
  "Für diesen Link läuft gerade kein Update.": "No update is running for this link.",
  "täglich": "daily",
  "wöchentlich": "weekly",
  "monatlich": "monthly",
  "— Aufgabe wählen —": "— Choose a task —",
  "Ziele gespeichert.": "Targets saved.",
  "Ziel gespeichert.": "Target saved.",

  "Discord-Login ist nicht konfiguriert.": "Discord login is not configured.",
  "Discord-Anmeldung abgebrochen.": "Discord sign-in cancelled.",
  "Die Discord-Anmeldung ist abgelaufen. Bitte erneut versuchen.":
    "The Discord sign-in expired. Please try again.",
  "Dein Discord-Konto ist nicht auf dem freigegebenen Server.":
    "Your Discord account is not on the approved server.",
  "Die Verknüpfung gehört zu einer anderen Sitzung. Bitte erneut anmelden.":
    "The link belongs to another session. Please sign in again.",
  "Dieses Discord-Konto ist bereits mit einem anderen Mitglied verknüpft.":
    "This Discord account is already linked to another member.",
  "Discord hat die Anmeldung nicht bestätigt. Bitte erneut versuchen.":
    "Discord did not confirm the sign-in. Please try again.",
  "Das Discord-Profil konnte nicht geladen werden.": "The Discord profile could not be loaded.",
  "Die Discord-Serverliste konnte nicht geladen werden.": "The Discord server list could not be loaded.",
  "Das Discord-Konto konnte nicht angelegt werden.": "The Discord account could not be created.",
  "Die Discord-Anmeldung ist fehlgeschlagen.": "Discord sign-in failed.",
  "Discord erfolgreich verknüpft.": "Discord linked successfully.",

  // Server-Meldungen
  "Benutzername oder Passwort falsch.": "Wrong username or password.",
  "Benutzername ist bereits vergeben.": "That username is already taken.",
  "Benutzername ist vergeben.": "That username is taken.",
  "Das Panel ist bereits eingerichtet.": "The panel is already set up.",
  "Der Anzeigename darf höchstens 40 Zeichen haben.": "The display name may be at most 40 characters.",
  "Der Panel-Name darf höchstens 60 Zeichen haben.": "The panel name may be at most 60 characters.",
  "Die Client-ID ist eine 17–20-stellige Zahl aus dem Developer Portal.":
    "The client ID is a 17–20 digit number from the Developer Portal.",
  "Die Owner-ID ist eine 17–20-stellige Discord-User-ID.":
    "The owner ID is a 17–20 digit Discord user ID.",
  "Die Redirect-URL ist keine gültige URL.": "The redirect URL is not a valid URL.",
  "Die Redirect-URL muss mit http:// oder https:// beginnen.":
    "The redirect URL must start with http:// or https://.",
  "Die Server-ID ist eine 17–20-stellige Zahl (Discord → Servereinstellungen → Widget).":
    "The server ID is a 17–20 digit number (Discord → Server Settings → Widget).",
  "Dieses Konto hat keinen lokalen Login. Die Verknüpfung kann nicht gelöst werden.":
    "This account has no local login. The link cannot be removed.",
  "Discord ist nicht konfiguriert.": "Discord is not configured.",
  "Gruppe existiert bereits.": "That group already exists.",
  "Keine Änderung übergeben.": "No change submitted.",
  "Mitglied konnte nicht angelegt werden.": "The member could not be created.",
  "Nur Owner dürfen Einstellungen ändern.": "Only owners may change settings.",
  "Nur Owner dürfen Mitglieder anlegen.": "Only owners may create members.",
  "Nur Owner dürfen Sitzungen beenden.": "Only owners may end sessions.",
  "Nur Owner dürfen das Panel aktualisieren.": "Only owners may update the panel.",
  "Nur Owner dürfen den Update-Kanal ändern.": "Only owners may change the update channel.",
  "Nur Owner dürfen die Discord-Anmeldung einrichten.":
    "Only owners may set up Discord sign-in.",
  "Nur Owner dürfen die Discord-Anmeldung ändern.": "Only owners may change Discord sign-in.",
  "Nur Owner dürfen eine Version installieren.": "Only owners may install a version.",
  "Nur Owner dürfen nach Updates suchen.": "Only owners may check for updates.",
  "Ungültiger Benutzername (3–32 Zeichen: a–z, 0–9, _ . -).":
    "Invalid username (3–32 characters: a–z, 0–9, _ . -).",
  "Ungültiges Fälligkeitsdatum.": "Invalid due date.",
  "Abhängigkeit nicht gefunden.": "Dependency not found.",
  "Bitte an die Owner wenden.": "Please contact the owners.",
  "Checklisten-Punkt ist leer.": "The checklist item is empty.",
  "Checklisten-Punkt nicht gefunden.": "Checklist item not found.",
  "Das würde einen Abhängigkeitskreis erzeugen.": "That would create a dependency cycle.",
  "Diese Aufgabe ist bereits abgeschlossen und blockiert nichts mehr.":
    "This task is already completed and blocks nothing.",
  "Diese Aufgabe wartet auf die Entscheidung der Owner.":
    "This task is waiting for the owners' decision.",
  "Du kannst die Blockierung im Aufgabendialog entfernen.":
    "You can remove the blocker in the task dialog.",
  "Ein Checklisten-Punkt darf höchstens 200 Zeichen haben.":
    "A checklist item may be at most 200 characters.",
  "Ein Label darf höchstens 24 Zeichen haben.": "A label may be at most 24 characters.",
  "Eine Aufgabe kann sich nicht selbst blockieren.": "A task cannot block itself.",
  "Höchstens 10 blockierende Aufgaben.": "At most 10 blocking tasks.",
  "Höchstens 50 Checklisten-Punkte pro Aufgabe.": "At most 50 checklist items per task.",
  "Höchstens 6 Labels pro Aufgabe.": "At most 6 labels per task.",
  "Kein Zugriff auf die Abhängigkeiten.": "No access to the dependencies.",
  "Kein Zugriff auf die Checkliste.": "No access to the checklist.",
  "Kein Zugriff auf die blockierende Aufgabe.": "No access to the blocking task.",
  "Kommentar ist leer.": "The comment is empty.",
  "Labels erlauben Buchstaben, Zahlen, Leerzeichen, _ und -.":
    "Labels allow letters, numbers, spaces, _ and -.",
  "Nur Owner koennen Aufgaben in die Warteliste legen oder zuweisen.":
    "Only owners can move tasks to the queue or assign them.",
  "Nur der Ersteller einer persönlichen Aufgabe kann sie privat stellen.":
    "Only the creator of a personal task can make it private.",
  "Nur die zugewiesene Person oder Gruppe kann diese Aufgabe bearbeiten.":
    "Only the assigned person or group can edit this task.",
  "Zum Zuweisen fehlt ein Ziel. Bitte eine Person oder Gruppe wählen.":
    "Assignment needs a target. Choose a person or group.",
  "Ein Punkt darf höchstens 200 Zeichen haben.": "An item may be at most 200 characters.",
  "Höchstens 40 Punkte pro Besprechung.": "At most 40 items per meeting.",
  "Nur Owner oder Ersteller ändern die Agenda.": "Only owners or the creator may change the agenda.",
  "Punkt nicht gefunden.": "Item not found.",
  "Datei liegt nicht mehr auf dem Server.": "The file is no longer on the server.",
  "Der Anmeldeversuch ist abgelaufen. Bitte noch einmal über Discord anmelden.":
    "The sign-in attempt expired. Please sign in with Discord again.",
  "Dieses Discord-Konto gehört bereits zu einem anderen Mitglied.":
    "This Discord account already belongs to another member.",
  "Discord akzeptiert Client-ID und Secret nicht. Bitte beide Werte prüfen.":
    "Discord rejected the client ID and secret. Check both values.",
  "Discord lehnt die Redirect-URL ab. Sie muss im Developer Portal unter OAuth2 → Redirects exakt eingetragen sein.":
    "Discord rejected the redirect URL. It must be listed exactly under OAuth2 → Redirects in the Developer Portal.",
  "Discord-Konto konnte nicht angelegt werden.": "The Discord account could not be created.",
  "Discord-Profil ist unvollständig.": "The Discord profile is incomplete.",
  "Discord-Profil konnte nicht geladen werden.": "The Discord profile could not be loaded.",
  "Discord-Serverliste konnte nicht geladen werden.": "The Discord server list could not be loaded.",
  "Melde dich mit Discord an. Der Zugang ist auf Mitglieder des freigegebenen Servers begrenzt.":
    "Sign in with Discord. Access is limited to members of the approved server.",
  "Melde dich an, um Aufgaben, Gruppen und Besprechungen zu verwalten.":
    "Sign in to manage tasks, groups and meetings.",
  "Beim ersten Discord-Login entsteht ein Panel-Konto. Owner-Rechte werden über DISCORD_OWNER_ID vergeben.":
    "The first Discord login creates a panel account. Owner rights are granted via DISCORD_OWNER_ID.",
  "Nur für Teammitglieder. Die Ersteinrichtung legt den Owner fest.":
    "For team members only. The initial setup creates the owner.",
  "Panel einrichten": "Set up the panel",
  "Lege den Panel-Namen und den ersten Owner fest. Dieses Konto hat alle Rechte.":
    "Choose the panel name and the first owner. This account has all rights.",
  "Dein Anzeigename": "Your display name",
  "Passwort wiederholen": "Repeat password",
  "Die Passwörter stimmen nicht überein.": "The passwords do not match.",
  "Panel eingerichtet.": "Panel set up.",
  "Panel eingerichtet. Die Discord-Anmeldung richtest du unter Admin ein.":
    "Panel set up. Set up Discord sign-in under Admin.",
  "Discord-Login ist aktiv. Nach der Einrichtung kannst du dein Konto unter Admin → Discord verknüpfen.":
    "Discord login is active. After setup you can link your account under Admin → Discord.",
  "Den Panel-Namen änderst du später in den Einstellungen; die Discord-Anmeldung richtest du unter Admin ein.":
    "You can change the panel name later in settings; Discord sign-in is set up under Admin.",
  "Server nutzen TeamPanel": "servers use TeamPanel",
  "auf GitHub ↗": "on GitHub ↗",
  "https://dein-panel.example.com/api/auth/discord/callback":
    "https://your-panel.example.com/api/auth/discord/callback",
  "Server nicht erreichbar": "Server not reachable",
  "Das Panel antwortet gerade nicht – meist, weil der Server neu startet. Deine Anmeldung bleibt dabei erhalten.":
    "The panel is not responding right now – usually because the server is restarting. Your login is kept.",
  "Erneut versuchen": "Try again",
  "Der Bot ist verbunden. Zuweisungen und Kommentare können als DM ankommen; Discord-Rollen lassen sich unten mit Panel-Gruppen verknüpfen.":
    "The bot is connected. Assignments and comments can arrive as DMs; Discord roles can be linked to panel groups below.",
  "Version {tag}": "version {tag}",
  "den neuesten Branch-Stand": "the latest branch state",
  "Panel jetzt auf {label} aktualisieren?": "Update the panel to {label} now?",
  "· Datenbank wird vorher gesichert": "· The database is backed up first",
  "· Code und Assets werden neu gebaut": "· Code and assets are rebuilt",
  "· Das Panel startet danach neu (meist 30–60 Sekunden)":
    "· The panel restarts afterwards (usually 30–60 seconds)",
  "Git-Tag": "Git tag",

  // Über-Seite
  "WOFÜR DAS GANZE": "WHAT IT'S FOR",
  "Ein Panel für dein Team. Selbst gehostet. Ohne Abo.": "A panel for your team. Self-hosted. No subscription.",
  "TeamPanel organisiert alles, was ein kleines Team im Alltag braucht: Aufgaben, Gruppen und Besprechungen – an einem Ort, mit einer Anmeldung. Es läuft auf deinem eigenen Server und deine Daten bleiben dort.":
    "TeamPanel organises everything a small team needs day to day: tasks, groups and meetings – in one place, with one login. It runs on your own server and your data stays there.",
  "Eigener Server": "Your own server",
  "Daten bleiben bei dir": "Your data stays with you",
  "Über GitHub pflegbar": "Maintained on GitHub",
  "HILFT DEM PROJEKT": "HELP THE PROJECT",
  "Star geben": "Give a star",
  "Ein Stern auf GitHub hilft, dass andere das Panel finden und es weiterentwickelt wird. Klicken, Sternchen setzen – fertig.":
    "A star on GitHub helps others find the panel and keeps it moving. Click, star, done.",
  "★ Auf GitHub Stern geben": "★ Star it on GitHub",
  "Panel-Idee als Issue": "Panel idea as an issue",
  "Was am Panel fehlt oder nervt, kommt als Issue ins Repository – dort wird es beantwortet und umgesetzt.":
    "What the panel lacks or what annoys you goes into the repository as an issue – it gets answered and built there.",
  "Anleitung: Issue auf GitHub erstellen": "Guide: create an issue on GitHub",
  "Eine Idee fürs Panel ist ein GitHub-Issue. So legst du es an:":
    "A panel idea is a GitHub issue. Here is how to create one:",
  "Melde dich bei GitHub an und öffne das Issue-Formular (Knopf unten).":
    "Sign in to GitHub and open the issue form (button below).",
  "Titel in einem Satz, z. B. „Board-Filter soll nach Reload bleiben“.":
    "Title in one sentence, e.g. “Board filter should survive a reload”.",
  "Beschreibung: Was fehlt, wo im Panel, und was nachher passieren soll – gern mit Beispiel.":
    "Description: what is missing, where in the panel, and what should happen afterwards – an example helps.",
  "Rechts unter Labels idea und question wählen, damit das Team die Idee findet.":
    "Pick the labels idea and question on the right so the team can find it.",
  "Submit new issue klicken. GitHub vergibt eine Nummer, etwa #12 – den Link ins Team teilen.":
    "Click Submit new issue. GitHub assigns a number such as #12 – share the link with the team.",
  "Im Issue geht es weiter: Antworten des Teams, die Entscheidung und der Link zum fertigen Stand.":
    "The issue is where it continues: team replies, the decision and the link to the finished version.",
  "Wenn dir das Panel hilft: auf der GitHub-Seite einen ★ Stern geben – das hilft bei der Verbreitung.":
    "If the panel helps you: give it a ★ star on GitHub – that helps others find it.",
  "Issue direkt auf GitHub erstellen": "Create the issue on GitHub",
  "Alle Issues ansehen": "View all issues",
  "★ Stern geben": "★ Give a star",
  "Repository:": "Repository:",
  "Eine gute Panel-Idee": "A good panel idea",
  "In einem Issue liegt am Ende ein Umsetzungsplan – lieber eine klare Idee als eine große Sammlung.":
    "Every issue ends with an implementation plan – one clear idea beats a big collection.",
  "Was fehlt dir?": "What's missing?",
  "Zum Beispiel: Aufgaben sollen einem Team zugewiesen werden können.":
    "For example: tasks should be assignable to a team.",
  "Warum ist es wichtig?": "Why does it matter?",
  "Was ist heute nervig oder geht nicht? Ein Beispiel aus dem Alltag hilft mehr als eine Beschreibung.":
    "What is annoying or broken today? An everyday example helps more than a description.",
  "Wo ist es?": "Where is it?",
  "Welcher Tab oder Knopf – etwa Admin → Update, Aufgaben oder Mitglieder.":
    "Which tab or button – for example Admin → Update, Tasks or Members.",
  "Was soll nachher passieren?": "What should happen afterwards?",
  "In einem Satz: was sich ändern soll und was gleich bleiben muss.":
    "In one sentence: what should change and what must stay the same.",
  "Wie groß ist es?": "How big is it?",
  "Kleine Fixes sind sofort machbar, größere Ideen lieber als eigene Idee aufmachen.":
    "Small fixes can be done right away; open bigger ideas as their own issue.",
  "Kein GitHub-Konto? Dann gib die Idee direkt an das Team weiter – das Team trägt sie im Issue ein.":
    "No GitHub account? Pass the idea to the team directly – they will add it to an issue.",
  "Was TeamPanel ist": "What TeamPanel is",
  "Board und Aufgaben": "Board and tasks",
  "Kanban-Board mit Drag & Drop, eigene To-dos, eine Warteliste für Owners und die Zuweisung an Personen oder Gruppen – inklusive Fälligkeiten, Labels, Checklisten und blockierenden Abhängigkeiten.":
    "Kanban board with drag & drop, personal to-dos, an owner queue and assignment to people or groups – including due dates, labels, checklists and blocking dependencies.",
  "Wer gehört zu welcher Gruppe? Teamprofile bündeln Mitglieder, damit die richtige Arbeit bei den richtigen Leuten landet.":
    "Who belongs to which group? Team profiles bundle members so the right work reaches the right people.",
  "Termine planen und festhalten, was beschlossen wurde – ohne das Protokoll in einem zweiten Werkzeug zu suchen.":
    "Plan meetings and record what was decided – without hunting for the notes in another tool.",
  "Ideen fürs Panel": "Ideas for the panel",
  "Was am Panel fehlt, wird als GitHub-Issue eingetragen – mit einer Schritt-für-Schritt-Anleitung hier auf der Seite.":
    "What the panel lacks is filed as a GitHub issue – with a step-by-step guide right on this page.",
  "Das Panel schaut selbst nach, ob es eine neue Version gibt, und sichert vor dem Update die Datenbank.":
    "The panel checks for a new version itself and backs up the database before updating.",
  "Anmeldung wie im Team": "Sign-in that fits the team",
  "Discord-Login für den eigenen Server, lokale Konten als Fallback. Kein Passwort-Zoo für alle.":
    "Discord login for your own server, local accounts as a fallback. No password zoo for everyone.",
  "WARUM WIR DAS BAUEN": "WHY WE BUILD THIS",
  "Weil die bekannten Angebote Geld kosten": "Because the well-known options cost money",
  "Fast alle brauchbaren Team-Plattformen – Projekt-Boards, Gruppenverwaltung, Terminplanung – laufen als Abo: pro Nutzer und Monat, gestaffelt in kleine und größere Tarife. Bei einem kleinen Team, einem Discord-Server oder einer Freizeit-Community steht das in keinem Verhältnis zum Nutzen.":
    "Almost every usable team platform – project boards, group management, meeting planning – runs on a subscription: per user and month, tiered into small and larger plans. For a small team, a Discord server or a hobby community that is out of proportion to the benefit.",
  "Ältere, kostenlose Tools sind oft an ein einzelnes Werkzeug gebunden: eine Aufgaben-App hier, ein Terminplaner dort, ein Protokoll in Discord. Nichts kennt das andere, und am Ende sucht jeder alles doppelt.":
    "Older, free tools are often tied to a single job: a task app here, a scheduler there, notes in Discord. None of them knows the others, and in the end everyone searches twice.",
  "TeamPanel ist der Versuch, genau das zu schließen: ein kleines, ehrliches Panel, das Aufgaben, Gruppen und Besprechungen zusammenbringt, auf einem Server läuft, den wir ohnehin haben, und dessen Code offen bleibt, weil es unter MIT-Lizenz steht.":
    "TeamPanel is an attempt to close exactly that gap: a small, honest panel that brings tasks, groups and meetings together, runs on a server we already have, and keeps its code open under the MIT licence.",
  "Kosten": "Cost",
  "Daten": "Data",
  "Anpassen": "Customise",
  "Grenzen": "Limits",
  "Nur der Server, den du schon hast": "Just the server you already have",
  "Monatliches Abo pro Nutzer": "Monthly subscription per user",
  "Bleiben auf deinem Server": "Stay on your server",
  "Liegen beim Anbieter": "Stored with the provider",
  "Discord oder lokales Konto": "Discord or local account",
  "Meist nur E-Mail": "Usually email only",
  "Code offen, eigene Version möglich": "Open code, own version possible",
  "Nur so, wie der Anbieter es baut": "Only as the provider builds it",
  "Wächst mit dem Team, keinen Seat": "Grows with the team, no seats",
  "Limit je Tarif": "Limit per plan",
  "Ehrlich gesagt": "Honestly",
  "TeamPanel ist kein fertiges Produkt mit Support-Vertrag. Es ist ein Panel, das für ein konkretes Team gebaut wird und mit ihm wächst. Wer es nutzt, sollte einen Server bedienen können – eine Bun-Installation im Pterodactyl-Egg oder ein kleiner Root-Server reicht.":
    "TeamPanel is not a finished product with a support contract. It is a panel built for a specific team that grows with it. Whoever uses it should be able to run a server – a Bun installation in the Pterodactyl egg or a small root server is enough.",
  "Ideen für das Panel laufen über das GitHub-Repository: Oben auf dieser Seite steht Schritt für Schritt, wie daraus ein Issue wird – dort wird es beantwortet und umgesetzt.":
    "Panel ideas go through the GitHub repository: the top of this page explains step by step how one becomes an issue – that is where it gets answered and built.",
  "Wie viele Server das Panel nutzen, zählt jeder Server anonym mit: einmal pro Tag eine Zufalls-Kennung und die Version, keine IP, keine Adresse, keine Namen. Mit INSTALL_STATS_OPT_OUT=1 lässt sich das abschalten.":
    "Each server anonymously reports that the panel is in use: once a day a random ID and the version, no IP, no address, no names. Set INSTALL_STATS_OPT_OUT=1 to turn it off.",
  "Quellcode auf GitHub": "Source code on GitHub",
  "Zu Ideen": "To ideas",
  "Gängige Anbieter": "Common providers",

  // Suche und Meine Woche
  "Meine Woche": "My week",
  "Suchen (Strg+K)": "Search (Ctrl+K)",
  "Strg K": "Ctrl K",
  "Aufgaben, Kommentare, Besprechungen, Personen…": "Tasks, comments, meetings, people…",
  "Mindestens zwei Zeichen eingeben.": "Type at least two characters.",
  "Suche…": "Searching…",
  "Nichts gefunden.": "Nothing found.",
  "↑ ↓ wählen": "↑ ↓ select",
  "↵ öffnen": "↵ open",
  "Esc schließen": "Esc close",
  "{n} offene Aufgaben": "{n} open tasks",
  "1 offene Aufgabe": "1 open task",
  "{n} überfällig": "{n} overdue",
  "TEAMPANEL · MEINE WOCHE": "TEAMPANEL · MY WEEK",
  "Suche": "Search",
  "Globale Suche": "Global search",
  "Suche schließen": "Close search",

  // Einladung und Passwort-Reset
  "Einladungslink statt Passwort": "Invite link instead of a password",
  "Einladungslink": "Invite link",
  "Der Link ist 7 Tage gültig. Die Person setzt ihr Passwort selbst.":
    "The link is valid for 7 days. The person sets their own password.",
  "Link kopiert.": "Link copied.",
  "Link kopieren": "Copy link",
  "Link zur Aufgabe kopieren": "Copy task link",
  "Link konnte nicht kopiert werden.": "Could not copy the link.",
  "Link markiert – bitte selbst kopieren.": "Link selected – please copy it yourself.",
  "Passwort zurücksetzen": "Reset password",
  "Reset-Link": "Reset link",
  "Der Link ist 3 Tage gültig und nur einmal verwendbar.":
    "The link is valid for 3 days and can be used once.",
  "Link nicht verwendbar": "Link cannot be used",
  "Zur Anmeldung": "Go to sign-in",
  "Neues Passwort setzen": "Set a new password",
  "Neues Passwort speichern": "Save new password",
  "Willkommen im Team": "Welcome to the team",
  "Setze ein neues Passwort für dein Konto.": "Set a new password for your account.",
  "Setze dein Passwort, um das Konto zu aktivieren.": "Set your password to activate the account.",
  "Passwort (mindestens 8 Zeichen)": "Password (at least 8 characters)",
  "Konto erstellen": "Create account",
  "Passwort gespeichert": "Password saved",
  "Konto erstellt": "Account created",
  "Du wirst zur Anmeldung weitergeleitet…": "Redirecting you to sign-in…",
  "Der Link ist nur einmal verwendbar.": "The link can be used once.",
  "Link wird geprüft…": "Checking link…",
  "Dieser Link ist ungültig.": "This link is invalid.",
  "Server nicht erreichbar.": "Server not reachable.",
  "Das hat nicht funktioniert.": "That did not work.",

  // Mitglieder-Verlauf
  "Letzte Änderungen": "Recent changes",
  "Nur für Owner sichtbar": "Visible to owners only",
  "Noch keine Änderungen.": "No changes yet.",
  "Konto angelegt": "Account created",
  "Konto über Einladung angelegt": "Account created via invite",
  "Passwort geändert": "Password changed",
  "Rolle geändert: {from} → {to}": "Role changed: {from} → {to}",
  "Benutzername geändert: {from} → {to}": "Username changed: {from} → {to}",
  "Name geändert: {from} → {to}": "Name changed: {from} → {to}",
  "{n} Aufgabe(n) in die Warteliste": "{n} task(s) back in the inbox",
  "Konto wiederhergestellt": "Account restored",
  "Zu Gruppe {team} hinzugefügt": "Added to group {team}",
  "Aus Gruppe {team} entfernt": "Removed from group {team}",
  "Teamleitung von {team}": "Team lead of {team}",
  "Teamleitung von {team} entzogen": "Team lead of {team} removed",
  "Einladung für @{username} erstellt": "Invite created for @{username}",
  "Reset-Link erstellt": "Reset link created",
  "Passwort per Link zurückgesetzt": "Password reset via link",
};

const DICTS = { de: null, en: EN };

/** Sätze, die Zahlen oder Namen enthalten, brauchen Regeln statt fester Keys. */
const RULES = [
  [/^(\d+) Min\.$/, "$1 min"],
  [/^(\d+) Std\.$/, "$1 hr"],
  [/^(\d+) Tag$/, "$1 day"],
  [/^(\d+) Tagen$/, "$1 days"],
  [/^(\d+) offene Aufgabe$/, "$1 open task"],
  [/^(\d+) offene Aufgaben$/, "$1 open tasks"],
  [/^(\d+) überfällige Aufgabe$/, "$1 overdue task"],
  [/^(\d+) überfällige Aufgaben$/, "$1 overdue tasks"],
  [/^(\d+) neue Hinweise$/, "$1 new notifications"],
  [/^(\d+) neue Aufgabe$/, "$1 new task"],
  [/^(\d+) neue Aufgaben$/, "$1 new tasks"],
  [/^Noch (\d+) Tage?$/, "In $1 days"],
  [/^(\d+) von (\d+) Punkten$/, "$1 of $2 items"],
  [/^Überfällig · (\d+) Tage$/, "Overdue · $1 days"],
  [/^Neue Version v(.+) verfügbar\.$/, "New version v$1 available."],
  [/^Sync fertig – 1 Mitglied angepasst\.$/, "Sync complete – 1 member updated."],
  [/^Sync fertig – (\d+) Mitglieder angepasst\.$/, "Sync complete – $1 members updated."],
  [/^In (\d+) Tagen$/, "In $1 days"],
  [/^Fällig am (.+)$/, "Due $1"],
  [/^Fällig (.+)$/, "Due $1"],
  [/^Checkliste: (\d+) von (\d+)$/, "Checklist: $1 of $2"],
  [/^Label: (.+)$/, "Label: $1"],
  [/^Label #(\S+) löschen\?$/, "Delete label #$1?"],
  [/^Label #(\S+) löschen\? Es wird von (\d+) Aufgaben entfernt\.$/,
    "Delete label #$1? It is removed from $2 tasks."],
  [/^(\d+) Aufgaben$/, "$1 tasks"],
  [/^Neuer Name für #(.+):$/, "New name for #$1:"],
  [/^(\d+) Kommentar$/, "$1 comment"],
  [/^(\d+) Kommentare$/, "$1 comments"],
  [/^(\d+) Komm\.$/, "$1 comm."],
  [/^1 Mitglieder$/, "1 member"],
  [/^(\d+) Mitglieder$/, "$1 members"],
  [/^(\d+) offene Aufgabe$/, "$1 open task"],
  [/^(\d+) offene Aufgaben$/, "$1 open tasks"],
  [/^Update verfügbar: v(.+)$/, "Update available: v$1"],
  [/^Installiert ist v(.+) – Changelog ansehen und aktualisieren\.$/,
    "Installed version is v$1 – view the changelog and update."],
  [/^(\d+) offene Aufgabe im Panel\. Alles Wichtige für (.+) auf einen Blick\.$/,
    "$1 open task in the panel. Everything important for $2 at a glance."],
  [/^(\d+) offene Aufgaben im Panel\. Alles Wichtige für (.+) auf einen Blick\.$/,
    "$1 open tasks in the panel. Everything important for $2 at a glance."],
  [/^(\d+) offene Aufgaben? im Panel · (\d+) warten auf eine Entscheidung\. Alles Wichtige für (.+) auf einen Blick\.$/,
    "$1 open tasks in the panel · $2 waiting for a decision. Everything important for $3 at a glance."],
  [/^Team-Level (\d+) · (\d+) von (\d+) Aufgaben bis Level (\d+) · (\d+) von (\d+) Aufgaben erledigt$/,
    "Team level $1 · $2 of $3 tasks to level $4 · $5 of $6 tasks done"],
  [/^(\d+)\/(\d+) bis LVL (\d+)$/, "$1/$2 to LVL $3"],
  [/^(\d+) von (\d+) Aufgaben erledigt$/, "$1 of $2 tasks done"],
  [/^Anwesenheit von (.+)$/, "Attendance for $1"],
  [/^Punkt löschen: (.+)$/, "Delete item: $1"],
  [/^Anhang entfernen: (.+)$/, "Remove attachment: $1"],
  [/^Punkt erledigt: (.+)$/, "Item done: $1"],
  [/^Alle Sitzungen von (.+) beenden\?$/, "End all sessions for $1?"],
  [/^Mitglieder \((\d+)\)$/, "Members ($1)"],
  [/^Es fehlen noch: (.+)$/, "Still missing: $1"],
  [/^(\d+) vorhanden$/, "$1 available"],
  [/^zuletzt geprüft (.+)$/, "last checked $1"],
  [/^Auf v(.+) aktualisieren$/, "Update to v$1"],
  [/^Alle (\d+) Versionen anzeigen$/, "Show all $1 versions"],
  [/^Version v(.+)$/, "Version v$1"],
  [/^Uploads: (\d+) Dateien · (.+) · Datenbank: (.+)$/, "Uploads: $1 files · $2 · Database: $3"],
  [/^Labels entfernt$/, "labels removed"],
  [/^Aufgabe #(\d+) liegt im Eingang\.$/, "Task #$1 is in the inbox."],
  [/^Offene ToDos \((\d+)\)$/, "Open to-dos ($1)"],
  [/^Erledigt \((\d+)\)$/, "Done ($1)"],
  [/^(\d+) neue Hinweise$/, "$1 new notifications"],
  [/^Benachrichtigungen, (\d+) neu$/, "Notifications, $1 new"],
  [/^v(.+) verfügbar$/, "v$1 available"],
  [/^Überfällig · (\d+) Tage?$/, "Overdue · $1 days"],
  [/^Überfällig · 1 Tag$/, "Overdue · 1 day"],
  [/^Anfrage fehlgeschlagen \((\d+)\)$/, "Request failed ($1)"],
  [/^Gespeichert\. Es fehlen noch: (.+)$/, "Saved. Still missing: $1"],
  [/^Entfernte Konten \((\d+)\)$/, "Removed accounts ($1)"],
  [/^Konto entfernt\. (\d+) Aufgabe\(n\) zurück in der Warteliste\.$/, "Account removed. $1 task(s) returned to the inbox."],
  [/^Der lokale Login ist deaktiviert\. Verknüpfe Discord jetzt – sonst kommst du nach dem Abmelden nicht mehr hinein\. Notfall: (.+)$/,
    "Local login is disabled. Link Discord now – otherwise you cannot get back in after signing out. Emergency: $1"],
];

let current = "de";

export function normalizeLang(value) {
  const code = String(value || "").toLowerCase().split(/[-_]/)[0];
  return DICTS[code] !== undefined ? code : null;
}

export function detectLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const normalized = normalizeLang(saved);
    if (normalized) return normalized;
  } catch {
    /* Privater Modus ohne Storage */
  }
  const fromBrowser = normalizeLang(navigator.language || "");
  // Englisch ist der Standard für alles außer Deutsch: das Panel ist international lesbar.
  return fromBrowser === "de" ? "de" : "en";
}

export function getLang() {
  return current;
}

export function localeTag() {
  return LANGUAGES.find((language) => language.code === current)?.locale || "en-GB";
}

/** Setzt die Sprache und merkt sie im Browser; das DOM wird vom Aufrufer neu gebaut. */
export function setLang(code, { persist = true } = {}) {
  const normalized = normalizeLang(code) || "de";
  current = normalized;
  document.documentElement.lang = normalized;
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, normalized);
    } catch {
      /* Storage ist optional */
    }
  }
  return normalized;
}

/** Beim Start: gespeicherte Wahl bzw. Browsersprache, ohne sie zu überschreiben. */
export function initLang() {
  return setLang(detectLang(), { persist: false });
}

/**
 * Übersetzt einen fertigen UI-Text. Deutsch bleibt unverändert, fehlende
 * Übersetzungen fallen sichtbar auf Deutsch zurück statt zu verschwinden.
 */
export function t(text) {
  if (current === "de" || typeof text !== "string" || !text) return text;
  if (!/[A-Za-zÄÖÜäöüß]/.test(text)) return text;
  const dict = DICTS[current];
  if (!dict) return text;
  const direct = dict[text];
  if (direct !== undefined) return direct;
  for (const [pattern, replacement] of RULES) {
    if (pattern.test(text)) {
      return text.replace(pattern, replacement);
    }
  }
  return text;
}

/** Hilfsfunktion für dynamische Sätze: t mit Platzhaltern {name}. */
export function tFormat(text, values) {
  const translated = t(text);
  return translated.replace(/\{(\w+)\}/g, (match, key) =>
    values && values[key] !== undefined ? String(values[key]) : match);
}
