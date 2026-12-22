# Task_86: Anleitungen für das KI-Modell über den MCP-Server (`guide_read`)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_86.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der MCP-Server liefert dem Modell neben den Werkzeugen auch das **Vorgehen**: Arbeitsablauf, Urteil und Fallstricke. Auftrag des Nutzers (2026-12-22): „Schau mal, wie ScanRuler das macht, und implementiere, falls noch nicht vorhanden, das Ganze auch hier bei Heat2D.“

## Kontext & Abhängigkeiten

- Vorbild ScanRuler, Schichten: (1) Server-Anweisungen mit Verweis auf `guide_read`; (2) Beschreibung von `guide_read` mit der Liste der Anleitungen und wann man sie liest; (3) Index ohne Parameter (Abschnitte, Kosten in Token); (4) Anleitung im Ganzen, wobei Abschnitte mit `<!-- read when: … -->` erst zum genannten Zeitpunkt einzeln gelesen werden, dazu eine Referenz abschnittsweise.
- Bisher in Heat2D: nur (1), ein Absatz (`SESSION_INSTRUCTIONS`), ohne Anleitungen.
- Baut auf Task_19/Task_81 (MCP-Server) und Task_18 (Katalog) auf.

## Umfang

1. Kern `src/api/guides.ts` (rein): Anleitungen, Abschnitte, Index, `readGuide`.
2. Kommando `guide.read` im Katalog; der MCP-Server beantwortet es selbst (auch ohne verbundene App), Text als Markdown statt als JSON-Zeichenkette.
3. Verweis in den Server-Anweisungen; `heat2d_status` weist darauf hin, solange nichts gelesen wurde.
4. Anleitungen unter `src/api/guides/*.md` (Deutsch, wie Werkzeugbeschreibungen): `simulate`, `flow`, `drawing`, `compare`, `reference`.
5. Doku: `docs/mcp.md`, `docs/architecture.md`, `docs/testing.md`, `docs/api.md` (generiert), Kurzanleitungen, `CHANGELOG.md`, README des npm-Pakets.

## Tests

- Unit: Index, ganze Anleitung, spätere Abschnitte, Abschnitt nach Name, Fehler; Größe je Antwort; jeder genannte Werkzeugname existiert, jeder zitierte Aufruf besteht die Schemaprüfung, die Beispielfolgen laufen auf dem `HeadlessHost`; Server beantwortet `guide_read` ohne App.
- Task-Testbefehl: `npx vitest run tests/unit/api/guides.test.ts tests/unit/api/guides-content.test.ts tests/unit/api/api-doc.test.ts tests/unit/api/api.test.ts tests/unit/mcp`

## Entscheidungen per Delegation

- **Kommando im Katalog statt Sitzungswerkzeug:** Werkzeugliste bleibt 1:1 der Katalog (bestehende Tests unverändert), Skriptkonsole kann die Anleitungen ebenfalls lesen.
- **Server antwortet selbst:** Die Werkzeugliste stammt aus dem Server, also passt dessen Anleitung immer zu ihr; das Modell kann vor dem Koppeln lesen.
- **Ein `topic` je Aufruf** (ScanRuler: mehrere): Alle Anleitungen passen einzeln in eine Antwort; das spart die Aufteilung über mehrere Antworten.

## Erkenntnisse für Folge-Agenten

- **Dateien:** `src/api/guides.ts` (`GUIDES`, `readGuide`, `GUIDE_HINT`), Texte `src/api/guides/*.md` (per `?raw` dynamisch geladen, eigene Chunks im Build), Kommando `guide.read` im Katalog; `src/mcp/server.ts` beantwortet es ohne App, `src/mcp/session.ts` setzt den Hinweis, `src/mcp/tools.ts` (`guideResult`) liefert Markdown plus JSON-Metadaten.
- **Beispiele sind Tests:** ```` ```calls ```` läuft auf dem `HeadlessHost`, ```` ```calls app ```` wird nur gegen das Schema geprüft. Aussagen über GPU und echte App in `flow` und `drawing` sind am Code gelesen, nicht in der App ausgeführt.
- **Biome** formatiert Markdown und füllt Tabellen mit Leerzeichen auf (+15 % Text für das Modell); `src/api/guides/*.md` ist deshalb in `biome.json` ausgenommen.
- **Gefundene, nicht behobene Fehler der App** (die Anleitungen warnen davor; bei einer Korrektur die Stelle dort mit ändern):
  - **[behoben 2026-12-22]** CPU-Modus: `sim.solveSteady` (auch `case.run` mit `steady`) lehnt Strahlung, Sonne und Thermostat nicht ab, meldet `converged: true` und liefert nach einem Lauf mit Strahlung unphysikalische Felder (nachgemessen auf dem `HeadlessHost`: −118 K bei 293 K Rand).
  - `sim.runFor` zählt nach einem Gitterwechsel ab der alten Zeit; ein durch `sim.pause` abgebrochener Aufruf bleibt vorgemerkt.
  - Teilen/Schneiden einer Heizung gibt jedem Teil die volle Leistung.
  - `sensors.read`: Hygrometer mit `mixingRatio` meldet die Einheit m/s statt kg/kg.
  - `scene.update` übergeht unbekannte Felder still; `scene.apply` mit unbekanntem Typ meldet `internal`.
  - `balance.get` zählt bei Thermostat/Zeitprofil die volle Heizleistung als `source`.
  - **[behoben 2026-12-22, Ursache: Lesung des alten Felds mit gleicher Zeit]** `case.run` (stationär, GPU): Der erste Lauf kann für einen Wärmestromsensor `value: 0` festhalten, während `mean` stimmt (0 statt 16,0 W/m, Status `current`). Reproduziert von `tests/browser/ui/case-results.test.ts`, auch auf 8732dba; Verdacht: Messwert wird vor der ersten Sensorauswertung gelesen.
- **Gesamt-Suite am 2026-12-22 (vor der letzten Ergänzung in `compare.md`):** E2E 66 bestanden, 1 übersprungen. Vitest **rot**: 7 von 3060 Tests in 5 Dateien (`case-results`; Zeittests `edit-latency.bench`, `main-thread.bench`, `bandwidth.bench`, `vehicle`) und 2 unbehandelte Fehler „CPU-Worker beendet“ (`cpu-mode`, `cpu-frame-order`). Alle fünf Dateien sind auch auf 8732dba ohne diesen Task rot, der unbehandelte Fehler tritt dort ebenfalls auf.
- **Zwei unzuverlässige Tests (am 2026-12-22 mit Freigabe des Nutzers stabilisiert, Prüfungen unverändert streng):** `tests/browser/ui/case-results.test.ts:126` erwartete den nachgeladenen Vergleichsdialog sofort nach dem Klick (gelegentlich rot); `tests/unit/mcp/pairing.test.ts:41` ersetzte das letzte Token-Zeichen durch „x“ und scheiterte, wenn dort schon „x“ stand (1/64).
