# Task_71: CPU-Modus beschleunigen (Performance 8/8)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_71.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Mehr Gitter und Bildrate ohne WebGPU (heute 60 Bilder/s bei 128², 30 bei 256², keine Strömung).

## Kontext & Abhängigkeiten

- Keine Voraussetzung außer Task_64. Der f64-Referenzlöser ist das Orakel aller Tests – **Bitgleichheit ist Pflicht**.
- Gemeinsame Regel der Performance-Serie (Task_64–71): Jede Optimierung wird gegen die f64-Referenz bzw. die analytischen Orakel abgesichert; bestehende Tests bleiben unverändert grün. Gewinne werden mit der Messung aus Task_64 vor und nach der Änderung belegt, nicht geschätzt.

## Umfang

**Gehört dazu** (`ref/operator.ts`, `ref/rkl2.ts`, `ref/multigrid.ts`, `ref/pcg.ts`, `ref-solver.ts`, `cpu/engine.ts`, `cpu/worker.ts`, `cpu/limits.ts`):
1. Schleifen in TypeScript: Innen- und Randzellen trennen, Zeilenoffsets herausziehen, Arbeitsfelder wiederverwenden; Summationsreihenfolge (Quelle, West, Ost, Süd, Nord) beibehalten → bitgleich. Die alte Implementierung bleibt als Vergleichsorakel im Test.
2. Danach prüfen, ob Strömung im CPU-Modus bei 64²–128² freigeschaltet werden kann (eigener Folge-Task, falls ja).

**Nur nach ausdrücklicher Freigabe des Nutzers (Stack-Änderung):** WASM mit SIMD für `netHeatInflow` und RKL2-Achsen; mehrere Worker mit SharedArrayBuffer (braucht Cross-Origin-Isolation – auf GitHub Pages nicht per Header möglich, in iframe-Einbettungen gar nicht; nur als Zusatz mit Rückfall).

## Research vorab

Erledigt: [`docs/research/Task_64-performance.md`](../../docs/research/Task_64-performance.md), Paket 6.

## Tests

- Alter gegen neuer Kern bitgleich über alle Referenztests und zufällige Szenen (Leitung, Ränder, Tiefenverlust, implizit/stationär).
- Bestehende Orakeltests unverändert grün.

## Notizen zu diesem Task

- **Stand nach Task_67:** Die 15-Hz-Drossel der schweren Statistik und die leichte Meldung `onLive` gibt es nur in der GPU-Laufzeit (`SimRuntime`); `CpuRuntime` meldet weiter je Bild über `onStats`, `App.svelte` (`takeStats`) setzt daraus auch `live`. Wer die CPU-Bildrate misst, sollte zuerst prüfen, ob dieselbe Drossel dort Hauptthreadzeit spart (CDP `Performance.getMetrics`, Muster `tests/browser/ui/main-thread.bench.test.ts`). Partikel über 100 zeichnen in beiden Laufzeiten ins Canvas.

- **Stand nach Task_68:** `CpuRuntime` ist ein eigener Chunk (`import("./cpu-runtime")` in `App.svelte`, sobald der CPU-Modus feststeht); die Laufzeit entsteht dadurch einen Takt später. Startmarke `heat2d:first-field` setzt nur `SimRuntime` – wer die CPU-Startzeit misst, ergänzt die Marke in `CpuRuntime` (`src/ui/perf-marks.ts`).

- **Stand nach Task_70:** Task_70 hat nur GPU-Kerne geändert (Mehrgitter, Strömung, Stufenkern der Leitung); `src/sim/ref/` und `src/sim/cpu/` sind unberührt, der f64-Referenzlöser bleibt unverändertes Orakel. Muster für bitgleiche Umbauten: alte Implementierung im Test als Orakel behalten und über feste Fixtures vergleichen (`tests/browser/sim/gpu/dispatch-diet-bitgleich.test.ts`). Die Kosten-Benchmarks der CPU (`cost.bench`) schlagen unter Last gelegentlich fehl – einzeln wiederholen.

