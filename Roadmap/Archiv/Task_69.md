# Task_69: Gekoppelter Zeitschritt ohne Leitungsgrenze (Performance 6/8, mit Research) – nicht umgesetzt

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_69.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Die Leitungsgrenze Δt ≤ 0,8·Δt_pos (`COUPLED_DT_FACTOR`) im gekoppelten Schritt aufheben, damit der teure Strömungsteilschritt nur noch von CFL und Viskosität begrenzt wird – bei gleicher Genauigkeit der Kopplung.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_64 (Messung). Einziges Paket der Serie, das die Zeitintegration der Physik ändert – höchstes Risiko.
- Gemeinsame Regel der Performance-Serie (Task_64–71): Jede Optimierung wird gegen die f64-Referenz bzw. die analytischen Orakel abgesichert; bestehende Tests bleiben unverändert grün. Gewinne werden mit der Messung aus Task_64 vor und nach der Änderung belegt, nicht geschätzt.

## Umfang

**Gehört dazu:**
- Zuerst auszählen, welche Grenze in den Galerieszenen bindet (CFL, Viskosität, Leitung, Strahlung, Thermostat); ohne nennenswerte leitungsgebundene Szenen endet der Task mit diesem Befund.
- Verfahren nach Research, Vorschlag: RKL2 für die Leitung innerhalb des Strömungsschritts mit eingefrorener Advektion A(Tⁿ) als Quellterm, außen Heun-Korrektur (stationärer Zustand D(T) + A(T) = 0 bleibt Fixpunkt); einfachere Variante: m explizite Leitungs-Teilschritte je Strömungsschritt.
- Zuerst f64 in `ref/convection.ts` (`stepCoupled`, `coupledTimeStep`), dann GPU (`convection.ts`, `heat-solver.ts` `encodeCoupledStage`, `convection.wgsl` `advect`, `scalar.ts`), Laufzeit `applyFlowMode`, `modes.ts`. Schalter bleibt aus, bis alles grün ist; im Modus „Genau“ ggf. dauerhaft aus.
- Optional: CFL im Modus „Interaktiv“ anheben, nur nach Messung an den Benchmarks.

## Research vorab

**Erledigt (2026-12-17):** [`docs/research/Task_69-gekoppelter-zeitschritt.md`](../../docs/research/Task_69-gekoppelter-zeitschritt.md) (Fable-Berater: Auszählung der Galerieszenen, f64-Prototyp der Verfahren, Literatur, Testorakel). – Ursprünglicher Auftrag: **vor jedem Code abarbeiten** und in `docs/research/` aufarbeiten: Stabilität und Zeitordnung der gesplitteten bzw. RKL-gekoppelten Advektion-Diffusion, Monotonie von RKL2 mit Quellterm, expliziter Auftrieb in stabiler Schichtung (Δt ≲ 1/N, in der Roadmap unter Task_32 offen), Wechselwirkung mit Strahlungs- und Thermostatgrenzen. Quellen prüfen: Meyer, Balsara & Aslam 2014; Verwer & Sommeijer 2004; Vaidya et al. 2017. Testorakel ableiten. Ausgangspunkt: [`docs/research/Task_64-performance.md`](../../docs/research/Task_64-performance.md), Paket 4.

## Tests

- f64 zuerst: de Vahl Davis Ra 10⁴–10⁶ innerhalb der heutigen Toleranzen, Rayleigh-Bénard 1600/1800, Konjugationsfall (Flüsse auf 10⁻⁵ gleich), Energiebilanz geschlossene Box, Zeitordnungstest, Lock-Exchange (Task_59), Kanal mit Einlass (Task_63).
- GPU ↔ f64 auf 10⁻⁴ der Spannen.

## Notizen zu diesem Task

- **Stand nach Task_66:** Strömende Szenen sind in der App jetzt GPU-gebunden (Rechen-Batches lückenlos, ≤ 2 unterwegs, 5 ms GPU-Zeit je Batch). Eine Einsparung je Teilschritt schlägt nahezu 1:1 auf die simulierte Zeit je Sekunde durch. App-Messung mit `tests/browser/ui/frame-loop.bench.test.ts` (Kanal 1024 × 256: Ausgang nach Task_66 ≈ 1,29 s/s, nicht mehr 0,35). Zeitgrenzen (Strahlung, Thermostate, Sonne, Planer) gelten jetzt je Batch statt je Bild.
- **Messung Task_64:** ein gekoppelter Teilschritt 512² kostet ≈ 1,69 ms GPU-Zeit ≈ 200 Leitungsstufen (8,5 µs je Stufe), 1024² ≈ 5,1 ms ≈ 170 Stufen (29 µs) – die Größenordnung der Aufarbeitung (≈ 300) stimmt, das Verhältnis ist etwas kleiner. Phasen gekoppelt 1024²: `waerme` 0,40 ms, `kraft` 0,33 ms je Teilschritt (Druck 57 %).

