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

Pflicht (Opus-Subagent genügt, kein Fable nötig), Ergebnis in `docs/research/Task_81-mcp-browser.md`: **erledigt 2026-12-18 → [`docs/research/Task_81-mcp-browser.md`](../../docs/research/Task_81-mcp-browser.md)** (Chrome ≥ 147 fragt bei `ws://127.0.0.1` von öffentlichen Seiten nach `loopback-network`, Firefox ≥ 151 ähnlich, Safari blockiert; deshalb lokale Auslieferung als Standard, Pages als Option).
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
- Task-Testbefehl: `npx vitest run tests/unit/mcp tests/unit/api/mcp-pairing.test.ts tests/unit/ui/i18n && npx vitest run --project browser tests/browser/ui/mcp-pair.test.ts tests/browser/ui/mcp.test.ts && npx playwright test tests/e2e/mcp-pair.spec.ts tests/e2e/mcp.spec.ts --project app`
- **Testergebnis (2026-12-18):** Vitest Node 10 Dateien / 54 Tests grün (davon neu: `pairing`, `session`, `config`, `package`, `api/mcp-pairing`; bestehende `server`, `bridge`, `e2e`, `report-compare-mcp` unverändert grün), Browser 2 Dateien / 6 Tests grün (neu `mcp-pair`), Playwright 2/2 grün (neu `mcp-pair.spec.ts`, bestehend `mcp.spec.ts`). Biome auf den geänderten Dateien sauber, `npm run check` 0 Fehler, `npm run build` und `npm run build:mcp` erfolgreich. Kein bestehender Test geändert.
- **Lokale Abnahme (`npm pack`, ohne Veröffentlichung):** `npm run build:mcp-package`, Tarball `heat2d-mcp-1.7.0.tgz` (5,8 MB, entpackt 21,0 MB, 68 Dateien) im Scratchpad; aus einem leeren Ordner `npx -y --package=<tgz> heat2d-mcp` über einen stdio-MCP-Client: Start ≈ 1,7 s, 112 Werkzeuge (3 Sitzung + 109 Katalog), `GET http://127.0.0.1:47831/` → 200 HTML, `heat2d_open` mit `HEAT2D_MCP_NO_BROWSER=1` → Kopplungslink, Playwright-Chromium öffnet ihn, „Erlauben“, `heat2d_wait` → verbunden (Ursprung `http://127.0.0.1:47831`, Version 1.7.0), `shape_add` → Form im Editor. Der Standardbrowser des Nutzers wurde nicht geöffnet, Claude Code nicht mit dem Tarball verbunden (keine Änderung der MCP-Konfiguration des Nutzers) – das bleibt eine Sichtprüfung für den Nutzer (Befehl in `docs/mcp.md`).

## Entscheidungen per Delegation

- **Standard = lokale Auslieferung der App durch den Server** (`http://127.0.0.1:<port>/`, HTTP und WebSocket auf einem Port), Pages-App als Option (`heat2d_open { app: "pages" }`, `HEAT2D_MCP_APP=pages`). Grund: Chrome ≥ 147 (und Firefox ≥ 151) zeigt beim Pages-Weg eine zusätzliche Browser-Abfrage, Safari blockiert ihn ganz; der lokale Weg braucht keine Abfrage, läuft offline und die App-Version passt immer zum Werkzeugkatalog. Nachteil: Paket ≈ 21 MB entpackt, Browser-Einstellungen getrennt von der Pages-App.
- **Kopplungs-Token:** je `heat2d_open`/`heat2d_status` ein neuer Token (24 Byte Base64url), 10 min gültig und innerhalb der Frist mehrfach nutzbar (Tab neu laden), keine Speicherung auf der Platte. Pages-Origin nur mit gültigem Token; lokale Ursprünge wie bisher auch ohne Token (manueller Dialog-Weg bleibt), ein mitgeschickter falscher/abgelaufener Token wird aber immer abgelehnt (Code 4003, Grund erscheint in der App).
- **Zustimmung als Toast** (vorhandenes Muster, kein neues CSS) statt eigener Leiste: Erlauben / Immer erlauben / Ablehnen; „Immer erlauben“ merkt den **Port** (`heat2d.mcp.trusted`) – die Token wechseln je Server-Start, der Port ist das stabile Merkmal; ein lokaler Prozess auf dem Port liegt außerhalb des Bedrohungsmodells.
- **Keine automatische Wiederverbindung** bei späteren App-Starts ohne Link (vermeidet fehlschlagende Verbindungsversuche bei jedem Start); `heat2d_open` öffnet bei Bedarf neu.
- **Port belegt → freier Port** (statt Abbruch), damit mehrere MCP-Clients gleichzeitig laufen; ScanRulers Relay-Modell (eine Server-Kopie hält den Port, weitere leiten weiter) nicht übernommen.
- **`heat2d_wait`** wartet auf die Verbindung und danach auf laufende Aufrufe der Brücke; ein Auftrags-/Job-System wie bei ScanRuler (`queued`, Job-IDs) nicht gebaut – die Katalog-Aufrufe antworten weiter synchron (Zeitlimit 10 min).
- **Browser-Öffner** ohne Shell (`rundll32 url.dll,FileProtocolHandler` / `open` / `xdg-open`), nur http(s); `HEAT2D_MCP_NO_BROWSER=1` liefert nur den Link (entfernte Rechner, E2E).
- **Paket:** eigenes Verzeichnis `mcp-package/` (Vorlage + README versioniert, Build-Ergebnis ignoriert), Server als eine gebündelte Datei ohne Laufzeit-Abhängigkeiten, Version = App-Version; Name-Vorschlag `heat2d-mcp` (auf npm frei, 2026-12-18). `.mcpb` nicht gebaut (optional später).

