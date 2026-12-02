# Task_12: CPU-Fallback-Modus (Meilenstein Leitungs-MVP)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_12.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Auf Geräten ohne WebGPU läuft die Wärmeleitung mit dem f64-Referenzlöser in einem Web Worker auf einem kleinen Gitter (z. B. 128²); die App zeigt deutlich an, dass sie im CPU-Modus läuft. Damit ist das Leitungs-MVP auf praktisch allen Geräten nutzbar.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_11 archiviert.
- **Relevantes Vorwissen:** Referenzlöser aus Task_04 und Löserschnittstelle aus Task_05. Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: WebGPU-Verbreitung (Linux nur ~19 %), COOP/COEP-Problem → Fallback einsträngig in einem Worker. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.
- **Aus dem Referenzlöser (Task_04):** `src/sim/ref/` ist DOM- und GPU-frei (läuft im Worker). Explizit: `stepExplicit` mit `maxStableDt`; implizit/stationär: `stepImplicit`/`solveSteady` (Jacobi-PCG, O(N) Iterationen – für 128² genügt das, für größere Gitter im CPU-Modus wäre Mehrgitter nötig). Fehler werden als `StabilityError`, `ConvergenceError`, `SingularProblemError` geworfen und müssen in der Oberfläche als Meldung ankommen, nicht still verschluckt werden.
- **Aus dem Durchstich (Task_03):** `detectWebGpu` (`src/sim/gpu/detect.ts`) liefert `unsupported` / `no-adapter` / `error` / `ok` (mit `isFallback` für Software-Adapter); `App.svelte` zeigt bei den Fehlerzuständen bisher eine Hinweis-Karte (`gpu.*`-Texte) und in der Statusleiste „Kein WebGPU“ bzw. „GPU (Software)“. Der CPU-Modus ersetzt die Karte; die Texte `gpu.unsupported.body` („Ein CPU-Modus folgt …“) dann anpassen.
- **Aus der GPU-Leitung (Task_05):** Die gemeinsame Löserschnittstelle steht: `HeatSolver` (`src/sim/solver.ts`) mit der f64-Implementierung `RefHeatSolver` (`src/sim/ref-solver.ts`, explizit + RKL2 + exakte Bilanz je Term). Der Worker-Wrapper kapselt `RefHeatSolver`; `readTemperature`/`readEnergy` sind bereits asynchron. Für 128² im Worker RKL2 mit moderatem s nutzen (s Operator-Auswertungen je Schritt, `stepRkl2Balanced` wertet zusätzlich je Stufe `powerTerms` aus – für Geschwindigkeit eine Variante ohne Bilanz je Stufe vorsehen).

- **Aus dem Szenenmodell (Task_06):** Die CPU-Rasterung existiert schon als f64-Referenz (`rasterizeCpu`/`rasterizeScene` in `src/sim/raster/raster-cpu.ts`, Backend `CpuRasterBackend` für den `SceneCompiler`) – im Worker einfach `new SceneCompiler(new CpuRasterBackend())` verwenden; sie ist DOM-/GPU-frei. Kosten in JS etwa S² = 16 Teilzellen × Formen je Zelle; für 128² unkritisch.
- **Aus Task_09 (Sensoren/Bilanz):** f64-Sensorauswertung `evaluateSensorsCpu` (`src/sim/sensors/program.ts`) ist die Referenz der GPU-Auswertung und direkt für den CPU-Modus nutzbar (gleiches `compileSensors`-Programm); `SensorLog`, `sensorCsv`, `summarizeBalance`/`accuracyVerdict` sind DOM-frei. `SimRuntime` wertet Sensoren je Bild über `GpuSensorProbe` aus – der CPU-Pfad braucht eine gleichwertige Quelle (Werte je Bild aus dem Worker). Toleranz GPU ↔ f64 der Sensoren: Thermometer ≈ 2·10⁻⁶ K, Wärmestrom ≤ 3·10⁻⁵ relativ (`tests/browser/sim/gpu/sensors.test.ts`).
- **Aus Task_10 (Visualisierung):** Skalenlogik ist DOM-/GPU-frei und direkt nutzbar: `src/render/scale.ts` (`lutIndex`/`colorAt` = Shader-Formel, `autoRange`, `autoIsoStep`, `isoLevels`, `arrowLength`, `legendModel`) und `src/ui/view-settings.ts` (`resolveVisual`: Einstellung + Feldstatistik → Bereich/Isothermen/Pfeilreferenz). Der GPU-Pfad ermittelt Min/Max und den größten Pfeilbetrag in `FieldOverlay` (`src/render/overlay.ts`) und liefert sie als `RuntimeStats.field`; der CPU-Pfad muss `field` aus dem Worker füllen (Min/Max des Felds, `qMax` aus `qxAt`/`qyAt` der f64-Sensorreferenz an den Pfeilorten). Isothermen/Pfeile zeichnet bisher nur WGSL (Overlay-Canvas `.ed-overlay-gl`, alphaMode premultiplied); im CPU-Modus vereinfacht über Canvas 2D (z. B. Marching Squares, Pfeile als Pfade) auf demselben Overlay-Canvas mit `getContext("2d")`.

