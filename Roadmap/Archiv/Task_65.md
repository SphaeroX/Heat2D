# Task_65: Druckprojektion: Dispatch-Diät im Mehrgitter-PCG (Performance 2/8)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_65.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Dispatches je Druck-Lösevorgang von ≈ 650 auf ≈ 300 senken, bei unverändertem Verfahren (MGPCG, V(ν,ν) Rot-Schwarz) und Abbruchmaß. Wirkt auch auf implizite Wärmeschritte und „Stationär lösen“.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_64 archiviert (Messung, Ausgangswerte).
- Gemeinsame Regel der Performance-Serie (Task_64–71): Jede Optimierung wird gegen die f64-Referenz bzw. die analytischen Orakel abgesichert; bestehende Tests bleiben unverändert grün. Gewinne werden mit der Messung aus Task_64 vor und nach der Änderung belegt, nicht geschätzt.

## Umfang

**Gehört dazu** (`multigrid.ts`, `multigrid.wgsl`, `flow.ts`, `modes.ts`, `sim-runtime.ts`), nach Nutzen je Aufwand:
1. **Grobebenen in einem Dispatch:** alle Ebenen ≤ 16² in einer Workgroup (256 Threads) mit `workgroupBarrier()`/`storageBarrier()` zwischen den Halbschritten; Rechenreihenfolge je Zelle unverändert. V-Zyklus 99 → ≈ 52 Dispatches.
2. **`zero` streichen:** Variante „erster Halbschritt“ von `rbgs` (x = 0 braucht keine Nachbarn); `restrict_res` nullt x_c nicht mehr.
3. **Kompakter Farb-Dispatch:** halbe Workgroup-Zahl, i = 2·gid.x + ((j + Farbe) & 1).
4. **Frühes Zurückkehren nach `S_DONE`** in Glätter-, Vektor- und Reduktionskernen (spart Bandbreite ab 1024²).
5. **Iterationsbudget:** nur bei Modus- oder Szenenwechsel aus den asynchron gelesenen `T_ITERATIONS` nachführen (Maximum + 1, bei `T_FAILED` > 0 zurück auf den Moduswert).
6. Indirect Dispatch und Warmstart von φ nur als gemessene Experimente; Warmstart braucht eine neue Herleitung des Abbruchmaßes.

**Gehört nicht dazu:** Wechsel des Glätters (Jacobi/Chebyshev nicht empfohlen), Bandbreiten-Maßnahmen (Task_70).

## Research vorab

Erledigt: [`docs/research/Task_64-performance.md`](../../docs/research/Task_64-performance.md), Paket 2.

## Tests

- Neuer Test „vorher/nachher bitgleich“: u, v, p, θ über 40 Teilschritte mit Einlass, Auslass und Auftrieb; bei Punkt 1 auf FXC-Kontraktion achten (bitgleich prüfen, nicht voraussetzen; Abweichung nur mit Begründung und Freigabe).
- Bestehende GPU ↔ f64-Vergleiche (`MultigridPreconditioner`, `stepFlow`, `stepCoupled`) unverändert grün; Hohlraum Re 1000, DFG 2D-2, de Vahl Davis, ISO 10211 Fall 1/2 stationär, Kühlkörperszene Task_58.
- `T_FAILED` = 0 in allen Benchmarks.

## Akzeptanzkriterien

- ≤ 380 Dispatches je Teilschritt (512², Interaktiv); `flow-rate.bench` 512² ≥ 420/s, 1024² ≥ 210/s (Referenzgerät, Werte gegen Task_64 belegt).
- GPU-Zeit je Strömungsteilschritt 512² Interaktiv (Hohlraum, `profile-matrix.bench`, Spalte „ungeteilt“) ≤ 1,15 ms (Task_64: 1,53 ms), 1024² ≤ 3,8 ms (Task_64: 4,13 ms). Begründung (Task_64): die GPU-Fixkosten betragen 1,5 µs je Dispatch, nicht 4 µs; ≈ 330 Dispatches weniger sparen auf der GPU ≈ 0,5 ms, die Ebenen ≤ 16² kosten heute 0,45 ms je Teilschritt. Die Wanduhr-Kriterien oben bleiben, weil die synchrone Wanduhr je Dispatch ≈ 3,8 µs zahlt (1,5 µs GPU + ≈ 2,3 µs Aufzeichnung im GPU-Prozess).
- Fortsetzung bei gleicher Bildfolge bleibt bitgleich (Task_26).

## Notizen zu diesem Task

