# Performance-Analyse: App, Engine, Berechnungen (Vorab-Research Task_64–71)

Stand 2026-12-17. Analyse eines Fable-5.2-Beraters (nur Code gelesen, nichts gemessen), Stichproben im Code durch die Hauptsitzung bestätigt (kein `create…PipelineAsync`, `timestamp-query` nur erkannt, gekoppeltes Δt = `COUPLED_DT_FACTOR`·Δt_pos in `sim-runtime.ts`). „gezählt“ = aus dem Code, „gemessen“ = aus `docs/architecture.md` (RTX 4080 Laptop, Dawn/D3D12). **Alle Gewinne sind Schätzungen, bis Task_64 misst** – Messwerte von Task_64 im Abschnitt „Messung Task_64“. Literaturangaben sind vor Übernahme zu prüfen.

## Kernbefunde

1. **Strömung bis 512² dispatch-gebunden.** ≈ 660 Dispatches je Teilschritt (512², Interaktiv, V(2,2), Budget 4), davon ≈ 650 im Drucklöser, fast die Hälfte auf Ebenen ≤ 16². Abgeleitete Fixkosten ≈ 4 µs je Dispatch: 512² ≈ 2,6 von 3,1 ms Fixkosten, 1024² etwa die Hälfte von 5,8 ms.
2. **Drucklöser rechnet nach Konvergenz voll weiter.** `multigrid.wgsl` setzt nach `S_DONE` nur α = β = 0; `rbgs`, `cg_apply`, `cg_xr`, `cg_p` und Reduktionen kehren nicht früh zurück. Gebraucht 3/4 (Interaktiv) bzw. 4/6 (Genau) Iterationen.
3. **GPU-Auslastung in der App ≈ 60–70 %:** ein Auftrag je Bild, 12 ms Budget (`FRAME_BUDGET_MS`), neue Arbeit erst nach `onSubmittedWorkDone`, `maxSubsteps` = 16.
4. **Gekoppelt begrenzt oft die Leitung den Zeitschritt** (Δt ≤ 0,8·Δt_pos über alle Zellen, auch Metall), während ein Strömungsteilschritt ≈ 300 Wärmestufen kostet.
5. **Keine GPU-Zeitmessung**; Regelung über Wanduhr.

Weitere Belege: Pro V-Zyklus 99 Dispatches (`multigrid.ts` `encodeVCycle`), eine CG-Iteration 107, ein Lösevorgang ≈ 649; gröbste Ebene 8 Dispatches für 1 Zelle; `rbgs` startet je Farbe das ganze Gitter (halbe Threads kehren sofort zurück), `diag_at` liest drei `vec4f` je Zelle; `zero` vor jedem V-Zyklus vermeidbar. `GpuFlowSolver.readState()` legt je Aufruf drei Staging-Puffer an und liest auch p (Partikel alle 100 ms, braucht nur u, v). `readWater` liest das ganze Feuchtefeld je Sekunde. 24 synchrone Pipeline-Erzeugungen. Start-Chunk 1,87 MB. CPU-Modus: `netHeatInflow` mit vier Randverzweigungen je Zelle, `rkl2.ts` ≈ 8 neue `Float64Array` je Schritt, 26 ns je Zelle und Stufe. Partikel: bis 5000 SVG-`<circle>` in `FieldView.svelte`. Nicht genutzt: `subgroups`, `shader-f16`, `requiredLimits`, OffscreenCanvas, SharedArrayBuffer, WASM.

## Messung Task_64 (2026-12-17, gemessen)

Profiler `src/sim/gpu/profiler.ts`, Messmatrix `tests/browser/sim/gpu/profile-matrix.bench.test.ts`, volle Tabelle in `docs/architecture.md` („Messwerte GPU-Zeit je Phase (Task_64)“). RTX 4080 Laptop, Dawn/D3D12, Chromium 159 Headless-Shell.

