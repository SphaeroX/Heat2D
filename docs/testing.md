# Testing-Strategie

> Wann lesen: bevor du Tests schreibst oder die Test-Konfiguration änderst.

## Testing-Suite

- **Vitest 5** mit zwei Projekten (`vitest.config.ts`): `unit` (Node) und `browser` (echtes Chromium über Playwright, mit WebGPU-Flags). Ein Runner für Logik- und GPU-Tests, nativ mit Vite/TypeScript.
- **Playwright Test** für wenige End-to-End-Abläufe der fertigen App (`playwright.config.ts`, seit Task_07): startet bzw. nutzt den Vite-Server auf Port 5173 (`HEAT2D_E2E_PORT`), gleiche WebGPU-Flags wie das Vitest-Browserprojekt (`HEAT2D_WEBGPU=swiftshader` gilt auch hier). E2E läuft nicht in `npm test`, sondern mit `npm run test:e2e`.

## TDD-Ablauf (verbindlich)

1. Red: Test schreiben, ausführen, Fehlschlag prüfen.
2. Green: minimalen Code schreiben, bis der Test besteht.
3. Refactor: aufräumen, Tests bleiben grün.

## Befehle

```bash
npm test                                   # alle Vitest-Projekte
npm run test:unit                          # nur Node-Tests
npm run test:browser                       # nur Browser-/GPU-Tests
npx vitest run tests/unit/foo.test.ts      # einzelne Datei
npx vitest run -t "Name des Tests"         # einzelner Test
npm run test:watch                         # Watch-Modus (unit)
npm run test:e2e                           # Playwright-E2E
```

## Welche Tests wann ausführen

- Änderungen in `src/core/` oder am Referenzlöser (`src/sim/ref/`) → `npm run test:unit` (bzw. `npx vitest run tests/unit/sim/ref`).
- Änderungen an WGSL, GPU-Orchestrierung oder Rendering → `npm run test:browser`.
- Änderungen an gemeinsam genutzten Schnittstellen (Löserschnittstelle, Dokumentmodell) → `npm test`.

## Fertig-Kriterien

1. `npm test` grün.
2. `npm run lint` und `npm run check` ohne Fehler.
3. Kein bestehender Test wurde geändert, gelöscht oder abgeschwächt (außer ausdrücklich beauftragt).

## GPU-Tests: Browser-Konfiguration (Stand Task_03)

Der Browser-Test läuft in der **Playwright-Headless-Shell** (`chromium_headless_shell`, Chromium 159, installiert mit `npx playwright install chromium`). Die Flags stehen in `vitest.config.ts`:

| Modus | Auswahl | Chromium-Flags | Adapter |
|---|---|---|---|
| Hardware (Standard unter Windows) | – | `--enable-unsafe-webgpu --ignore-gpu-blocklist --use-angle=d3d11 --disable-dawn-features=use_dxc` | echte GPU über Dawn/D3D12 (Entwicklungsrechner: `nvidia / lovelace`) |
| Software | `HEAT2D_WEBGPU=swiftshader` (und Standard auf Nicht-Windows) | `--enable-unsafe-webgpu --ignore-gpu-blocklist --use-webgpu-adapter=swiftshader --use-angle=swiftshader` | SwiftShader (`google / swiftshader`, `isFallbackAdapter = true`) |

Stolpersteine (erprobt am 2026-12-02):

- `navigator.gpu` gibt es nur im sicheren Kontext; auf `about:blank` fehlt es. Vitest liefert über `http://localhost` aus, das passt.
- Ohne `--use-angle=d3d11` liefert die Headless-Shell nur SwiftShader, auch mit `--enable-features=Vulkan`.
- Die Headless-Shell bringt **kein `dxcompiler.dll`** mit; `requestDevice` scheitert dann mit „DynamicLib.Open: dxcompiler.dll Windows Error: 87“. `--disable-dawn-features=use_dxc` schaltet Dawn auf den FXC-Compiler (`d3dcompiler_47.dll` aus Windows). Folge: **`shader-f16` ist in diesem Testmodus nicht verfügbar** (braucht DXC); in einem normalen Chrome/Edge meldet derselbe Adapter `shader-f16`.
- Im Software-Modus muss ANGLE ebenfalls SwiftShader nutzen (`--use-angle=swiftshader`), sonst geht das Device beim ersten Canvas-Frame verloren („A valid external Instance reference no longer exists“). Reine Compute-Tests laufen auch ohne.
- Der volle Chromium-Kanal (`channel: "chromium"`) ließ sich in der Agenten-Umgebung nicht starten (`spawn UNKNOWN`); die Headless-Shell genügt.
- Konsolenausgaben (z. B. Messwerte) zeigt Vitest nur mit `--silent=false`.

