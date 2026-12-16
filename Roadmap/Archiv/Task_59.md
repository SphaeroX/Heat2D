# Task_59: Luftmassen und Schwerestrom-Benchmark (Lüften, Stufe 1)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_59.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der Nutzer will ein offenes Fenster im Winter simulieren: draußen z. B. 2 °C, drinnen 21–22 °C, und sehen, wie sich die Luft austauscht. Dazu müssen sich **Luftmassen getrennt angeben** lassen, nicht nur über den Hintergrund. Dieser Task liefert das für trockene Luft: ein Werkzeug „Luftmasse“, einen Hinweis bei ruhenden Fluid-Formen, einen Volumenstrom-Liniensensor und den Lock-Exchange-Benchmark als Physik-Orakel. Feuchte und Markierung folgen in Task_60–62.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_58 archiviert.
- **Serie Lüften:** Task_59 (dieser), Task_60 (Skalartransport, Markierung), Task_61 (Luftfeuchte), Task_62 (Galerie-Beispiel „Stoßlüften im Winter“).
- **Vorwissen:** Eine Fluid-Form mit dem Materialschlüssel des strömenden Fluids und eigener `initialTemperature` ist heute schon eine eigene Luftmasse, die strömt und sich mischt (Aufarbeitung 1.1, mit dem f64-Löser gemessen). Zwei Fallstricke: ein anderer Materialschlüssel lässt die Form ruhen (Fluidregel Task_31), und eine später gezeichnete Luftform überdeckt Wände (Zeichenreihenfolge). `scene.initialTemperature` ist Außen-, Bezugs- und Einströmtemperatur (Aufarbeitung 1.2).
- **Design:** Werkzeug „Luftmasse“ (Icon, Kürzel), gestrichelte Kontur mit Etikett, Hinweis „ruht“ sind nicht entworfen. Gestaltung per Delegation (Memory: Entscheidungen des Agenten, Sichtprüfung durch den Nutzer am Ende); Werte nur aus den zentralen Tokens, Ergänzung in `docs/design.md`.

## Umfang

**Gehört dazu:**

- **Werkzeug „Luftmasse“:** zieht ein Rechteck/Polygon auf; Material = `flowingFluid(doc)`, Einfügen **unter** alle vorhandenen Körper (Index 0 der Formliste), Anfangstemperatur im Inspector. Ohne Strömung in der Szene: Hinweis, dass Luftmassen erst mit Strömung mischen.
- **Darstellung:** Luftmassen als gestrichelte Kontur mit Etikett (Temperatur), keine Füllfarbe eines Körpers.
- **Hinweis** (Statusleiste/Inspector, kein Fehler): Fluid-Form ruht, weil ihr Material nicht das strömende Fluid ist; Aktion „Material auf strömendes Fluid setzen“.
- **Volumenstrom-Liniensensor:** Q⁺ = ∫max(u·n, 0) ds, Q⁻ = ∫max(−u·n, 0) ds in m²/s je Meter Tiefe (Aufarbeitung 6). f64-Auswertung + GPU (`sensors.wgsl`), Graph, CSV.
- **Lock-Exchange-Benchmark** (Aufarbeitung 7.6) als Validierungsfall: f64 240 × 16 ±6 % (schnell), 480 × 32 ±4 % (langsam), GPU 960 × 64 ±3 % gegen Fr = 0,574 (Härtel et al. 2000). In die Validierungsgalerie (`src/validation/`) aufnehmen.
- **„Fenster öffnet bei laufender Rechnung“** prüfen: anfangs geschlossener Raum (Fluidtasche ohne Auslass) → Scheibe löschen → Strömung setzt ein, ohne NaN, Temperaturfeld bleibt erhalten (Aufarbeitung 1.3, Punkt 5).
- Kommando-API/MCP: `shape.add` mit Vorgabe „Luftmasse“ (z. B. `kind: "airMass"`-Hilfskommando), `docs/api.md` neu erzeugen. i18n DE/EN, Kurzanleitung.

**Gehört nicht dazu:** Feuchte, Markierung (Task_60/61), Reservoir-Randzustand am Auslass (Folge-Task, Aufarbeitung 2 c2), eigenes Objekt „Anfangsbereich“ (zurückgestellt, Variante b).

## Research vorab

**Erledigt am 2026-12-16** (Fable 5.2, Aufwand hoch): [`docs/research/Task_59-luftaustausch-feuchte.md`](../../docs/research/Task_59-luftaustausch-feuchte.md). Für diesen Task relevant: Abschnitte 1, 2, 6 (Volumenstrom), 7.6, 7.8, 8, 10. Beim Start Code-Befunde aus Abschnitt 1 kurz gegenprüfen.

## Umsetzungsschritte

TDD: je Schritt zuerst die genannten Tests rot, dann Code.

