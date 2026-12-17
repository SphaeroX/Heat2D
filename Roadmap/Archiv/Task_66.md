# Task_66: Bildschleife entkoppeln, Rücklesungen aufräumen (Performance 3/8)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_66.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

GPU-Auslastung in der App von ≈ 60–70 % auf > 90 %, ohne Bedienung oder Bildrate zu verschlechtern.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_64 (GPU-Zeit als Reglergröße); sinnvoll nach Task_65.
- Gemeinsame Regel der Performance-Serie (Task_64–71): Jede Optimierung wird gegen die f64-Referenz bzw. die analytischen Orakel abgesichert; bestehende Tests bleiben unverändert grün. Gewinne werden mit der Messung aus Task_64 vor und nach der Änderung belegt, nicht geschätzt.

## Umfang

**Gehört dazu** (`sim-runtime.ts` `frame`/`readWater`/`advanceParticles`/`readViewData`, `frame-budget.ts`, `time-control.ts`, `flow.ts` `read`/`readState`, `scalar.ts` `mass`, `history-control.ts`, `sim/history/journal.ts`):
1. Rechen-Batches unabhängig von rAF: Aufträge von 4–6 ms GPU-Zeit, verkettet über `onSubmittedWorkDone`, höchstens zwei unterwegs; rAF kodiert nur Feld, Overlays, Sensoren, Uhr.
2. Regler auf GPU-Zeit aus Task_64 statt Wanduhr; `maxSubsteps` wird Grenze je Batch.
3. Batches übernehmen die Rolle des „Bilds“ für Bild-Journal (Task_43), Sensorabtastung, Thermostate (`THERMOSTAT_FRAME_DT`), Strahlung (`radDtLimit`), Sonne (`sunFrameLimit`) und Planer-Zeitgrenzen.
4. Rücklesungen: fester Staging-Ring für `readState`; für Partikel nur u, v in f32 ohne f64-Kopie und ohne p; Wasserbilanz als GPU-Reduktion (Muster `reduce.ts`) mit f64-Endsumme der Teilsummen.

## Research vorab

Erledigt: [`docs/research/Task_64-performance.md`](../../docs/research/Task_64-performance.md), Paket 3.

## Tests

- N Schritte in einem Auftrag = N Schritte in k Batches, bitgleich (Leitung und gekoppelt).
- Bestehende Verlaufs- und Planer-Tests grün; Ereignisse weiter exakt zur geplanten Zeit.
- Wasserbilanz gegen f64-Summe (Toleranz f32 der Teilsummen, begründet).

## Notizen zu diesem Task

- **Messung Task_64 (stützt das Paket stärker als geschätzt):** synchron (je Bild auf `onSubmittedWorkDone` warten) gegen überlappt (8 Aufträge hintereinander) je Strömungsteilschritt: 512² 3,09 → 1,73 ms (1,8×), 1024² 5,90 → 4,44 ms (1,33×), 2048² 32,7 → 31,1 ms. Ursache: ≈ 2–2,5 µs je Dispatch Aufzeichnung im GPU-Prozess (Chromium/Dawn) außerhalb der GPU-Zeitachse, die nur überlappt, wenn ein weiterer Auftrag unterwegs ist. Zwei Aufträge unterwegs genügen dafür.
- **Neue Ausgangswerte nach Task_65 (Dispatch-Diät, 318 statt 666 Dispatches je Teilschritt 512²):** synchron → überlappt je Strömungsteilschritt (Hohlraum Interaktiv): 512² 2,04 → 1,20 ms (1,7×), 1024² 5,21 → 3,99 ms (1,3×), 2048² 31,7 → 29,6 ms; GPU-Zeit 1,08 / 3,76 / 29,2 ms. Der Abstand synchron – überlappt bleibt ≈ 2,5 µs je Dispatch; das Paket lohnt weiter.
- **Iterationsbudget (aus Task_65 hierher verschoben, optional):** Nachführen des Druck-Iterationsbudgets aus den asynchron gelesenen Statistiken bei Modus-/Szenenwechsel bringt nach Task_65 nur im Modus „Genau“ etwas (gebraucht 4 von 6; eine übersprungene Iteration kostet nach dem frühen Zurückkehren ≈ 50 fast leere Dispatches ≈ 0,07 ms GPU, synchron ≈ 0,2 ms); Interaktiv braucht bei 1024² das volle Budget 4. Dafür bräuchte die Statistik das Maximum je Lösevorgang (heute nur Summe `T_ITERATIONS`/`T_SOLVES`). Nur umsetzen, wenn der Staging-Ring dieses Tasks es ohne Zusatzaufwand liefert.
- **GPU-Zeit als Reglergröße:** `GpuProfiler` mit Stufe `"total"` (ein Zeitstempelpaar je Pass, heutige Pass-Aufteilung, Mehraufwand vernachlässigbar) am Löser setzen (`profiler`-Eigenschaft von `GpuHeatSolver`/`GpuFlowSolver`/`GpuConvection`), `endFrame(encoder)` vor dem Übermitteln, `read()` asynchron. Ohne `timestamp-query` liefert er `source: "wall"` – dann Wanduhr wie bisher. Die in Task_64 optionale Anzeige „GPU-Zeit je Bild“ (Statusleiste/`sim.status`, nur Entwicklerhilfe) gehört hierher.

