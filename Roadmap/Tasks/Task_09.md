# Task_09: Sensoren, Graphen und Energiebilanz

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_09.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Thermometer und Wärmestromsensoren lassen sich in die Szene setzen; ihre Werte erscheinen in einem Live-Graphen. Eine Energiebilanzanzeige (Quellen + Randflüsse vs. Änderung der gespeicherten Energie) und eine Genauigkeitsampel zeigen jederzeit, wie belastbar das Ergebnis ist.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_08 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: „Pflichtumfang“ (PhET-Befund: Lernende vertrauen Simulationen fast blind → sichtbare Plausibilitätsanzeigen), Architektur (Reduktion auf GPU, asynchroner Readback-Ring). Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.
- **Aus dem Design-System (Task_01):** Sensor-Marker (Kreis Thermometer, Quadrat Wärmestrom, Raute Anemometer; weißer Pin mit schwarzem Halo, dunkler Wert-Chip mit ID und Kennfarbe `--series-N`), Mini-Graph, Energiebilanz-Karte und Genauigkeitsampel (Form + Text, Komponente `.badge`) sind in `docs/design.md` beschrieben. Die Ampel-Schwellen sind dort nur als Vorschlag notiert (gut < 1 % Genau bzw. < 5 % Interaktiv, prüfen bis 10 %, darüber unzuverlässig); dieser Task legt sie fest und trägt sie in `docs/design.md` nach.
- **Aus der GPU-Leitung (Task_05):** Bilanz-Infrastruktur steht: `GpuHeatSolver.requestDiagnostics()` reduziert gespeicherte Energie und die Flussakkumulatoren (je Randseite, feste Zellen) paarweise auf der GPU, liest über einen Ring aus 3 Staging-Buffern asynchron, summiert in f64 und liefert `latestEnergy()`/`readEnergy()` als `EnergyReport` (Terme je Seite, Quelle, feste Zellen, `imbalance`); `SimRuntime` fragt sie je 0,5 s an. Sensoren können dasselbe Muster nutzen (`GpuReducer` in `src/sim/gpu/reduce.ts`, zusätzliche Werte in den Diagnosepuffer). Erreichte Bilanzgenauigkeit: Aufarbeitung Task_05, Abschnitt 8.
- **Aus dem Editor (Task_07):** Das Sensor-Werkzeug steht deaktiviert in `ToolBar.svelte` (Eintrag ohne `tool`); für Platzieren/Ziehen von Sensoren den `EditorController` (`src/ui/editor/controller.ts`) um ein Werkzeug `sensor` erweitern (Live-Vorschau über `host.preview`, ein Kommando beim Loslassen; Treffer-/Griffradien je Zeigertyp sind dort Konstanten). Overlays zeichnet `FieldView.svelte` (SVG `.ed-overlay` in Bildschirmkoordinaten aus `worldToScreen`). Unteres Panel: `BottomPanel.svelte` (compact: einklappbar), Tablet quer: Leiste `.ed-strip` in `App.svelte`, Tablet hoch: Sheet-Tab „Messwerte“. Die Statusleiste zeigt Zeigerposition in mm; „T unter dem Zeiger“ fehlt noch (braucht einen Readback). Hinweis: `SimRuntime` setzt die Löserbilanz bei jeder Szenenänderung zurück (auch bei Teilaktualisierungen beim Ziehen) – die Energiebilanz-Anzeige muss damit umgehen (Bilanz seit der letzten Änderung).
- **Aus Task_08 (Einheiten, Tiefe):** Zentrales Einheitenmodul `src/core/units/units.ts` (`parseQuantity`/`formatQuantityValue`/`toUnit`, Größen inkl. `heatFlux`, `power` mit W/m oder W über die Szenentiefe) für Achsen, Sensorwerte und CSV-Köpfe nutzen. Anzeigeeinheiten (°C/K, W/m vs. W) sind eine Benutzereinstellung (`src/ui/display-units.ts`, Prop `units` im Inspector) – Graph, Sensorliste und Bilanz sollen ihr folgen; Bilanz intern W/m, Anzeige in W = W/m × `sceneDepth(doc)`. Wärmestrom-Sensoren an Robin-Rändern lassen sich gegen den U-Wert-Test (`tests/unit/sim/robin-uvalue.test.ts`) prüfen.

## Umfang

**Gehört dazu:**

- Sensortypen: Thermometer (Punkt, bilinear interpoliert), Wärmestromsensor (Fluss durch eine Linie in W/m bzw. W), Bereichsmittel (Rechteck).
- Sensoren als Dokumentobjekte (verschiebbar, benannt, Undo).
- GPU-Kernel, der alle Sensorwerte in einen kleinen Buffer schreibt; asynchroner Readback ohne Stocken.
- Live-Graph mit Zeitachse (simulierte Zeit), mehreren Kurven, Achsen mit Einheiten, Pausieren/Zoomen.
- Energiebilanz-Panel mit relativem Bilanzfehler; Genauigkeitsampel (Bilanzfehler, Zeitschrittverhältnis, Auflösung relativ zu kleinsten Körpern).
- CSV-Export der Sensorzeitreihen.

**Gehört nicht dazu:**

- Anemometer (Task_15), Video/PNG-Export (Task_20).

## Umsetzungsschritte

1. Sensor-Dokumentobjekte und Werkzeug zum Setzen implementieren.
2. Sensor-Auswertekernel (Interpolation, Linienintegral des Flusses) implementieren.
3. Readback-Ring für Sensor- und Bilanzdaten anbinden.
4. Graph-Komponente bauen (performant bei vielen Punkten, Downsampling).
5. Energiebilanz und Genauigkeitsampel mit nachvollziehbaren Schwellen implementieren; Schwellen in `docs/` dokumentieren.
6. CSV-Export implementieren.
7. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Thermometer an einer Stelle mit bekanntem linearen Feld liefert exakt den interpolierten Wert.
- Wärmestromsensor über einer stationären 1D-Wand misst den analytischen Fluss (< 0,5 %).
- Bilanzfehler in einer korrekten Szene < 1e-5 relativ; künstlich injizierter Fehler (Test-Hook) schaltet die Ampel auf Warnung.
- CSV enthält Kopfzeile mit Einheiten und korrekte Werte.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Sensoren aktualisieren sich bei 60 fps ohne sichtbares Stocken; Graph läuft höchstens 3 Frames nach.
- Ampel und Bilanz sind im Editor sichtbar und auf DE/EN beschriftet.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

- Offen: genaue Ampel-Schwellen – Annahme: grün < 1e-4, gelb < 1e-2, rot darüber (relativer Bilanzfehler); in Erkenntnissen festhalten.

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
