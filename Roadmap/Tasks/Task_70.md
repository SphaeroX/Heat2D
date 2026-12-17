# Task_70: Speicherbandbreite ab 1024² (Performance 7/8)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_70.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Bytes je Zelle und Durchlauf senken, wo ab 1024² nicht mehr der Dispatch-Overhead dominiert.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_64 und Task_65.
- Gemeinsame Regel der Performance-Serie (Task_64–71): Jede Optimierung wird gegen die f64-Referenz bzw. die analytischen Orakel abgesichert; bestehende Tests bleiben unverändert grün. Gewinne werden mit der Messung aus Task_64 vor und nach der Änderung belegt, nicht geschätzt.

## Umfang

**Gehört dazu** (`multigrid.wgsl` `diag_at`/`off_sum`/`red_partial`/`cg_apply`/`cg_xr`/`cg_p`, `multigrid.ts` Pufferlayout, `flow.wgsl` `stage1`/`stage2`/`sum_*`/`sub_*`, `convection.wgsl`, `heat.wgsl`, `gpu-context.ts` `requiredLimits`):
1. Reduktionen in die Vektorkerne ziehen (p·q in `cg_apply`, r·z in `cg_xr` bzw. letzten Glätter-Halbschritt).
2. Diagonale vorhalten (Druck: je Ebene konstant; 1/d als f32).
3. Mittelwertabzug bei singulärem Druck (6 Dispatches) in `divergence`/`correct` falten.
4. Workgroup-Größe messen (8×8, 16×16, 32×8).
5. `advect` mit der Wärmestufe verschmelzen, wenn `maxStorageBuffersPerShaderStage` es erlaubt, sonst heutiger Weg.
6. **Experiment:** V-Zyklus in f16 (`shader-f16`), Residuum und Abbruch in f32; nur übernehmen, wenn Kontrast 10⁴ und „Stationär lösen“ halten.

**Gehört nicht dazu:** Zustandsfelder in f16, `subgroups` (nicht empfohlen).

## Research vorab

Erledigt: [`docs/research/Task_64-performance.md`](../../docs/research/Task_64-performance.md), Paket 5. Für Punkt 6 Literatur zu gemischt genauem Mehrgitter (McCormick, Benzaken & Tamstorf 2021) vorab prüfen und kurz aufarbeiten.

## Tests

- Iterationszahlen ±1 und η_true gegen f64-MGPCG; Benchmarks, ISO 10211, Task_58-Szene; Punkt 6 zusätzlich Leitwertkontrast 10⁴ und stationär lösen.
- Punkte 1 und 3 ändern die Summationsreihenfolge (nicht bitgleich): Toleranzen begründen.

## Notizen zu diesem Task

- **Stand nach Task_66:** Die App rechnet strömende Szenen lückenlos auf der GPU (Batches ≤ 2 unterwegs); GPU-Zeit je Teilschritt ist damit direkt die Rechenrate. App-Ausgang Kanal 1024 × 256 ≈ 1,29 s/s (`frame-loop.bench.test.ts`). **Offen aus Task_65/66:** Nachführen des Druck-Iterationsbudgets bräuchte das Maximum je Lösevorgang als neues Statistikfeld (heute nur Summe `T_ITERATIONS`/`T_SOLVES`); passt hierher, wenn ohnehin an `red_final`/Statistik gearbeitet wird (Nutzen nur Modus „Genau“, ≈ 0,07 ms GPU je übersprungener Iteration).
- **Messung Task_64 (GPU ms je Teilschritt, Hohlraum Interaktiv):** 1024²: `mg-L0` 1,07 (26 %), `stufen` 0,62, `korrektur` 0,27, `divergenz` 0,26, `reduktion` 0,25, `cg-vektor` 0,23, `dt` 0,19 von 4,13 ms. 2048²: `mg-L0` 17,4 (58 %), `cg-vektor` 3,2, `stufen` 2,5, `korrektur` 1,4, `reduktion` 1,4, `divergenz` 1,2 von 29,9 ms.
- **Neue Ausgangswerte nach Task_65 (GPU ms je Teilschritt, Hohlraum Interaktiv, `profile-matrix.bench`):** 1024²: `mg-L0` 1,00 (27 %), `stufen` 0,62, `mg-L1` 0,33, `reduktion` 0,27, `korrektur` 0,27, `divergenz` 0,26, `cg-vektor` 0,23, Grobdispatch `mg-L5` 0,21, `dt` 0,19 von 3,76 ms (378 Dispatches). 2048²: `mg-L0` 16,8 (57 %) von 29,2 ms. Vergleiche gegen diese Werte, nicht gegen Task_64.
- **Stand Mehrgitter nach Task_65:** Ebenen ≤ 32² rechnet `coarse_vcycle` in einem Dispatch (eine Workgroup, `storageBarrier()`); Glätter starten nur Zellen einer Farbe (`color_col`); Dispatches in `encodeIterations` tragen `skip` = 1 und kehren nach `S_DONE` sofort zurück (Kernel mit Barrieren über `workgroupUniformLoad`). Wer Reduktionen in Vektorkerne zieht (Punkt 1), muss das `skip`-Verhalten übernehmen (Barrieren nur in gleichförmigem Kontrollfluss). Zusätzlich billig: `red_final` + nachfolgender `scalars`-Schritt in einem Dispatch (12 Dispatches je Teilschritt, bitgleich). FXC-Stolperstein: Laufzeit-`bool`-Argumente an Zellfunktionen in Schleifen mit Barrieren → `E_FAIL`; Konstante je Aufrufstelle.
- **Cache-Kante ab 2048²:** Leitung je Stufe 29 µs (1024²) → 370 µs (2048², ×13 bei ×4 Zellen), `mg-L0` ×16. Bei 1024² passt der Arbeitssatz noch in den L2-Cache, bei 2048² nicht – Bytes je Zelle zählen dort doppelt. `heat.wgsl` (Stufenkernel) gehört deshalb mit auf die Liste (Punkt 4 Workgroup-Größe/Kachelung zuerst bei 2048² messen).

- **Stand nach Task_68 (Pipelines):** Pipelines entstehen nur noch über Rezepte in `src/sim/gpu/pipelines.ts` (`computeRecipe`, `bindGroupLayout`, `shaderModule`), nie direkt mit `device.createComputePipeline`. Neue oder geänderte Kernel: Rezept in die exportierte Liste des Moduls (`…_PIPELINES`) und damit in den Vorbau (`src/ui/pipeline-warmup.ts`); `pipelines-bitgleich.test.ts` prüft, dass nach dem Vorbau nichts synchron gebaut wird (neue Konstruktoren dort ergänzen). FXC-Übersetzungszeit wächst stark mit inliniertem Code – nach Kernel-Fusionen die kalte Übersetzungszeit messen (Muster: Startmessung `tests/e2e/pwa/startup.bench.spec.ts`), große Shader notfalls in Einstiegspunkte teilen.

## Akzeptanzkriterien

- GPU-Zeit je V-Zyklus und CG-Iteration bei 1024²/2048² um ≥ 15 % kleiner; `T_FAILED` = 0.

## Abschluss-Checkliste

- [ ] "Research vorab" geprüft und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests permanent in `tests/` und grün
- [ ] Messwerte vorher/nachher in `docs/architecture.md` und in der Aufarbeitung eingetragen
- [ ] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [ ] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten
