# Tech-Stack und Architektur

> Wann lesen: vor Strukturänderungen, neuen Komponenten, neuen Abhängigkeiten oder GPU-Code.

## Tech-Stack

- Sprache: TypeScript 6 (strict, `noUncheckedIndexedAccess`). TypeScript 7 erst, wenn `svelte-check` es unterstützt.
- GPU: WebGPU mit direkt geschriebenem WGSL. Keine höheren GPU-Frameworks (Taichi, TypeGPU, Three.js) als Fundament – Begründung im Recherchebericht (`reports/`).
- Oberfläche: Svelte 5 (Runes) für Panels, Inspector, Graphen. Das Simulationsfeld (Canvas + WebGPU) ist frameworkunabhängig.
- Build: Vite 8 mit `vite-plugin-pwa` (Workbox). Desktop-Hülle: Tauri 2 (Rust, WebView2), seit Task_22.
- Typen für WebGPU: `@webgpu/types`.
- Video (Task_20): `mediabunny` (WebM-Muxer für WebCodecs, MPL-2.0, dynamisch geladen).
- MCP (Task_19): offizielles TypeScript-SDK v2 (`@modelcontextprotocol/server`, im Test `@modelcontextprotocol/client`), WebSocket-Server der Brücke mit `ws` (Node). Der Server läuft als eigener Node-Prozess (`dist-mcp/`), nicht im Browser-Bundle.

## Architektur

Strikte Schichten, Abhängigkeiten nur von oben nach unten:

1. **Kern** (`src/core/`): Dokumentmodell, Formen, Materialien, Randbedingungen, Einheiten, Serialisierung, Kommandos. Kein DOM, keine GPU.
2. **Simulation** (`src/sim/`): Löserschnittstelle mit zwei Implementierungen – GPU-Löser (WGSL) und CPU-Referenzlöser in f64 (`Float64Array`). Der Referenzlöser ist Testorakel und CPU-Fallback. Kein DOM.
3. **Visualisierung** (`src/render/`): Farbskalen, Isothermen, Pfeile, Partikel – WebGPU-Renderpässe bzw. Canvas-2D im CPU-Modus.
4. **Kommando-API** (`src/api/`, seit Task_18): Kommandokatalog mit Schema, Planer in simulierter Zeit, Skript-Sandbox. Kein DOM (außer dem Worker-Anschluss), keine GPU; die Anwendung bindet sich über die Schnittstelle `ApiHost` an.
5. **Oberfläche** (`src/ui/`): Svelte-Komponenten, Werkzeuge, i18n. Bedienaktionen laufen über die Kommando-API.

Leitlinien (verbindlich, Begründung in `reports/` und `Roadmap/README.md`):

- Das diskrete Leitungsschema (Indizes, Flächenleitwerte, Randtripel, feste Zellen, Bilanz) steht verbindlich in `docs/research/Task_04-referenzloeser-waermeleitung.md`, Abschnitt 3; CPU- und GPU-Löser setzen genau dieses Gleichungssystem um.
- Explizite Zeitschritte nur bis zur zellweisen Positivitätsgrenze `Δt ≤ min Cap_p/D_p` (nicht `ρc_pΔx²/(4k)`, das an Dirichlet-Rändern zu groß ist). Größere Schritte mit RKL2: `τ ≤ Δt_pos·(s²+s−2)/4` (nicht `s²/2`), Stufen in Zuwachsform; Aufarbeitung `docs/research/Task_05-gpu-waermeleitung-rkl2.md`.
- Löserschnittstelle `HeatSolver` (`src/sim/solver.ts`) für GPU (`GpuHeatSolver`) und CPU (`RefHeatSolver`): Problem setzen (Feld bleibt bei gleichem Gitter), Temperatur setzen, `setTimeStep(dt, "auto"|"explicit"|"rkl2")` plant Verfahren und Stufenzahl, `step(n)`, `readTemperature()`/`readEnergy()` asynchron. Folge-Löser (Konvektion, Strahlung, CPU-Modus) bauen darauf auf.
- GPU-Zustand f32 in Differenzform **mit Kompensationsterm** (θ = hi + lo, TwoSum in der letzten Stufe); ohne ihn verliert f32 bei vielen kleinen Schritten systematisch Energie (gemessen, Aufarbeitung Task_05, 3.1).
- Szenen sind ein unveränderliches Dokument (`src/core/scene/`), geändert nur über Kommandos mit Inversen (Undo/Redo); Dateiformat JSON v1 mit SI-Einheiten (`docs/scene-format.md`). Formen werden per Abstandsfeld in Teilzellen-Anteile gerastert (GPU, f64-Referenz auf der CPU): ρc_p volumengewichtet, k je **Halbzelle** (Laminat-Regel je Teilzelle, Reihe längs, parallel quer), Flächenleitwert = Reihenschaltung der Halbzellen; Quellen auf exakt P normiert. Aufarbeitung: `docs/research/Task_06-szenenmodell-rasterung.md`.
- Implizite/stationäre Systeme in Zuwachsform lösen (`Mδ = R(Tⁿ)`), globale Energie über eine Grobkorrektur entlang des Konstantvektors schließen (Aufarbeitung Task_04, Abschnitt 5). Konvergenz: f64 am normweisen Rückwärtsfehler, **GPU (f32) am relativen Fehler in der Energienorm** √(rᵀz/r₀ᵀz₀) mit wahrem Residuum in Flussform und Akzeptanz bis zur f32-Darstellungsgrenze (Aufarbeitung Task_11, 3.4).
- Gleichungssysteme auf der GPU mit dem generischen Mehrgitter-PCG `GpuMultigrid` (Task_11); grobe Ebenen nur bei Problemänderung neu aufbauen.

- Finite Volumen in Flussform; harmonisches Mittel der Leitfähigkeit an Flächen; jedes Gleichungssystem wird auf Toleranz gelöst, nie mit fester kleiner Iterationszahl.
- f32 auf der GPU in Differenzform (T − T_ref); Reduktionen paarweise; Endbilanzen in f64 auf der CPU.
- Kein Readback pro Teilschritt; Sensoren/Bilanz über kleinen Buffer und asynchronen Readback-Ring.
- Geräteverlust (`device.lost`) wird behandelt: alle GPU-Ressourcen neu erzeugen.
- WGSL-Shader liegen als `.wgsl`-Dateien neben dem TS-Modul und werden per `?raw` importiert.

## Code-Struktur (Stand Task_22)