- **Dispatches je Teilschritt (Handzählung bestätigt):** 512² Interaktiv 660 (offener Kanal) bzw. 666 (singulärer Hohlraum, + 6 für Mittelwertabzug); V-Zyklus 99, CG-Iteration 108 (nicht 107), Lösevorgang 653. Genau 882, gekoppelt + 6, je Skalar + 2. 256²/1024²/2048²: 606/726/786 (Interaktiv).
- **GPU-Zeit je Strömungsteilschritt (Hohlraum, Interaktiv):** 256² 1,07 ms, 512² 1,53 ms, 1024² 4,13 ms, 2048² 29,9 ms. Druck-MGPCG 96/92/68/81 % davon.
- **Annahme „≈ 4 µs Fixkosten je Dispatch“: nur als Wanduhr richtig.** Auf der GPU-Zeitachse kosten fast leere Dispatches (Ebenen ≤ 16²) 1,5–1,6 µs (Probe-Pass: 1,04 µs je Leer-Dispatch). Die übrigen ≈ 2–2,5 µs je Dispatch entstehen außerhalb der GPU (Aufzeichnung im GPU-Prozess von Chromium/Dawn) plus ≈ 0,25 µs Kodieren in JS. Synchron (je Bild auf `onSubmittedWorkDone` warten, wie App und `flow-rate.bench`) addiert sich das: 512² 3,09 ms je Teilschritt (≈ 324/s). Überlappt (8 Aufträge hintereinander) 1,73 ms (≈ 580/s) ≈ GPU-Zeit + 0,2 ms.
- **Folgerung für die Pakete:** Paket 3 (Task_66, Aufträge überlappen) bringt bei 512² bis ≈ 1,8×, bei 1024² ≈ 1,3× – mehr als zunächst geschätzt. Paket 2 (Task_65) senkt die GPU-Zeit bei 512² um ≈ 0,5 ms (≈ 330 Dispatches × 1,5 µs; Ebenen ≤ 16² kosten heute 0,45 ms) und die synchrone Wanduhr um ≈ 1,2 ms. Paket 5 (Task_70): ab 2048² Cache-Kante – Leitung je Stufe 29 µs (1024²) → 370 µs (2048²), `mg-L0` 1,07 → 17,4 ms (×16 bei ×4 Zellen).
- **Gekoppelt:** ein Teilschritt 512² ≈ 1,69 ms GPU ≈ 200 Leitungsstufen (8,5 µs je Stufe), nicht ≈ 300.
- **Zeitstempel-Rundung:** im Testbrowser Auflösung ≈ 1 µs (Werte Vielfache von 128/1024 ns), nicht 100 µs; Mittelung über ≥ 5 Bilder bzw. ≥ 400 ms. Profiler-Mehraufwand (ein Pass je Phase gegen heutige Pässe) ≤ 3 %.
- **SwiftShader:** rechnet den Skalarpass bei Werten um 10⁻¹⁶ nicht reproduzierbar (Subnormale je nach Ausführungspfad); Hardware ist bitgleich reproduzierbar.

## Umsetzung Task_65 (2026-12-17, gemessen)

Paket 2 umgesetzt, bitgleich (Hardware und SwiftShader, Fixtures vor dem Umbau). Dispatches je Strömungsteilschritt 512² Interaktiv 660 → 312 (Kanal), Hohlraum 666 → 318; V-Zyklus 99 → 41. Grobebenen-Schwelle 32² statt der geschätzten 16² (gemessen besser; 64² schlechter, weil die serielle Arbeit in einer Workgroup überwiegt). GPU-Zeit je Teilschritt (Hohlraum, ungeteilt): 512² 1,53 → 1,08 ms, 1024² 4,13 → 3,76 ms; synchrone Wanduhr 512² 3,17 → 2,04 ms, 1024² 5,88 → 5,21 ms; `flow-rate.bench` 512² ≈ 340 → ≈ 565/s, 1024² ≈ 175 → ≈ 218/s (Genau ≈ 260 → ≈ 450 bzw. 141 → 198). Schätzung „512² 450–550, 1024² 220–260“ damit bei 512² übertroffen, bei 1024² am unteren Rand. Beitrag je Teilschritt (Ablation): Grobebenen ≈ 70 % des Gewinns, frühes Zurückkehren nur bei Restbudget (Genau), kompakter Farb-Dispatch ≈ 0,04/0,14 ms GPU (512²/1024²), Nullsetzen ≈ 0,02/0,04 ms. Iterationsbudget-Nachführung (Punkt 5) nicht umgesetzt: Interaktiv braucht bei 1024² das volle Budget 4 (Nachführung „Maximum + 1“ würde es erhöhen), Genau spart ≈ 50 übersprungene Dispatches ≈ 0,07 ms GPU je Teilschritt. Indirect Dispatch und Warmstart (Punkt 6) nicht gemessen (Begründung Task_65). Tabelle: `docs/architecture.md`, „Messwerte Dispatch-Diät (Task_65)“.

## Umsetzung Task_66 (2026-12-17, gemessen)

Paket 3 umgesetzt, konservativ: Rechen-Batches übernehmen exakt die Rolle des früheren Bilds (dynamische Quellen, Zeitgrenzen, Sensorabtastung, Bild-Journal, Verlauf), höchstens zwei unterwegs (mit Thermostaten einer), verkettet über `onSubmittedWorkDone` nur bei laufender gekoppelter Strömung; reine Leitung weiter ein Batch je Bild. Regler auf GPU-Zeit (Profiler „total“, 5 ms je Strömungs-Batch). Bitgleich: N Teilschritte in einem Auftrag = N in k Batches (alle Bitgleich-Szenen, mit Profiler). App „Kanal mit Hindernis“ (1024 × 256, gekoppelt): simulierte Strömungszeit 0,350 → 1,28–1,29 s/s (× 3,7; Schätzung 1,3–1,6×), 181 → ≈ 660 Teilschritte/s, 60 Bilder/s, rAF-p95 16,7 ms unverändert. Ursache des großen Gewinns: das alte 12-ms-Budget regelte auf die Wanduhr bis `onSubmittedWorkDone` inklusive Wartezeit auf das Bild; die Schritte je Bild blieben bei 3 und die GPU war nur zu ≈ 25 % belegt (nicht 60–70 %). Rücklesungen: fester Staging-Ring, Partikel nur u, v in f32 (keine Vollfeld-Allokation je 100 ms, auch bei 1024² mit 1000 Partikeln), Wasserbilanz als GPU-Reduktion mit f64-Endsumme (Toleranz 12·2⁻²⁴·Σ|ε w|V). Iterationsbudget-Nachführung (aus Task_65) nicht umgesetzt: der Staging-Ring liefert das Maximum je Lösevorgang nicht ohne Zusatzaufwand (Begründung im Task). Tabelle: `docs/architecture.md`, „Bildschleife und Rücklesungen (Task_66)“.

## Umsetzung Task_67 (2026-12-17, gemessen)

Paket 4 umgesetzt (reine Darstellung). Leerlauf Skript je Bild 2,19 → 0,43 ms (Ziel ≤ 1 ms), angehalten 2,44 → 0,05 ms und 59,9 → 0 Darstellungen/s (Ursache: Rückkopplung Statistik → neues `visual` → `dirty`; jetzt inhaltlicher Vergleich). Schwere Statistik (`emit`) mit 15 Hz, leichte Meldung (`onLive`: Zeit, Schritte, Partikel) je Bild; Min/Max-Pass der Overlays ebenfalls ≤ 15 Hz. Partikel über 100 als Canvas 2D (≈ 0,7 ms für 5000), bis 100 weiter SVG; Export (PNG/Video) zeichnet jetzt Partikel. 5000 Partikel 512² Kanal mit Strömung: 60 rAF/s mit und ohne Stöße, Skript 0,8 ms je Bild; Partikellage 40–42 Hz, begrenzt durch die CPU-Partikelphysik (Nachbarsuche vorher 57 % der Hauptthreadzeit → dichtes Gitter, bitgleich). Vorher (5000 Dokumentpartikel als SVG) 20 rAF/s, Skript 18,4 ms je Bild. Offen: 5000 *Dokument*partikel ≈ 28 rAF/s wegen 5000 Karten im Szenen-Tab (DOM ≈ 140 000 Knoten); Touch 28–31 fps im E2E-Test = einmaliger ≈ 1,7-s-Stillstand des GPU-Prozesses kurz nach dem Start (nach Anlauf 60,4 fps). Tabelle: `docs/architecture.md`, „Hauptthread und Darstellung (Task_67)“.