- **Aus Task_11 (Mehrgitter, stationär, Modi):** Der f64-Referenzlöser hat jetzt ein Mehrgitter: `solveSteady(c, { multigrid: {} })` bzw. `stepImplicit(..., { multigrid: {} })` (MGPCG, `src/sim/ref/multigrid.ts`, ≈ 15 Iterationen unabhängig von der Auflösung) – im CPU-Modus statt Jacobi-PCG verwenden; `RefHeatSolver` kann schon `setTimeStep(dt, "implicit")`, `setLinearTolerance`, `solveSteady({ onProgress, signal })` (Abbruch über `AbortSignal`, Feld bleibt dann unverändert). Die `HeatSolver`-Schnittstelle verlangt diese drei Methoden; der Worker-Wrapper muss Fortschritt/Abbruch über Nachrichten durchreichen. Die App ruft „stationär lösen“ über `SimRuntime.solveSteady()`/`cancelSteady()` und den Modus über `setMode` (`src/sim/modes.ts`: Teilschritt 27 bzw. 4·Δt_pos, Toleranz 1e-5 bzw. 1e-6) – der CPU-Pfad braucht dieselben Methoden. `RuntimeStats` hat neu `mode`, `solver` (Löserstatistik, CPU: `null`) und `steady` (Fortschritt).

## Umfang

**Gehört dazu:**

- Worker-Wrapper um den Referenzlöser hinter der gemeinsamen Löserschnittstelle (inkl. Rasterung auf CPU, Sensoren, Energiebilanz).
- Rendering des Feldes ohne WebGPU (Canvas 2D/ImageData mit derselben Farbskala).
- Automatische Wahl GPU/CPU beim Start, manuelle Umschaltung für Tests; Anzeige in der Statusleiste mit Erklärung.
- Begrenzung der Auflösung im CPU-Modus; Szenen mit höherer Auflösung werden heruntergerechnet geladen (mit Hinweis).
- Meilenstein: Leitungs-MVP – README-Status und kurze Nutzer-Doku aktualisieren.

**Gehört nicht dazu:**

- Strömung und Strahlung im CPU-Modus – Annahme: werden später als Referenz ebenfalls auf CPU vorhanden sein (Tests), im Fallback aber erst bei Bedarf freigeschaltet.
- Mehrere Worker-Threads (COOP/COEP).

## Umsetzungsschritte

1. Worker-Kommunikation (Nachrichten, Transferables) und Schnittstellenadapter implementieren.
2. CPU-Rasterung der Formen (SDF-Referenz aus Task_06) einbinden.
3. Canvas-2D-Renderer mit Farbskala, Isothermen optional vereinfacht.
4. Start-Logik, Umschaltung und Statusanzeige umsetzen.
5. Auflösungsbegrenzung und Hinweise umsetzen.
6. Tests schreiben; README-Status und Nutzer-Doku zum Meilenstein aktualisieren.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Gleiche Szene im CPU- und GPU-Modus liefert innerhalb der dokumentierten Toleranz gleiche Sensorwerte (bei gleicher Auflösung).
- Ohne `navigator.gpu` startet die App im CPU-Modus und simuliert (E2E mit deaktiviertem WebGPU).
- Worker blockiert den Haupt-Thread nicht (UI-Interaktion während laufender Simulation).

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- CPU-Modus erreicht ≥ 20 sichtbare Frames/s bei 128² auf dem Entwicklungsrechner (gemessen, dokumentiert).
- Leitungs-MVP ist in README und Nutzer-Doku als erreicht vermerkt; der Nutzer wurde informiert, um den Meilenstein selbst zu prüfen.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

Keine.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [ ] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [ ] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

<!-- ERKENNTNISSE-OFFEN: Vor der Archivierung ausfüllen und diese Zeile löschen. -->

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Learnings & Stolpersteine:**
- **Wichtige Entscheidungen und ihre Gründe:**
- **Auswirkungen auf Folge-Tasks:**
- **Hinweise zu Tests und Befehlen:**