| Pfad | Inhalt |
|---|---|
| `index.html`, `src/main.ts` | Einstieg: lädt Token-/Komponenten-CSS und mountet `src/ui/App.svelte`. |
| `src/core/units/units.ts` | **Einheitenmodul** (Task_08, kein DOM): Größen (Länge, Winkel, Temperatur, Leistung W/m bzw. W über die Szenentiefe, λ, ρ, c_p, h, q) mit Einheiten und Schreibvarianten, `parseQuantity` (DE/EN-Zahlformat, Einheit optional), `formatQuantityValue` (verlustfreie Rundreise mit 15 signifikanten Stellen), `toUnit`/`fromUnit`, `formatNumberLocale`. `src/ui/editor/units.ts` und `src/ui/i18n/format.ts` sind dünne Hüllen darum. |
| `src/core/materials/` | **Materialbibliothek** (Task_08): `materials.json` (Format `heat2d-material-library` v1, 69 Stoffe, Quelle je Wert), `library.ts` (`decodeLibrary` strenge Prüfung, `LIBRARY`, `searchMaterials`, `toSceneMaterial`, `matchLibrary`, `uniqueMaterialKey`), `markdown.ts` (erzeugt `docs/materials.md`). Achtung: Datei heißt bewusst nicht `library.json` – Vite löst `./library` sonst zur JSON-Datei statt zu `library.ts` auf. |
| `src/core/scene/` | **Dokumentmodell** (Task_06, kein DOM/GPU): `types.ts` (Szene, Formen mit stabilen IDs, Transformation, Material, Rolle, Randbedingungen), `geometry.ts` (analytische Fläche, Hüllrechteck, Polygonprüfung), `validate.ts` (`decodeScene`: Prüfung mit Pfad im Fehler), `commands.ts` (`applyCommand` → neues Dokument + inverses Kommando; add/delete/update/transform/reorder/updateScene/setMaterial/batch), `history.ts` (`SceneHistory`: Undo/Redo), `serialize.ts` (JSON v1, Einheiten, Migrationen), `examples/kupferstab.json` (Beispielszene der App); seit Task_09 Sensoren als Dokumentobjekte (`types.ts` `Sensor`, Kommandos `addSensor`/`deleteSensor`/`updateSensor`, `sensors.ts`: `sceneSensors`, `nextSensorId`, `physicsUnchanged`). |
| `src/sim/raster/` | **Rasterung** (Task_06): `shapes.ts` (Formdatensätze für CPU/GPU), `coverage.ts`, `sdf.ts`, `raster-cpu.ts` (f64-Referenz), `raster.wgsl` + `raster-gpu.ts` (`GpuRasterizer`, Zeilenbänder, Readback je Änderung), `fields.ts` (13 Werte je Zelle), `assemble.ts` (→ `ConductionProblem` mit `kHalf`, `T₀`, Quellenbericht), `region.ts` (Änderungserkennung), `compiler.ts` (`SceneCompiler`: hält die Felder, rastert nur geänderte Bereiche, stabile Quellen-Slots; seit Task_07 auch **Zusammenbau nur im Änderungsbereich** über `assembleRegion` – Ergebnis `update: {kind: "full"} | {kind: "region", region}`, im Bereichs-Pfad werden die Arrays des zuletzt gelieferten Problems an Ort und Stelle aktualisiert). |
| `src/sim/sensors/` | **Sensoren** (Task_09, kein DOM): `program.ts` (`compileSensors` → Programm in Zellkoordinaten, `evaluateSensorsCpu` f64-Referenz), `log.ts` (`SensorLog`: Zeitreihen mit fester Obergrenze, halbiert beim Überlauf; `downsampleMinMax` für die Darstellung), `csv.ts` (`sensorCsv`). |
| `src/sim/balance.ts` | **Energiebilanz und Genauigkeitsampel** (Task_09): `summarizeBalance(EnergyReport)` (Zu-/Abfuhr, Speicher, Rest, relativer Fehler, f32-Messgrenze), `accuracyVerdict` mit `ACCURACY_THRESHOLDS`, `minCellsAcrossBodies`. |
| `src/sim/initial.ts` | Anfangsbedingung heißer Fleck (rein; derzeit nur von Tests genutzt). |
| `src/sim/solver.ts` | **Löserschnittstelle** `HeatSolver`, `planTimeStep` (explizit bis `Δt_pos`, darüber RKL2 mit kleinster stabiler Stufenzahl, ab `IMPLICIT_FROM` = 10⁵·Δt_pos bzw. erzwungen Rückwärts-Euler), `setLinearTolerance`, `solveSteady` → `SteadyResult`, `steadyProgress`, `EnergyReport`. |
| `src/sim/modes.ts` | **Genauigkeitsmodi** (Task_11): Interaktiv/Genau mit Teilschrittfaktor, Löser-Toleranz und Ampelschwellen. |
| `src/sim/ref-solver.ts` | `RefHeatSolver`: f64-Implementierung der Schnittstelle (Orakel, Basis CPU-Modus Task_12); implizit und stationär über MGPCG. |
| `src/sim/ref/multigrid.ts` | **Mehrgitter f64** (Task_11): generischer Operator `MgLevel` (cap, s0, Flächengewichte, Maske), `fineLevel(Coefficients)`, Galerkin-Vergröberung 2×2 (`coarsenLevel`, Überkorrektur ½), Rot-Schwarz-GS, Restriktion/Prolongation, `MultigridPreconditioner` (symmetrischer V-Zyklus bis 1×1). `implicit.ts` nutzt ihn mit `{ multigrid: {} }`, `pcg.ts` hat dafür `precondition`/`onIteration`. |
| `src/sim/scenes.ts` | Benchmark-Szene (Kupferstab in PVC, Rasterung über Zellmittelpunkte) – nur noch für `step-rate.ts`, damit die Durchsatzmessungen vergleichbar bleiben; die App nutzt das Dokumentmodell. |
| `src/sim/ref/` | **f64-Referenzlöser Wärmeleitung** (Task_04), ohne DOM/GPU: `problem.ts` (Gitter, Stoffwertfelder inkl. optionaler Halbzellen-Leitfähigkeiten `kHalf` aus Task_06, Randbedingungen je Seite, feste Zellen; `createProblem` prüft), `coefficients.ts` (Flächenleitwerte `gx`/`gy` harmonisch, Randtripel `A`/`Tb`/`B`, `cap`), `operator.ts` (Netto-Wärmezufuhr `R_p`), `explicit.ts` (`maxStableDt`, `stepExplicit`), `implicit.ts` (`stepImplicit` Rückwärts-Euler, `solveSteady`), `pcg.ts` (Jacobi-PCG, Abbruch nur über Rückwärtsfehler, `ConvergenceError`), `energy.ts` (`storedEnergy`, `powerTerms`, `energyBalance`), `rkl2.ts` (Task_05: `rkl2Coefficients` inkl. Bilanzgewichte β, `rkl2Stages`, `rkl2MaxDt`, `stepRkl2`, `stepRkl2Balanced`). Schema verbindlich in `docs/research/Task_04-referenzloeser-waermeleitung.md`. |
| `src/sim/cpu/` | **CPU-Modus** (Task_12, kein DOM): `engine.ts` (`CpuEngine`: Szene → `SceneCompiler(CpuRasterBackend)` → `RefHeatSolver`; Modus, Sensorprogramm, `frame({steps, arrows})` → θ als `Float32Array`, Zeit/Schritte über Problemwechsel, Plan, Energiebilanz, Sensorwerte, Min/Max, Pfeilvektoren aus `fluxSampler`; `solveSteady` mit Fortschritt je Iteration und `restoreBeforeSteady`), `protocol.ts` (Nachrichten), `host.ts` (`createCpuHost`: Nachrichten strikt nacheinander an den Engine, Fehler als Nachricht, θ/Pfeile als Transferable), `worker.ts` (Modul-Worker, ein Thread, kein SharedArrayBuffer), `client.ts` (`CpuClient`: Promise-API im Haupt-Thread, `SingularProblemError` bleibt erkennbar), `limits.ts` (Gittergrenzen 128 beim Laden / 256 wählbar). |
| `src/sim/gpu/detect.ts` | WebGPU-Erkennung → `unsupported` / `no-adapter` / `error` / `ok` + `AdapterSummary` (Features `shader-f16`, `timestamp-query`, Limits). Navigator wird übergeben (testbar ohne DOM). |
| `src/sim/gpu/gpu-context.ts` | Adapter + Device, Geräteverlust: `onLost`/`onRestored`, Neuaufbau mit Wiederholversuchen; `dispose()` ohne Neuaufbau. |
| `src/sim/gpu/heat-solver.ts` + `heat.wgsl` | **GPU-Leitungslöser** (Task_05): Stufenkernel für explizit/RKL2 (ein Dispatch je Stufe, 12 feste Bind-Gruppen, Stufenparameter per dynamischem Uniform-Offset), Flussakkumulatoren für die Bilanz, `requestDiagnostics()` mit Ring aus Staging-Buffern, `encodeSteps(encoder, n)` für die Bildschleife. Implementiert `HeatSolver` und `FieldSource`. |
| `src/sim/gpu/face-flux.wgsl` | Flächenflüsse des FV-Schemas an beliebigen Punkten (`qx_at`/`qy_at`, Randtripel), seit Task_10 gemeinsam von Sensoren und Wärmestrompfeilen genutzt (wird vor `sensors.wgsl` bzw. `overlay-compute.wgsl` eingefügt; das einfügende Modul deklariert `prm`, `cell`, `bnd`, `theta`, `lo`). |
| `src/sim/gpu/sensor-probe.ts` + `sensors.wgsl` | **GPU-Sensorauswertung** (Task_09): eine Arbeitsgruppe (64 Threads) je Sensor, Ergebnis (Wert, Gewicht) in einen kleinen Buffer, Kopie in einen Ring aus 3 Staging-Buffern, `collect` liest asynchron. Eingänge über `GpuHeatSolver.sensorSource()` (θ, lo, Zellkoeffizienten, Randtripel). |
| `src/sim/gpu/reduce.ts` + `reduce.wgsl` | Paarweise Pyramiden-Reduktion (Summe, Energie, Randakkumulatoren, feste Zellen). |
| `src/sim/gpu/multigrid.ts` + `multigrid.wgsl` | **GPU-MGPCG** (Task_11), generisch: alle Ebenen in einem Operatorpuffer, alle Vektoren in einem Puffer (6,7 Floats je Zelle), Skalare/Reduktionen/Statistik in einem dritten; Vergröberung, V(3,3), CG-Schritte, Reduktionen und CG-Skalare als Kernel (kein Readback je Iteration), `encodeSolve` (festes Budget, eingefroren nach Konvergenz) bzw. `encodeBegin`/`encodeIterations`/`encodeFinish`/`encodeRestart`/`encodeDeflate` + `readStatus` (stationär in Aufträgen). |
| `src/sim/gpu/implicit.wgsl` | Brücke Leitungslöser ↔ Mehrgitter (Task_11): feinste Ebene aus `cell`/`bnd`, rechte Seite R(θ), θ += δ mit TwoSum, Bilanzakkumulation Δt·P(θⁿ⁺¹). In `GpuHeatSolver`: implizite Schritte in `encodeSteps`, `solveSteady`, `latestSolverStats`. |
| `src/sim/gpu/step-rate.ts` | Durchsatzmessung des Leitungslösers an der Testszene. |
| `src/sim/ref/flow.ts`, `flow-analysis.ts` | **f64-Strömung** (Task_13, Orakel): MAC-Gitter, `buildFlowGeometry` (Flächenanteile, Knotenarten, Geisterkoeffizienten der Haftbedingung, Druckoperator als `MgLevel` – dieselben Zahlen lädt die GPU hoch), `stepFlow` (Heun für MUSCL/van-Leer-Advektion + explizite Viskosität, inkrementelle Projektion über `MultigridPreconditioner` + PCG), Auslass mit Rückströmungsbehandlung, `flowTimeStep` (CFL); Auswertung: Problem aus Rasterfeldern, kinetische Energie, Divergenz, Stromfunktion, Kontrollvolumen-Kräfte, Nulldurchgänge. Aufarbeitung `docs/research/Task_13-stroemung-projektion.md`. |
| `src/sim/gpu/flow.ts` + `flow.wgsl` | **GPU-Strömung** (Task_13): `GpuFlowSolver` – je Teilschritt CFL-Reduktion → Δt **auf der GPU** (NaN-Sperre über das ganze Feld), zwei Heun-Stufen (eine Stufe in place), Divergenz → `GpuMultigrid` (Druck, V(2,2), festes Budget, eingefroren nach Konvergenz) → Korrektur, Uhr mit TwoSum; Mittelwertabzug bei singulärem Druck; `encodeSteps`/`encodeSpeed` (|u| für den Renderer, `speedSource`), `copyClock`/`parseClock` (asynchrone Uhr), `readState`/`readRows` (Tests, Kräfte). Bindungen je Einstiegspunkt über `layout: "auto"` (höchstens 8 Storage-Buffer je Kernel). |
| `src/sim/flow-scene.ts` | Szene → Strömungsproblem (Task_13): Fluid der Szene (`sceneFluid`: Hintergrund bzw. erstes Fluid; ρ, μ, c_p, k, β aus Datei oder Bibliothek), `flowProblemFromScene` (null ohne `scene.flow`), `sceneFans` (Formen mit Rolle `fan` → Rechteckgebiete, Task_14). |
| `src/sim/sun/position.ts`, `beam.ts` | **Sonne** (Task_17): Sonnenstand (NOAA/Meeus) und Projektion in den Schnitt; Direktstrahlung in Ereignis-Streifen mit Schatten, Glas und diffusen Reflexionsstößen (f64, im Worker). |
| `src/sim/thermostat.ts`, `src/sim/dynamics.ts` | **Thermostat** (Zweipunkt, PI mit Anti-Windup) und gemeinsame Logik der dynamischen Zellquellen für GPU- und CPU-Laufzeit (Task_17). |
| `src/sim/radiation/view-factors.ts` | **Sichtfaktoren und Radiosität** (Task_16, f64, geometrieunabhängig): deterministische Strahlen (Rang-1-Gitter in Ganzzahlarithmetik, u = sin φ gleichverteilt = 2D-Kosinusgesetz), Eimergitter mit DDA, Strecken-Schnitt (zugewandte Seiten bevorzugt), Lücken → nächstes Randstück der Austrittsseite; `viewFactors` (symmetrische Austauschlängen, ≤ 50 Sinkhorn-Schritte bis 10⁻⁴, Rest exakt auf die Diagonale → Reziprozität und Zeilensumme 1 exakt), `solveRadiosity` (Jacobi), `radiosityFlux` (q = J − H). |
| `src/sim/radiation/model.ts` | Szene → Strahlungsmodell (Task_16): Flächenstücke aus den analytischen Konturen (Ellipsen als Polygon, Beschnitt aufs Gebiet, nur Grenzen undurchsichtig ↔ durchsichtig, Besitzerprüfung gegen Doppelkanten), Randstücke je Seite (Umgebung/reflektierend), Außenflächen undurchsichtiger Randzellen, Zellgewichte; `radiationSources` (je Zelle Q = A (T_lin − T) + B), Stabilitätsgrenze je Bild, `RADIATION_MODES` (Interaktiv: Stück 4 Zellen, 128 Strahlen, 8 Sweeps; Genau: 2 Zellen, 512 Strahlen, 32 Sweeps). |
| `src/sim/radiation/worker.ts`, `client.ts` | Sichtfaktoren im Web Worker (nur der neueste Auftrag zählt, `radiationKey` = strahlungsrelevante Szenenteile + Modus). |
| `src/sim/gpu/radiation.ts` + `radiation.wgsl` | **Strahlung je Bild auf der GPU** (Task_16): Sammeln der Stücktemperaturen aus θ + lo, Jacobi-Radiosität warm gestartet, H, je Stück a/b, je Zelle (A, θ, B) in den Strahlungsbereich des Randpuffers `bnd` der Leitung (Zelleinträge hinter den 2(nx+ny) Randflächen; der Stufenkernel liest sie bei `Stage.rad` = 1 wie eine Randfläche – kein weiterer Storage-Buffer, Bilanzterm `radiation` über Diagnoseplatz 6). |
| `src/sim/ref/convection.ts` | **f64-Kopplung** (Task_14, Orakel): Flächenflüsse, Advektion der Temperatur (MUSCL, Flussform, Randbuchung), Auftrieb, Ventilatorkraft, `stepCoupled` (Kräfte → Strömungsschritt → Heun über Leitung + Advektion). `COUPLED_DT_FACTOR` = 0,8. Aufarbeitung `docs/research/Task_14-konvektion-kopplung.md`. |
| `src/sim/gpu/convection.ts` + `convection.wgsl` | **GPU-Kopplung** (Task_14): `GpuConvection.encodeSteps` – je Teilschritt Pass 1 (Δt, Kraftfeld `force` in `Node.force`, Strömungsstufen, Projektion, Uhr), Kopie Δt → τ-Uniform der Wärmestufen, Pass 2 (`faceflux`, `advect` + `GpuHeatSolver.encodeCoupledStage` je Heun-Stufe). `fanNodes` (Ventilator → Knotengewichte). Die Wärme-Bilanz läuft mit der Strömungsuhr (`setExternalClock`). |
| `src/sim/regime.ts` | Kennzahlen Pr, Ra, Re, Gr, Grenzschicht in Zellen, Regime (laminar / unteraufgelöst / turbulent), Boussinesq-Warnung, Nusselt an Messlinien (Task_14). |
| `src/render/colormap.ts` | Farbskalen-Stützstellen (inferno, viridis, cividis, Wärmebild; aus `docs/design.md`, per Test geprüft), 256er-LUT, CSS-Verlauf `colormapGradient`. |
| `src/render/scale.ts` | **Skalenlogik** (Task_10, kein DOM/GPU): `lutIndex`/`colorAt` (= Shader-Formel), schöne Schritte/Ticks (1-2-5), `autoRange` (automatische Grenzen in der Anzeigeeinheit, Mindestspanne 10 K), `autoIsoStep`/`isoLevels`, `arrowSpacingCells`/`arrowLength` (linear oder log über 3 Dekaden), `legendModel`, `formatFlux`. |
| `src/render/field-2d.ts` | **Darstellung ohne WebGPU** (Task_12): `fieldToRgba` (Feld → ImageData mit `lutIndex` wie `field.wgsl`), `isothermSegments` (Marching Squares auf den Zellmittelpunkten, Sattel über den Mittelwert), `overlayLevels`, `drawOverlay2d` (Isothermen und Pfeile als Canvas-2D-Pfade, Maße und Deckkraft wie `overlay.wgsl`, Farben aus `--overlay-ink`/`--overlay-halo`). Pfeilraster `arrowWindow`/`arrowMaxCssPx` liegt seit Task_12 gemeinsam für GPU und CPU in `scale.ts`. |
| `src/render/field-renderer.ts` + `field.wgsl` | Render-Pass: liest den Feld-Storage-Buffer (`FieldSource`, Ping-Pong-Paar) direkt, LUT als 256×1-Textur (seit Task_10 wechselbar: `setColormap`). |
| `src/render/flow-overlay.ts` + `flow-overlay.wgsl` | **Strömungs-Overlays** (Task_15): `FlowOverlay` – Tracer (RK2, Zeit aus der Strömungsuhr auf der GPU, Neusetzen im Fluid) und Stromlinien (Saatraster), achromatisch in den Overlay-Canvas über `FieldOverlay`. |
| `src/ui/time-control.ts` | Zeit-Betriebsarten und Zeitraffer (Task_15): `TimeMode`, `SpeedSetting`, `SpeedGovernor`. |
| `src/render/overlay.ts` + `overlay-compute.wgsl` + `overlay.wgsl` | **Feld-Overlays** (Task_10): `FieldOverlay` rechnet je Bild Min/Max des Felds (ordnungserhaltende u32-Schlüssel, atomicMin/Max) und die Wärmestromvektoren an den sichtbaren Pfeilorten (Flächenflüsse aus `face-flux.wgsl`, größter Betrag per atomicMax), zeichnet Isothermen (Vollbild-Pass, Abstand |f − round f|/|∇f| in Pixeln) und Pfeile (instanziert, Abstandsfeld) in Bildschirmauflösung auf einen eigenen Canvas (vormultipliziertes Alpha); Statistik über einen Ring aus 3 Staging-Buffern asynchron. |
| `src/ui/sim-runtime.ts` | rAF-Schleife: Superschritte je Bild + Rendern in einem Command-Buffer, neue Arbeit erst nach `onSubmittedWorkDone`; Frame-Budget (`frame-budget.ts`, 12 ms GPU-Zeit) regelt die Schritte je Bild; Energiediagnose asynchron je 0,5 s; Neuaufbau nach Geräteverlust. Szene als Dokument: `setScene(doc)` rastert asynchron auf der GPU (nur Änderungen, immer nur der neueste Stand – Zwischenstände beim Ziehen entfallen, solange eine Rasterung läuft) und ruft bei gleichem Gitter `GpuHeatSolver.updateRegion` (nur geänderte Zeilenabschnitte hochladen, bitgleich zu `setProblem`), sonst `setProblem` (Feld bleibt); simulierte Zeit und Schrittzahl zählt die Laufzeit über Problemwechsel hinweg (`simTime`, `stepCount`, Echtzeitfaktor; Löserzeit beginnt je `setProblem` bei 0); `loadScene` setzt nach dem Laden auf t = 0; RKL2 mit τ = 27·Δt_pos (s = 10); „Reset auf t = 0“ setzt das energietreue `T₀` der Szene. Seit Task_09: Sensorauswertung im selben Auftrag wie die Schritte jedes Bildes (Szenensensoren + Fühler „T unter dem Zeiger“), Verlauf in `runtime.log`, Änderungen nur an Sensoren/Name/Tiefe ohne Neu-Rasterung (Bilanz läuft weiter), Testhaken `injectBalanceErrorForTest`. Seit Task_10: `setVisual(Visual)` (Farbskala, Bereich in K, Isothermen, Pfeile, Statistik), `setOverlayLayout` (Viewport und Feldrechteck in CSS-px, dpr), Overlay im selben Auftrag nach dem Feld-Render-Pass, Feldstatistik als `RuntimeStats.field`. |
| `src/api/` | **Kommando-API** (Task_18): `catalog.ts` (einzige Quelle aller Kommandos: Name, Gruppe, Beschreibung, Parameterschema, Rückgabe, Beispiel, Ausführung), `schema.ts` (Prüfung mit Pfad, Größen über das Einheitenmodul, `toJsonSchema` für MCP), `errors.ts` (`ApiError`: invalid_params, unknown_command, rejected, unavailable, internal), `host.ts` (`ApiHost`, `ApiStats`), `api.ts` (`HeatApi`: `call`/`callSync`/`list`, `onFrame`/`onTimeReset`), `scheduler.ts` (`SimScheduler`), `markdown.ts` (→ `docs/api.md`), `script/` (Sandbox: `runtime.ts` Worker-Seite, `host.ts` `ScriptHost` Hauptthread, `worker.ts`, `worker-connector.ts`, `protocol.ts`). |
| `vite.config.ts`, `src/ui/pwa.ts`, `public/icons/` | **PWA** (Task_22): Manifest, Service Worker mit Vorab-Cache aller Build-Dateien, Update-Hinweis („Neu laden“), Icons aus dem Logo. Basis-Pfad über `HEAT2D_BASE` (GitHub Pages: `/Heat2D/`). |
| `src-tauri/`, `src/ui/desktop.ts` | **Desktop-App** (Task_22, Tauri 2): Fenster 1440 × 900, Installer NSIS/MSI mit WebView2-Bootstrapper, Rauchtest `heat2d.exe --smoke=<datei>` (Rust-Befehle `smoke_mode`/`smoke_done`). |
| `.github/workflows/`, `scripts/third-party-licenses.mjs` | CI (Lint, Typen, Unit-Tests, Builds) und Veröffentlichung auf GitHub Pages; Lizenzliste der ausgelieferten Pakete. |
| `src/gallery/examples.ts` | **Beispielgalerie** (Task_21): 12 eigene Szenen in fünf Kategorien (`src/core/scene/examples/*.json`, nur Bibliotheksmaterialien, jeder Körper ≥ 10 Zellen) mit Titel und Erklärung DE/EN. |
| `src/validation/` | **Validierung** (Task_21), eine Quelle für Testsuite und Validierungsgalerie: `references.ts` (Sollwerte mit Quelle, reine Daten), `iso10211.ts` (Normpunkt-Auswertung, Lauf auf der GPU), `convection.ts` (de Vahl Davis, Rayleigh-Bénard, Konjugation), `flow.ts` (Hohlraum, DFG 2D-2), `radiation.ts` (Sichtfaktor-Geometrie), `cases.ts` (`VALIDATION_CASES`, `judge`, `tolFor`). Die `*.bench`-Tests rufen dieselben Läufe auf. |
| `src/core/scene/share.ts`, `src/sim/field-export.ts`, `src/ui/field-image.ts`, `src/ui/video.ts`, `src/ui/components/ShareDialog.svelte` | **Teilen und Export** (Task_20): Link im URL-Fragment (deflate-raw, Base64url, Grenze 32 000 Zeichen), Einbettung `?embed=1`, Feldexport CSV/VTK, PNG mit Legende (`fieldPngWithLegend`, Farbskala und Ticks aus `legendModel`, Farben aus den Tokens der Ansicht), Video (WebCodecs + Mediabunny als WebM, sonst MediaRecorder), Dialog „Teilen und exportieren“. |
| `src/mcp/` | **MCP-Server** (Task_19, Node, gebaut mit `npm run build:mcp` nach `dist-mcp/main.js`): `tools.ts` (Werkzeuge 1:1 aus dem Katalog, Ergebnis → MCP-Inhalt, Bilder als image), `server.ts` (Low-Level-`Server` des offiziellen SDK v2, `@modelcontextprotocol/server`), `bridge.ts` (`AppBridge`: WebSocket-Server auf 127.0.0.1 mit Origin-Prüfung und Zustimmungs-Handschlag, `ws`), `main.ts` (stdio, `HEAT2D_MCP_PORT`, `HEAT2D_MCP_ORIGINS`). App-Seite: `src/api/mcp-link.ts` (`McpLink`), `src/api/mcp-protocol.ts`; kopflose App `src/api/headless-host.ts` (CPU-Rechenkern ohne DOM, Tests). |
| `src/core/scene/create.ts`, `src/core/materials/assign.ts`, `src/sim/metrics.ts` | Von Editor und API gemeinsam genutzt (Task_18): freie Form-IDs und Polygon-Lage, Material zuweisen als Kommando, Kennzahlen der Strömung und Genauigkeitsampel. |
| `src/ui/runtime.ts`, `src/ui/cpu-runtime.ts` | **Laufzeit-Schnittstelle** `Runtime` (Task_12) mit `SimRuntime` (WebGPU) und `CpuRuntime` (CPU-Modus): gleiche Methoden, gleiche `RuntimeStats` (neu `framesPerSecond`, `backend`). `CpuRuntime` hält höchstens einen Bild-Auftrag beim Worker, regelt die Schritte je Bild über die gemessene Rechenzeit im Worker (12-ms-Budget), zeichnet Feld (`putImageData` in Gittergröße) und Overlays (2D-Kontext auf `.ed-overlay-gl`) in der rAF-Schleife, übernimmt immer nur die neueste Szene und verwirft ein „stationär lösen“, dessen Abbruch erst nach dem Lösen ankam (`restore`). |
| `src/ui/editor/` | **Editor-Logik ohne DOM** (Task_07): `viewport.ts` (Welt m, y oben ↔ Bildschirm px; Einpassen, Zoom am Zeiger 5…6400 %), `controller.ts` (`EditorController`: Zeiger-Gesten Maus/Stift/Touch als Zustandsautomat – Zeichnen Rechteck/Ellipse/Polygon, Auswahl, Verschieben, Skalieren an 8 Griffen, Drehen außerhalb der Ecken, Hand, Zoom, Pinch/Zwei-Finger-Schwenk; Live-Vorschau über `host.preview(doc)`, genau ein Kommando beim Loslassen), `shape-ops.ts` (Treffer, Griffe, Skalieren/Drehen im lokalen System), `units.ts` (mm/°/°C/W/m ↔ SI, Eingaben mit Einheit, Fangraster 1-2-5), `shortcuts.ts` (Tastaturkürzel), `layout.ts` (Breakpoints); seit Task_08 `materials.ts` (Bibliotheksmaterial zuweisen, eigene Materialien – je ein Kommando) und `boundary.ts` (Randtyp-Wechsel mit Vorgaben, Umgebungstemperatur). |
| `src/ui/App.svelte`, `src/ui/components/` | Editor-Hülle in vier Breakpoints (desktop, compact, tablet-l mit Rail/Sheet, tablet-p mit Zeitleiste/Dock/Bottom-Sheet), Kopfleiste (Menüs Datei/Bearbeiten, Undo/Redo, Zeitsteuerung mit simulierter Zeit), `FieldView` (Feld mit Zoom/Schwenk, SVG-Overlay der Konturen, Auswahlrahmen, Polygon-Entwurf, Maß-Chip), Inspector (Objekt/Szene, `UnitInput`, `NumSlider`, Design-Dropdown `Select` statt nativer Selects), unteres Panel (seit Task_09 `MeasurePanel.svelte`: Sensorliste, `SensorGraph.svelte`, Energiebilanz mit Ampelkriterien), Statusleiste; seit Task_08 `MaterialLibrary.svelte` (modaler Dialog: Suche, Kategorien, Quellen je Wert, Zuweisen, eigene Materialien), Szenen-Tab mit Tiefe, Hintergrund, Rändern je Seite und Anzeigeeinheiten (`src/ui/display-units.ts`, gespeichert unter `heat2d.units`); seit Task_10 Ansicht-Leiste mit Farbskala, Schaltern (`Switch.svelte`) und Anzeigeoptionen (`ViewOptions.svelte`), Legende (`Legend.svelte`) und Ansichtseinstellungen (`src/ui/view-settings.ts`: `ViewSettings`, gespeichert unter `heat2d.view`, `resolveVisual`). `App.svelte` hält `SceneHistory`, Auswahl, Ansicht, Zwischenablage und die Vorschau während Gesten (`preview ?? doc` geht live an die Laufzeit). |
| `src/ui/measure/` | Task_09, kein DOM: `graph.ts` (Graph-Modell: Zeitfenster, Achsen 1-2-5, Temperatur links/Leistung rechts), `format.ts` (Sensorwerte, Leistungen, Prozent in Anzeigeeinheiten). `src/ui/download.ts`: Text als Datei herunterladen (CSV). |
| `src/ui/scene-file.ts` | Laden/Speichern von Szenendateien (File System Access API, sonst Download/`<input type="file">`). |
| `src/ui/i18n/` | `de.ts` (Referenz-Schlüssel), `en.ts`, `translate.ts`, `format.ts` (Zahlen/Einheiten). |
| `src/ui/theme/` | `tokens.css` (zentrale Token-Datei), `components.css`, `editor.css` (wörtlich aus dem Design), `app.css`, `theme.ts`. |

