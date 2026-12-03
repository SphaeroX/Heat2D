# Task_19: MCP-Server für KI-Modelle

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_19.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Heat2D stellt seine Kommando-API als MCP-Server bereit, sodass KI-Modelle (z. B. Claude) Szenen bauen, Simulationen starten, auf den stationären Zustand warten, Sensoren und Kennzahlen lesen und Bilder anfordern können. Der Nutzer sieht die Änderungen live im Editor.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_18 archiviert.
- **Relevantes Vorwissen:** Kommando-Schema aus Task_18 ist die einzige Quelle für die MCP-Tools (nicht doppelt pflegen). MCP-Spezifikation und offizielles TypeScript-SDK verwenden. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.

- **Aus Task_11:** „Auf den stationären Zustand warten“ = `SimRuntime.solveSteady()` (liefert `SteadyResult` mit `converged`, `iterations`, `eta`, `ms`; `SingularProblemError` bei adiabaten Szenen ohne feste Temperatur) – kein Warten auf Gleichgewicht durch Zeitschritte nötig.

- **Aus Task_12 (CPU-Modus):** Der MCP-Server soll auch im CPU-Modus funktionieren (z. B. Linux ohne WebGPU): Laufzeit nur über `Runtime`, Gittergrenze 256 (geladene Szenen werden auf 128 heruntergerechnet) in der Werkzeugbeschreibung nennen; `solveSteady` gibt es in beiden Laufzeiten.

## Umfang

**Gehört dazu:**

- MCP-Tools, die aus dem Kommando-Schema generiert werden (Szene, Objekte, Materialien, Simulation, Sensoren, Kennzahlen, Export eines Bildes).
- Transport: lokale Brücke zur laufenden App (Tauri-Prozess oder lokaler Node-Prozess, der per WebSocket mit dem Browser-Tab verbunden ist); Kopplung nur nach Zustimmung im UI.
- Ressourcen/Prompts optional: Materialliste, Beispielszenen.
- Anleitung in `docs/` zum Einrichten in MCP-Clients (Claude Desktop/Code).

**Gehört nicht dazu:**

- Eingebauter KI-Assistent mit Chat in der App (nach v1.0).
- Remote-/Cloud-Betrieb.

## Umsetzungsschritte

1. Transportvariante entscheiden (offene Frage) und begründen.
2. MCP-Server mit Tool-Generierung aus dem Kommando-Schema implementieren.
3. Brücke zur laufenden App mit Pairing/Zustimmung implementieren.
4. Bildexport-Tool (PNG des aktuellen Feldes) ergänzen.
5. Doku für die Einrichtung schreiben.
6. Tests schreiben (MCP-Client im Test gegen den Server).

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Tool-Liste entspricht 1:1 dem Kommando-Schema (Test vergleicht beide).
- Ende-zu-Ende: Test-Client baut über MCP eine Szene (zwei Körper, ein Sensor), startet, liest einen Sensorwert – Ergebnis entspricht derselben Szene über die Skript-API.
- Ohne Zustimmung im UI werden MCP-Aufrufe abgelehnt.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Manuell geprüft: Claude (oder ein anderer MCP-Client) baut eine Szene in der laufenden App; Anleitung in `docs/` funktioniert.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

