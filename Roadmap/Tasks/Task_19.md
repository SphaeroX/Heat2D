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

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [ ] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [ ] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

<!-- ERKENNTNISSE-OFFEN: Vor der Archivierung ausfüllen und diese Zeile löschen. -->

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Learnings & Stolpersteine:**
- **Wichtige Entscheidungen und ihre Gründe:**
- **Auswirkungen auf Folge-Tasks:**
- **Hinweise zu Tests und Befehlen:**
