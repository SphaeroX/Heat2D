# Task_18: Kommando-API und Skriptkonsole

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_18.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Alle Editor- und Simulationsaktionen sind als dokumentierte, typisierte Kommandos verfügbar (Szene bauen, Eigenschaften setzen, Simulation steuern, Sensoren lesen); die Oberfläche nutzt dieselbe API. Eine Skriptkonsole führt Kommandos und kleine Skripte aus, auch periodisch oder zeitgesteuert. Diese API ist die Grundlage für MCP (Task_19) und Teilen (Task_20).

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_17 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: „eine einzige saubere Kommandoschnittstelle, auf der Undo, Skripting, Parameterstudien und KI aufsetzen“. Kommandos aus Task_06 sind die Basis; Energy2D-Issue „keine Zeit in Skripten“ beachten. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.

- **Aus dem Szenenmodell (Task_06):** Kommandos sind reine, serialisierbare Daten (`Command` in `src/core/scene/commands.ts`); `applyCommand(doc, cmd)` liefert neues Dokument + inverses Kommando und prüft das Ergebnis vollständig (`CommandError` mit verständlicher Meldung). Die Kommando-API kann diese Typen direkt als Protokoll übernehmen und um Laufzeit-Aktionen (Start/Pause, Reset, Sensoren lesen) ergänzen, die **nicht** in die Undo-Historie gehören.
- **Aus dem Editor (Task_07):** Alle Bearbeitungen der Oberfläche laufen über `SceneHistory.execute` mit den Task_06-Kommandos; Gesten erzeugen genau ein Kommando beim Loslassen (Zwischenstände nur als Vorschau an `SimRuntime.setScene`). Laufzeit-Aktionen (Start/Pause, Einzelschritt, Reset, `loadScene`) und Ansicht (Zoom) liegen außerhalb der Historie – dieselbe Trennung für die Kommando-API übernehmen. Tastaturkürzel: `src/ui/editor/shortcuts.ts`.
- **Aus Task_08:** Material zuweisen ist ein Kommando (`assignLibraryMaterial` in `src/ui/editor/materials.ts` erzeugt `batch[setMaterial, updateShape|updateScene]`); Szenentiefe `updateScene.changes.depth` (optional, `null` entfernt). Für Parameter mit Einheiten den Parser `src/core/units/units.ts` verwenden (DE/EN-Schreibweise, z. B. „0,04 W/(m·K)“, „20 °C“).
- **Aus Task_09 (Sensoren):** Kommandos `addSensor`/`updateSensor`/`deleteSensor` (reine Daten mit Inversen) und die Sensortypen sind fertig; Abfragen: letzte Werte über `RuntimeStats.sensors`, Verlauf über `SimRuntime.log` (`SensorLog`), CSV über `sensorCsv`, Bilanz/Ampel über `summarizeBalance`/`accuracyVerdict`. Sensoränderungen setzen weder Rasterung noch Bilanz zurück (`physicsUnchanged`).

- **Aus Task_12 (CPU-Modus):** Die Kommando-API muss beide Laufzeiten bedienen – nur über die Schnittstelle `Runtime` (`src/ui/runtime.ts`) und `RuntimeStats` (neu `backend`, `framesPerSecond`) gehen, nie direkt auf `SimRuntime`/GPU-Objekte. Abfrage „Rechenwerk“ (gpu/cpu) und die CPU-Gittergrenze (`src/sim/cpu/limits.ts`) anbieten.
- **Aus Task_14 (Konvektion):** Neue Kommandos/Felder für die API: `updateScene` mit `flow` (null = aus; `src/ui/editor/flow.ts` `defaultFlow`, `flowBoundaryWithType`), Rolle `{ kind: "fan", speed }` an Formen, Material-Feld `beta`. Kennzahlen (Ra, Re, Pr, Regime, Nu) als Abfrage: `classifyRegime`/`nusselt` in `src/sim/regime.ts`.
- **Aus Task_15:** Für die API: `Runtime.setTimeMode("transient" | "conduction")`, `Runtime.setSpeed(1 | 10 | 100 | 1000 | "max")`, `RuntimeStats.timeMode/speed`, `flow.frozen`; Sensor-Typ `anemometer` (Wert |u| m/s, Richtung in `SensorReading.directions`); Ansicht `ViewSettings.field` = temperature | speed | vorticity, `tracers`, `streamlines` (Browser-Einstellungen, nicht Szene).
- **Aus Task_16:** Für die API: `updateScene` mit `radiation` (null = aus; `src/ui/editor/radiation.ts` `defaultRadiation`, `radiationBoundaryWithType`), Material-Feld `emissivity` (0…1, Standard 0,9), Laufzeitstatus `RuntimeStats.radiation` (Flächen, Rechenzeit, Bildgrenze), Bilanzterm `supplied.radiation`.

## Umfang

**Gehört dazu:**

- Kommandokatalog mit Schema (Name, Parameter mit Einheiten, Rückgabe), Validierung und Fehlermeldungen; Abfragen (Szene, Sensorwerte, Kennzahlen, Status).
- UI-Aktionen laufen über die Kommandos (Undo/Redo inklusive).
- Skriptkonsole: JavaScript-Sandbox (z. B. eingeschränkter Worker/Realm) mit Zugriff nur auf die Kommando-API; Ausgabe, Fehler, Verlauf.
- Zeitgesteuerte und periodische Aufgaben in Simulationszeit (z. B. „alle 60 s Sensor loggen“, „bei t = 3600 s Heizung aus“).
- Generierte API-Dokumentation (aus dem Schema) in `docs/`.

**Gehört nicht dazu:**

- MCP-Server (Task_19).
- Parameterstudien/Optimierung (nach v1.0).

## Umsetzungsschritte

1. Kommandoschema definieren und bestehende Aktionen darauf umstellen.
2. Abfrage-Kommandos für Szene, Sensoren, Kennzahlen, Status ergänzen.
3. Sandbox für Skripte implementieren (keine DOM-/Netzwerkzugriffe).
4. Konsole-UI bauen (Artefakt vorher ergänzen und abnehmen lassen, falls nicht abgedeckt).
5. Zeitgesteuerte/periodische Aufgaben im Scheduler implementieren.
6. API-Doku generieren und Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Jedes Kommando: gültige Parameter wirken wie die UI-Aktion; ungültige liefern einen strukturierten Fehler.
- Skript, das eine Szene aufbaut, ergibt dasselbe JSON wie die entsprechende manuelle Bedienung (Fixture).
- Periodische Aufgabe feuert exakt zu den Simulationszeiten (unabhängig von der Framerate).
- Sandbox: Zugriff auf `window`/`fetch` aus einem Skript schlägt fehl.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- API-Dokumentation liegt in `docs/` und ist aus dem Schema generiert (Befehl dokumentiert).
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

- Offen: Skriptsprache – Annahme: JavaScript in Sandbox; Alternativen nur nach Rücksprache.
- Hinweis Task_17: Sonne über `updateScene({ sun })`, Thermostat als `role.thermostat` der Wärmequelle; Stellgrößen und Sonnenstand stehen in `RuntimeStats.sun`/`.thermostats` (GPU) bzw. `CpuFrame` – für Abfragen der Konsole nutzbar.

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