## Auslieferung (Task_22)

- **Web/PWA:** GitHub Pages (Entscheidung des Nutzers) unter <https://sphaerox.github.io/Heat2D/>, gebaut vom Workflow `pages.yml` mit `HEAT2D_BASE=/Heat2D/`. Service Worker: Vorab-Cache aller Dateien (`globPatterns`, bis 12 MB je Datei), `clientsClaim` (offline ab dem ersten Besuch), Update erst nach „Neu laden“ (`registerType: "prompt"`, kein `skipWaiting`). In Tauri und im Entwicklungsserver kein Service Worker.
- **Desktop:** Tauri 2 lädt `dist/` in WebView2 (Chromium, WebGPU – geprüft per Rauchtest: GPU-Modus, ISO 10211 Fall 1 auf der GPU). Dateien öffnen/speichern über die File System Access API von WebView2 (native Dialoge), daher keine Tauri-Dateiplugins. Installer unsigniert (Signaturweg offen). Der MCP-Server läuft auf dem Desktop wie im Browser als eigener Node-Prozess (`node dist-mcp/main.js`, Tauri-Origins erlaubt); kein gebündelter Sidecar.
- **Lizenzen:** Heat2D MIT; ausgelieferte Pakete in `THIRD_PARTY_LICENSES.md` (generiert), darunter MPL-2.0 (Mediabunny, einige Servo-Crates) unverändert.

