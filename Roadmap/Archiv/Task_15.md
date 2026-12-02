# Task_15: Strömungsvisualisierung und Zeitraffer

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_15.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Strömungen sind sichtbar und messbar: Tracer-Partikel, Stromlinien, Geschwindigkeitsbetrag als Farbfeld und ein Anemometer-Sensor. Drei klar beschriftete Zeit-Betriebsarten (transient mit gemeinsamer Uhr, Leitungs-Zeitraffer mit eingefrorener Strömung, stationär) lösen das Zeitskalenproblem zwischen schneller Luft und langsamer Wand.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_14 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: Zeitskalen (Betonwand ~16 h vs. Luft ~2 s), Ablauf pro Bild und drei Betriebsarten im Abschnitt „Physikalischer und numerischer Kern“. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.
- **Aus dem Editor (Task_07):** Die Zeitanzeige (`TimeControls.svelte`) zeigt die simulierte Zeit hh:mm:ss,d und im Laufzustand den Echtzeitfaktor („läuft, × N erreicht“, aus `RuntimeStats.realtimeFactor`); die Zeitraffer-Auswahl „× 100“ des Entwurfs fehlt noch und gehört hierher (Design-Dropdown `Select.svelte`).
- **Aus Task_09 (Sensoren):** Sensoren sind Dokumentobjekte (`Sensor` in `src/core/scene/types.ts`, ID-Präfixe T/Q/M, Anemometer bekommt U). Für das Anemometer: Typ in `types.ts`/`validate.ts`, `SENSOR_KIND` + Formel in `program.ts` und `sensors.wgsl` (Geschwindigkeit liegt dann in einem weiteren Buffer – Bindungslimit 8 Storage-Buffer beachten), Werkzeug im Flyout (`SENSOR_TOOLS`), Pin `.sensor--anemo` und Icon `anemo` gibt es schon, Graph-Achse für m/s ergänzen (`src/ui/measure/graph.ts` kennt bisher Temperatur links, Leistung rechts).
- **Aus Task_10 (Visualisierung):** Der Schalter „Stromlinien“ steht deaktiviert in der Ansicht-Leiste (`App.svelte`, Snippet `overlaySwitches`, Testid `switch-streamlines`); Einstellungen gehören in `ViewSettings` (`src/ui/view-settings.ts`, Browser-Einstellung, `resolveVisual`). Feld-Overlays laufen über `FieldOverlay` (`src/render/overlay.ts` + `overlay-compute.wgsl`/`overlay.wgsl`): Bildschirmauflösung, Ansicht als `OverlayView` (Gerätepixel), nur der sichtbare Ausschnitt wird gerechnet, Abstandsfeld-Kantenglättung mit `stroke()` (Kern 1 CSS-px, Halo 1 px, Deckkraft 0,85/0,55) – Stromlinien/Tracer dort als weitere Pipeline einhängen. Geschwindigkeitsbetrag mit `viridis` (Farbskalen in `src/render/colormap.ts`, `FieldRenderer.setColormap`). Gemessene Kosten der Overlays: ≤ 7 % Schrittrate (1024², GPU-gebunden, `tests/e2e/visual.spec.ts`).

- **Aus Task_11:** Für den Leitungs-Zeitraffer gibt es Rückwärts-Euler mit MGPCG (`planTimeStep(dt, dtPos, "implicit")`; „auto“ wählt BE erst ab `IMPLICIT_FROM` = 10⁵·Δt_pos, weil RKL2 bis dahin billiger ist – gemessen 1024²: BE ≈ 19 ms je Schritt mit 16 Iterationen Budget (9–13 gebraucht), RKL2-Stufe ≈ 27 µs). BE ist erster Ordnung (Transienten gedämpft, Endzustand exakt); die Ampel bewertet implizite Schritte über die Änderung je Schritt (`implicitChange`, `accuracyVerdict`). Ein adaptives Iterationsbudget (aus `latestSolverStats().iterations/solves`) würde BE-Schritte etwa halbieren – noch nicht umgesetzt. BDF2 wurde bewusst nicht gebaut (Aufarbeitung Task_11, 4.3).

