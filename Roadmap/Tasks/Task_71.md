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

## Akzeptanzkriterien

- RKL2-Schritt 128² ≤ 2 ms, 256² ≤ 7 ms; App 256² ≥ 55 Bilder/s im CPU-Modus.

## Abschluss-Checkliste

- [ ] "Research vorab" geprüft und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests permanent in `tests/` und grün
- [ ] Messwerte vorher/nachher in `docs/architecture.md` und in der Aufarbeitung eingetragen
- [ ] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [ ] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten
