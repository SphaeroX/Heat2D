# Task_64: Messung zuerst – GPU-Zeit je Phase (Performance 1/8)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_64.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Belastbare Ausgangswerte für alle Performance-Tasks: GPU-Zeit je Phase per `timestamp-query` statt Wanduhr, Dispatches je Teilschritt, feste Messmatrix. Ohne diesen Task werden keine Gewinne behauptet.

## Kontext & Abhängigkeiten

- Keine Voraussetzung. Grundlage für Task_65–71.
- Gemeinsame Regel der Performance-Serie (Task_64–71): Jede Optimierung wird gegen die f64-Referenz bzw. die analytischen Orakel abgesichert; bestehende Tests bleiben unverändert grün. Gewinne werden mit der Messung aus Task_64 vor und nach der Änderung belegt, nicht geschätzt.

## Umfang

**Gehört dazu:**
- Neu `src/sim/gpu/profiler.ts`: `timestampWrites` je Compute-Pass, `resolveQuerySet` in einen Staging-Ring, asynchrones Lesen; Feature in `gpu-context.ts` anfordern, wenn der Adapter es hat (`detect.ts` erkennt es schon).
- Profilmodus in `flow.ts`, `multigrid.ts`, `convection.ts`, `heat-solver.ts`, `scalar.ts`: Der Teilschritt wird in Phasen-Pässe geteilt (Δt, Stufen, Divergenz, V-Zyklus je Ebene, CG-Vektorkerne, Reduktionen, Wärme, Skalare). Aus = heutige Kodierung.
- Dispatch-Zähler je Teilschritt (CPU, beim Kodieren).
- Messmatrix 256²/512²/1024²/2048² × Interaktiv/Genau × Leitung/Strömung/gekoppelt/mit Skalaren als Benchmark-Test (Muster `*.bench.test.ts`), Ergebnis-Tabelle in `docs/architecture.md`.
- Optional sichtbar: GPU-Zeit je Bild in der Statusleiste bzw. per API (`sim.status`), nur Entwicklerhilfe.

**Gehört nicht dazu:** Optimierungen selbst; Testlaufzeit.

## Research vorab

Erledigt: [`docs/research/Task_64-performance.md`](../../docs/research/Task_64-performance.md), Paket 1.

## Tests

- Profilmodus aus: Felder bitgleich zum Stand vor dem Task (Leitung, Strömung, gekoppelt mit Skalaren, 40 Teilschritte).
- Profilmodus an: Felder ebenfalls bitgleich (nur die Pass-Aufteilung ändert sich) – sonst Ursache dokumentieren.
- Summe der Phasenzeiten innerhalb 10 % der Gesamt-GPU-Zeit; ohne Feature Rückfall auf Wanduhr mit Kennzeichnung.
- Dispatch-Zähler gegen die Handzählung der Aufarbeitung (512², Interaktiv: ≈ 660 ± Toleranz, Abweichungen erklären).

## Akzeptanzkriterien

- Tabelle „ms je Phase, Dispatches je Teilschritt“ für die Messmatrix in `docs/architecture.md`; Befund, ob die Annahme „≈ 4 µs Fixkosten je Dispatch“ stimmt.
- Hinweis zur Zeitstempel-Rundung (Chromium 100 µs) dokumentiert; Mittelung über viele Wiederholungen.

## Notizen zu diesem Task

- Entscheidung per Delegation (2026-12-17): Paketreihenfolge nach der Aufarbeitung (1 → 2 → 3 → 7 → 8 → 4 → 5 → 6).
- **Entscheidung per Delegation (2026-12-17): Phasen per Proxy statt neuer Signaturen.** Die Löser behalten ihre Schnittstellen (`encodeSubstep(pass, …)`, `encodeSolve(pass, …)` usw.). Mit Profiler öffnen sie einen `ProfiledPass`, der an jeder Phasenmarke (`markPhase`) den Compute-Pass beendet, einen neuen mit `timestampWrites` beginnt und Pipeline/Bind-Gruppen übernimmt. Ohne Profiler ist `markPhase` wirkungslos (ein `instanceof`) und die Kodierung identisch zu vorher. Phasen im Mehrgitter ergeben sich aus dem Uniform-Slot (Ebene) automatisch.
- **Entscheidung per Delegation: zwei Stufen** `phases` (ein Pass je Phase) und `total` (heutige Pässe, nur Zeitstempel). `total` misst den Mehraufwand der Aufteilung (≤ 3 %) und ist die billige Reglergröße für Task_66.
- **Entscheidung per Delegation: Bitgleich-Orakel als Hash-Fixture je Adapter**, angelegt vor dem Umbau (`tests/browser/sim/gpu/__fixtures__/profile-fields.json`, Muster Golden-Image: fehlt der Adapter, wird er angelegt). Für SwiftShader zählen Beträge < 10⁻¹² als 0: SwiftShader rechnet den Skalarpass (Szene „skalare“) schon vor Task_64 nicht reproduzierbar (Abweichungen nur bei Werten 10⁻¹⁶…10⁻²⁵, vermutlich Subnormale in van-Leer-Zwischenwerten je nach Ausführungspfad); die Hardware vergleicht exakt.
- **Entscheidung per Delegation: Messszenen direkt aus Problemen** (`tests/browser/helpers/profile-scenes.ts`) statt aus Galerieszenen – 2048² ohne Rasterung in Sekunden aufgebaut, Leitung/Strömung/gekoppelt/Skalare klar getrennt.
- **Entscheidung per Delegation: Anzeige „GPU-Zeit je Bild“ (optional) nicht umgesetzt**, sondern nach Task_66 verschoben (Notiz dort): dort entsteht ohnehin der Regler auf GPU-Zeit in der Laufzeit; eine Anzeige jetzt hätte `sim-runtime.ts` zweimal umgebaut.
- **Zusatztest** „Dispatch-Zähler = tatsächliche dispatchWorkgroups-Aufrufe ohne Profiler“ (strukturunabhängig, Spion am `GPUComputePassEncoder.prototype`), damit Task_65 nur den ausdrücklich als „Stand Task_64“ markierten Handzählungstest umstellen muss (Entscheidung dazu in Task_65 notiert).
- Wanduhr-Rückfall: ohne `timestamp-query` misst `read()` von `endFrame` bis `onSubmittedWorkDone` (`source: "wall"`), Phasenzeiten NaN, Dispatches weiter gezählt.