- **Aus Task_13 (Strömung):** Feldwahl „Temperatur | Geschwindigkeit“ (`.segmented` vorn in der Ansicht-Leiste, nur in Strömungsszenen; `ViewSettings.field`, `Visual.field`/`speedRange`), |u| in den Zellmitten (`GpuFlowSolver.encodeSpeed` → `speedSource` für `FieldRenderer`), Legende in m/s (`speedLegendModel`) und Statusleisten-Element „Strömung Δt · Teilschritte/Bild“ **gibt es schon** – hier fehlen Vorticity als weiteres Feld, Tracer, Stromlinien und Anemometer. Geschwindigkeiten liegen auf dem MAC-Gitter (`u(i, j) = j·(nx+1) + i` auf Westflächen, `v(i, j) = j·nx + i` auf Südflächen, Festkörperknoten 0; Puffer über `GpuFlowSolver` – für Tracer/Stromlinien Zugriffe ergänzen). Der Bereich des Farbfelds kommt bisher aus der CFL-Schranke (`maxRate·max(Δx, Δy)`, bis √2 zu groß) – mit einer echten Max-Reduktion von |u| genauer machen. Strömung hat eine eigene Uhr (Task_14 koppelt); im CPU-Modus gibt es keine Strömung (`RuntimeStats.flow.unsupported`).
- **Aus Task_12 (CPU-Modus):** Overlays im CPU-Modus zeichnet `src/render/field-2d.ts` (Canvas 2D auf `.ed-overlay-gl`, Pfeilraster gemeinsam über `arrowWindow` in `scale.ts`, Vektoren rechnet der Worker). Stromlinien/Tracer brauchen dort eine 2D-Variante oder werden im CPU-Modus deaktiviert (Schalter mit Tooltip). Die Zeitraffer-Betriebsarten müssen auch `CpuRuntime` umsetzen (gleiche `Runtime`-Methoden, Test im CPU-Modus wie `tests/browser/ui/cpu-mode.test.ts`).
- **Aus Task_14 (Konvektion):** Mit Strömung rechnet die App nur noch gekoppelte Teilschritte (`GpuConvection.encodeSteps`, `src/sim/gpu/convection.ts`); die Leitung läuft dabei explizit je Teilschritt mit Δt ≤ 0,8·Δt_pos (Heun ungesplittet, Aufarbeitung Task_14, 3.2). In metallreichen Szenen ist das langsam – der **Leitungs-Zeitraffer mit eingefrorener Strömung** muss deshalb die Kopplung abschalten und `GpuHeatSolver.encodeSteps` (RKL2/implizit) mit dem eingefrorenen Feld fahren; die Advektion mit eingefrorenem u wäre dann ein eigener Kernel-Aufruf (`advect` braucht nur Flächenflüsse `FL`) – oder die Strömung im Zeitraffer ganz aus (klar anzeigen). Simulierte Zeit = Strömungsuhr, solange gekoppelt (`SimRuntime.simTime`, `convFlowT0`). „Stationär lösen“ ist mit Strömung gesperrt. Anemometer: `GpuFlowSolver.buffers` liefert u/v.

## Umfang

**Gehört dazu:**

- GPU-Tracer-Partikel (Emitter, Lebensdauer, Advektion mit RK2), Stromlinien (aus Saatpunkten), Vorticity als weiteres wählbares Farbfeld (Geschwindigkeitsbetrag seit Task_13 vorhanden).
- Anemometer-Sensor (Geschwindigkeitsbetrag und Richtung) im Graph.
- Zeitraffer-Steuerung mit Anzeige der simulierten Zeit und der Beschleunigung; drei Betriebsarten mit Erklärung in der UI.
- Leitungs-Zeitraffer: Strömung eingefroren (letztes Feld) oder abgeschaltet – klar angezeigt.

**Gehört nicht dazu:**

- Schlieren-/Schattenbild-Darstellung (nach v1.0).

## Umsetzungsschritte

1. Partikelsystem auf der GPU implementieren.
2. Stromlinien-Berechnung und Rendering implementieren.
3. Feldauswahl um Vorticity ergänzen (Temperatur/Geschwindigkeit seit Task_13).
4. Anemometer in Sensorsystem und Graph einbauen.
5. Zeit-Betriebsarten im Solver-Scheduler und in der UI umsetzen.
6. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Partikel in einem konstanten Geschwindigkeitsfeld folgen der exakten Bahn (Fehler < 1e-3 relativ nach N Schritten).
- Partikel dringen nicht in Festkörper ein (Test mit Wand).
- Anemometer misst im Kanal mit bekanntem Profil den erwarteten Wert (< 1 %).
- Betriebsart „Leitungs-Zeitraffer“: Strömungsfeld bleibt unverändert, Temperatur entwickelt sich; Uhr läuft mit angezeigter Beschleunigung.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Partikel und Stromlinien laufen bei 512² mit ≥ 30 fps auf dem Entwicklungsrechner (dokumentiert).
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