- **Ausgangswerte aus Task_64** (`npx vitest run --project browser tests/browser/sim/gpu/profile-matrix.bench.test.ts --silent=false`, Tabelle in `docs/architecture.md`): Hohlraum 512² Interaktiv 666 Dispatches (offener Kanal 660), GPU 1,53 ms, synchron 3,09 ms (≈ 324/s), überlappt 1,73 ms; 1024² 726 Dispatches, GPU 4,13 ms, synchron 5,90 ms (≈ 170/s). Phase `mg-L5…mg-L9` (Ebenen ≤ 16²) je ≈ 0,1 ms/60 Dispatches. Vorher/nachher mit derselben Matrix messen.
- **Bitgleich-Prüfung vorhanden:** `tests/browser/sim/gpu/profile-bitgleich.test.ts` vergleicht die Felder nach 40 Teilschritten (Leitung RKL2/implizit, Hohlraum, Kanal, gekoppelt, Skalare) mit dem Stand vor Task_64 (Hash je Adapter). Bleibt die Rechnung bitgleich, bleibt dieser Test unverändert grün – er ist der „vorher/nachher bitgleich“-Test dieses Tasks (ergänzend der geforderte Fall mit Einlass, Auslass und Auftrieb).
- **Entscheidung per Delegation (2026-12-17, Task_64):** Der Test „Dispatch-Zähler je Teilschritt 512² = Handzählung (Interaktiv ≈ 660)“ in `tests/browser/sim/gpu/profiler.test.ts` beschreibt ausdrücklich die Pass-Struktur vor diesem Task. Ändert dieser Task die Dispatch-Zahl, wird die Handzählung in diesem einen Test auf die neue Struktur umgestellt (neue Zahlen mit Herleitung im Test, alte Zahlen als Kommentar). Der strukturunabhängige Test „Dispatch-Zähler = tatsächliche dispatchWorkgroups-Aufrufe“ bleibt unverändert.

- **Entscheidung per Delegation (2026-12-17):** Budget-Nachführung nur bei Modus- oder Szenenwechsel, nicht laufend – laufendes Nachführen würde Strömungsläufe von der Rücklesezeit abhängig machen und die Bitgleichheit bei gleicher Bildfolge (Task_26) aufgeben. Laufendes Nachführen bleibt eine Option, falls der Nutzer Reproduzierbarkeit gegen Tempo tauschen will.

- **Umsetzung (2026-12-17):** Punkte 1–4 umgesetzt, bitgleich (Hardware `nvidia/lovelace` und SwiftShader; Fixtures `profile-fields.json` aus Task_64 und neu `dispatch-diet-fields.json`, beide vor dem Umbau angelegt). Ablation je Punkt mit vorübergehenden Schaltern (danach entfernt), Tabelle in `docs/architecture.md`, „Messwerte Dispatch-Diät (Task_65)“.
- **Entscheidung per Delegation: Grobebenen-Schwelle 32² statt 16².** Gemessen (Hohlraum, GPU / Wanduhr synchron je Teilschritt): 16² 1,14 / 2,18 ms (512² Interaktiv), 32² 1,11 / 2,05 ms, 64² 1,31 / 2,14 ms; 1024² 3,79 / 3,74 / 4,01 ms GPU. Der Grobkernel rechnet je Thread mehrere Zellen (Index t, t + 256, …), Reihenfolge je Zelle und Halbschritt unverändert → bitgleich. 512² Kanal damit 312 statt 372 Dispatches.
- **Entscheidung per Delegation: Punkt 5 (Iterationsbudget) nicht umgesetzt**, nach Task_66 verschoben (Notiz dort). Gemessen: Interaktiv braucht 3,1 (512²) bzw. 4,0 (1024²) von 4 Iterationen – „Maximum + 1“ würde das Budget bei 1024² erhöhen, bei 512² nicht senken; Genau braucht 4 von 6 → eine Iteration weniger spart nach Punkt 4 nur ≈ 50 fast leere Dispatches ≈ 0,07 ms GPU je Teilschritt. Dafür wären ein neues Statistik-Maximum je Lösevorgang, asynchrones Lesen in `sim-runtime.ts` und eine zeitabhängige Budgetwahl nötig.
- **Entscheidung per Delegation: Punkt 6 (Indirect Dispatch, Warmstart von φ) nicht gemessen.** Indirect Dispatch spart nur die Arbeit übersprungener Dispatches, die nach Punkt 4 ohnehin sofort zurückkehren; der Dispatch-Befehl und seine ≈ 1,5 µs GPU-Fixkosten bleiben. Warmstart braucht eine neue Herleitung des Abbruchmaßes (r₀ bezogen auf b statt auf das Residuum des Startwerts) – eigener Task mit Research, falls gewünscht.
- **FXC-Befund:** `coarse_vcycle` mit dem Halbschritt in einer Schleife über Zellen kompilierte mit FXC nicht (`E_FAIL`, nur als `uncapturederror`, Felder still 0), solange `first` ein Laufzeitwert (`k == 0u`) war; mit dem ersten Durchlauf als eigener Aufrufstelle (`first` konstant) geht es. Bitgleichheit trotz anderem Kern (Funktionen statt Einzelkernel) gemessen, nicht vorausgesetzt.
- **Handzählung umgestellt** (Entscheidung aus Task_64): Hilfsfunktion `vCycle` in `profiler.test.ts` beschreibt die neue Struktur (alte Formel als Kommentar); die Tests „ohne Feature“ und „Kapazität“ vergleichen unverändert gegen diese Handzählung und folgen ihr damit.