1. **Lock-Exchange f64** (`tests/unit/sim/ref/lock-exchange.test.ts`): Szene nach Aufarbeitung 7.6 über `rasterizeScene` → `assembleProblem` → `flowProblemFromScene` → `stepCoupled`; Fr aus Frontlage im Fenster 5…15; T-Schranken und Energie. Erwartung: grün ohne Löseränderung (Benchmark), sonst Ursache suchen.
2. **Fenster öffnet** (f64): Test geschlossener Raum → Öffnung → endliche Felder, Fluss setzt ein.
3. **Volumenstrom-Sensor:** Typ in `src/core/scene/types.ts`, `validate.ts`, `sensors.ts`; Auswertung `src/sim/sensors/program.ts` + `sensors.wgsl`. Orakel: gleichförmige Kanalströmung U·H (exakt), Lock-Exchange Q⁺ = Q⁻ an der Mitte (Massenerhaltung, 10⁻⁶ relativ) und Plausibilitätsband 7.8.
4. **Luftmasse-Kommando** (`src/core/scene/create.ts`): reine Funktion `airMassShape(doc, geometry, T)` → Form mit `flowingFluid`, Einfügeposition 0; Tests: Material, Reihenfolge, Undo als ein Kommando.
5. **Hinweis ruhende Fluid-Form:** reine Funktion `restingFluidShapes(doc)` + Tests; Anzeige im Inspector/Status.
6. **Editor:** Werkzeug in `controller.ts`, `ToolBar.svelte`, Darstellung in `FieldView`/`view-draw.ts`, i18n.
7. **GPU-Benchmark** (`tests/browser/...`): 960 × 64 ±3 %; Validierungsgalerie-Eintrag.
8. **API/MCP, Doku:** `catalog.ts`, `npm run` für `docs/api.md`, `docs/scene-format.md`, `docs/user-guide.md` (+ `.en.md`: Luftmassen, Grenzen 2D/laminar aus Aufarbeitung 8), `docs/testing.md`, `docs/design.md`.

## Tests

Permanent in `tests/`. Sollwerte und Toleranzen: Aufarbeitung 7.6–7.8.

- Lock-Exchange: Fr = 0,574, f64 240 × 16 ±6 %, 480 × 32 ±4 % (langsamer Test, ggf. eigener Schalter wie andere lange Tests), GPU 960 × 64 ±3 %; T ∈ [T_kalt, T_warm] auf 10⁻⁹ K, Energie 10⁻¹⁰ relativ.
- Volumenstrom: Kanal exakt (10⁻¹² f64), Q⁺ = Q⁻ in geschlossenem Gebiet; Band 0,15 ≤ q/√(g′H³) ≤ 0,33 in der Anfangsphase.
- Luftmasse: Material = strömendes Fluid, Index 0, ein Undo-Schritt; Hinweis erkennt ruhende Fluid-Formen.

## Akzeptanzkriterien

- Alle neuen Tests grün, bestehende unverändert grün (bekannte Fehlschläge in `history.test.ts` ausgenommen).
- Nutzer kann im Editor Außenluft (Umgebung) und Raumluft (Luftmasse) mit getrennten Temperaturen anlegen, ein Fenster öffnen und den Austauschstrom messen.
- Lock-Exchange in der Validierungsgalerie, erreichte Werte in der Aufarbeitung (7.6) eingetragen.
- Doku aktualisiert (scene-format, api, user-guide DE/EN, testing, design).

## Offene Fragen / Annahmen

- Annahme: Außenzustand = Umgebung der Szene (`initialTemperature`), Außenzone als Teil des Gebiets mit `outlet`-Rändern (Aufarbeitung 2).
- Annahme: Gestaltung per Delegation, Sichtprüfung durch den Nutzer am Ende.

## Notizen zu diesem Task

## Abschluss-Checkliste

- [x] "Research vorab" geprüft und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests permanent in `tests/` und grün
- [x] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Kein Löseränderung nötig:** Der Lock-Exchange läuft mit dem bestehenden Boussinesq-Löser über den normalen Szenenpfad (Luftmasse = Fluid-Form mit eigener `initialTemperature`). Erreicht: f64 240 × 16 Fr 0,593, 480 × 32 0,566, GPU 960 × 64 0,563 (Soll 0,574). Läufer in `src/validation/lock-exchange.ts` (`runLockExchangeRef`, `runLockExchangeGpu`), Validierungsfall `lock-exchange`, Quelle `hartel`.
- **Luftmasse:** `src/core/scene/air-mass.ts` – `flowingFluid` (aus `sim/raster/shapes.ts` hierher verlegt, dort re-exportiert), `airMassFluid`, `isAirMass`, `addAirMass` (ID-Präfix L, Index 0), `restingFluidShapes`. Editor-Werkzeug `airMass` (Taste A) in `controller.ts` (Geste „draw“ mit `airMass: true`, Endkommando mit `index: 0`), API `shape.addAirMass`.
- **Volumenstrom-Sensor** `volumeFlow` (Präfix V, Linie wie heatFlux): Wert Q = Σ u·n·ds (m²/s je m Tiefe), Zusatzwert Q⁺ = Σ max(u·n, 0)·ds. Einheit `m²/s` bzw. `m³/h` (über `depth`). Für Task_60 (Skalar-Fluss) dieselbe Mittelpunktregel (`fluxSamples`) und `velocityAt` verwenden. Seitenfix: `sensorFromDrag` gab dem Anemometer vorher Rechteckgeometrie.
- **Fenster öffnet:** Nach dem Löschen der Scheibe neu rastern und neues Strömungsproblem; T-Feld übernehmen, Geschwindigkeit bei 0 starten (`tests/unit/sim/window-open.test.ts`). In der App geschieht das durch den normalen Neuaufbau bei Szenenänderung.
- **Mittellinie q*** = 0,239 im Band 0,15…0,33 (H = Kanalhöhe); netto 4·10⁻¹⁶ – die Projektion hält Masse exakt.
- **Grenzen** unverändert (Aufarbeitung 8): 2D, laminar; Austauschraten nur Größenordnung.