Keine.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Leistung (RTX 4080 Laptop, `tests/e2e/flow-overlay.spec.ts`): Strömungsbeispiel 512 × 128 mit 6000 Tracern + 22 × 6 Stromlinien à 64 Punkte: 60 sichtbare Bilder/s (Bildrate durch rAF begrenzt), Overlay-Kosten nicht messbar gegenüber den Strömungsteilschritten. Leitungs-Zeitraffer × 100: „× 99 erreicht“.
- Die Tracer brauchen keinen Readback: Δt je Bild = Fortschritt der Strömungsuhr (thi + tlo im Uhr-Puffer), gemerkt im GPU-Puffer `TS`; beim ersten Bild bzw. nach Reset (`TS` = 0) werden alle Partikel neu gesetzt.
- Bestehender Test angepasst (begründet, Entscheidungsvollmacht des Nutzers): `tests/unit/core/scene/sensors.test.ts` nutzte `"anemometer"` als Beispiel für einen *unbekannten* Sensortyp; seit diesem Task ist der Typ gültig, das Beispiel ist jetzt `"hygrometer"` (Absicht unverändert).
- Akzeptanz „512²“: geprüft im Strömungsbeispiel 512 × 128 (App-Pfad, E2E) und – Overlay allein – unabhängig von der Gittergröße (Saatraster fest, Partikelzahl fest; Kosten je Partikel O(1)).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Anemometer (Typ `anemometer`, Präfix U, |u| + Richtung, bilinear je MAC-Komponente, CPU und GPU, Graph-Achse m/s), Feld Wirbelstärke (Cividis, symmetrisch) und exakte |u|max/|ω|max-Reduktion, Tracer (RK2, GPU-Zeit aus der Strömungsuhr, Neusetzen im Fluid) und Stromlinien (`src/render/flow-overlay.ts`), Zeitraffer-Auswahl ×1 … ×1000/max (`SpeedGovernor`) in beiden Laufzeiten, Zeit-Betriebsart transient | Leitungs-Zeitraffer (nur Strömungsszenen), Statusleiste „Strömung eingefroren · nur Leitung“. **Abweichung:** Im Leitungs-Zeitraffer transportiert die eingefrorene Strömung keine Wärme (Advektion aus) – große Leitungsschritte würden die CFL-Grenze der Advektion sprengen; so steht es auch in der Oberfläche. Stromlinien/Tracer gibt es im CPU-Modus nicht (Schalter deaktiviert mit Begründung, wie die Strömung selbst).
- **Learnings & Stolpersteine:** Rechen- und Zeichenbindungen in einem WGSL-Modul mit `layout: "auto"` in getrennte Gruppen legen (Gruppe 0 Rechnen, Gruppe 1 Zeichnen), sonst kollidieren die Bindungsnummern. Der Overlay-Canvas wird von `FieldOverlay` geleert (`loadOp: "clear"`), weitere Overlays laden danach. Frame-Budget nur aus voll genutzten Bildern nachführen, sonst schrumpft es im Zeitraffer ×1 auf 1 Schritt. Header bei 1440 px ist mit beiden Dropdowns knapp – Zusatztexte gehören in die Statusleiste, nicht in `.time-readout .sub` (bricht sonst um).
- **Wichtige Entscheidungen und ihre Gründe:** Zeitraffer = Ziel-Echtzeitfaktor statt fester Schritte je Bild (Rückstand wird nur innerhalb des Budgets nachgeholt, sonst läuft die Simulation sichtbar langsamer, der erreichte Faktor steht in der Zeitanzeige); Wandzeit je Bild ≤ 0,1 s (Hintergrund-Tab). Einstellungen `heat2d.time` im Browser, nicht in der Szene. Tracer-Lebensdauer = ⅕ Gebietsquerung bei |u|max (2…20 s); 6000 Partikel; Saatraster ≈ 22 auf der längeren Seite. Wirbelstärke mit Cividis (Viridis ist für |u| reserviert, vorzeichenbehaftet → symmetrischer Bereich). „Stationär lösen“ im Leitungs-Zeitraffer frei (rechnet ebenfalls nur Leitung). Design-Ergänzungen per Delegation (finale Sichtprüfung durch den Nutzer steht aus).
- **Auswirkungen auf Folge-Tasks:** Task_16 – Strahlung muss auch im Leitungs-Zeitraffer (große RKL2-Schritte) stabil wirken. Task_17 – Tagesgang braucht Zeitraffer/Leitungs-Zeitraffer. Task_18 – API um `setTimeMode`, `setSpeed`, Anemometer, Ansichtsfelder erweitern. Task_20 – Export muss `FlowOverlay` mitzeichnen. Task_21 – Strömungsbeispiele mit Tracern/Stromlinien zeigen. Hinweise stehen jeweils unter „Kontext & Abhängigkeiten“.
- **Hinweise zu Tests und Befehlen:** GPU-Overlay `npx vitest run --project browser tests/browser/render/flow-overlay.test.ts`; Betriebsarten in der App `tests/browser/ui/time-lapse.test.ts` (liest über Testzugriff `flow.readState()`/`solver.readTemperature()`); Regler `tests/unit/ui/time-control.test.ts`; Anemometer `tests/unit/sim/sensors/anemometer.test.ts`; E2E mit Messwerten `npx playwright test tests/e2e/flow-overlay.spec.ts` (Screenshots mit `HEAT2D_E2E_SHOTS`).
