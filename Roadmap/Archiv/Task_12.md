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

- **Ablauf:** Messung zuerst (Node, Beispielszene): RKL2-Superschritt mit Bilanz je Stufe 128² ≈ 4,2 ms, 256² ≈ 14 ms; vollständige CPU-Rasterung 97 bzw. 280 ms; stationär (MGPCG) 51 bzw. 118 ms. Daraus: die vorgeschlagene „Variante ohne Bilanz je Stufe“ ist nicht nötig; Gittergrenze 256 wählbar, 128 beim Laden.
- **Delegierte Entscheidungen (Nutzer: „Du darfst die Entscheidungen etc. selber treffen.“):**
  1. **Gittergrenzen:** geladene Szenen (Start-Beispiel, Datei, Beispiel-Menü, „Neu“) im CPU-Modus auf höchstens 128 Zellen je Seite heruntergerechnet, wählbar 32/64/128/256. Das **Dokument wird beim Laden angepasst** (kein verstecktes Laufzeit-Downsampling): was angezeigt wird, wird gerechnet und gespeichert; Hinweis im Toast mit altem und neuem Gitter. Nachteil: Speichern einer heruntergerechneten Datei speichert das kleinere Gitter (der Speicherstatus zeigt „gespeichert“).
  2. **Anzeige:** Meldungskarte in der Feldmitte entfällt im CPU-Modus; stattdessen schließbarer Hinweis-Toast (`.toast`, Icon `cpu`, Grund + Erklärung + Gittergrenze + ggf. Herunterrechnung) und Statusleisten-Badge `badge--warn` „CPU-Modus (kein WebGPU)“ bzw. „CPU-Modus“ (manuell) mit Tooltip, „Genauigkeit f64“. Die vorhandenen i18n-Schlüssel `gpu.unsupported.*`, `gpu.noAdapter.*`, `gpu.error.*` liefern Titel/Text des Toasts (Texte angepasst: „Heat2D rechnet deshalb im CPU-Modus …“), `status.noGpu` heißt jetzt „CPU-Modus (kein WebGPU)“ – so bleiben die bestehenden App-Tests unverändert gültig. Kein neues CSS, keine neue Komponente; Ansicht „CPU-Modus“ im Entwurf ergänzt.
  3. **Manuelle Umschaltung:** Adresszusatz `?backend=cpu` bzw. App-Prop `backend="cpu"`, keine Schaltfläche in der Oberfläche (Umschalten zur Laufzeit hätte neue Canvas-Elemente gebraucht; für Tests/Vergleich genügt der Start-Parameter).
  4. **Toasts gestapelt:** alle Toasts im Canvas-Bereich (CPU-Hinweis, Simulationsfehler, Ampel, Ergebnis „stationär“) liegen jetzt in **einem** `.ed-toasts`-Container übereinander statt in getrennten, sich überdeckenden Containern.
  5. **Abbruch von „stationär lösen“ im CPU-Modus:** ein Worker ohne SharedArrayBuffer kann einen laufenden synchronen Lösevorgang nicht unterbrechen; ein Abbruch, der erst nach dem Lösen ankommt, verwirft das Ergebnis (`restore` stellt Feld und Zeit wieder her, die Bilanz beginnt neu). Bei 128² dauert das Lösen ≈ 50 ms.
  6. **Fortschritt:** `RefHeatSolver.solveSteady` meldet jetzt je CG-Iteration einen Fortschritt (aus der Abnahme des rekursiven Residuums, ≤ 0,99 bis zum Ende), vorher nur am Ende.
  7. **Isothermen vereinfacht:** Marching Squares auf den Zellmittelpunkten (bilinear wie GPU, exakt für lineare Felder); der halbe Zellrand außerhalb der äußersten Mittelpunkte bleibt frei (GPU zeichnet dort mit geklemmter Interpolation weiter).
  8. **Fehler aus dem Worker** erscheinen als Toast „Fehler in der Simulation“ (`sim-error`), `SingularProblemError` wird als Klasse durchgereicht (Toast „stationär nicht lösbar“ wie bei der GPU).
  9. **Ampel-Testhaken** `injectBalanceErrorForTest` gibt im CPU-Modus `false` zurück (nicht gebaut).
  10. **Kurzanleitung** als `docs/user-guide.md`, dazu neue Wurzel-`README.md` (gab es noch nicht) mit Status „Leitungs-MVP erreicht“ und Verweis; `AGENTS.md` verlinkt die Anleitung.