- **Umsetzung (2026-12-17):** Stufe 1 bitgleich umgesetzt (`operator.ts`, `explicit.ts`, `energy.ts`, `rkl2.ts`) plus Reihenfolge Auftrag vor Zeichnen in `src/ui/cpu-runtime.ts` (außerhalb der Liste im Umfang, aber Ursache der 30 Bilder/s bei 256², s. Erkenntnisse). `ref/multigrid.ts`, `ref/pcg.ts`, `implicit.ts`, `ref-solver.ts`, `cpu/engine.ts`, `cpu/worker.ts` unverändert (nicht nötig für die Kriterien; implizit/stationär profitieren nur über `netHeatInflow`/`diagonal`). `cpu/limits.ts`: nur Kommentar (Grenzen 128/256 bleiben, bestehende Tests erwarten sie).
- **Entscheidung per Delegation (absolute Zeitgrenzen im Test):** `cpu-step.bench.test.ts` prüft neu ≤ 0,6 × alt immer (unter Last gemessen 0,45), die absoluten Grenzen 2/7 ms nur mit `HEAT2D_BENCH=1` – in der vollen Suite laufen andere Testdateien parallel und verdoppeln die Zeiten (gemessen 4,2/15,5 ms), auf der CI ist die Leistung unbekannt.
- **Verworfen/nicht umgesetzt:** WASM/SIMD und Worker-Pool mit SharedArrayBuffer (Stack-Änderung, nur nach Freigabe). Bewertung: Der Kern ist jetzt nahe an der Speicherbandbreite (256²: 7 Felder à 512 kB je Stufe ≈ 3,5 MB, ≈ 0,2 ms bei L3-Bandbreite; gemessen ≈ 0,43 ms je Stufe), WASM-SIMD (f64x2) brächte schätzungsweise 1,3–1,8× auf dem Stufenkern, aber eine zweite Implementierung, die bitgleich bleiben muss (WASM rechnet IEEE-genau, Bitgleichheit erreichbar, aber Build-Kette und Tests dazu). Worker-Pool braucht Cross-Origin-Isolation (COOP/COEP), auf GitHub Pages nur über einen Service-Worker-Trick, in iframe-Einbettungen gar nicht – Rückfall auf einen Thread wäre Pflicht. Beides lohnt erst, wenn der CPU-Modus größere Gitter (512²) oder Strömung bei 128² können soll. Gitter beim Laden auf 256 statt 128 anheben wäre jetzt möglich (256² läuft mit 60 Bilder/s), ändert aber erwartetes Verhalten bestehender Tests (`limits.test.ts`, `cpu-mode.test.ts`: Toast „128 × 128“) – nicht umgesetzt, Option für einen Folge-Task.
- **Stufe 2 – Strömung im CPU-Modus (nur gemessen, Folge-Vorschlag):** f64-`stepCoupled` (Interaktiv, Druck-MGPCG η = 10⁻⁴, Node, erste 60 Teilschritte der Galerieszenen, heruntergerechnet): Zylinder 38 × 64 2,6 ms, Heizkörper 64² 3,6 ms, Kanal 64 × 16 1,2 ms; Zylinder 77 × 128 9,9 ms, Heizkörper 128² 15,0 ms, Kanal 128 × 32 4,2 ms je Teilschritt. Mit 12 ms Rechenbudget je Bild: bis ≈ 64² 3–4 Teilschritte je Bild (≈ 1,7–3,6× Echtzeit), bei 128² höchstens ein Teilschritt (≈ 0,5–0,9× Echtzeit, < 60 Bilder/s). **Vorschlag Folge-Task „Strömung im CPU-Modus bis 64² (96²)“:** `CpuEngine` um den gekoppelten Schritt erweitern (Teilschritte nach CFL je Bild wie `SimRuntime`, Partikel mit Strömungsfeld, Anemometer, Strömungsansichten), Gittergrenze für Strömung im CPU-Modus (Design-Abnahme für Hinweis/Toast nötig), Strömungskerne (`flow.ts` Advektion/Projektion) mit demselben bitgleichen Muster beschleunigen (Kopie als Orakel), dann 96²–128² neu messen. Orakel: f64-Referenz selbst (CPU-Modus = Orakel), GPU-Abgleich wie `cpu-vs-gpu.test.ts`.

## Akzeptanzkriterien

- RKL2-Schritt 128² ≤ 2 ms, 256² ≤ 7 ms; App 256² ≥ 55 Bilder/s im CPU-Modus.

## Abschluss-Checkliste