## Umsetzung Task_68 (2026-12-17, gemessen)

Paket 8 umgesetzt. Befund: Chromium/Dawn übersetzt synchron erzeugte Pipelines im GPU-Prozess (FXC) – kalt ≈ 3 s für alle Module, davon Raster ≈ 1,06 s, Mehrgitter ≈ 0,6 s, Strömung ≈ 0,48 s, Sensoren ≈ 0,32 s. Während dieser Zeit stehen Compositor und rAF (der „1,7-s-Stillstand“ aus Task_67). `create…PipelineAsync` übersetzt auf Arbeitsthreads parallel (4 Raster-Pipelines parallel 1,25 s statt 4 × 1,1 s). Dawn hält Pipelines je Profil zwischengespeichert (zweites Device ≈ 4 ms), ein neues Browserprofil (Playwright-Kontext) ist kalt. Umsetzung: Pipeline-Ablage je Device mit Rezepten, Startsatz vor dem ersten Rechenauftrag asynchron, Rest im Leerlauf; Raster-Shader in zwei Einstiegspunkte geteilt (≈ 1,08 s → ≈ 0,57 s parallel, bitgleich); Adapter/Device vor dem App-Chunk angefragt. Erstes Feldbild kalt 2469 → 1333 ms (−46 %), bei laufendem Browser 2010 → 1174 ms (−42 %), erster Strömungsteilschritt nach Szenenwechsel 1485 → 282 ms (−81 %), größter rAF-Abstand nach dem Start 1667 → 50 ms. Start-Chunk 1893 → 1459 kB (−23 %) (Dialoge, Galerie, Bericht, Umrisssuche, CPU-Laufzeit, Validierung als Chunks; WGSL ohne Kommentare) – das Ziel ≤ 1,0 MB ist ohne Umbau von Katalog (synchrone Kommandos), Übersetzer (beide Sprachen synchron) und Editor nicht erreichbar (Rest: Katalog 105 kB, Sprachen 118 kB, Szene/Import 111 kB, clipper2 76 kB über Behälter und Messer synchron, Editor/Komponenten, GPU-Löser). Touch-E2E 28–31 → 60,5 fps. WebView2 (Rauchtest): wählt ohne Windows-Grafikeinstellung die NVIDIA-GPU; ob wegen `powerPreference`, ist nicht unterscheidbar (Headless-Chromium liefert hier auch bei `low-power` NVIDIA) – die Desktop-App warnt, wenn die integrierte GPU aktiv ist, der Rauchtest meldet Adapter und Systemliste. Tabelle: `docs/architecture.md`, „Start und Pipelines (Task_68)“.

## Maßnahmenpakete (→ Tasks)