- **Refaktorierungen (durch bestehende Tests gedeckt):** `fluxSampler` aus `evaluateSensorsCpu` herausgelöst (Pfeile im CPU-Modus); Pfeilraster `arrowWindow`/`arrowMaxCssPx` aus `FieldOverlay` nach `src/render/scale.ts` (gemeinsam GPU/CPU); `RefHeatSolver` hat Getter `coefficients`/`field` (ohne Kopie).
- **Gemessen (Akzeptanz):** App im CPU-Modus 128²: **60 sichtbare Bilder/s** (rAF-Grenze, ≈ 180 Superschritte/s, Kriterium ≥ 20), rAF-Abstand p95 16,8 ms während der Simulation; 256²: 30 Bilder/s. CPU ↔ GPU (Beispielszene 128², 300 Superschritte): Sensoren ≤ 1,4·10⁻⁶, Feld ≤ 5,5·10⁻⁵·ΔT_max; stationär ≤ 5,7·10⁻⁴ (Toleranz-Ursache η = 10⁻⁶ je Löser). Produktions-Build (`vite preview`) im CPU-Modus geprüft: 59,8 Bilder/s, keine Konsolenfehler.
- **Design-Abgleich:** Screenshot `app-cpu-modus.png` (E2E mit `HEAT2D_E2E_SHOTS`) gegen die neue Entwurfsansicht „CPU-Modus“ (`docs/design/haupt-editor.html`) verglichen: Toast (Akzent-Rand, Icon, Text), Badge `badge--warn`, „f64“ stimmen überein; Unterschiede nur inhaltlich (Szene/Werte, „Genauigkeit f64“ statt „f64“ wie schon bei „f32“). Tablet-Ansichten im CPU-Modus nicht per Screenshot geprüft (Badge „CPU“ in der unteren Leiste, gleiche Komponenten).
- **Offene Punkte zur Durchsicht durch den Nutzer:** alle Entscheidungen oben; insbesondere Gittergrenzen 128/256, Dokumentanpassung beim Laden, Toast statt Karte, keine UI-Umschaltung, Abbruch-Semantik im CPU-Modus.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (kein Research-Abschnitt)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün (`npm test` 83 Dateien/657 Tests, `npm run lint`, `npm run check`, `npm run build`, `npm run test:e2e` 10 bestanden/1 übersprungen – Screenshot-Test nur mit `HEAT2D_E2E_SHOTS`)
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** CPU-Modus aus `src/sim/cpu/` (`CpuEngine`: CPU-Rasterung über `SceneCompiler(CpuRasterBackend)` → `RefHeatSolver` mit Modi, Sensoren, Bilanz, Min/Max, Pfeilvektoren, stationär mit Fortschritt und Rückgängig; `host.ts`/`worker.ts`/`client.ts`: ein Modul-Worker mit Promise-API, θ/Pfeile als Transferables; `limits.ts`), Canvas-2D-Darstellung `src/render/field-2d.ts` (Feld per ImageData, Isothermen per Marching Squares, Pfeile als Pfade), Laufzeit `src/ui/cpu-runtime.ts` hinter der neuen Schnittstelle `src/ui/runtime.ts` (`SimRuntime` implementiert sie auch; `RuntimeStats` + `framesPerSecond`, `backend`), automatische Wahl in `App.svelte` (jede Nicht-`ok`-Erkennung → CPU-Modus), `?backend=cpu`, Hinweis-Toast, Statusleisten-Badge, Gittergrenzen mit Herunterrechnen beim Laden, Entwurfsansicht „CPU-Modus“, Kurzanleitung `docs/user-guide.md`, Wurzel-`README.md`. Abweichungen: keine Variante ohne Bilanz je Stufe (gemessen unnötig), keine UI-Umschaltung (nur Start-Parameter), Abbruch von „stationär lösen“ nur nachträglich (Details: Notizen).
- **Learnings & Stolpersteine:** (1) Der f64-Referenzlöser ist in JS schnell genug: 128² RKL2 s = 10 inkl. exakter Bilanz ≈ 4 ms – die rAF-Grenze (60 fps) ist das Limit, nicht der Löser. (2) `new Worker(new URL("./worker.ts", import.meta.url), { type: "module" })` funktioniert unverändert in Vite-Dev, Vitest-Browser und im Build (eigener Chunk `worker-*.js`); im Node-Unit-Test den Nachrichtenweg über eine asynchrone Brücke (`setTimeout` + `structuredClone`) mit `createCpuHost` prüfen. (3) Ein Canvas kann nur einen Kontexttyp haben – CPU- und GPU-Pfad nie am selben Canvas-Element; das ist hier gegeben, weil das Rechenwerk vor dem ersten `getContext` feststeht. (4) Bestehende Tests mit `nav: {}` laufen seit Task_12 im CPU-Modus (jede App startet einen Worker) – Tests, die „keine Laufzeit“ voraussetzen, gibt es nicht mehr. (5) Die Energienorm-Toleranz 1e-6 bestimmt die Flussgenauigkeit stationärer Lösungen nur auf ≈ 1e-6 relativ – analytische Flusstests mit engerer Toleranz lösen (hier η = 1e-10). (6) Heredocs mit `{`/Backticks scheitern im Bash-Werkzeug weiterhin; Ersetzungen als Python-Datei mit Liste (Muster `edit.py` + `EDITS`) zuverlässig.
- **Wichtige Entscheidungen und ihre Gründe:** Rechenkern DOM-frei im Worker, Haupt-Thread zeichnet nur (Bedienbarkeit, gemessen rAF p95 16,8 ms); höchstens ein Bild-Auftrag unterwegs, Schritte je Bild über die im Worker gemessene Rechenzeit (gleiches 12-ms-Budget wie GPU). Gleiche Laufzeit-Schnittstelle statt `if (cpu)` in der Oberfläche. Dokument beim Laden herunterrechnen statt verdeckt in der Laufzeit (Anzeige = Rechnung = Datei). Toast statt Karte, damit der CPU-Modus benutzbar ist und trotzdem deutlich angezeigt wird. Details und alle delegierten Festlegungen: Notizen.
- **Auswirkungen auf Folge-Tasks:** Neue Physik (Task_13/14/16/17) muss im CPU-Modus mitrechnen oder sichtbar abgeschaltet werden; Overlays (Task_15) brauchen eine 2D-Variante; Kommando-API/MCP (Task_18/19) nur über `Runtime`; PNG-Export (Task_20) im CPU-Modus über die 2D-Canvas; Galerie (Task_21) mit Herunterrechnen; PWA (Task_22) muss den Worker-Chunk vorhalten. Hinweise in Task_13, 14, 15, 17, 18, 19, 20, 21, 22 ergänzt.
- **Hinweise zu Tests und Befehlen:** Unit `npx vitest run tests/unit/sim/cpu tests/unit/render/field-2d.test.ts` (< 1 s); Browser `npx vitest run --project browser tests/browser/sim/cpu tests/browser/ui/cpu-mode.test.ts --silent=false` (CPU ↔ GPU-Werte, ≈ 10 s); E2E `npx playwright test tests/e2e/cpu.spec.ts` (gibt Bilder/s bei 128² und 256² sowie rAF-Abstände aus; Screenshot `app-cpu-modus.png` mit `HEAT2D_E2E_SHOTS=<Ordner>`). WebGPU im Playwright-Test abschalten: `page.addInitScript(() => Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined }))`. Testhaken: `.ed[data-backend]`, `.ed[data-fps]`, Testids `cpu-toast`, `cpu-toast-close`, `sim-error`, `strip-backend`, App-Prop `onCpuRuntime`, Prop `backend`.