## Galerie und Validierung (Task_21)

- **Eine Quelle:** Sollwerte (`src/validation/references.ts`) und Läufe (`src/validation/*.ts`) nutzen die Testsuite (`*.bench.test.ts`, `heat-implicit.test.ts`, `view-factors.test.ts`; `tests/helpers/iso10211.ts` reicht nur weiter und behält die unabhängige analytische Lösung) und die Galerie (`GalleryDialog.svelte`, Datei → Galerie und Validierung). `tests/unit/gallery/validation.test.ts` prüft die Identität.
- **Galerie-Szenen:** Bibliotheksmaterialien, jeder Körper ≥ 10 Zellen, 100 Schritte ohne Warnung der Genauigkeitsampel (CPU-Rechenkern in Node, GPU in der App). Dafür wurden „Heizkörper unter dem Fenster“ (Fenster, Brüstung und Heizkörper 5 cm statt 3 cm, weiter 256²), „Kanal mit Hindernis“ (1024 × 256) und „Kühlkörper mit Ventilator“ (Rippen 4 mm, 512 × 208) feiner aufgelöst. „Haus in der Sonne“ bleibt Menü-Beispiel (Glas 2 Zellen; 10 Zellen bräuchten 1250 Zellen Breite).
- **Validierungsgalerie:** Fälle mit Soll, Toleranz (je Modus wie die Testsuite, `tolFor`), Quelle und Laufzeit; Läufe auf dem GPU-Gerät der App mit Fortschritt und Abbruch; Strömungsfälle immer im Modus „Genau“. Im CPU-Modus nur der Sichtfaktor-Fall.

## Teilen, Einbetten, Export (Task_20)

- **Link:** Szenendatei → `CompressionStream("deflate-raw")` → Base64url → `#s=…`; Start der App liest das Fragment (`decodeShareFragment`, Fehler als Datei-Toast). Skripte sind nicht Teil der Szene und laufen nie automatisch.
- **Einbettung:** `?embed=1&controls=…&sensors=…` → Layout `ed--embed` (nur Feld mit Legende, optional Zeitsteuerung oben und Messbereich unten), Werkzeug „Hand“ (Feld nur verschieben/zoomen), keine Menüs, Kürzel, Toasts zu Genauigkeit/CPU, keine Skriptkonsole und keine KI-Verbindung.
- **Video (Entscheidung):** MediaRecorder liefert in Headless-Chromium keine Daten; deshalb WebCodecs (`VideoEncoder`, VP9, sonst VP8) mit dem Muxer **Mediabunny** (MPL-2.0, nur als unveränderte Abhängigkeit, dynamisch nachgeladen) zu WebM, MediaRecorder nur als Rückfall ohne WebCodecs. Aufnahme: Feld-Canvas je Bild (Wandzeit-Takt) in ein 2D-Canvas kopieren (längere Seite 1024 px), da `captureStream` auf WebGPU-Canvas nicht überall Bilder liefert.
- **Export-Grenzen:** PNG und Video zeigen das Feld (PNG mit Legende), ohne Isothermen/Pfeile/Tracer; Feldexport nur Temperatur.

## KI-Verbindung über MCP (Task_19)

