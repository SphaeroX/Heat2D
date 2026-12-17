# Task_67: Hauptthread und Darstellung entlasten (Performance 4/8)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_67.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Hauptthread und Compositor entlasten: viele Partikel flüssig, wenig Skriptzeit je Bild, Ursache der Touch-Bildrate klären.

## Kontext & Abhängigkeiten

- Keine Voraussetzung außer Task_64 (Messung). Reine Darstellung, keine Physikänderung.
- Gemeinsame Regel der Performance-Serie (Task_64–71): Jede Optimierung wird gegen die f64-Referenz bzw. die analytischen Orakel abgesichert; bestehende Tests bleiben unverändert grün. Gewinne werden mit der Messung aus Task_64 vor und nach der Änderung belegt, nicht geschätzt.

## Umfang

**Gehört dazu** (`FieldView.svelte` Partikel, `sim-runtime.ts` `emit`, `App.svelte`, `render/overlay.ts`, `flow-overlay.ts`, `material-layer.ts`):
1. Partikel als instanzierte Punkte im Overlay (Muster Pfeile in `overlay.wgsl`) oder ein Canvas-2D-Pfad statt bis zu 5000 SVG-Kreisen; PNG/Video-Export weiter mit Partikeln.
2. `emit()` aufteilen: Zeit/Schritte je Bild, schwere Statistik (Energie, Sensoren, Partikel) mit 10–15 Hz.
3. Touch-Bildrate 28–30 fps (Roadmap, vorbestehender Fehler E2E `editor-live.spec.ts`) untersuchen: Ebenenzahl, Overlay-Auflösung dpr 1 beim Ziehen, Feld und Overlay in einem Canvas.
4. Min/Max-Pass nur bei automatischer Skala und nur alle n Bilder.

**Gehört nicht dazu:** OffscreenCanvas-Umzug der Laufzeit, Partikelphysik auf der GPU (nicht empfohlen, siehe Aufarbeitung).

## Research vorab

Erledigt: [`docs/research/Task_64-performance.md`](../../docs/research/Task_64-performance.md), Paket 7.

## Tests

- Golden-Image-Tests der Overlays unverändert grün; Tests mit `data-testid="particles"`/`data-count` erhalten einen gleichwertigen Haken (bestehende Tests nicht abschwächen; nötige Anpassung begründen und freigeben lassen).
- Partikelpositionen im Bild = Positionen aus `ParticleRunner.view()` (Pixeltoleranz).

## Notizen zu diesem Task

- **Stand nach Task_66:** `emit()` läuft schon höchstens einmal je Bild (Sensorlesungen der Rechen-Batches setzen `emitPending`, gemeldet wird im nächsten rAF bzw. nach dem Darstellungsauftrag); Punkt 2 bleibt die Aufteilung leichte/schwere Statistik. Partikel werden nach dem Darstellungsauftrag weitergerechnet (`advanceParticles` in `renderFrame`), das Geschwindigkeitsfeld kommt alle 100 ms über `GpuFlowSolver.readVelocity` (u, v in f32, fester Staging-Ring). Rechnen und Bild sind entkoppelt: Skriptzeit je Bild trifft die Rechenrate strömender Szenen kaum noch, wohl aber die Bildrate.
- **Umsetzung (2026-12-17):**
  1. Partikel: Canvas 2D (`src/render/particle-layer.ts`, `drawParticles`) ab 101 Partikeln, bis 100 weiter SVG (`PARTICLE_SVG_MAX`). Export PNG/Video zeichnet dieselbe Funktion (`exportParticleFrame`) – vorher fehlten Partikel im Export ganz (die Anforderung „weiter mit Partikeln“ war damit eine Lücke, jetzt geschlossen).
  2. `emit()` aufgeteilt: `onLive` (`LiveStats`: Zeit, Schritte, Partikel) je Darstellungsauftrag, schwere Statistik über `StatsThrottle` mit 15 Hz; `App.svelte` `stats`/`live` als `$state.raw`.
  3. Touch: untersucht, Ursache gefunden (unten), kein Umbau der Ebenen nötig.
  4. Min/Max-Pass: `FieldOverlay.encode(…, { stats })` nur alle `HEAVY_STATS_MS` (bzw. bei nicht frischem Bild); ohne Auto-Skala lief er schon vorher nicht.
  Zusätzlich (gemessen nötig): Rückkopplung im Stillstand beseitigt (`sameVisual` in `setVisual`), Partikel-Nachbarsuche als dichtes Gitter (`densePairs`, bitgleich), `ParticleRunner.view()` ohne Zwischenfelder.
- **Entscheidungen per Delegation:**
  - Hybrid SVG ≤ 100 / Canvas darüber statt Instancing in WGSL: Canvas 2D kostet ≈ 0,7 ms für 5000 Kreise, behält Stil und Zeichenreihenfolge ohne WGSL-Nachbau, und bestehende Tests (`.ol-particle`, `particles.spec.ts` mit `.is-thermal`) bleiben unverändert gültig.
  - Abnahme-Messung mit einer Partikelquelle (5000 Partikel) statt 5000 Dokumentpartikeln: Dokumentpartikel erzeugen 5000 Karten im Szenen-Tab (≈ 140 000 DOM-Knoten, ≈ 22 ms Stil/Layout/Paint je Bild) – ein UI-Thema außerhalb dieses Tasks (Folgevorschlag Virtualisierung).
  - Partikelschritt bleibt im Abschluss des Darstellungsauftrags (in der rAF-Runde gemessen schlechter: 42 statt 60 rAF/s).
  - Kein Vorher-Wert für das Quellenszenario (hätte den Rückbau mehrerer Änderungen gebraucht); Vorher-Wert ist das Dokumentszenario (20 rAF/s, 18,4 ms Skript je Bild).
  - Bestehender E2E-Test `editor-live.spec.ts` (Touch) nicht geändert; er bleibt rot (vorbestehend), Ursache dokumentiert, Folge in Task_68.