## Abschluss-Checkliste

- [x] "Research vorab" geprüft und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests permanent in `tests/` und grün
- [x] Messwerte vorher/nachher in `docs/architecture.md` und in der Aufarbeitung eingetragen (Ausgangswerte; dieser Task optimiert nichts)
- [x] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Messen:** `npx vitest run --project browser tests/browser/sim/gpu/profile-matrix.bench.test.ts --silent=false` (≈ 1,5 min) gibt die Tabelle „ms je Phase, Dispatches je Teilschritt“ als Markdown aus; Ergebnis Stand Task_64 in `docs/architecture.md` („Messwerte GPU-Zeit je Phase (Task_64)“) und in der Aufarbeitung. Gewinne der Folge-Tasks mit dieser Matrix vorher/nachher belegen (Spalte „ungeteilt“ = GPU-Zeit ohne Profiler-Mehraufwand, „überlappt“ = erreichbarer Durchsatz ohne Synchronisation je Bild).
- **Kernbefund:** Fixkosten je Dispatch auf der GPU ≈ 1,5 µs (nicht 4 µs). Die 4 µs der Aufarbeitung sind Wanduhr: 1,5 µs GPU + ≈ 2–2,5 µs Aufzeichnung im GPU-Prozess (Chromium/Dawn) + ≈ 0,25 µs JS. Der Off-GPU-Teil verschwindet, sobald Aufträge überlappen (512² Strömung: synchron 3,09 ms, überlappt 1,73 ms, GPU 1,53 ms je Teilschritt) → Task_66 lohnt mehr als geschätzt, Task_65 spart GPU-seitig ≈ 0,5 ms bei 512².
- **Dispatch-Handzählung bestätigt:** 512² Interaktiv 660 (Kanal) / 666 (singulärer Hohlraum); V-Zyklus 99, CG-Iteration 108, Lösevorgang 653; gekoppelt + 6, je Skalar + 2, Genau 882.
- **Ab 2048² Cache-Kante** (Leitung je Stufe ×13, `mg-L0` ×16 bei ×4 Zellen) → Bandbreite zählt dort doppelt (Task_70).
- **Profiler nutzen:** `solver.profiler = new GpuProfiler(device, { level })` auf dem Löser, der die Pässe öffnet (`GpuConvection` bei Strömung mit Wärme, sonst `GpuFlowSolver`/`GpuHeatSolver`); je Bild `endFrame(encoder)` → submit → `await read()`. Neue Kernel in neuen Phasen: vor dem ersten `setPipeline` `markPhase(pass, "name")` setzen; im Mehrgitter genügt der Uniform-Slot. Neue Pässe über `beginComputePass(encoder, label, this.profiler)` öffnen.
- **Device braucht das Feature:** `createGpuContext` fordert `timestamp-query` an; Test-Devices aus `requireDevice()` haben es nicht (dort Rückfall auf die Wanduhr) – für Zeitmessungen eigenes Device mit `requiredFeatures: ["timestamp-query"]`.
- **Zeitstempel:** im Testbrowser ≈ 1 µs Auflösung (Vielfache von 128/1024 ns); trotzdem mitteln. Leer-Pass mit Zeitstempeln ≈ 1,25 µs.
- **SwiftShader-Befund:** Skalarpass nicht reproduzierbar bei Werten um 10⁻¹⁶ (vorbestehend, physikalisch bedeutungslos); in Bitgleich-Tests auf Software-Adaptern kleine Beträge ausblenden.