- **Transport (Entscheidung):** lokale Node-Brücke statt Tauri-Sidecar – funktioniert für Browser und Desktop gleich; der MCP-Client startet `node dist-mcp/main.js` (stdio), die App verbindet sich per WebSocket mit `127.0.0.1:47821`. Einrichtung: [`mcp.md`](mcp.md).
- **Sicherheit:** nur Loopback; Origin-Liste (lokale Adressen, Tauri, `HEAT2D_MCP_ORIGINS`), damit fremde Webseiten im selben Browser sich nicht als App ausgeben; Handschlag mit `consent: true`, den nur der Dialog nach Klick auf „Verbinden und erlauben“ sendet; ohne Verbindung lehnt der Server jeden Aufruf ab. Eine App-Verbindung, eine neue ersetzt die alte. Zeitüberschreitung 10 min je Aufruf.
- **Bild:** Kommando `view.image` → `ApiHost.image` → `Runtime.readField` (GPU: `readTemperature`, CPU: letztes Bild) → `fieldPng` (`src/ui/field-image.ts`, gleiche Farbskala und gleicher Bereich wie die Anzeige, OffscreenCanvas).
- **Zeit:** `sim.runFor` zählt ab der Planerzeit (`SimScheduler.time`, nach Reset/Laden sofort aktuell), nicht ab dem ggf. veralteten Laufzeitstand.

## Kommando-API und Skriptkonsole (Task_18)

- **Ein Katalog, drei Nutzer:** Oberfläche (`App.svelte` implementiert `ApiHost`; Bearbeitungen, Undo/Redo, Start/Pause/Schritt/Reset, Modus, Zeitraffer, Zeit-Betriebsart und „Stationär lösen“ gehen über `api.callSync`/`api.call`), Skriptkonsole und (Task_19) MCP. Bearbeitungen sind Kommandos des Dokumentmodells (ein Schritt der Historie), Laufzeit-Aktionen und Abfragen nicht. Ergebnisse sind klonbar (`ApiHost.stats()` liefert einen `$state.snapshot`).
- **Planer in simulierter Zeit:** `SimScheduler` (einmalig/periodisch, Auslösen mit der geplanten Zeit, Halten während asynchroner Aufgaben, Neuaufsetzen bei Reset/Laden). Die Grenze geht über `Runtime.setTimeLimit` an die Laufzeit: CPU-Rechenkern volle Schritte + verkürzter letzter Schritt (`splitToLimit`, exakt in f64); GPU ungekoppelt ebenso (verkürzter Schritt in einem eigenen Bild, weil der Schritt-Uniform je Auftrag gilt); GPU gekoppelt über eine Zeitgrenze im Strömungs-Uniform (`tend_hi/lo`, `cfl_final` kappt Δt, danach Δt = 0 – Feld und Uhr stehen). Grund: Ereignisse sollen unabhängig von der Bildrate genau bei ihrer Zeit feuern und dort messen.
- **Sandbox:** Skripte (async-Funktionsrumpf) laufen im Web Worker; verdeckte Namen als Parameter (`SHADOWED`), im Worker zusätzlich Netzwerk-/Nachrichten-Globals aus Global und Prototypen entfernt (auch `Function("return this")()` findet nichts), `import()` abgelehnt. Grenze: `eval` könnte `import()` zusammensetzen – für lokale Skripte des Nutzers akzeptiert, für fremde Skripte (Teilen, Task_20) nicht ausführen ohne Zustimmung. Aufgaben halten die Simulation höchstens 10 s Wandzeit; „Stopp“ beendet den Worker.

## Sonne und Thermostat (Task_17)

- **Sonne:** `src/sim/sun/position.ts` (Sonnenstand nach dem NOAA-Rechner in Meeus-Form, geometrisch; Projektion in den senkrechten Schnitt: Profilwinkel β, G₂D = DNI·√(1 − cos²h·sin²(A − ψ))). `src/sim/sun/beam.ts` (`sunDeposit`): Parallelbündel in Ereignis-Streifen (Grenzen = projizierte Endpunkte aller Flächenstücke, ≤ 1 Zelle breit), je Streifen ein Strahl mit Leistung = G·Breite → Bilanz exakt und gitterunabhängig; Absorption am Fußabdruck exakt nach Zellen geschnitten; Glas je Körperdurchquerung (α_s, τ_s, ρ_s), Weg im Glas per Materialabtastung; diffuse Reflexion als kurzwellige Stoßfolge über die Sichtfaktoren aus Task_16, Rest absorbiert. Ergebnis: Zellquellen S je 1 W/m², skaliert mit G₂D(t). Gerechnet im Strahlungs-Worker (`src/sim/radiation/protocol.ts`: Modell im Cache, Deposition je Profilwinkel); Neuberechnung bei |Δβ| ≥ 0,5° (Genau 0,25°). Das Strahlungsmodell wird gebaut, sobald Flächenstrahlung **oder** Sonne in der Szene ist (`radiationModelDoc`: ohne Strahlung ringsum Umgebung; die langwellige Radiosität läuft dann nicht).
- **Thermostat:** `src/sim/thermostat.ts` (`ThermostatController`: Zweipunkt mit Hysterese, PI mit Klemmen als Anti-Windup), `src/sim/dynamics.ts` (`ThermostatBank` je Wärmequelle, `sunNow`, `combineSources`, Zeitgrenzen). Regler je Bild auf der CPU mit dem letzten Sensorwert (GPU 0–1 Bild verzögert, CPU-Modus im Worker); Stellgröße u wirkt als Korrektur (u − 1)·q·V der geregelten Quelle (die statische Quelle bleibt im Problem; Zellzuordnung `AssembledScene.heaterCells`).
- **Dynamische Zellquellen:** Strahlung (A, B), Sonne (G·S) und Regelkorrektur gehen gemeinsam über den Zellbereich des Randpuffers; GPU: `GpuRadiation` (Radiosität → dichter Zwischenpuffer, Kernel `combine` schreibt je Bild alle Zellen), CPU: `combineSources` → `RefHeatSolver.setRadiationSources`. Bilanzterm `supplied.radiation` = alle dynamischen Zellquellen.
- **Zeitgrenzen je Bild:** Strahlung ½·min C/A, Thermostat 10 s, Sonne mit Tagesgang 120 s (Genau 60 s); die Grenze kürzt auch die **Schrittlänge** des Leitungslösers (`limitedStep`), sonst wären RKL2-Superschritte grober Gitter (Ziegel, 4-cm-Zellen: ≈ 5,7 h) länger als die Grenze.
- **„Stationär lösen“** gesperrt mit Strahlung, Sonne oder Thermostat.

## Flächenstrahlung (Task_16)

- **Modell:** grau, diffus, undurchsichtige Festkörper, durchsichtige Fluide; Radiosität mit Sichtfaktoren aus Strahlen gegen die analytischen Konturen (nicht das Zellraster: kein Treppenfehler). Verbindlich: [`research/Task_16-flaechenstrahlung.md`](research/Task_16-flaechenstrahlung.md).
- **Ablauf:** Szenenänderung → `radiationKey` geändert → Sichtfaktoren im Worker (`RadiationClient`, Interaktiv bei 512² ≈ 37 ms) → `GpuRadiation.setModel`. Je Bild vor den Schritten: `GpuRadiation.encode` (Sammeln → Jacobi → Zellquellen), danach die Leitungs- bzw. gekoppelten Schritte; die Quellen gelten für das ganze Bild (Eigenemission linearisiert in jeder Stufe, Einstrahlung um ein Bild verzögert).
- **Stabilität:** simulierte Zeit je Bild ≤ ½ min C_c/A_c, A_c bei 1,1 × der höchsten Szenentemperatur (`radiationDtLimitAt`); `SimRuntime`/`CpuEngine` begrenzen die Schritte je Bild entsprechend (Statusleiste zeigt die Grenze im Tooltip).
- **Abweichung vom Plan:** Sichtfaktoren nicht per GPU-Raycasting, sondern im Worker in TypeScript – gemessen schnell genug (Interaktiv 256²/512²: 16/37 ms, Akzeptanz < 100 ms), die Nachbehandlung (Symmetrie, Zeilensummen) läuft ohnehin auf der CPU, und die Oberfläche bleibt frei. Die Radiosität je Bild läuft auf der GPU (braucht das GPU-Temperaturfeld).
- **Grenzen:** implizite Schritte und „stationär lösen“ kennen den Strahlungsterm nicht → mit Strahlung ist „stationär lösen“ gesperrt, die Laufzeit nutzt nur RKL2/explizit/gekoppelt. CPU-Modus: gleiche f64-Routinen im CPU-Worker.

## Strömungsvisualisierung und Zeitraffer (Task_15)

- **Tracer/Stromlinien:** `src/render/flow-overlay.ts` + `flow-overlay.wgsl` (`FlowOverlay`). Rechnung in Gruppe 0 (Uniform, U, V, Fluidanteile je Zelle, Strömungsuhr, Partikel, Zeitbezug, Linienpunkte), Zeichnen in Gruppe 1 (getrennt, damit sich die Bindungen der Auto-Layouts nicht überschneiden). Tracer: RK2-Mittelpunktregel mit Teilschritten ≤ ½ Zelle (höchstens 16), Δt = Fortschritt der Strömungsuhr seit dem letzten Bild **auf der GPU** (kein Readback; `tracers_time` merkt die Uhr), Neusetzen zufällig (PCG-Hash) im Fluid bei Festkörper (Fluidanteil < ½), Gebietsrand oder Ende der Lebensdauer (Basis = ⅕ Gebietsquerung bei |u|max, 2…20 s). Stromlinien: je Saatpunkt 64 Punkte vorwärts/rückwärts entlang der normierten Geschwindigkeit (RK2, 0,6 Zellen). `SimRuntime` zeichnet sie nach `FieldOverlay` in denselben Overlay-Canvas (`loadOp: "load"`). Kosten bei 6000 Partikeln + 22² Linien vernachlässigbar (E2E: 60 Bilder/s mit beiden Overlays im Strömungsbeispiel).
- **Wirbelstärke:** `flow.wgsl` `vorticity` (zentrale Differenzen der Zellmitten-Geschwindigkeiten) und Max-Reduktion `fmax_partial/fmax_final` → `FlowClock.fieldMax` (Uhr-Index 7); `GpuFlowSolver.encodeField(enc, "speed" | "vorticity")`.
- **Anemometer:** `SENSOR_KIND.anemometer` = 3, bilinear je MAC-Komponente (`velocityAt`, gleiche Formel in `sensors.wgsl`, Bindungen 7/8 = U/V; ohne Strömung ein Null-Puffer). `evaluateSensorsCpu`/`GpuSensorProbe.collect` liefern Betrag und (`aux`) Richtung.
- **Zeit-Betriebsarten:** `src/ui/time-control.ts` (`TimeMode` transient | conduction, `SpeedSetting` 1/10/100/1000/max, `SpeedGovernor`: Schritte je Bild aus Ziel-Echtzeitfaktor × Wandzeit, Rückstand nur innerhalb des Bildbudgets, Wandzeit je Bild ≤ 0,1 s). `Runtime.setTimeMode/setSpeed` in beiden Laufzeiten. **Leitungs-Zeitraffer** (`SimRuntime`): Kopplung aufgelöst (`disposeConv(true)`, Zeit übernommen), Strömung steht (kein Teilschritt, Feld und Tracer eingefroren), Wärme läuft mit `GpuHeatSolver.encodeSteps` (RKL2-Superschritte des Modus); zurück auf transient koppelt neu (Strömungsuhr ab dem aktuellen Stand). Entscheidung: die eingefrorene Strömung **transportiert keine Wärme** (Advektion aus), weil große Leitungsschritte die CFL-Grenze der Advektion um Größenordnungen überschreiten würden; die Oberfläche sagt das ausdrücklich („nur Leitung“). Das Frame-Budget wird nur aus voll genutzten Bildern nachgeführt.