## Akzeptanzkriterien

- 5000 Partikel bei 60 Bildern/s (512², Strömung); Skriptzeit je Bild im Leerlauf ≤ 1 ms.
- Touch-Ziehen ≥ 40 fps oder dokumentierte Ursache mit Folgevorschlag.

## Abschluss-Checkliste

- [x] "Research vorab" geprüft und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt (Touch: dokumentierte Ursache mit Folgevorschlag), Tests permanent in `tests/` und grün
- [x] Messwerte vorher/nachher in `docs/architecture.md` und in der Aufarbeitung eingetragen
- [x] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Messwerte** (RTX 4080 Laptop, `npx vitest run --project browser tests/browser/ui/main-thread.bench.test.ts --silent=false`): Leerlauf Skript je Bild 2,19 → 0,43 ms; angehalten 2,44 → 0,05 ms, 59,9 → 0 Darstellungen/s; 5000 Partikel (Quelle) 512² Kanal mit Strömung 60,0/60,1 rAF/s (Stöße aus/an), Skript 0,8 ms je Bild, Partikellage 40–42 Hz (CPU-Partikelphysik ≈ 0,73 s/s, ≈ 12 Teilschritte je Aufruf). Vorher 5000 Dokumentpartikel als SVG: 20 rAF/s, Skript 18,4 ms.
- **Touch-Bildrate:** Das Ziehen selbst läuft mit 60,4 fps, sobald die App 2,5 s läuft. Der E2E-Test misst direkt nach dem ersten Simulationsschritt und fällt in einen einmaligen ≈ 1,7-s-Stillstand: rAF steht, der Hauptthread ist dabei untätig (CPU-Profil: 2,4 s von 2,5 s idle), die erste GPU-Lesung (`raster-staging`) kommt erst nach ≈ 1,8 s zurück; im CPU-Modus nur 0,37 s. Vermutung: synchrones Übersetzen der ≈ 40 Compute-/Render-Pipelines im GPU-Prozess (FXC), die Dawn erst beim ersten Auftrag abarbeitet – Task_68 (async Pipelines, Vorwärmen) ist der passende Ort. Mit `hasTouch` oder ohne, Maus oder Touch: gleich; Ebenenzahl/dpr sind nicht die Ursache (dpr 1 im Test).
- **Hauptthread messen:** `cdp()` aus `vitest/browser` → `Performance.enable` + `Performance.getMetrics` (ScriptDuration, TaskDuration, RecalcStyleDuration, LayoutDuration in s), Differenz zweier Abfragen durch die Bildzahl. Für Ursachen: CDP `Profiler` (Sampling, Eigen- und Gesamtzeit je Funktion) und Browser-Tracing (`Tracing.start`, Kategorien `devtools.timeline,gpu`) – Hilfsskripte nicht im Repo behalten.
- **Rückkopplungen prüfen:** Ein `$derived`, das bei jeder Statistikmeldung ein neues Objekt baut, darf nicht ungeprüft in die Laufzeit zurückgeschrieben werden (`setVisual` → `dirty`). Neue Laufzeit-Setter vergleichen inhaltlich.
- **Partikel-Engpass jetzt CPU-Physik:** `advance` + `collide` + `densePairs` ≈ 0,7 s je s bei 5000 Partikeln. Hebel (nicht umgesetzt, Physik/Architektur): Teilschritt-Schätzung über die Endgeschwindigkeit statt `vmax + g·dt` (Research nötig, ändert Ergebnisse), Partikelschritt in einem Worker. Der Szenen-Tab mit vielen Dokumentpartikeln braucht Virtualisierung (Design).
- **Visuelle Prüfung offen (Nutzer):** Partikel im Canvas (> 100) gleich wie SVG (Farbe, Größe, Ränder; hell/dunkel), Partikel im PNG- und Video-Export.
- **Statistik-Drossel und Planer:** Die erste volle Suite zeigte zwei neue Fehlschläge (`console.test.ts` GPU: Aufgabe las veraltete `simTime`; `case-results.test.ts` GPU: Sensorwert nach „Stationär lösen“ veraltet, `settle` wartet nur bis `sensors.time === simTime`, nach dem Lösen bleibt die Zeit gleich). Behoben ohne Teständerung: ungedrosselt melden, solange die Rechnung steht (angehalten oder an der Zeitgrenze, `unthrottled`), und die schwere Meldung vor `onLive` (das den Planer weiterschaltet). Wer neue Leser der Statistik einbaut, die auf „Stand nach dem Ereignis“ warten, muss diese Regel kennen.
- **Testergebnis Abschluss:** `npm test` 2507 bestanden, 2 Fehlschläge (bekannt, `tests/browser/ui/history.test.ts`), 1 übersprungen; `npm run test:e2e` 54 bestanden, 2 Fehlschläge (bekannt: `editor-live.spec.ts` Touch, `share.spec.ts`), 1 übersprungen.


- **Nachtrag 2026-12-17 (CI):** `pairs-bitgleich` schlug auf der CI (Linux) fehl: V8 rechnet transzendente Funktionen unter Windows und Linux nicht bitgleich, das Stoßszenario verstärkt das chaotisch. Alter und neuer Stand sind je Plattform bitgleich (in Docker `node:24` geprüft); die Fixture hält jetzt Werte je `process.platform` (`win32`, `linux`), beide mit dem Stand vor dem Umbau aufgenommen. Lehre: CPU-Fixtures mit Chaos-Verstärkung nie plattformübergreifend teilen.