Befehle:

```bash
npm run test:browser                                     # Hardware-Adapter (Windows)
HEAT2D_WEBGPU=swiftshader npm run test:browser           # Software-Adapter (wie CI ohne GPU)
npx vitest run --project browser tests/browser/sim/gpu/step-rate.bench.test.ts --silent=false   # Teilschrittraten ausgeben
```

Beide Modi müssen grün sein. Ein fehlender Adapter ist ein Fehler, kein Skip.

Seit Task_11 laufen die Browser-Testdateien **nacheinander** (`fileParallelism: false` im Projekt `browser`): Parallele GPU-Last (z. B. Mehrgitter bei 1024²) verfälschte sonst die Zeitmessungen der `*.bench`-Tests.

## Harte Regeln

- Bei fehlschlagendem Test wird die Implementierung korrigiert, nicht der Test.
- Höchstens 3 Reparaturversuche pro fehlschlagendem Test; danach anhalten und berichten.
- Physik-Tests prüfen gegen unabhängige Orakel (analytische Lösungen, veröffentlichte Benchmarks, f64-Referenzlöser), nie gegen Ausgaben der eigenen GPU-Implementierung.

## Teststruktur

- Ablage: `tests/unit/**/*.test.ts` (Node) und `tests/browser/**/*.test.ts` (Chromium/WebGPU); E2E in `tests/e2e/`.
- Namensschema: `<modul>.test.ts`, gespiegelt zur Struktur unter `src/`.
- Langsame Benchmark-Tests (Konvektion, Zylinder) tragen `bench` im Dateinamen (`*.bench.test.ts`) und laufen in `npm test` mit.
- GPU-Tests: Headless-Chromium kann auf einen Software-Adapter fallen. Tests prüfen `navigator.gpu` und melden einen fehlenden Adapter als Fehler, nicht als Skip – ausgenommen ausdrücklich gekennzeichnete Fallback-Tests.
- Gemeinsame Helfer für GPU-Tests: `tests/browser/helpers/gpu.ts` (`requireDevice()` wirft ohne Adapter; `staticField()` festes Feld für Render-Tests; `sum64()` paarweise Summe) und `tests/browser/helpers/scenarios.ts` (Task_04-Szenarien als GPU-Vergleichsfälle mit `ΔT_max`, Bilanz-, Kupfer/Luft-Szenario, `maxDiff`, `rng`).
- GPU-Leitungslöser (Task_05): `tests/browser/sim/gpu/heat-solver.test.ts` vergleicht `GpuHeatSolver` mit `RefHeatSolver` (f64) – explizit und RKL2 (s = 3/10/40) für alle Task_04-Szenarien mit `max|ΔT| < 1e-4·ΔT_max`, Erhaltung über 10⁵ Schritte (< 1e-6), Monotonie Kupfer/Luft, Henning-Szenario (1,08·10⁶ Schritte, < 0,5 %), GPU-Energiebilanz (< 1e-5·Σ|Terme|); `reduce.test.ts` die Reduktion (1024², < 1e-6). Der f64-RKL2 selbst ist in `tests/unit/sim/ref/rkl2.test.ts` gegen Legendre-Stabilitätspolynom, Quellenwerte (s = 3), Ordnung 2 und Bilanz geprüft. Toleranzen und Begründung: `docs/research/Task_05-gpu-waermeleitung-rkl2.md`, Abschnitt 5; erreichte Werte Abschnitt 8.
- Durchsatz: `npx vitest run --project browser tests/browser/sim/gpu/step-rate.bench.test.ts --silent=false` (512²/1024²/2048², im Software-Modus nur 512²).
- Toleranzen für f32-GPU vs. f64-Referenz stehen im jeweiligen Test mit Begründung.
- Dokumentmodell (Task_06): `tests/unit/core/scene/` – Kommandos und Inverse, Undo/Redo über zufällige Kommandofolgen (vollständiges Undo = Ausgangsszene), Unveränderlichkeit, JSON-Rundreise, Ablehnung ungültiger Dateien (Pfad + Grund), Migrationsgerüst; Hilfen `fixtures.ts` (`sampleScene`, `randomCommand`, `rng`). Laden/Speichern: `tests/unit/ui/scene-file.test.ts` (FSA-API und Download mit injiziertem Host).
- Rasterung (Task_06): `tests/unit/sim/raster/` gegen analytische Orakel – Halbebenen-Abdeckung gegen Polygon-Clipping, Flächen (Rechteck/Ellipse/Polygon, Drehung, Fugenfreiheit), Mischungsregel über Schichtwände quer/längs mit stationärem Referenzlöser (< 1e-9), Wiener-Schranken, Kapazität/Anfangsenergie, Quellenleistung Σ q V = P (< 1e-12, auch über die Löserbilanz), feste Zellen, inkrementell = vollständig (bitgleich). Orakel-Hilfen `helpers.ts` (`clipHalfPlane`, `shoelace`, `scene`, `shape`, `MAT`). GPU: `tests/browser/sim/raster/raster-gpu.test.ts` (GPU ↔ f64 mit begründeten f32-Toleranzen, GPU-Flächen, Zeilenbänder, inkrementell, Beispielszene → GPU-Löser; Messwerte mit `--silent=false`). Halbzellen-Erweiterung des Schemas: `tests/unit/sim/ref/half-cell.test.ts`.
- Editor (Task_07): `tests/unit/ui/editor/` – Koordinaten-Rundreise bei verschiedenen Zoomstufen, Einpassen/Zoom am Zeiger, Einheiten-Eingabe („25 mm“ → 0,025 m, Sprachformat, Fehler), Fangraster, Formoperationen (Treffer, Griffe, Skalieren/Drehen im gedrehten System), `EditorController` mit simulierten Pointer-Ereignissen (Rechteck mit erwarteten Weltmaßen, Polygon schließen, Verschieben mit Vorschau + einem Kommando, Undo/Redo, Pinch, Mausrad), Tastaturkürzel, Breakpoints, Zeitformat. Zusammenbau im Änderungsbereich: `tests/unit/sim/raster/assemble-region.test.ts` (bitgleich zum vollständigen Zusammenbau bzw. `buildCoefficients`/`maxStableDt`); GPU: `tests/browser/sim/gpu/heat-solver-region.test.ts` (`updateRegion` = `setProblem`, bitgleich). Komponenten: `tests/browser/ui/editor.test.ts` (Zeichnen per Pointer-Ereignissen im echten App-Baum, Inspector-Eingabe, Kürzel, Zeitsteuerung, Leerzustand, Breakpoints compact/Tablet). Design-Dropdowns im Browser-Test über den Helfer `choose()` in `tests/browser/ui/app.test.ts` bedienen. Latenz-Messung: `npx vitest run --project browser tests/browser/sim/raster/edit-latency.bench.test.ts --silent=false`. E2E: `tests/e2e/editor-live.spec.ts` (Ziehen/Drehen per Maus bei 512² > 30 fps mit laufender Simulation, Touch-Ziehen und Pinch per CDP `Input.dispatchTouchEvent`); Screenshots für den Design-Abgleich mit `HEAT2D_E2E_SHOTS=<Ordner> npm run test:e2e`.
- Materialien, Einheiten, Ränder (Task_08): `tests/unit/core/units/units.test.ts` (Parser DE/EN mit „0,04 W/(m·K)“, „20 °C“, „293,15 K“, „5 mm“, Schreibvarianten, verlustfreie Rundreise für alle Größen/Einheiten, Leistung in W bei Tiefe 0,5 m = 2 × W/m), `tests/unit/core/materials/library.test.ts` (Datentest: k, ρ, c_p > 0, Quelle mit URL und Fundstelle je Wert, Gültigkeitsbereich, Plausibilitätsbereiche je Kategorie, strenge Prüfung mit Pfad, Suche, Beispielszene nur aus Bibliothekswerten), `materials-doc.test.ts` (`docs/materials.md` aktuell), `tests/unit/core/scene/depth.test.ts`, `tests/unit/sim/robin-uvalue.test.ts` (mehrschichtige Wand aus Bibliotheksmaterialien mit h beidseitig über Szene → Rasterung → f64-Löser gegen U·ΔT, < 1e-9, auch mit Schichtgrenzen in Zellen), `tests/unit/ui/editor/materials.test.ts` (Zuweisen als ein Kommando, eigene Materialien, Randtyp-Wechsel, Umgebungstemperatur, Anzeigeeinheiten), `tests/unit/ui/theme/design-copy.test.ts` (CSS-Block = Entwurf). Browser: `tests/browser/ui/materials.test.ts` (Dialog im App-Baum mit GPU); E2E: `tests/e2e/materials.spec.ts` (Zuweisen bei laufender Simulation, Screenshots mit `HEAT2D_E2E_SHOTS`).
- Sensoren, Graph, Energiebilanz (Task_09): `tests/unit/core/scene/sensors.test.ts` (Sensoren im Dokument: Prüfung mit Pfad, Rundreise, Kommandos mit Inversen, Undo, `physicsUnchanged`), `tests/unit/sim/sensors/evaluate.test.ts` (f64-Auswertung gegen Orakel: lineares Feld exakt < 1e-12, Zweischichtwand q·L < 1e-9 an beliebiger Stelle/auf Rändern, schräge Linien im linearen 2D-Feld, Robin-Wand über den Szenenpfad gegen U·ΔT, Bereichsmittel gegen Teilzellen-Quadratur), `log.test.ts` (Verlauf, Halbierung, Downsampling, CSV mit Einheiten), `tests/unit/sim/balance.test.ts` (Bilanz-Zusammenfassung, Ampelschwellen), `tests/unit/ui/measure/` (Graph-Modell, Formatierung), `tests/unit/ui/editor/sensor-tool.test.ts` (Setzen/Ziehen/Verschieben). GPU: `tests/browser/sim/gpu/sensors.test.ts` (GPU gegen dieselben Orakel und die f64-Referenz; Ring), `balance.test.ts` (Beispielszene über den App-Pfad: relativer Bilanzfehler < 1e-5, Testhaken → Ampel „prüfen“). App: `tests/browser/ui/measure.test.ts`; E2E `tests/e2e/sensors.spec.ts` (Setzen per Maus, Werte, Graph, Ampel, CSV-Download, Verzögerung ≤ 3 Bilder und > 30 fps; Screenshot `app-messwerte.png` mit `HEAT2D_E2E_SHOTS`).
- Visualisierung (Task_10): `tests/unit/render/colormap.test.ts` (Stützstellen aller vier Skalen gegen `docs/design.md`, L* monoton), `tests/unit/render/scale.test.ts` (Wert → Farbe für Min/Mitte/Max, schöne Ticks, automatische Grenzen mit Mindestspanne und f32-Toleranz, Isothermen-Niveaus, Pfeilraster und -länge linear/log, Legendenmodell mit Einheit), `tests/unit/ui/view-settings.test.ts` (Einstellung, `resolveVisual`). GPU: `tests/browser/render/overlay.test.ts` (Shader kompilieren ohne Fehler – `getCompilationInfo`; Pfeile im linearen Feld alle gleich und = −k∇T, rel. < 1e-4; gekrümmtes Feld mit Materialgrenze und Robin-/Dirichlet-Rand gegen die f64-Flächenflüsse der Sensorreferenz; nur sichtbare Pfeile; Min/Max/q_max gegen CPU; Isothermen-Lage < ¼ px und gleichmäßige Stärke), `tests/browser/render/field-renderer.test.ts` (Farbskalen wechseln), **Golden-Image** `tests/browser/render/overlay-golden.test.ts` (Feld + Isothermen + Pfeile einer Referenzszene gegen `tests/browser/render/__golden__/overlay-reference.png`, höchstens 1 % Pixel mit Kanalabweichung > 40/255; fehlt die Datei, legt der Test sie an und meldet das – zum Erneuern löschen und neu laufen lassen; bei Abweichung entsteht `…actual.png` daneben, per `.gitignore` ausgeschlossen; Dateien über `commands.readFile/writeFile` aus `vitest/browser`, Pfade relativ zum Projektwurzelverzeichnis; Pfeillänge im Bild gegen `arrowLength`). Pixel-Hilfen `tests/browser/helpers/pixels.ts`. App: `tests/browser/ui/visual.test.ts` (Legende mit °C/K und automatischen Grenzen, Farbskala wählen, Schalter, Bereich festhalten, Popover, Pfeillegende). E2E `tests/e2e/visual.spec.ts` (Schrittrate mit/ohne Overlays bei 512²/1024², Grenze −20 %, Ausgabe der Messwerte; Bedienung; Screenshots `app-visualisierung*.png` mit `HEAT2D_E2E_SHOTS`, deutsche Oberfläche über `test.use({ locale: "de-DE" })`).
- Mehrgitter, implizit, stationär, ISO 10211 (Task_11): f64 `tests/unit/sim/ref/multigrid.test.ts` (Galerkin-Orakel `A_c = PᵀAP` dicht nachgerechnet, Überkorrektur, Restriktion/Prolongation, V-Zyklus symmetrisch und positiv definit, MGPCG ≥ 1 Dekade je ≤ 3 Iterationen bei 128²–512² homogen und Kupfer/Luft, gleiche Lösung wie Jacobi-PCG stationär und BE, Zweischichtwand, zwei Körper Δt-unabhängig), `tests/unit/sim/ref-solver-implicit.test.ts` (`planTimeStep` implizit, `RefHeatSolver` BE = `stepImplicit`, Bilanz exakt, stationär mit Fortschritt/Abbruch/`SingularProblemError`), `tests/unit/sim/iso10211.test.ts` (Szene → Rasterung → f64-MGPCG: Fall 1 alle 28 Punkte ±0,1 K und < 0,02 K gegen die analytische Reihe, Fall 2 Punkte A–I ±0,1 K, Wärmestrom 9,5 ± 0,1 W/m), `tests/unit/sim/modes.test.ts` (Modi, neue Ampelkriterien), `tests/unit/ui/steady-mode.test.ts` (Strg+Enter, `formatScientific`, Modus-Einstellung, Design-Block). ISO-Orakel ohne `src/`-Import: `tests/helpers/iso10211.ts` (Sollwerte, analytische Lösung Fall 1, Punktauswertung). GPU: `tests/browser/sim/gpu/multigrid.test.ts` (Shader kompilieren; Vergröberung aller Ebenen = f64; V-Zyklus GPU ↔ f64 < 1e-4 relativ; MGPCG mit zufälligem Operator, η in f64 nachgerechnet), `tests/browser/sim/gpu/heat-implicit.test.ts` (BE GPU ↔ f64 für alle Task_04-Szenarien < 1e-4·ΔT_max, Bilanz < 1e-5, zwei Körper ±0,01 K für Δt = 1…1000 s, stationär = f64, Kupfer/Luft ≤ 30 Iterationen, Fortschritt/Abbruch, singulär, Konvergenzrate 256²/512²/1024², ISO 10211 Fall 1 und 2 über GPU-Rasterung), Messung `tests/browser/sim/gpu/steady.bench.test.ts` (stationär 512²–2048², 1024² < 2 s; Kosten BE ↔ RKL2) mit `--silent=false`. App: `tests/browser/ui/steady.test.ts` (Modus wirkt auf Zeitschritt/Stufen/Toleranz, gespeichert; „Zu Genau wechseln“ im Ampel-Toast; Knopf und Strg+Enter lösen, Toast, Feld danach stationär). E2E: `tests/e2e/steady.spec.ts`.
- CPU-Modus (Task_12): Node `tests/unit/sim/cpu/engine.test.ts` (`CpuEngine` bitgleich zum `RefHeatSolver` im Modus Interaktiv/Genau, Bilanz < 1e-9, Feld bleibt bei Szenenänderung, Laden/Reset/Gitterwechsel, nur Sensoren ohne Neu-Rasterung; 1D-Wand stationär gegen die analytische Lösung: Thermometer linear, Wärmestromsensor und alle Pfeile = kΔT/L, q_y < 1e-6·q; `SingularProblemError`; Rückgängig nach „stationär lösen“), `client.test.ts` (Nachrichtenweg `CpuClient` ↔ `createCpuHost` über eine asynchrone Brücke: Reihenfolge, Transferables, Fortschritt, Fehler als abgelehnte Promise), `limits.test.ts` (Herunterrechnen auf 128, wählbar bis 256), `tests/unit/render/field-2d.test.ts` (RGBA = `colorAt` mit Zeilenumkehr, Isothermen im linearen Feld exakt auf der analytischen Linie inkl. Länge, Niveaus, gemeinsames Pfeilraster). Browser: `tests/browser/sim/cpu/cpu-vs-gpu.test.ts` (echter Modul-Worker gegen GPU-Rasterung + `GpuHeatSolver` + `GpuSensorProbe`, Beispielszene 128²: instationär Sensoren und Feld < 1e-4 – gemessen ≤ 1,4·10⁻⁶ bzw. 5,5·10⁻⁵ –, stationär < 2e-3 – gemessen ≤ 5,7·10⁻⁴; Werte mit `--silent=false`), `tests/browser/ui/cpu-mode.test.ts` (App mit `nav: {}`: Badge, Toast mit Grund und Herunterrechnung, keine Meldungskarte, Canvas 128², Feld gezeichnet, Auflösung bis 256, Overlay-Canvas 2D, stationär lösen, rAF-Abstände < 100 ms mit Bedienung, `backend="cpu"`). Hinweis: Browser-Tests mit `nav: {}` laufen seit Task_12 im CPU-Modus (eigener Worker je App). E2E `tests/e2e/cpu.spec.ts` (WebGPU per `addInitScript` entfernt: Start im CPU-Modus, ≥ 20 sichtbare Bilder/s bei 128² – Ausgabe der Messwerte –, rAF p95 < 50 ms, Rechteck zeichnen bei laufender Simulation, stationär lösen; `?backend=cpu`; Messung 256²; Screenshot `app-cpu-modus.png` mit `HEAT2D_E2E_SHOTS`). Testhaken: `.ed[data-backend]`, `.ed[data-fps]` (sichtbare Bilder/s), Testids `cpu-toast`, `cpu-toast-close`, `sim-error`, `strip-backend`; App-Prop `onCpuRuntime`.
- Referenzlöser-Tests (Task_04): `tests/unit/sim/ref/`. Orakel sind analytisch (Reihenschaltung, erf-Lösung, diskrete und kontinuierliche Fourier-Eigenwerte, Energieerhaltung, Gleichgewicht zweier Körper, MMS); unabhängige Hilfen (`erf`, Konvergenzordnung, deterministischer Zufall) in `tests/unit/sim/ref/helpers/oracles.ts` – ohne Import aus `src/`. Konvergenzordnungen werden aus 3–4 Gittern geprüft (Ordnung > 1,8). Fallstrick: Beim Ping-Pong `[T, next] = [next, T]` nie das Ausgangsfeld als Startpuffer übergeben (wird überschrieben) – vorher kopieren. Bei Ordnungstests von FTCS nicht `αΔt/Δx² = 1/6` wählen (Fehlerauslöschung, scheinbare Ordnung 4).

---
Pflege: Bei Änderungen an Testing-Suite oder -Strategie diese Datei sofort aktualisieren.