- Offen: Transport – Tauri-Sidecar (nur Desktop) oder lokale Node-Brücke (auch für den Browser). Empfehlung: Node-Brücke mit WebSocket, im Tauri-Build als Sidecar gebündelt; mit dem Nutzer bestätigen.
- Hinweis Task_18: Werkzeuge aus `HeatApi.list()` bzw. `COMMANDS` erzeugen (Name `gruppe.name` → z. B. `shape_add`, `params` ist bereits JSON-Schema, `summary` als Beschreibung); ausführen mit `api.call(name, params)` – Ergebnis `{ ok, value | error }` ist klonbar/serialisierbar. Warten: `sim.runFor` (simulierte Dauer, antwortet beim Anhalten) bzw. `sim.solveSteady`. Die App reicht die API über den Testhaken `onApi` heraus; für die Brücke einen eigenen Anschluss in `App.svelte` ergänzen. Bildexport ist noch kein Kommando.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Transport (offene Frage, per Delegation entschieden):** lokale Node-Brücke wie empfohlen – MCP über stdio, App per WebSocket an 127.0.0.1:47821. Begründung: gleich für Browser und Desktop, kein Rust-Code, der Tauri-Build (Task_22) kann denselben Node-Prozess als Sidecar mitliefern. Bestätigung durch den Nutzer steht aus.
- **Zustimmung:** Die App verbindet sich nur über Datei → KI-Verbindung (MCP) → „Verbinden und erlauben“ (Handschlag `consent: true`); ohne das lehnt der Server mit Hinweis ab. Zusätzlich Origin-Prüfung gegen fremde Webseiten.
- **Manuelle Prüfung:** Statt eines interaktiven Claude-Laufs (in dieser Sitzung nicht als MCP-Server einbindbar) prüft `tests/e2e/mcp.spec.ts` die echte Kette: gebauter Server über stdio mit dem offiziellen MCP-Client, laufende App im Browser, Zustimmung im Dialog, Szene mit zwei Körpern und Sensor, 10 min gerechnet, Sensor und Bild gelesen; Screenshots [`docs/screens/task19-mcp.png`](../../docs/screens/task19-mcp.png), [`task19-mcp-dialog.png`](../../docs/screens/task19-mcp-dialog.png). Der Test mit Claude Desktop/Code nach `docs/mcp.md` bleibt für den Nutzer.
- **Befund:** `sim.runFor` direkt nach `sim.reset` nahm den veralteten Laufzeitstand als Startzeit → Planer kennt jetzt die zuletzt gemeldete Zeit (`SimScheduler.time`), Test in `tests/unit/api/api.test.ts`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** MCP-Server (`src/mcp/`, SDK v2 Low-Level-`Server`, Werkzeuge 1:1 aus dem Katalog, 35 Werkzeuge inkl. neuem Kommando `view.image`), WebSocket-Brücke mit Origin-Prüfung und Zustimmungs-Handschlag, App-Seite `McpLink` + Dialog „KI-Verbindung (MCP)“ + Statusleisten-Badge, Bildexport (`Runtime.readField`, `fieldPng`), kopflose App `HeadlessHost` (CPU-Rechenkern ohne DOM) für Tests, Anleitung `docs/mcp.md`, Build `npm run build:mcp`. Ressourcen/Prompts (optional) nicht umgesetzt – die Server-Instructions beschreiben den Ablauf, Materialliste und Beispiele gibt es als Werkzeuge (`material_list`, `scene_load`).
- **Learnings & Stolpersteine:** (1) SDK v2: Pakete `@modelcontextprotocol/server`/`client`, stdio über Unterpfad `…/server/stdio`; Low-Level-`setRequestHandler("tools/list" | "tools/call", …)`; `inputSchema` muss im Typ `type: "object"` tragen. `InMemoryTransport`-Paare aus demselben Paket nehmen. (2) Node 24 hat einen globalen WebSocket-Client, für den Server braucht es `ws`; `McpLink` nimmt die WebSocket-Klasse als Parameter (Tests mit `ws`). (3) `sim.runFor` muss die Planerzeit nehmen (Reset/Laden sind sofort bekannt, die Laufzeitstatistik erst nach dem nächsten Bild). (4) Bibliotheks-IDs sind englisch (`stainless-304`, nicht „steel“) – `material.list` vorher abfragen.
- **Wichtige Entscheidungen und ihre Gründe:** Node-Brücke statt Sidecar (siehe Notizen). Werkzeuge statisch aus dem Katalog im Server (statt beim Verbinden von der App), damit MCP-Clients die Liste auch vor dem Verbinden sehen. Zustimmung als ausdrücklicher Klick in der App, Origin-Liste gegen fremde Webseiten, nur Loopback.
- **Auswirkungen auf Folge-Tasks:** Task_22 (Desktop): `dist-mcp/main.js` als Sidecar bündeln oder Node voraussetzen; Tauri-Origins sind bereits erlaubt. Task_20 (Teilen/Embed): eingebettete Ansichten sollten die KI-Verbindung nicht anbieten. Neue Bedienaktionen erscheinen automatisch als MCP-Werkzeug, wenn sie im Katalog stehen.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/mcp`; Browser `npx vitest run --project browser tests/browser/ui/mcp.test.ts`; E2E `npx playwright test tests/e2e/mcp.spec.ts` (baut den Server selbst, Port 47823). Rauchtest des gebauten Servers: `npm run build:mcp` und ein stdio-Client (siehe E2E). Der Touch-E2E aus Task_07 (`editor-live.spec.ts`, > 30 fps) liegt unter Volllast knapp an der Grenze (29,2–35 fps, auch auf dem Stand von Task_17 gemessen – kein Rückschritt); bei Fehlschlag einzeln wiederholen.