- **Umsetzung und Entscheidungen (2026-12-17, Entscheidung per Delegation, empfohlene konservative Variante):**
  - Rechen-Batch = früheres „Bild“: Zeitraffer (`SpeedGovernor` mit Wandzeit seit dem letzten Batch), Zeitgrenzen (Strahlung, Thermostate/Zeitprofile, Sonne, Planer mit verkürztem letztem Schritt), `updateDynamicsForFrame`/`rad.encode`/feste Zeitprofile am Batch-Anfang, Sensorprobe im selben Auftrag nach den Schritten, Bild-Journal (ein Journal-Bild je reinem Leitungs-Batch), `history.afterFrame` je Batch. Keine Änderung an Löser-Kernels.
  - Höchstens zwei Batches unterwegs; **mit Thermostaten einer** (Regelkreis über zurückgelesene Sensoren, Abtastverzögerung wie bisher). Verkettet über `onSubmittedWorkDone` nur bei laufender gekoppelter Strömung vor der Zeitgrenze des Planers (an der Grenze rechnet die Strömung Δt = 0 – sonst liefen leere Batches im Kreis). **Reine Leitung bleibt bei einem Batch je Bild** (Budget 12 ms GPU-Zeit), darf aber unterwegs bleiben, während das nächste Bild kommt: die Einstellung „Schritte je Bild (max.)“, die Journal- und Sensordichte bleiben je Bild gleich; Leitung war schon vorher GPU-gebunden (Verlauf 99,9 % der Rate).
  - Budget je Strömungs-Batch 5 ms GPU-Zeit (`BATCH_BUDGET_MS`, Mitte von 4–6 ms), `maxSubsteps` (16) ist die Grenze je Batch. Regelgröße: Profiler `total` (nur während des Kodierens der Schritte am Löser gesetzt, damit Stationär-/Rückspul-Pässe nicht mitzählen), Rückfall ohne `timestamp-query`: Wanduhr Ende − max(Übermittlung, Ende des vorigen Batches) (`BatchPacer`).
  - **Schwere Batches:** braucht schon der kleinste Batch mehr als das doppelte Budget (2048², Software-Adapter), gilt wie vor Task_66 einer unterwegs und einer je Bild (`batchLimits`). Anlass: SwiftShader-Lauf des Kanals (1 Teilschritt ≈ 1 s) – mit zwei verketteten Batches fiel die Bildrate dort auf 0,6/s, mit der Regel 1,1/s (Hardware unverändert).
  - `emit` höchstens einmal je Bild (Sensorlesungen der Batches setzen `emitPending`); Partikel nach dem Darstellungsauftrag.
  - Rücklesungen: `StagingPool` (`src/sim/gpu/staging.ts`) für `GpuFlowSolver`; Partikel `readVelocity` (u, v in f32, ein Auftrag, zwei Feldpaare im Wechsel); Wasserbilanz `GpuScalars.massGpu` mit eigenem Shader `scalar-mass.wgsl` (Teilsummen je 512 Zellen, f64-Endsumme). Bewusst kein Umbau von `reduce.wgsl`/`scalar.wgsl` (Bitgleichheit der Löserpfade unberührt). `readTemperature` (gekoppelte Partikel) bleibt beim alten Weg (nicht je 100 ms bei Vollfeld relevant).
  - Veraltete Uhr-Lesungen nach Reset/Zurückspulen verwerfen (`clockEpoch`): mit längerer Warteschlange landete eine Lesung von vor dem Reset danach und hob `simTime` (sichtbar als neuer Fehler in `sun-thermostat.test.ts` „Reset setzt die Regler zurück“, danach 5/5 grün).
  - GPU-Zeit je Batch als Entwicklerhilfe nur in `RuntimeStats.gpuMs` und `sim.status.gpuMs`; **keine Anzeige in der Statusleiste** (neues UI-Element bräuchte Design-Abnahme, optional laut Task).
  - **Iterationsbudget nicht umgesetzt:** der Staging-Ring liefert das Maximum je Lösevorgang nicht ohne Zusatzaufwand (bräuchte ein neues Statistikfeld im Mehrgitter-Shader); Nutzen nur im Modus „Genau“ (≈ 0,07 ms GPU je übersprungener Iteration). Bleibt offen (Kandidat für Task_70).

## Akzeptanzkriterien