## Konvektion (Task_14)

- **Kopplung immer, wenn Strömung:** `SimRuntime` erzeugt zu Wärmelöser + Strömungslöser ein `GpuConvection`; je Bild laufen nur noch gekoppelte Teilschritte (keine separaten Wärmeschritte). Simulierte Zeit = Strömungsuhr; Schrittzähler = gekoppelte Teilschritte; „Stationär lösen“ gesperrt (nur Leitung).
- **Zeitschritt:** Δt = min(CFL, viskos, 0,8·Δt_pos der Leitung, √(CFL·h/|a|max)) – expliziter Leitungsschritt je Teilschritt (Heun ungesplittet → exakter stationärer Zustand). Das **Beschleunigungskriterium** (seit Task_17, Befund am Beispiel „Haus in der Sonne“) begrenzt Δt durch die Auftriebsbeschleunigung a = gβ(T − T_b): ruhende Luft mit großem Temperaturunterschied wurde sonst in einem langen Schritt (0,8·Δt_pos ≈ 10 s bei 4-cm-Luftzellen) weit über CFL ½ beschleunigt und explodierte. GPU: Kernel `force_buoy` schreibt den Auftrieb **vor** der CFL-Reduktion in die Knoten, `cell_rate` nimmt √(CFL·|a|/h) als Rate hinzu; Ventilatoren (`force`, κ = ½/Δt) danach. f64: `coupledTimeStep`. Leitungsdominierte Szenen mit Metallen laufen dadurch langsamer; dafür gibt es seit Task_15 den Leitungs-Zeitraffer (Strömung eingefroren, nur Leitung).
- **Wärmestufen:** `heat.wgsl` mit `MODE_ADV` (Bindung `dp2` = advektive Zufuhr A_p) und Uniform `ts.tau` (Normalbetrieb 1, bitgleich; gekoppelt Δt aus der GPU-Uhr per `copyBufferToBuffer`). Enthalpie über Ränder und aus festen Zellen bucht `advect` in dieselben Bilanzpuffer (`bnd.w`, `m0`) wie die Leitung.
- **Kraftfeld:** `Node.force` (vormals Padding) je u-/v-Knoten, in beiden Heun-Stufen addiert (freie Knoten).
- **Geometrie-Stabilisierung:** Flächen-/Fluidanteile < `MIN_OPEN_FRACTION` (10⁻³) gelten als geschlossen; abgeschlossene Fluidtaschen werden im Druckoperator verankert (`anchorClosedPockets`). Beides war nötig, damit der f32-Drucklöser in Szenen mit anstoßenden Formen nicht divergiert (Befund Szene „Heizkörper unter dem Fenster“).
- **Oberfläche:** Szenen-Tab „Strömung“ (an/aus, Rand je Seite, Einlassgeschwindigkeit), Rolle „Ventilator“ im Objekt-Tab (setzt das Material auf das Fluid der Szene), Kennzahlen mit Regime-Badge und Nusselt je Wärmestromsensor im Messbereich.

## Messwerte Konvektion (Task_14)

RTX 4080 Laptop, `tests/browser/sim/gpu/convection-benchmarks.bench.test.ts` (Laufzeit bis zum stationären Zustand):

| Fall | Gitter, Modus | Nu | Hortmann | Abweichung | Rechenzeit |
|---|---|---|---|---|---|
| Ra 10⁴ | 64², Genau | 2,2506 | 2,245 | +0,25 % | 48 s |
| Ra 10⁵ | 128², Genau | 4,5318 | 4,522 | +0,22 % | 120 s |
| Ra 10⁶ | 256², Genau | 8,8421 | 8,825 | +0,19 % | 314 s |
| Ra 10⁴ | 32², Interaktiv | 2,2674 | 2,245 | +1,00 % | 19 s |
| Ra 10⁵ | 64², Interaktiv | 4,5596 | 4,522 | +0,83 % | 27 s |
| Ra 10⁶ | 128², Interaktiv | 8,8879 | 8,825 | +0,71 % | 55 s |

Rayleigh-Bénard (32², Gleitwände im Abstand λ_c/2): Ra 1600 klingt ab (|v| ×0,13 von t = 1 bis 4), Ra 1800 wächst (×7,4). Konjugation (80 × 40, Wand k = 2 zwischen zwei Lufträumen Ra 2·10⁴): Fluss West/Wand/Ost 1,05084 / 1,05083 / 1,05082. GPU ↔ f64 (40 Teilschritte mit Einlass, Auslass, Auftrieb): T 3,5·10⁻⁸ der Spanne, u 1,1·10⁻⁷ U_max; Bilanz geschlossene Box 1,5·10⁻⁷. Abnahmeszenen: „Kühlkörper mit Ventilator“ (256 × 104) ≈ 150 gekoppelte Teilschritte/s (Δt durch CFL bei 1,5 m/s), „Heizkörper unter dem Fenster“ (256²) ≈ 2,7 s simulierte Zeit je Sekunde.

## Strömung (Task_13)

- **Schema:** MAC-Gitter mit offenen Flächenanteilen aus der Rasterung, Impuls in Flussform (MUSCL + van Leer, Heun/SSP-RK2), explizite Viskosität mit Wand-Geisterwerten (Abstand aus den Anteilen), inkrementelle Projektion mit gewichteter Poisson-Gleichung im generischen Mehrgitter (Task_11). Verbindlich: [`research/Task_13-stroemung-projektion.md`](research/Task_13-stroemung-projektion.md).
- **Laufzeit:** `SimRuntime` baut den Strömungslöser, wenn die Szene `flow` hat (`flowProblemFromScene` aus den f64-Rasterfeldern des `SceneCompiler`), behält ihn bei gleichem Gitter (`setProblem`: Geometrie/Ränder neu, u, v, p bleiben). Je Bild: Wärmeschritte wie bisher plus `flowSub` Strömungsteilschritte im selben Command-Buffer; das Frame-Budget (12 ms) regelt mit Strömung die Teilschritte (höchstens `MODES[mode].flow.maxSubsteps` = 16), ohne Strömung wie bisher die Wärmeschritte. Δt je Teilschritt entsteht auf der GPU (CFL ½ Interaktiv, 0,3 Genau); die Uhr wird asynchron gelesen (32 B je Bild, höchstens ein Auftrag). Seit Task_14 gekoppelt (Abschnitt „Konvektion“).
- **Darstellung:** Feld „Geschwindigkeit“ (`Visual.field = "speed"`): `encodeSpeed` schreibt |u| in einen Zell-Buffer, `FieldRenderer.setField(flow.speedSource)`, Bereich 0 … nice(|u|max) – seit Task_15 aus einer echten Max-Reduktion (`FlowClock.fieldMax`), Viridis. Tracer, Stromlinien und Wirbelstärke: Abschnitt „Strömungsvisualisierung und Zeitraffer“.
- **CPU-Modus:** rechnet keine Strömung (f64-Referenz in Node: ≈ 4,6 ms je Teilschritt bei 64², ≈ 16 ms bei 128² – mehr als das ganze 12-ms-Bildbudget, zusammen mit der Wärme höchstens ein Teilschritt je Bild; Freischaltung im Worker ist ein Folgepunkt); `RuntimeStats.flow.unsupported`, Hinweis in Statusleiste und Feldwahl.

## Messwerte Strömung (Task_13)

RTX 4080 Laptop GPU (Dawn/D3D12), Hohlraum mit bewegtem Deckel (singulärer Druck), `npx vitest run --project browser tests/browser/sim/gpu/flow-rate.bench.test.ts --silent=false`:

| Gitter | Interaktiv (CFL ½, η 10⁻⁴, ≤ 4 CG-It.) | Genau (CFL 0,3, η 10⁻⁵, ≤ 6 CG-It.) |
|---|---|---|
| 256² | ≈ 390 Teilschritte/s (2,6 ms), 26 M Zell-Schritte/s | ≈ 300/s (3,3 ms) |
| 512² | ≈ 300–325/s (3,1–3,3 ms), 80–85 M Zell-Schritte/s | ≈ 245/s (4,1 ms) |
| 1024² | ≈ 170/s (5,8 ms), 180 M Zell-Schritte/s | ≈ 135/s (7,4 ms) |

Gebraucht werden 3 (Interaktiv) bzw. 4 CG-Iterationen je Teilschritt, keine Toleranzverfehlung. Bis 512² dispatch-gebunden (≈ 600 Dispatches je Teilschritt, V(2,2) statt V(3,3) spart ≈ 30 %). Vergleich Basilisk (Bericht, RTX-3050-Ti-Laptop 1024² ≈ 46 Schritte/s, RTX 4090 ≈ 110–135): gleiche Größenordnung. App „Kanal mit Hindernis“ (512 × 128, Interaktiv): 60 sichtbare Bilder/s bei 3 Strömungsteilschritten je Bild (Δt ≈ 6,9 ms → ≈ 1,2 s Strömungszeit je Sekunde), ausgegeben von `npx playwright test tests/e2e/flow.spec.ts`.

Benchmarks im Modus Genau (`tests/browser/sim/gpu/flow-benchmarks.bench.test.ts`, ≈ 2 + 3 min): Hohlraum Re = 1000 bei 256², t = 41: |ψ|min = 0,118263 (Botella & Peyret 0,1189366: −0,57 %), Zentrum (0,5313; 0,5664); DFG 2D-2 bei 880 × 164 (D/h = 40): St = 0,30375 (+0,62 %), C_D,max = 3,1532 (−2,08 %), C_L,max = 0,912 (−7,5 %, kein Kriterium).

## CPU-Modus (Task_12)

