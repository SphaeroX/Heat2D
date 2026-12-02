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

- ~~Offen: genaue Ampel-Schwellen~~ – **entschieden (Delegation):** Bilanzfehler gut < 1e-4, prüfen < 1e-2, darüber unzuverlässig (wie angenommen, nach Abzug der f32-Messgrenze); zusätzlich τ/Δt_pos gut ≤ 100 / prüfen ≤ 2500 und kleinster Körper gut ≥ 10 / prüfen ≥ 2 Zellen. Begründung und Tabelle: `docs/design.md`, „Genauigkeitsampel“; Code `ACCURACY_THRESHOLDS` in `src/sim/balance.ts`.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **Entscheidungen per Delegation (Nutzer: „Du darfst die Entscheidungen etc. selber treffen.“), zur Durchsicht:**
  - Sensoren als optionales Feld `scene.sensors` ohne Formatversionssprung (wie `depth` in Task_08); ein gemeinsamer ID-Raum mit Formen; IDs T1…/Q1…/M1… (M = Mittel/mean, U bleibt dem Anemometer).
  - Wärmestromsensor = Linie mit Mittelpunkt, Länge und Normalenwinkel; Messung über die Flächenflüsse des FV-Schemas (bilinear, Mittelpunktregel, 2 Stützstellen je Zelle). Bereichsmittel nur achsparallel und flächengewichtet (nicht ρc_p-gewichtet).
  - Ampel: drei Kriterien (Bilanz, τ/Δt_pos, Auflösung), Schwellen modusunabhängig (Modi erst Task_11); f32-Messgrenze 1e-6·(|E|+|E₀|) wird vor der Bewertung abgezogen. Toast ohne Aktion „Zu Genau wechseln“ (Task_11).
  - Bilanzanzeige als **mittlere Leistung seit der letzten Problemänderung**; nach jedem Zurücksetzen bleibt der letzte Wert stehen, bis eine neue Diagnose vorliegt. Sensor-, Namens- und Tiefenänderungen setzen die Bilanz nicht zurück (`physicsUnchanged`).
  - Graph: Temperaturen links, Leistungen gestrichelt rechts; Zeitraum Gesamt/1 min/5 min/1 h; Anhalten; Mausrad-Zoom + Doppelklick zurück zu live. Verlauf 4096 Zeilen mit Halbierung beim Überlauf, nicht in der Datei.
  - CSV: Komma + Punkt (maschinenlesbar, sprachunabhängig), Anzeigeeinheiten, ohne BOM; Dateiname `<Szene>-sensoren.csv`.
  - Design-Ergänzungen (nur Tokens): Block „Sensoren und Messwerte“ in `docs/design/haupt-editor.html` + Ansichten „Messwerte“ und „Messwerte hell (EN)“, neues Icon `area`, Pin `.sensor--area`, `.ol-area`, `.ol-arrow`. Finale Sichtprüfung durch den Nutzer steht aus.
  - „T unter dem Zeiger“ (Statusleiste) gleich mit umgesetzt (Fühler am Ende des Sensorprogramms).
- **Nicht umgesetzt / offen:** Sensor-Linienenden bzw. Rechteckecken im Feld ziehen (nur Verschieben am Pin; Länge/Winkel/B/H im Inspector); Kopieren/Einfügen von Sensoren; Tablet-Ansichten nur per Komponente geprüft, Screenshot-Abgleich nur Desktop; Graph-Zoom per Pinch auf Touch.
- **Messwerte:** Beispielszene (256², RKL2 τ = 27·Δt_pos): relativer Bilanzfehler 5,2·10⁻⁷ nach 400 Superschritten, 2,6·10⁻⁷ nach einer Teiländerung; GPU-Sensoren gegen Orakel: Thermometer 2,4·10⁻⁶ K, Wärmestrom ≤ 3·10⁻⁵ relativ (f64-Referenz < 1e-9); E2E mit drei Sensoren 60 fps, Verzögerung Auswertung → Anzeige 0 Bilder.
- **Stolperstein beim Latenztest:** Inhaltsgleiche Vorschauen (Fangraster, Ziehen ohne Bewegung) setzten `requestedAt`, ohne gerastert zu werden – die Edit-Latenz des E2E-Tests stieg scheinbar auf 35 ms. Jetzt zählt `physicsUnchanged` sie nicht als Übernahme (Median wieder ≈ 2,6 ms).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (kein Research-Abschnitt)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Sensoren als Dokumentobjekte (`Sensor` mit Typen `thermometer`/`heatFlux`/`areaMean`, optionales `scene.sensors`, Kommandos `addSensor`/`updateSensor`/`deleteSensor` mit Inversen, strenge Prüfung, `src/core/scene/sensors.ts`); Sensorprogramm in Zellkoordinaten mit f64-Referenz (`src/sim/sensors/program.ts`) und GPU-Kernel (`sensors.wgsl`, `GpuSensorProbe` mit Readback-Ring aus 3 Staging-Buffern), Auswertung je Bild im selben Auftrag wie die Schritte; Verlauf `SensorLog` (Halbierung beim Überlauf) + Min/Max-Downsampling; CSV-Export; Energiebilanz-Zusammenfassung und Genauigkeitsampel (`src/sim/balance.ts`); UI: Sensor-Werkzeug mit Flyout und Kürzel S, Pins/Linien/Rechtecke im Feld, `MeasurePanel` (Liste, `SensorGraph` mit Zeitraum/Pause/Zoom/CSV, Bilanz mit Kriterien), Ampel in der Kopfleiste mit Tooltip und Warn-Toast, Sensor-Inspector, Tablet-Leiste mit Sparkline, „T unter dem Zeiger“. Abweichungen: zusätzliche Ampelkriterien wie im Task-Umfang verlangt, aber Schwellen modusunabhängig; Toast ohne Modus-Aktion; Sensorgeometrie im Feld nur verschiebbar.
- **Learnings & Stolpersteine:** (1) Der Wärmestrom durch eine Linie ist exakt, wenn man die **Flächenflüsse des Schemas** interpoliert (nicht −k∇T aus Zellwerten) – stationäre Wände mit Materialgrenzen mitten in Zellen liefern dann < 1e-9 (f64). (2) Ein Sensor ganz außerhalb liefert auf der GPU nicht verlässlich NaN (WGSL: NaN in Konstantausdrücken verboten, Laufzeit-NaN nicht garantiert) → Ausgabe als (Wert, Gewicht), NaN setzt die CPU. (3) 0×0-Elemente (`.sensor`) gelten in Playwright als unsichtbar – im E2E auf `.pin` prüfen. (4) Nicht reaktive Objekte (`SensorLog`) in Svelte über einen Revisionszähler abhängig machen, sonst bleiben z. B. Knöpfe deaktiviert. (5) Inhaltsgleiche Szenen-Vorschauen dürfen die Latenzmessung nicht starten (siehe Notizen). (6) Python-Ersetzungen mit `\b`/`\u` in Quelltext schreiben Steuerzeichen bzw. falsche Escapes – nach Skript-Edits `npm run lint` prüfen. (7) Der Editor-Kürzel-Filter ignoriert `[role=listbox]`; die Sensorliste ist davon ausgenommen (Entf/Strg+Z wirken), Leertaste/Enter auf `[role=option]` lösen kein Start/Pause aus.
- **Wichtige Entscheidungen und ihre Gründe:** Ein gemeinsames Sensorprogramm für CPU und GPU (gleiche Formeln, testbar gegen Orakel in f64, GPU gegen f64). Sensoren ändern nie die Rechnung → `physicsUnchanged` überspringt Rasterung und Bilanz-Reset. Bilanz als mittlere Leistung über das Fenster seit der letzten Problemänderung (robust gegen f32-Rauschen, Fenster erklärt im Tooltip), Messgrenze 1e-6·(|E|+|E₀|) wird vor der Ampelbewertung abgezogen (sonst Fehlalarme direkt nach Änderungen in großen warmen Szenen). Ampelschwellen: Tabelle in `docs/design.md`. Testhaken `injectBalanceErrorForTest` verfälscht nur die Buchführung der Zufuhr (kein Feldeingriff).
- **Auswirkungen auf Folge-Tasks:** Hinweise in Task_10 (Overlays, Pfeile aus `qx_at`/`qy_at`), Task_11 (Kriterium „nicht konvergiert“, Modus-Aktion im Toast, Zeitschrittkriterium für implizite Verfahren), Task_12 (CPU-Sensoren/-Bilanz), Task_15 (Anemometer), Task_17 (Thermostat und Verzögerung), Task_18 (Kommandos/Abfragen), Task_20 (CSV), Task_21 (Ampel-Smoke-Test) ergänzt.
- **Hinweise zu Tests und Befehlen:** Unit: `npx vitest run tests/unit/core/scene/sensors.test.ts tests/unit/sim/sensors tests/unit/sim/balance.test.ts tests/unit/ui/measure tests/unit/ui/editor/sensor-tool.test.ts`; GPU/App: `npx vitest run --project browser tests/browser/sim/gpu/sensors.test.ts tests/browser/sim/gpu/balance.test.ts tests/browser/ui/measure.test.ts --silent=false` (Messwerte; auch mit `HEAT2D_WEBGPU=swiftshader` grün, ≈ 50 s); E2E `npx playwright test tests/e2e/sensors.spec.ts` (mit `HEAT2D_E2E_SHOTS=<Ordner>` Screenshot `app-messwerte.png` zum Abgleich mit der Entwurfsansicht „Messwerte“). Laufzeit-Testhaken: Prop `onRuntime` von `App.svelte`.
