# Task_60: Skalartransport mit Markierung (Tracer)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_60.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein allgemeiner, mit der Strömung transportierter Skalar (Advektion + Diffusion, nur im Fluid) als Grundlage für Luftfeuchte (Task_61). Erste Anwendung: die **Markierung** – eine Luftmasse wird markiert (c = 1), und der Anteil der ursprünglichen Raumluft ist jederzeit sichtbar und messbar. Das ist das robuste Maß für den Luftaustausch (die Temperatur taugt nicht, weil Wände die Luft wieder aufwärmen).

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_59 archiviert (Luftmassen, Volumenstrom-Sensor).
- **Vorwissen:** Temperaturadvektion mit MUSCL/van Leer + Heun auf den divergenzfreien Flächenflüssen (`src/sim/ref/convection.ts`, `advectiveFaceFlux`; GPU `src/sim/gpu/convection.ts`/`.wgsl`, Puffer `FL`). Der GPU-Pass `advect` nutzt schon 7 von 8 Speicherpuffern → eigener Pass.

## Umfang

**Gehört dazu:** f64-Modul `src/sim/ref/scalar.ts` (Rate, Heun-Schritt, Masse, Differenzform w = c − c_b), Einbindung in `stepCoupled` und `coupledTimeStep` (Diffusionsgrenze 0,8·h²/(4D)); Kapazitätsregel ε_eff = max(ε, θ_W, θ_E, θ_S, θ_N) für angeschnittene Zellen (Aufarbeitung 5.2, mit Test an schräger Wand absichern); Rasterfeld Anfangswert (fluidvolumengewichtet); GPU-Pass `scalar`; Szenenfelder `flow.tracer?: { diffusivity? }`, `Shape.marked?: boolean` (optional, ohne Versionssprung); Ansicht „Markierung“ (0…1), Flächenmittel-Sensor für die Markierung; Reset/Verlauf (`src/sim/history`) mit dem Skalar; Inspector-Schalter „markieren“ an Luftmassen.

**Gehört nicht dazu:** Feuchte-Physik und Auftrieb durch den Skalar (Task_61).

## Research vorab

Erledigt: [`docs/research/Task_59-luftaustausch-feuchte.md`](../../docs/research/Task_59-luftaustausch-feuchte.md), Abschnitte 5, 6, 7.1–7.4, 7.9, 10 (Task 2).

## Umsetzungsschritte

1. f64-Orakel zuerst: Diffusion Eigenform (7.1), Sprung + zweites Moment (7.2), Advektion (7.3), Erhaltung/Gleichförmigkeit in echter Strömung und schräge Wand (7.4) → `src/sim/ref/scalar.ts`.
2. Typen/Prüfung/Serialisierung (`types.ts`, `validate.ts`), Rasterfeld (`fields.ts`, `shapes.ts`, `raster-cpu.ts`, `raster.wgsl`, `region.ts` `rasterKey`).
3. GPU-Pass `scalar` + Test GPU ↔ f64 (7.9).
4. Laufzeit (`sim-runtime.ts`: Anfangsfeld, Reset, Teilaktualisierung, Verlauf), Ansicht + Legende (`view-settings.ts`, Renderer), Sensor, Inspector, i18n.
5. Doku: `docs/architecture.md`, `docs/scene-format.md`, `docs/user-guide.md` (+ `.en`), `docs/testing.md`; API-Katalog + `docs/api.md`.

## Tests

Sollwerte Aufarbeitung 7.1–7.4, 7.9: g¹⁰⁰ = 0,824802913556624 (10⁻¹²); Sprung 10⁻³ bei 64 Zellen, Ordnung > 1,8; zweites Moment 4Dt auf 10⁻⁴; Advektion L1 < 5 % (σ = 8h) bzw. < 1,5 % (16h), kein Überschwingen, Zustrom 10⁻¹²; Masse 10⁻¹²; gleichförmig bleibt exakt; GPU 10⁻⁴ der Spanne, Bilanz < 10⁻⁴ über 10⁴ Schritte.

## Akzeptanzkriterien

- Alle Tests grün; Szenen ohne `flow.tracer` bitgleich wie vorher (Regressionstest).
- Markierte Luftmasse sichtbar als Feld „Markierung“, Flächenmittel im Graph; GPU-Mehraufwand gemessen und in der Aufarbeitung eingetragen.
- Doku aktualisiert.

## Offene Fragen / Annahmen