- [x] "Research vorab" geprüft und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests permanent in `tests/` und grün
- [x] Messwerte vorher/nachher in `docs/architecture.md` und in der Aufarbeitung eingetragen
- [x] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Ergebnis (gemessen, Entwicklungsrechner, Kupferstab, Interaktiv s = 10):** RKL2-Superschritt mit Bilanz je Stufe 128² 3,3–3,8 → 1,4 ms, 256² 12,0–13,2 → 5,0–5,3 ms (× 0,41; `HEAT2D_BENCH=1 npx vitest run --project unit tests/unit/sim/ref/cpu-step.bench.test.ts --silent=false`). App (`npx playwright test tests/e2e/cpu.spec.ts`): 256² 30 → 59–60 Bilder/s, 30 → 112–118 Superschritte/s; 128² 54 → 58–60 Bilder/s, 211 → 390–460 Superschritte/s. Bild des Rechenkerns 256² 14,0 → 5,9 ms.
- **Wo die Zeit war:** nicht hauptsächlich in den Randverzweigungen. Bilanz je Stufe (`powerTerms` über das ganze Feld, 0,43 ms je Stufe bei 256² ≈ ein Drittel des Schritts) → `powerTermsPlan`: Feldunabhängiges (Σ Quellen, freie Randflächen, Flächen fest ↔ frei als Liste in Originalreihenfolge) einmal je Schritt, je Stufe nur noch diese Flächen + Strahlung/Tiefe. `maxStableDt` legte je Schritt ein Feld an. Der Operator R/Cap: Innenschleife mit weitergereichten Nachbarwerten (T West/Mitte/Ost, gx West) 0,34 → 0,23 ms.
- **JS-Falle:** Eine Summe in einer Funktion, die eine Funktion zurückgibt (Abschluss), wird zur Kontextvariable – jede Addition ein Speicherzugriff/Heap-Zahl: 0,46 statt 0,03 ms für eine Schleife über 65 536 Zellen. Vorbereitende Schleifen in eine eigene Funktion (`prepareTerms`), Abschluss erfasst nur Konstanten.
- **Bitgleich umbauen:** In JS gibt es keine FMA-Kontraktion; gleicher Ausdrucksbaum = gleiches Ergebnis. Erlaubt: Werte aus Float64Array zwischenspeichern (f64 exakt), Schleifen trennen/fusionieren, solange jeder Akkumulator seine Beiträge in derselben Reihenfolge erhält, `Math.min` in beliebiger Reihenfolge (exakt; NaN propagiert überall, ±0 tritt bei Cap/D > 0 nicht auf), Nullbeiträge weglassen, die vorher per `return` übersprungen wurden. Nicht erlaubt: `r/cap` durch `r·(1/cap)`, Summen umklammern, `0·x`-Terme weglassen (−0/+0, NaN).
- **Orakel im Test:** Kopie des alten Kerns unter `tests/unit/sim/ref/helpers/legacy` (Kopfzeile, sonst unverändert); ganze Laufzeit (`RefHeatSolver`, `CpuEngine`) mit dem alten Kern über `vi.resetModules()` + `vi.doMock(...)` + dynamischen Import im selben Prozess. θ ist f32 und verdeckt Unterschiede im letzten Bit – im Engine-Vergleich das f64-Feld des Lösers vergleichen. Gegenprobe gemacht: West/Ost-Summanden vertauscht → alle vier Vergleichstests rot.
- **Bildrate im CPU-Modus:** Der Haupt-Thread zeichnet 256² (Feld + Overlays) in ≈ 8 ms. `CpuRuntime` schickte den nächsten Auftrag erst nach dem Zeichnen – 8 ms + Rechenbudget 12 ms > 16,7 ms → jeder zweite Takt (30 Bilder/s) unabhängig vom Kern. Jetzt Auftrag zuerst (`request()`), dann zeichnen (`cpu-frame-order.test.ts`). Allein diese Umstellung (alter Kern) ergab 58,7 Bilder/s bei 60 Superschritten/s; der Kern verdoppelt die Superschritte je Bild. Offener Hebel: die 8 ms Zeichnen (vermutlich Isothermen/Overlay je Bild) – nicht untersucht; die 15-Hz-Drossel aus Task_67 wurde nicht in `CpuRuntime` übernommen (nicht nötig für die Kriterien, rAF-p95 16,7–16,8 ms).
- **Nicht angefasst:** `multigrid.ts`, `pcg.ts`, `implicit.ts` (stationär 128² ≈ 50 ms reicht), Strömungskerne `flow.ts`/`convection.ts` (Stufe 2, Folge-Vorschlag oben).