- **Wahl beim Start** (`App.svelte`): `createGpuContext` → `ok` = WebGPU; `unsupported`/`no-adapter`/`error` = CPU-Modus (statt der früheren Meldungskarte) mit Hinweis-Toast (Grund, Gittergrenze, ggf. Herunterrechnung) und Badge „CPU-Modus (kein WebGPU)“ in der Statusleiste (Erklärung als Tooltip, „Genauigkeit f64“). Manuell: Adresszusatz `?backend=cpu` bzw. Prop `backend="cpu"`. Geräteverlust bei laufender GPU bleibt bei der GPU (Neuaufbau, keine Umschaltung).
- **Einsträngig:** genau ein Modul-Worker, kein SharedArrayBuffer – läuft ohne COOP/COEP (GitHub Pages). Abbruch von „stationär lösen“ kann deshalb den laufenden Lösevorgang nicht unterbrechen; bei 128² dauert er ≈ 50 ms, ein zu spät angekommener Abbruch stellt das vorige Feld wieder her.
- **Gitter:** geladene Szenen werden auf höchstens 128 Zellen je Seite heruntergerechnet (gleiches Seitenverhältnis, Dokument wird angepasst, Hinweis im Toast); wählbar sind 32…256 (`src/sim/cpu/limits.ts`).
- **Gleiche Physik:** derselbe f64-Referenzlöser, der Orakel der GPU ist (RKL2 mit 27·Δt_pos bzw. 4·Δt_pos, MGPCG für stationär/implizit), CPU-Rasterung (f64-Referenz), Sensoren über `evaluateSensorsCpu`, Bilanz exakt je Stufe. CPU ↔ GPU bei gleicher Auflösung: siehe „Messwerte CPU-Modus“.

## Messwerte CPU-Modus (Task_12)

Entwicklungsrechner (Windows 11, Chromium-Headless-Shell, ein Worker), Beispielszene „Kupferstab in PVC“, Modus Interaktiv (RKL2 s = 10):

| Gitter | RKL2-Superschritt (Node, mit Bilanz je Stufe) | vollständige CPU-Rasterung | stationär lösen (MGPCG, η 1e-5) | App: sichtbare Bilder/s | App: Superschritte/s |
|---|---|---|---|---|---|
| 128² | ≈ 4,2 ms | ≈ 97 ms | ≈ 51 ms (16 Iterationen) | **60** (rAF-Grenze) | ≈ 180 |
| 256² | ≈ 14 ms | ≈ 280 ms | ≈ 118 ms (13 Iterationen) | ≈ 30 | ≈ 30 |

App-Werte aus `npx playwright test tests/e2e/cpu.spec.ts` (gibt sie aus; Kriterium ≥ 20 Bilder/s bei 128²). rAF-Abstand im Haupt-Thread während der Simulation: p95 16,8 ms (Worker blockiert nicht). Eine Bilanz ohne Auswertung je Stufe (Task-Vorschlag) war nicht nötig.

CPU ↔ GPU, Beispielszene 128², gleiche Schrittfolge (300 Superschritte): Sensoren ≤ 1,4·10⁻⁶ (Temperaturen relativ zu ΔT_max = 50 K, Wärmeströme relativ zum größten Betrag), Feld ≤ 5,5·10⁻⁵·ΔT_max; stationär (η = 10⁻⁶ je Löser) ≤ 5,7·10⁻⁴ (`tests/browser/sim/cpu/cpu-vs-gpu.test.ts`).

## Implizit, stationär und Modi (Task_11)

- **Ablauf BE-Schritt (GPU):** `rhs` (R(θⁿ)) → MGPCG (σ = 1/Δt, Budget `implicitIterations` = 16, nach Konvergenz eingefroren) → Deflation → `apply_delta` (TwoSum) → `accumulate` (Bilanz); alles in einem Compute-Pass ohne Readback. Löserstatistik (schlechtestes wahres η, verfehlte Lösungen, max |δ|) reist mit der Energiediagnose (Staging 16 Floats) → `latestSolverStats()` → Ampel.
- **Stationär lösen:** `GpuHeatSolver.solveSteady` in Aufträgen zu 4 Iterationen mit `readStatus` (Fortschritt, Abbruch über `AbortSignal`); bei Konvergenz Feld übernehmen, Zeit/Bilanz des Lösers zurücksetzen. `SimRuntime.solveSteady()` pausiert die Bildschleife und Szenenübernahmen, führt die simulierte Zeit weiter (`timeBase`) und meldet `RuntimeStats.steady`; `cancelSteady()` bricht ab. Adiabate Szenen ohne feste Temperatur → `SingularProblemError` (Toast).
- **Modi:** `SimRuntime.setMode` setzt Teilschrittfaktor und Toleranz am Löser; die Ampelschwellen wertet `App.svelte` mit `MODES[mode].thresholds` aus. Modus ist Browser-Einstellung (`src/ui/mode-setting.ts`).
- Messwerte: Abschnitt „Messwerte Mehrgitter (Task_11)“ unten und Aufarbeitung Task_11, Abschnitt 8.

## Sensoren und Energiebilanz (Task_09)

- **Sensoren** sind Dokumentobjekte (`docs/scene-format.md`). `compileSensors` übersetzt sie in Zellkoordinaten; CPU (f64) und GPU (f32, `sensors.wgsl`) werten dieselben Formeln aus:
  - Thermometer: bilineare Interpolation der Zellmittelpunkte (außerhalb ihrer Hülle geklemmt) – exakt für lineare Felder.
  - Wärmestrom: Mittelpunktregel mit M = ⌈2 L / min(Δx, Δy)⌉ Stützstellen; an jeder Stützstelle q_x, q_y bilinear aus den **Flächenflüssen des FV-Schemas** (innen G·ΔT/ℓ, Rand `A(Tb − T_P) + B`). Stationäre 1D-Wände messen damit exakt den Flächenfluss (= analytischer Fluss, da das Schema dort exakt ist). Stützstellen außerhalb des Gebiets zählen nicht; ganz außerhalb → kein Wert.
  - Bereichsmittel: Σ w_p T_p / Σ w_p mit Überlappungsanteil w_p (stückweise konstantes Zellfeld).
- **Ablauf in der App:** Die Auswertung wird in jedem Bild nach den Schritten in denselben Command-Buffer kodiert und in einen freien Staging-Buffer (Ring aus 3) kopiert; `mapAsync` liefert die Werte asynchron (gemessen: 0 Bilder Verzögerung, ≈ 60 fps bei 256² mit drei Sensoren). Bei vollem Ring wird ein Bild übersprungen. Der Verlauf (`SensorLog`, 4096 Zeilen) wird beim Überlauf halbiert; der Graph zeichnet je Pixelspalte Minimum und Maximum.
- **Energiebilanz:** Fenster = seit dem letzten Zurücksetzen der Löserbilanz (Reset, Laden, jede Änderung, die das Problem ändert). Anzeige als mittlere Leistung (W/m bzw. W über die Tiefe): Zugeführt = Σ positiver Terme, Abgeführt = Σ negativer Terme, Gespeichert = ΔE/t, Bilanzfehler = (ΔE − Σ Zufuhr)/t; relativer Fehler = |Rest| / Umsatz (größere Seite von Zu- und Abfluss inkl. Speicher). Messgrenze = 1e-6·(|E| + |E₀|)/Umsatz (f32-Reduktion der gespeicherten Energie) wird vor der Bewertung abgezogen. Nach einem Zurücksetzen bleibt die letzte Bilanz stehen, bis eine neue vorliegt (Ziehen setzt sie in jedem Bild zurück).
- **Genauigkeitsampel** (`ACCURACY_THRESHOLDS`, Begründung in `src/sim/balance.ts` und `docs/design.md`): schlechtestes von Bilanzfehler (gut < 1e-4, prüfen < 1e-2), Zeitschritt τ/Δt_pos (gut ≤ 100, prüfen ≤ 2500) und kleinstem Körper in Zellen (gut ≥ 10, prüfen ≥ 2). Ohne Bilanz neutral, außer ein anderes Kriterium warnt. Erreicht in der Beispielszene: relativer Bilanzfehler 5·10⁻⁷ (Kriterium < 1e-5).

## Feldvisualisierung (Task_10)

- **Zwei Canvas übereinander:** Feld-Canvas in Gittergröße (per CSS skaliert, `image-rendering: pixelated`, nächste Zelle) und Overlay-Canvas `.ed-overlay-gl` in Viewport-Größe × devicePixelRatio (Isothermen, Pfeile; darüber SVG-Konturen, Sensoren, Auswahl). Linien in Bildschirmauflösung bleiben bei jedem Zoom 1 CSS-px stark und kantengeglättet; der Overlay-Canvas folgt der Ansicht über `setOverlayLayout` (bei Zoom/Schwenk wird ein Bild neu gezeichnet, auch im Pause-Zustand).
- **Isothermen:** T bilinear aus den Zellmittelpunkten (wie das Thermometer), f = (θ + T_ref − offset)/Δ, Pixelabstand zur nächsten Linie |f − round f| / |∇f|, Ableitungen vor jeder Verzweigung (gleichförmiger Kontrollfluss). Niveaus in der Anzeigeeinheit (°C-Vielfache bei °C).
- **Pfeile:** q an den Pfeilorten (a + ½)·s, (b + ½)·s in Zellkoordinaten mit s = Zweierpotenz, sodass der Abstand am Schirm ≈ 28 CSS-px beträgt; nur der sichtbare Ausschnitt wird gerechnet (Zahl der Pfeile ≈ Viewport-Fläche / 28²). Pfeillänge `arrowLength` (Referenz q_ref = `niceUp` des größten sichtbaren Betrags, ein Bild verzögert).
- **Automatische Skala:** Min/Max aller Zellen je Bild auf der GPU, asynchron gelesen; `resolveVisual` rundet in der Anzeigeeinheit auf schöne Werte (Toleranz 10⁻³ Schritt gegen f32-Rauschen) – Renderer, Isothermen und Legende nutzen denselben Bereich.
- **Prüfung:** Pfeile gegen analytische Flüsse (lineares Feld, rel. 4·10⁻⁶) und die f64-Flächenflüsse (10⁻⁶·q_max), Isothermen-Lage gegen die analytische Lage (< ¼ px), Pfeillänge im Bild gegen `arrowLength` (±1,5 px), Golden-Image der Referenzszene (Hardware ↔ SwiftShader: größte Kanalabweichung 6/255).

## Messwerte Mehrgitter (Task_11)

RTX 4080 Laptop GPU (Dawn/D3D12), Beispielszene, stationär ab dem Anfangsfeld (`tests/browser/sim/gpu/steady.bench.test.ts`): 512² 12/13 Iterationen in 26 ms, 1024² 15/24 Iterationen in 49/43 ms, 2048² 12/20 Iterationen in 136/183 ms (η_E ≤ 10⁻⁵ Interaktiv / 10⁻⁶ Genau). Rückwärts-Euler-Schritt (Budget 16): 512² ≈ 13 ms, 1024² ≈ 19 ms (dispatch-gebunden); RKL2-Stufe 9,5 bzw. 27 µs → `IMPLICIT_FROM` = 10⁵·Δt_pos. Konvergenzrate: 14/14/15 Iterationen für 5 Dekaden bei 256²/512²/1024² (Kupfer/Luft). Alle Werte und ISO-10211-Ergebnisse: Aufarbeitung Task_11, Abschnitt 8.

## Messwerte Overlays (Task_10)

RTX 4080 Laptop GPU (Dawn/D3D12, Headless-Shell), Beispielszene in der App, „Schritte je Bild (max.)“ = 5000 (GPU-gebunden, das Frame-Budget regelt herunter), Median der Schritte/s über 4 s nach 1,5 s Einschwingen (`tests/e2e/visual.spec.ts`, zwei Läufe). „Aus“ = beide Schalter aus, Skala automatisch (der Min/Max-Pass läuft also schon):

| Gitter | aus | Isothermen | Pfeile | beide |
|---|---|---|---|---|
| 512² | 4 975 / 4 825 | −3,4 % / −3,1 % | −4,7 % / −5,5 % | −4,7 % / −4,0 % |
| 1024² | 1 679 / 1 706 | +0,1 % / −1,4 % | −7,0 % / −5,0 % | −7,1 % / −5,1 % |

Akzeptanzgrenze des Tasks: höchstens −20 %. Bei der Standardeinstellung (10 Schritte je Bild) ist die Rate durch die Schrittzahl begrenzt (≤ 600/s bei 60 Bildern/s), nicht durch die GPU; dort ist kein Einfluss zu erwarten (nicht gesondert gemessen).

## GPU-Datenlayout (Entscheidung Task_03)

- Felder liegen in **Storage-Buffern** (`array<f32>`), nicht in Texturen: beliebige Indizierung, `read_write` ohne Format-Einschränkungen, später Reduktionen und weitere Felder (Flächenanteile, Koeffizienten) im selben Schema; Texturen brächten nur Filter-Hardware, die der Löser nicht braucht.
- Layout zeilenweise, Index `j·nx + i`, **ohne Halo-Zellen**; `j = 0` ist die untere Zeile (y nach oben). Randbedingungen im Kernel über das Randtripel je Fläche (Task_04-Schema).
- Leitungslöser (Task_05): `cell: vec4f` je Zelle `(1/Cap, qV, G_Ost, G_Nord)` (feste Zelle: `1/Cap = 0`), `bnd: vec4f` je Randfläche `(A, Tb − T_ref, B, Akkumulator)`, Zustand `T[2]` + `lo`, RKL2-Zuwächse `d[3]` rotierend, `m0`. Genau 8 Storage-Buffer je Stufe (WebGPU-Mindestlimit). Speicher ≈ 44 B je Zelle (2048²: 185 MB); `cell` braucht 16 B je Zelle → ab 2896² überschreitet es `maxStorageBufferBindingSize` = 128 MiB (dann Limit anfordern oder aufteilen).
- Zustand als **Ping-Pong-Paar** mit zwei vorgefertigten Bind-Gruppen; ein Compute-Pass mit einem Dispatch je Teilschritt (Dispatches im selben Pass sind in WebGPU geordnet und sichtbar). Workgroup 16 × 16.
- Der Render-Pass liest den aktuellen Buffer direkt (`var<storage, read>` im Fragment-Shader), ohne Kopie.
- Rasterung (Task_06): Formen als `array<f32>` (20 Werte je Form) + Polygonpunkte `array<vec2f>`; Ausgabe 13 f32 je Zelle verschachtelt (`fields.ts`), in Zeilenbändern ≤ 32 MiB; ein Thread je Zelle (Workgroup 8 × 8), Teilzellen-Restpolygon in `var<private>`-Arrays. Gemessen (RTX 4080 Laptop, Beispielszene): vollständige Rasterung inkl. Readback und f64-Zusammenbau 512² ≈ 48 ms, 1024² ≈ 114 ms, 2048² ≈ 358 ms; Verschieben der Scheibe (Bereich ≈ 1/30 des Gitters) 20 / 72 / 217 ms – dominiert vom O(n)-Zusammenbau auf der CPU (Task_07 prüft, ob das für Live-Ziehen reicht).

## Messwerte Szenenänderung beim Ziehen (Task_07)

RTX 4080 Laptop GPU (Dawn/D3D12, Headless-Shell), Beispielszene, Aluminiumscheibe um 2 mm verschoben, Median über 15 Änderungen, gemessen von `compile` bis `onSubmittedWorkDone` (`tests/browser/sim/raster/edit-latency.bench.test.ts`):

| Gitter | vorher (Task_06: `setProblem`, f64-Zusammenbau, feste Zellen einzeln) | nur feste Zellen als Läufe | Teilaktualisierung (`assembleRegion` + `updateRegion`) |
|---|---|---|---|
| 512² | 44,9 ms | 29,0 ms | **7,1 ms** (Rasterung + Zusammenbau 3,3 ms) |
| 1024² | 160,6 ms | 92,5 ms | **9,5 ms** (Rasterung + Zusammenbau 4,1 ms) |

In der App (E2E `tests/e2e/editor-live.spec.ts`, 1440 × 900, 512², Simulation läuft): Ziehen 60 fps, Drehen 60 fps, Übernahme einer Zwischenstellung max. 6–13 ms (Median < 1 ms, weil das Fangraster viele Zeigerbewegungen auf dieselbe Lage abbildet); Touch-Ziehen über CDP-Touch-Ereignisse (Tablet quer, 256²) 36–39 fps.

## Messwerte Durchsatz GPU-Leitungslöser (Task_05)

Gleicher Rechner und Adapter wie unten (RTX 4080 Laptop, `nvidia / lovelace`, Dawn/D3D12 mit FXC), Zwei-Materialien-Testszene, gemessen mit `tests/browser/sim/gpu/step-rate.bench.test.ts` (Wanduhr bis `onSubmittedWorkDone`, 1000 explizite bzw. 100 RKL2-Schritte je Übermittlung), Stand 2026-12-02. „Durchläufe“ = Stufen-Dispatches; RKL2 mit s = 10 überbrückt je Schritt 27 × Δt_pos.

| Gitter | explizit: Schritte/s (GZellen/s) | RKL2 s = 10: Schritte/s, Durchläufe/s (GZellen/s) | simulierte Zeit je s Wanduhr explizit / RKL2 |
|---|---|---|---|
| 512² | 84 000 (22,0) | 5 800, 58 000 (15,2) | 172 s / 321 s |
| 1024² | 27 000 (28,4) | 2 000, 20 000 (21,1) | 13,9 s / 27,9 s |
| 2048² | 2 000 (8,3) | 263, 2 600 (11,0) | 0,25 s / 0,91 s |

- Pro Durchlauf liest der Kernel rund 30–45 B je Zelle (Koeffizienten-vec4, Zustand, Zuwächse); ab 2048² passt nichts mehr in den L2-Cache, die Rate ist dann speicherbandbreitengebunden (≈ 8–11 G Zellen/s). RKL2 ist bei gleicher simulierter Zeit 2–4× schneller als explizit; der theoretische Faktor 2,7 (27/10) wird bei großen Gittern übertroffen, weil nur die letzte Stufe den Kompensationsterm liest/schreibt.
- SwiftShader (Software, gleicher Rechner): 512² explizit ≈ 74 Schritte/s, RKL2 s = 10 ≈ 8 Schritte/s (≈ 77 Durchläufe/s, 0,02 G Zellen/s) – etwa 15× langsamer als der Platzhalter-Kernel; Ursache nicht untersucht.
- In der App (Browser-Pane im Hintergrund) ließ sich keine belastbare Bildrate messen (rAF gedrosselt); die Schritte je Bild regelt das Frame-Budget (12 ms GPU-Zeit).

## Messwerte Teilschrittrate (Task_03, Platzhalter-Kernel, entfernt)

Entwicklungsrechner: Intel Core i9-13900HX, **NVIDIA GeForce RTX 4080 Laptop GPU** (Treiber 32.0.16.2140), Windows 11, Chromium 159 Headless-Shell, Adapter `nvidia / lovelace` über Dawn/D3D12 (FXC). Gemessen mit `tests/browser/sim/gpu/step-rate.bench.test.ts` (Wanduhr bis `onSubmittedWorkDone`, je 1,5 s), Stand 2026-12-02:

| Gitter | 100 Teilschritte/Übermittlung | 1000 Teilschritte/Übermittlung | Zell-Updates/s (1000) |
|---|---|---|---|
| 256² | 114 000 /s | 446 000 /s | 29 G |
| 512² | 113 000 /s | 279 000 /s | 73 G |
| 1024² | 84 000 /s | 106 000 /s | 111 G |

- Bei 100 Teilschritten je Übermittlung sind 256² und 512² **übermittlungs- bzw. dispatch-gebunden**; ab 1000 skaliert es mit der Zellzahl. Die Zellraten bei 1024² liegen über der DRAM-Bandbreite, weil zwei 4-MB-Buffer in den L2-Cache der GPU passen – echte Löser (mehr Felder, mehr Arbeit je Zelle) werden deutlich niedriger liegen.
- In der App (rAF, 60 Bilder/s) gilt: Schritte/s ≤ Teilschritte je Bild × 60. Gemessen in der App mit 5000 Teilschritten je Bild: 256² ≈ 150 000 /s, 512² ≈ 150 000 /s, 1024² ≈ 84 000 /s.
- Software-Adapter SwiftShader (gleicher Rechner, `HEAT2D_WEBGPU=swiftshader`): 256² ≈ 3 900 /s, 512² ≈ 1 070 /s, 1024² ≈ 290 /s (≈ 0,3 G Zell-Updates/s).
- Schwankung zwischen Läufen ca. ±10 %; die Zahlen sind Größenordnungen, keine Sollwerte.

## Umgebung

- Node ≥ 24 (entwickelt mit Node 26), Paketmanager ausschließlich npm (`package-lock.json` wird versioniert).
- Playwright-Chromium für Browser-/GPU-Tests: `npx playwright install chromium`.
- Desktop-App: Rust stable (entwickelt mit 1.99) und WebView2; `npm run tauri build`.
- `npm audit`: 4 moderate Befunde in `minimatch` unter `workbox-build` (nur Build-Werkzeug, nicht ausgeliefert); die angebotene Korrektur würde `vite-plugin-pwa` auf eine mit Vite 8 unverträgliche Version herabsetzen.

## Offene Entscheidungen

- Keine.

---
Pflege: Bei Änderungen an Stack oder Architektur diese Datei sofort aktualisieren.