- ε_eff-Regel ist ein ungetesteter Vorschlag der Research → per Test absichern; bei Problemen Fable konsultieren.

## Notizen zu diesem Task

- Entscheidungen per Delegation (Empfehlungen der Aufarbeitung übernommen): D = 2·10⁻⁵ m²/s (`TRACER_DIFFUSIVITY`), Markierung als eigener Sensortyp `markerMean` (ID-Präfix A, Größe „fraction“, Anzeige in %) statt Option am Bereichsmittel, Feld „Markierung“ mit viridis und festem Bereich 0–100 %, Zellen ohne Fluid grau.
- Ein Skalar (die Markierung); `GpuScalars` und `CoupledState.scalars` können mehrere Felder (Grundlage für die Feuchte in Task_61).

## Abschluss-Checkliste

- [x] "Research vorab" geprüft und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests permanent in `tests/` und grün
- [x] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Bausteine:** f64 `src/sim/ref/scalar.ts` (Differenzform w = c − c_b, `stepScalar` Heun mit denselben Flächenflüssen und Δt wie T, ε_eff-Regel), `CoupledState.scalars` in `stepCoupled`/`coupledTimeStep`; GPU `src/sim/gpu/scalar.ts`/`.wgsl` (`GpuConvection.setScalars`, eigener Pass am Ende von Pass 2, sieben Speicherpuffer); Anfangsfeld `src/sim/raster/marker.ts` (zweite Rasterung, in der nur markierte Luftmassen Fluid sind). Feuchte (Task_61) = zweites Feld mit Einströmwert `win` = q der Außenluft und Rückwirkung über den Auftrieb.
- **Kein Fluid = Platzhalter:** Auf der GPU tragen Zellen ohne Fluid `SCALAR_NO_FLUID` (−10³⁰); der Eintrag `sanitize` setzt ihn nach Geometrie- oder Wertewechsel und füllt neu geöffnete Zellen mit `win`. Ansicht (grau), Sensor (zählt nicht) und `mass()` beachten das. Wer den Puffer liest, muss den Platzhalter ausblenden.
- **GPU ↔ f64 an scharfen Sprüngen nur mit Druck „Genau“:** Mit `setPressureSolver({ tol: 1e-7, iterations: 30 })` (Task_14-Konvention) wird die f32-Mehrgitter-Projektion am Lock-Exchange-Sprung (240 × 16) instabil: Divergenzrest > U·h, T weicht schon ohne Skalar um 1,7 K ab, bei 200 Iterationen NaN. Mit `MODES.accurate.flow` (tol 10⁻⁵, 6 Iterationen) stimmen T/u/w auf 2·10⁻⁷. Nicht die Toleranz verschärfen, sondern die Moduseinstellung nehmen.
- **Sensor über eigenen Pass:** `sensors.wgsl` ist mit 8 Speicherpuffern voll; das Markierungsmittel läuft als `sensor-marker.wgsl` nach den Wärmestromanteilen und schreibt (Σ w·c, Σ w) in den Anteil-Puffer (Flag-Bit 2). Für weitere Skalar-Sensoren (Feuchte) dieselbe Stelle nutzen.
- **Laufzeit:** `SimRuntime.syncMarker` legt den Skalar neu an, wenn sich markierte Luftmassen (Geometrie, Lage, Material), Gitter oder D ändern, sonst nur `refreshScalarGeometry`. Reset ruft `syncMarker(…, true)`; der Verlauf sichert den Skalar über `stateRegions` (Ringgröße ändert sich → Verlauf beginnt neu). Im Browser geprüft: Fensterszene 192 × 96 (markierte Raumluft, Sensor fällt 100 → 84 % in 3,4 s), Reset → 100 %, Verlauf zurück → 99,7 % bei t = 0,3 s.
- **Mehraufwand:** unter der Messstreuung (≈ 2,0 ms je Teilschritt mit und ohne Skalar bei 480 × 32 und 960 × 64; Druckprojektion dominiert). Eingetragen in der Aufarbeitung, 7.9.
- **Offen/Grenzen:** CPU-Modus rechnet keinen Skalar (Sensor ohne Wert, Feld nicht wählbar). Änderung von `flow.tracer.diffusivity` setzt die Markierung auf das Anfangsfeld zurück. Kein E2E-Test für den Schalter „Luft markieren“ (Browser-Prüfung oben); visuelle Abnahme durch den Nutzer steht aus.
