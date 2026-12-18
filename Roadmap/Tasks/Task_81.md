# Task_81: MCP-Server ohne Installation – App im Browser öffnen und koppeln

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_81.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein KI-Assistent kann Heat2D benutzen, **ohne dass der Nutzer die App installiert oder das Repo klont**: Der MCP-Server öffnet die veröffentlichte Web-App (<https://sphaerox.github.io/Heat2D/>) im Browser des Nutzers, koppelt sich automatisch mit ihr und steuert sie – der Nutzer sieht jeden Schritt live. Vorbild ist der MCP-Server von „ScanRuler“ (Werkzeuge `status`, `open` – öffnet die App im Browser, gekoppelt mit diesem Server, und wartet –, `wait`; bei fehlender Verbindung eine verständliche Anleitung `howToConnect`). Auftrag des Nutzers (2026-12-17): „den MCP-Server wie bei Scanruler machen, also dass ich ihn auch vom Browser aus starten kann … dass ich die App nicht extra installieren muss.“

## Kontext & Abhängigkeiten

- **Heute** (`docs/mcp.md`): `heat2d-mcp` (Node, `dist-mcp/main.js`, nur nach `npm install` + `npm run build:mcp` im geklonten Repo) ↔ WebSocket `127.0.0.1:47821` ↔ App; die App verbindet sich erst nach **Datei → KI-Verbindung (MCP) → „Verbinden und erlauben“**; Herkunftsprüfung nur lokale Adressen, veröffentlichte Web-App nur mit `HEAT2D_MCP_ORIGINS`. Code: `src/mcp/` (server, bridge, tools, main), `src/api/mcp-link.ts`, `src/api/mcp-protocol.ts`.
- `package.json` ist `"private": true` – Veröffentlichen auf npm ist eine **nach außen wirkende Aktion**: vorbereiten, aber **nur nach ausdrücklicher Freigabe des Nutzers** veröffentlichen (Paketname, npm-Konto, Version).

## Research vorab

Pflicht (Opus-Subagent genügt, kein Fable nötig), Ergebnis in `docs/research/Task_81-mcp-browser.md`:
1. **Browser-Sicherheit:** Darf eine HTTPS-Seite (GitHub Pages) eine `ws://127.0.0.1`-Verbindung aufbauen? Stand von Chromes **Private/Local Network Access** (Berechtigungsabfrage für Zugriffe öffentlicher Seiten auf localhost, Versionen, Verhalten in Edge/Firefox/Safari), gemischte Inhalte, Tauri-Webview. Alternativen, falls blockiert (z. B. Server liefert die App selbst lokal aus `http://127.0.0.1:<port>/` – gebaute Dateien im npm-Paket –, oder WebRTC/Relay; Relay nur, wenn ohne eigenen Server möglich).
2. **Kopplung:** Einmal-Token im URL-Fragment (`#mcp=<port>:<token>`, Fragment geht nicht an GitHub), Herkunftsprüfung, Ablauf; Zustimmung des Nutzers in der App (Hinweisleiste „KI-Assistent möchte steuern – Erlauben“) statt Dialogsuche. Missbrauchsszenarien (fremde Seite kennt den Port) bewerten.
3. **Verteilung ohne Klonen:** `npx heat2d-mcp` (npm-Paket mit `bin`, nur der gebaute Server + ggf. App-Dateien, Größe), Claude-Desktop-Erweiterung (`.mcpb`/`.dxt`), Eintrag für Claude Code (`claude mcp add heat2d -- npx -y heat2d-mcp`). Empfehlung.

## Umfang

1. **Neue MCP-Werkzeuge** (zusätzlich zu den Katalog-Werkzeugen): `heat2d_status` (verbunden? Server-Version, App-Version, URL, Anleitung `howToConnect`), `heat2d_open` (öffnet die App im Standardbrowser – Windows/macOS/Linux – mit Kopplungs-Token und wartet bis zur Verbindung oder Zeitlimit), `heat2d_wait` (wartet auf Verbindung bzw. auf einen laufenden Auftrag). Server-Anweisungen (MCP `instructions`) beschreiben den Ablauf wie bei ScanRuler: zuerst status, sonst open, dann arbeiten.
2. **App:** erkennt den Kopplungsparameter beim Start, verbindet sich, zeigt eine Zustimmungsleiste (einmal „Erlauben“; „Immer für diesen Server erlauben“ optional, Entscheidung festhalten) und die Statusanzeige „MCP“; der Parameter wird danach aus der Adresse entfernt.
3. **Herkunft:** die veröffentlichte Pages-Adresse ist standardmäßig erlaubt (zusätzlich zu localhost/Tauri); Token-Prüfung verhindert fremde Verbindungen.
4. **Verteilung:** Paket für `npx` vorbereiten (eigenes Paket oder `bin` + `files`, Build-Skript, README-Abschnitt, Lizenzdatei), **nicht veröffentlichen** – Befehl und Schritte für den Nutzer in den Task und `docs/mcp.md`; nach Freigabe des Nutzers veröffentlichen. Optional `.mcpb`-Erweiterung, falls der Research sie empfiehlt.
5. **Doku:** `docs/mcp.md` (neuer Weg „ohne Installation“ zuerst, alter Weg bleibt), `docs/user-guide.md`, `docs/architecture.md`, README (en), `CHANGELOG.md`.

## Tests

- Unit (Node): Token-Erzeugung/-Prüfung, abgelehnte Herkunft, abgelehnter oder abgelaufener Token, `heat2d_status` ohne Verbindung liefert `howToConnect`, `heat2d_open` ruft den Browser-Öffner (gemockt) mit korrekter URL inkl. Fragment auf und löst bei Verbindung auf bzw. meldet Zeitlimit.
- Unit (App): Kopplungsparameter wird gelesen, Zustimmung nötig, Parameter danach aus der Adresse entfernt.
- E2E (Playwright): Server im Testprozess starten, App mit Kopplungsfragment öffnen, „Erlauben“ klicken, ein Katalog-Werkzeug (`shape_add`) über MCP aufrufen, Form erscheint.
- Lokale Abnahme: `npx`-Weg mit `npm pack`-Tarball in einem leeren Ordner ausprobieren (ohne Veröffentlichung); Claude Code mit dem Tarball verbinden, `heat2d_open` öffnet die Pages-App (bzw. die lokale Auslieferung, je nach Research).
- Task-Testbefehl: beim Anlegen hier eintragen.

## Entscheidungen per Delegation

(beim Abarbeiten eintragen)

## Offene Fragen

- npm-Veröffentlichung (Paketname, Konto): erst nach Freigabe des Nutzers.

## Erkenntnisse für Folge-Agenten

(beim Abschluss eintragen)