| Paket | Task | Inhalt | Aufwand | erwarteter Gewinn (Schätzung) | Risiko Physik |
|---|---|---|---|---|---|
| 1 Messung | Task_64 | Timestamp-Queries je Phase, Dispatch-Zähler, Messmatrix | klein–mittel | Grundlage | keines |
| 2 Druck-Dispatch-Diät | Task_65 | Grobebenen ≤ 16² in einem Dispatch, `zero` streichen, kompakter Farb-Dispatch, frühes Zurückkehren nach `S_DONE`, Iterationsbudget | mittel | 512² ≈ 300 → 450–550, 1024² ≈ 170 → 220–260 Teilschritte/s | gering, weitgehend bitgleich |
| 3 Bildschleife/Rücklesungen | Task_66 | Rechen-Batches unabhängig von rAF, Regler auf GPU-Zeit, Staging-Ring, Wasserbilanz als GPU-Reduktion | mittel | 1,3–1,6× simulierte Zeit in der App | gering; Verlauf/Planer beachten |
| 7 Hauptthread/Darstellung | Task_67 | Partikel instanziert statt SVG, `emit` aufteilen, Touch-fps, Min/Max seltener | klein–mittel | fallweise groß | keines |
| 8 Start/Desktop | Task_68 | Async-Pipelines vorwärmen, Code-Splitting, Adapter-Hinweis | klein–mittel | Startzeit −30 %, Einzelfall 5–10× | keines |
| 4 Zeitschritt gekoppelt | Task_69 | Leitungsgrenze im gekoppelten Schritt aufheben (RKL2 in der Kopplung oder Subcycling) | groß, mit Research | 1×–20× szenenabhängig | hoch |
| 5 Bandbreite ab 1024² | Task_70 | Reduktionen falten, Diagonale vorhalten, Mittelwertabzug falten, Workgroup-Größe, `advect`+Stufe fusionieren, Experiment f16-V-Zyklus | mittel–groß | 10–20 % ab 1024² | mittel |
| 6 CPU-Modus | Task_71 | Schleifen trennen und Arbeitsfelder wiederverwenden (bitgleich), optional WASM/SIMD, optional Worker-Pool | mittel–groß | 2–4× auf Fallback-Geräten | Bitgleichheit Pflicht |

Details je Paket (betroffene Dateien, Methode, Absicherung, Akzeptanz) stehen in den Task-Dateien.

## Geprüft, kein eigener Task

Sichtfaktoren (16/37 ms bei 256²/512² im Worker, nur bei Geometrieänderung, Eimergitter + DDA); Radiosität je Bild (GPU, warm gestartet); reine Leitung (2000 RKL2-Schritte/s bei 1024², ein Dispatch je Stufe); Verlauf (< 0,1 %); Zeichnen bei Bedarf (`dirty`) vorhanden.

## Nicht empfohlen

Jacobi/Chebyshev statt Rot-Schwarz (schwächere Glättung, gleiche Dispatch-Zahl); Zustandsfelder in f16 (zerstört Kompensation und Bilanz); `subgroups` für Reduktionen (≈ 10 von 660 Dispatches, < 3 %); OffscreenCanvas-Umzug der Laufzeit (Hauptthread ohnehin überwiegend frei); Partikelphysik auf der GPU (≤ 5000 Partikel, f64-Orakel 10⁻¹²); nativer wgpu-Löser in Rust (WebView2 nutzt dasselbe Dawn/D3D12).

## Unsicherheiten

Vor Task_64 nichts gemessen (seit Task_64: Abschnitt „Messung Task_64“). Nicht im Detail gelesen: Strahlung, Partikel-Engine, CPU-Engine, Overlay, Sensor-Probe, Verlauf. Nicht belegt: Dawn-Prüfung bei Indirect Dispatch, `powerPreference` in WebView2 auf Hybrid-Laptops, Zeitstempel-Rundung (Chromium 100 µs ohne Entwickler-Schalter; im Testbrowser gemessen ≈ 1 µs, Task_64), Cross-Origin-Header in Tauri.

Quellen zur Prüfung: Meyer, Balsara & Aslam 2014 (RKL2); Verwer & Sommeijer 2004 (IMEX-RKC); Vaidya et al. 2017 (RKL mit Advektion); McCormick, Benzaken & Tamstorf 2021 (gemischt genaues Mehrgitter).