- **Stand nach Task_68 (Pipelines):** Pipelines entstehen nur noch über Rezepte in `src/sim/gpu/pipelines.ts` (`computeRecipe`, `bindGroupLayout`, `shaderModule`), nie direkt mit `device.createComputePipeline`. Neue oder geänderte Kernel: Rezept in die exportierte Liste des Moduls (`…_PIPELINES`) und damit in den Vorbau (`src/ui/pipeline-warmup.ts`); `pipelines-bitgleich.test.ts` prüft, dass nach dem Vorbau nichts synchron gebaut wird (neue Konstruktoren dort ergänzen). FXC-Übersetzungszeit wächst stark mit inliniertem Code – nach Kernel-Fusionen die kalte Übersetzungszeit messen (Muster: Startmessung `tests/e2e/pwa/startup.bench.spec.ts`), große Shader notfalls in Einstiegspunkte teilen.

- **Ergebnis der Auszählung (Research):** 6 von 8 Galerieszenen mit Strömung sind rein CFL-gebunden, Gewinn 1,00× (Heizkörper unter dem Fenster: Leitungsgrenze 192 ms gegen Δt 3,5 ms, Faktor 54 Abstand). Leitungsgebunden sind nur „Kanal mit Hindernis“ und „Auto im Windkanal“ (frei bewegliches Metall, 1024×256): Gewinn 1,90×/1,92× Interaktiv, 1,14×/1,15× Genau. Strahlung, Thermostat, Sonne, Planer binden nirgends. Obergrenze für Metall in Luft α_Metall/ν ≈ 6,5–7,8, für reine Luft 1/Pr ≈ 1,4.
- **Entscheidung per Delegation (2026-12-17): Task als „nicht umgesetzt“ abgeschlossen (Befund), kein Produktivcode. Vom Nutzer am 2026-12-17 bestätigt.** Das Akzeptanzkriterium „Heizkörper ≥ 2×“ ist prinzipiell unerfüllbar, die Metall-in-Luft-Szenen bleiben unter 2×, und der Task war der einzige Eingriff der Serie in die Zeitintegration (Folgearbeit an Skalargrenze, N-Grenze, Batch-Grenzen, Bild-Journal). Der Task sah genau diesen Ausgang vor („ohne nennenswerte leitungsgebundene Szenen endet der Task mit diesem Befund“).
- Falls der Nutzer den Hebel für Elektronik-Szenen später doch will: Verfahren b3 (RKL2-Leitung, Advektion eingefroren, Korrektor mit Trapezmittel), nur Interaktiv, Schalter Standard aus; Testorakel und Umsetzungsplan in der Aufarbeitung, Abschnitte 7 und 8. Erwartet ≈ 1,29 → ≈ 2,3 s/s im Kanal (geschätzt).

## Akzeptanzkriterien

- Alle Benchmarks innerhalb ihrer Toleranzen; „Heizkörper unter dem Fenster“ und eine Metall-in-Luft-Szene ≥ 2× simulierte Zeit je Sekunde; Genauigkeitsampel unverändert.

## Abschluss-Checkliste

- [x] "Research vorab" geprüft und verlinkt
- [x] Akzeptanzkriterien geprüft: nicht erreichbar, Task mit Befund beendet (kein Code, keine Tests geändert)
- [x] Befund in der Aufarbeitung und in `docs/research/Task_64-performance.md` eingetragen (keine Messwerte vorher/nachher, da kein Code)
- [x] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- Den Zeitschritt in den Galerieszenen begrenzt fast immer die CFL-Zahl. Hebel für alle Szenen sind Einsparungen je Teilschritt (Task_70) oder eine höhere CFL-Zahl im Modus „Interaktiv“ (nicht untersucht; eigener Task mit Messung an den Benchmarks, MUSCL + Heun).
- Festgehaltene Körper (Rolle `fixed`) zählen nicht zu Δt_pos; nur frei bewegliches Metall in der Strömung macht die Leitungsgrenze bindend.
- Latente Abhängigkeit: Die Skalar-Zeitgrenze (`scalarDtLimit`) ist in der GPU-Laufzeit heute nur durch 0,8·Δt_pos mitgeschützt. Wer `COUPLED_DT_FACTOR` lockert, muss sie ausdrücklich in `dtMax` aufnehmen; ebenso eine Auftriebsgrenze Δt ≲ 1/N (stabile Schichtung, „Haus in der Sonne“: 0,8·Δt_pos = 10 s gegen 1/N ≈ 2,4 s – dort bindet heute die CFL-Zahl).
- Splitting-Verfahren (Lie, Strang) verlieren den stationären Fixpunkt (Drift ×1100 bzw. ×140 im Prototyp) – für Heat2D ungeeignet.