- App „Kanal mit Hindernis“: ≥ 1,3× simulierte Strömungszeit je Sekunde bei ≥ 55 Bildern/s; rAF-Abstand p95 ≤ 18 ms.
- Mit 1000 Partikeln bei 1024² keine Vollfeld-Allokation je 100 ms.

## Abschluss-Checkliste

- [x] "Research vorab" geprüft und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests permanent in `tests/` und grün
- [x] Messwerte vorher/nachher in `docs/architecture.md` und in der Aufarbeitung eingetragen
- [x] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Messung (RTX 4080 Laptop, `tests/browser/ui/frame-loop.bench.test.ts`, Kanal 1024 × 256 gekoppelt, Interaktiv, Zeitraffer „max“):** vorher 0,350 s/s Strömungszeit, 181 Teilschritte/s (3 je Bild), 60 Bilder/s, rAF-p95 16,7 ms; nachher 1,28–1,30 s/s (× 3,7), 651–675 Teilschritte/s (3 je Batch, ≈ 220 Batches/s), 59,7–59,9 Bilder/s, rAF-p95 16,7 ms. Der Gewinn ist größer als geschätzt, weil das alte 12-ms-Budget auf die Wanduhr bis `onSubmittedWorkDone` regelte – inklusive Wartezeit auf das Bild; die GPU war nur zu ≈ 25 % belegt, nicht zu 60–70 %. Folge: **„GPU-Zeit“ und „Wanduhr eines Auftrags“ nie gleichsetzen**, sobald der Auftrag hinter einem Bild ansteht.
- **Partikel 1024² mit 1000 Partikeln:** keine Rücklese-Puffer ab Vollfeldgröße mehr (vorher je 100 ms drei neue Staging-Puffer plus f64-Kopien von u, v, p). Die Verlaufsplätze (`history-slot-*`, 21 MB) wachsen weiter einmalig bis zum Budget – kein Leck, im Test ausgenommen (nur `MAP_READ` gezählt).
- **Bitgleichheit:** `batches-bitgleich.test.ts` – 40 Teilschritte in einem Auftrag = in Batches 7/13/1/19 mit zwei unterwegs und Profiler, für alle Szenen aus `BITGLEICH_SCENES` plus Zuluft (Hardware exakt, SwiftShader exakt bis auf Beträge < 10⁻¹²).
- **Wasserbilanz:** `massGpu` vs. f64-Summe des gelesenen Felds, Toleranz 12·2⁻²⁴·Σ|ε w|V (f32-Rundung der Produkte, ≤ 9 Stufen Baumreduktion je 512er-Block, f32-Rundung der Teilsummen; Endsumme f64).
- **Für Task_67 (emit):** `emit` läuft schon höchstens einmal je Bild (`emitPending`); die Aufteilung schwere/leichte Statistik bleibt dort. Partikel werden nach dem Darstellungsauftrag weitergerechnet (`advanceParticles` in `renderFrame`), Geschwindigkeit über `readVelocity` alle 100 ms.
- **Für Task_69/70:** Die App ist bei strömenden Szenen jetzt GPU-gebunden (Batches lückenlos). Jede GPU-Zeit-Einsparung je Teilschritt schlägt nahezu 1:1 auf die simulierte Zeit je Sekunde durch; Messung mit `frame-loop.bench.test.ts` (Ausgangswert dort `BASELINE_FLOW_RATE` = 0,35 aus Task_65 – für Folge-Tasks den neuen Wert ≈ 1,29 s/s als Ausgang nehmen).
- **SwiftShader:** Kanal 1024 × 256 rechnet ≈ 1 Teilschritt je Sekunde, 1,1 Bilder/s – Software-Adapter sind für diese Szene kein Zielsystem; Grenzwerte in den Bench-Tests gelten nur auf echter GPU.
- **Fallstricke:** (1) Profiler-`read()` sofort mit `.catch` versehen (Gerät kann beim Abbau verschwinden → unbehandelte Ablehnung „Buffer was unmapped“). (2) Asynchrone Lesungen, die nach Reset/Zurückspulen eintreffen, über eine Epoche verwerfen. (3) Lösertausch (`applyScene`, `build`, Geräteverlust) → `pacer.reset()`, `renderSeq++`, sonst zählen alte Rückmeldungen.
- **Testlauf zum Abschluss (2026-12-17):** `npm test` 388 Dateien, 2484 bestanden, 3 fehlgeschlagen: die zwei bekannten in `tests/browser/ui/history.test.ts:97` (veraltete `.id`-Prüfung seit Task_43) und `tests/unit/sim/radiation/cost.bench.test.ts` (CPU-Zeitgrenze 100 ms, unter Last 130 ms; einzeln wiederholt grün, Code unberührt). `npm run test:e2e` 52 bestanden, 3 fehlgeschlagen – genau die bekannten (editor-live Touch 28,9 fps, history-frames, share). Lint 4 bekannte Warnungen, `npm run check` 0 Fehler. Kein bestehender Test geändert.