## Offene Fragen

- npm-Veröffentlichung (Paketname, Konto): erst nach Freigabe des Nutzers. Vorschlag `heat2d-mcp`; Schritte: `npm login` → `npm run build:mcp-package` → `cd mcp-package && npm pack --dry-run` prüfen → `npm publish` (ggf. `--access public`). Bis dahin ist der Einrichtungsbefehl `npx -y heat2d-mcp` in der Doku als „noch nicht veröffentlicht“ markiert.
- Sichtprüfung durch den Nutzer: Claude Code/Desktop mit dem Tarball verbinden (`npx -y --package=<tgz> heat2d-mcp`), `heat2d_open` im echten Standardbrowser; Pages-Weg in Chrome mit der Local-Network-Access-Abfrage (erst nach dem nächsten Pages-Release möglich, da die veröffentlichte App die Kopplung noch nicht kennt).

## Erkenntnisse für Folge-Agenten

- **Umgesetzt:** `src/mcp/session.ts` (heat2d_status/open/wait + `SESSION_INSTRUCTIONS`), `pairing.ts`, `opener.ts`, `static.ts`; `AppBridge` jetzt HTTP-Server + `ws` (`server`-Option) mit `originKind`, Token-Prüfung, `appInfo`, `waitForConnection`/`waitIdle`, `portFallback`, `appUrl`; Protokoll `hello.token`/`hello.appVersion` (optional, rückwärtskompatibel); App: `src/api/mcp-pairing.ts`, Toasts in `App.svelte`, `McpLink` mit Token/Version und Schließgrund; Paket `mcp-package/` + `scripts/build-mcp-package.mjs` (`npm run build:mcp-package`).
- **Werkzeugliste:** `createMcpServer(bridge)` ohne Optionen liefert weiter genau den Katalog (Test Task_19); die Sitzungswerkzeuge kommen nur mit `{ session }` (so in `main.ts`). Neue Sitzungswerkzeuge in `SESSION_TOOLS` + `sessionCall`.
- **Stolpersteine:** (1) `WebSocketServer({ server })` gibt `EADDRINUSE` des HTTP-Servers als eigenes `error`-Ereignis weiter – ohne Listener am wss wirft Node, bevor der eigene Handler greift. (2) `http.close()` wartet auf Keep-Alive-Verbindungen → vorher `closeAllConnections()`. (3) `npx -y <pfad>.tgz` startet unter npm 11 nichts (Exit 0); richtig ist `npx -y --package=<tgz> heat2d-mcp`. (4) Playwright-Tests können `src/` nicht importieren, wenn dabei JSON importiert wird (Katalog → `materials.json` braucht `with { type: "json" }`) – E2E daher über den gebauten Server per stdio. (5) Vite-SSR-Build für das Paket braucht `publicDir: false`, sonst landet `public/` im Server-Ordner; `public/_tmp-cars` (unversioniert, lokal) wird beim Paketbau entfernt. (6) Vitest-Browsertests können `location.hash` per `history.replaceState` vor dem Mount setzen; `globalThis.WebSocket` lässt sich für `McpLink` durch eine Attrappe ersetzen (Standardparameter wird beim Konstruieren gelesen).
- **Chrome LNA:** Für den Pages-Weg die Verbindung immer aus einer Nutzergeste starten (der Klick „Erlauben“ tut das); `targetAddressSpace` gibt es für WebSocket nicht. Eine künftige Pages-Version kennt die Kopplung erst nach dem nächsten Release.
- **Auswirkungen auf Folge-Tasks:** keine auf Task_82. Beim nächsten Release: Paket mit derselben Version bauen und (nach Freigabe) veröffentlichen; App-Version und Paketversion gleich halten.