## Abschluss-Checkliste

- [x] "Research vorab" geprüft und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests permanent in `tests/` und grün
- [x] Messwerte vorher/nachher in `docs/architecture.md` und in der Aufarbeitung eingetragen
- [x] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Ergebnis (RTX 4080 Laptop, gleiche Messmatrix vorher/nachher):** Dispatches je Teilschritt 512² Interaktiv 660 → 312 (Kanal), 666 → 318 (Hohlraum) ✓ (≤ 380). GPU-Zeit (ungeteilt, Hohlraum Interaktiv) 512² 1,53 → 1,08 ms ✓ (≤ 1,15), 1024² 4,13 → 3,76 ms ✓ (≤ 3,8, knapp). `flow-rate.bench` 512² 337–344 → 561–566/s ✓ (≥ 420), 1024² 175–176 → 216–219/s ✓ (≥ 210, knapp); Genau 512² ≈ 260 → ≈ 450/s, 1024² 141 → 198/s. Druck-CG `verfehlt` 0 in allen Läufen; Bitgleichheit (auch Fortsetzung Task_26 über die Verlaufstests) gehalten.
- **Tests:** `npm test` 2461 bestanden, 1 übersprungen, 2 fehlgeschlagen – nur die bekannten in `tests/browser/ui/history.test.ts` (GPU und CPU-Modus „Anhalten, Spulen, Weiterrechnen …“). Darin alle Benchmarks (Hohlraum Re 1000, DFG 2D-2, de Vahl Davis, ISO 10211, Kühlkörper Task_58) und die GPU ↔ f64-Vergleiche grün. SwiftShader: Mehrgitter-, Profiler-, Strömungs- und beide Bitgleich-Tests grün; `profile-bitgleich` einmal in fünf Läufen rot (vorbestehende Nicht-Reproduzierbarkeit des Skalarpasses, Task_64). `npm run lint` 4 bekannte Warnungen, `npm run check` 0 Fehler.
- **Messen:** Ablation einzelner Maßnahmen geht am schnellsten mit vorübergehenden Schaltern (Modulkonstante + WGSL-`override`) und einem eigenen kurzen Messtest (Stufe `total` + synchrone Wanduhr, 512²/1024² × Interaktiv/Genau, zwei Durchgänge) – die volle Matrix dauert 85 s. Nicht parallel zu anderen GPU-Läufen messen und keine Quelldateien ändern, während ein Messlauf läuft (Vite liefert Module beim Testbeginn aus; ein halb geänderter Stand verfälscht den Lauf still).
- **Was bleibt:** synchron zahlt jeder Dispatch weiter ≈ 2,5 µs außerhalb der GPU (512²: 2,04 ms synchron gegen 1,20 ms überlappt) → Task_66. Bei 1024² ist die GPU-Zeit jetzt zu ≈ 60 % Feinarbeit (`mg-L0`, Stufen, Korrektur, Divergenz) → Task_70; ab 2048² bringt dieser Task nur noch 2 % (`mg-L0` bandbreitengebunden).
- **Mehrgitter-Interna für Folge-Tasks:** `GpuMultigrid.coarseLevel` = erste Ebene mit Seiten ≤ 32; Uniform-Slots gibt es doppelt (`skip` 0/1, Feld `skip` statt `_p0` in `Lv`); Profiler-Phase des Grobdispatchs ist `mg-L<coarseLevel>` (512²: `mg-L4`), gröbere Ebenen haben keine eigenen Dispatches mehr. Die Spalte „Grobebenen ≤ 16²“ der Messmatrix zeigt deshalb „–“.

