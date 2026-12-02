# Task_14: Konvektion mit konjugierter Wärmeübertragung (Research)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_14.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Temperatur- und Strömungsfeld sind über Boussinesq-Auftrieb gekoppelt; die Wärme wird in Fluid und Festkörper auf einem gemeinsamen Gitter konservativ transportiert (konjugierte Wärmeübertragung), sodass Wärmeübergangskoeffizienten Ergebnis statt Eingabe sind. Ventilatoren treiben Strömungen an; eine Regime-Anzeige sagt ehrlich, ob die Szene laminar aufgelöst, unteraufgelöst oder physikalisch turbulent ist.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_13 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: „Boussinesq trägt weiter als gedacht; die eigentliche Grenze ist die Turbulenz“, Ra-Abschätzungen, Benchmark-Tabelle (de Vahl Davis/Hortmann, Rayleigh-Bénard). Energy2D nutzte einen 130× zu schwachen Auftriebsparameter und den Mittelwert inkl. Festkörper als Referenz – beides vermeiden.
- **Aus der GPU-Leitung (Task_05):** Diffusionsschritt per `GpuHeatSolver.encodeSteps()` (RKL2 über den ganzen Strömungsschritt, Stufenzahl aus `planTimeStep`) im Operator-Splitting; RKL2-Stufen sind für allgemeines `M(Y)` formuliert (Konvektionsterme dürfen aber nicht hinein – Splitting). Der Stufenkernel nutzt bereits 8 Storage-Buffer (WebGPU-Mindestlimit): weitere Felder (Geschwindigkeit, Volumenanteile) brauchen eigene Kernel oder Packen.

- **Aus dem Szenenmodell (Task_06):** Leitung in Teilzellen nutzt Halbzellen-Leitfähigkeiten (`ConductionProblem.kHalf`, Laminat-Regel; `docs/research/Task_06-szenenmodell-rasterung.md`); für die konjugierte Kopplung Fest/Fluid an schrägen Wänden dieselbe Regel verwenden, damit der Wandwiderstand konsistent bleibt. Fluid-Volumen- und Flächenanteile kommen aus derselben Rasterung (`F.SOLID`, `F.OPEN_W`, `F.OPEN_S`).
- **Aus Task_11:** Leitung kann implizit (Rückwärts-Euler + MGPCG, `setTimeStep(dt, "implicit")`, `encodeSteps` kodiert alles ohne Readback, festes Iterationsbudget je Schritt `implicitIterations` mit Einfrieren nach Konvergenz) – im Operator-Splitting für den Diffusionsschritt über das ganze Bildintervall nutzbar. Modus „Genau“ (`src/sim/modes.ts`) bedeutet bisher: Teilschritt 4·Δt_pos, Löser-Toleranz 1e-6, strengere Ampel; für Konvektion die CFL-Grenze je Modus dort ergänzen.

- **Aus Task_13 (Strömung):** Aufarbeitung `docs/research/Task_13-stroemung-projektion.md` (MAC-Indizes, Heun-Schema, Projektion, Ränder). f64-Orakel `src/sim/ref/flow.ts` (`buildFlowGeometry`, `stepFlow`, `muscl`/`vanLeerHalf` – dieselbe MUSCL-Rekonstruktion ist für die Temperatur-Advektion in Flussform gedacht) und `GpuFlowSolver` (`src/sim/gpu/flow.ts` + `flow.wgsl`). **Fallstricke für die Kopplung:** (1) Der Strömungs-Δt entsteht **auf der GPU** (CFL-Reduktion je Teilschritt, `CLK[0]`), die Uhr ebenfalls – die CPU kennt das Bildintervall nur verzögert (`copyClock`, ≈ 1 Bild). Für „Diffusion über das Bildintervall“ (RKL2 mit CPU-geplanten Stufen) entweder ein festes Bildintervall vorgeben und die Teilschritte darauf abstimmen (Δt_max im Uniform, letzter Teilschritt kürzer) oder Stufenzahl/Δt ebenfalls auf der GPU bestimmen. (2) Die Stufenkernel `stage1`/`stage2` nutzen bereits **8 Storage-Buffer** (u, v, u⁽¹⁾, v⁽¹⁾, p, Knoten u/v, Uhr): für den Auftrieb braucht es die Temperatur → Buffer zusammenlegen (z. B. u⁽¹⁾/v⁽¹⁾ in einen, oder Knotendaten u/v in einen) oder den Auftrieb als eigenen Kernel zwischen den Stufen. (3) Temperatur und Strömung haben in Task_13 **getrennte Uhren** (`RuntimeStats.flow.time` vs. `simTime`); die gemeinsame Uhr gehört hierher. (4) Der Bilanz-Akkumulator der Wärme kennt noch keinen Advektionsfluss über Ränder (Einlass/Auslass führen Enthalpie zu/ab) – Bilanzterme ergänzen. (5) Ein Fluid je Szene (`sceneFluid`); Strömungsränder je Seite stehen in `scene.flow.boundary` (Wand mit Wandgeschwindigkeit, Gleitwand, Einlass gleichförmig/parabolisch, Auslass), sind aber **nur über die Datei** einstellbar – die Bedienung im Szenen-Tab (Strömung an/aus, Rand je Seite) ist aus Task_13 hierher verschoben (Design vorher ergänzen). (6) μ steht in der Bibliothek für Luft und Wasser (`mu`, eigene Quelle); β und Pr fehlen noch (dieser Task). (7) DFG 2D-2 bei D/h = 40: C_L,max 7,5 % zu klein (C_D,max −2 %, St +0,6 %) – für Nusselt-Zahlen an gekrümmten Wänden ist die gitterlinienweise Wandbehandlung (Aufarbeitung 3.5) die erste Verdachtsstelle; ggf. feinere Gitter in den Benchmarks.
- **Aus Task_12 (CPU-Modus):** Der CPU-Modus (`CpuEngine` im Worker, nur Leitung) muss mit eingeschalteter Konvektion entweder mitrechnen (f64-Referenz, Gitter ≤ 256) oder Konvektion sichtbar deaktivieren (Hinweis wie im CPU-Toast). `Runtime`-Schnittstelle (`src/ui/runtime.ts`) für beide Laufzeiten erweitern; `RuntimeStats.backend` zeigt das Rechenwerk.

## Umfang

**Gehört dazu:**

- Boussinesq-Auftrieb mit echtem g und β aus Stoffwerten; Referenztemperatur sinnvoll gewählt (nicht Mittel über Festkörper); hydrostatischer Anteil aus dem Druck herausgehalten.
- Konservative, flussbegrenzte Advektion der Temperatur (zweite Ordnung) im Fluid; Diffusion über alle Zellen mit harmonischem Mittel (Konjugation automatisch).
- Operator-Splitting pro Frame nach Bericht (Strömungsteilschritte, dann Diffusion für das Intervall).
- Ventilator als Objekt (Impulsquelle in einer Fläche/Richtung, einstellbare Geschwindigkeit bzw. Volumenstrom).
- Kennzahlen live: Ra, Re, Pr, Nusselt an markierten Flächen; Regime-Anzeige (laminar aufgelöst / unteraufgelöst-qualitativ / turbulent, 2D nicht repräsentativ); Warnung bei β·ΔT > 0,1.
- Fluid als Material (Luft, Wasser) in der Bibliothek mit β und Pr (μ seit Task_13 vorhanden).
- Strömungsränder und „Strömung an/aus“ im Szenen-Tab (aus Task_13 verschoben; Task_13 setzt sie nur über die Szenendatei).

**Gehört nicht dazu:**

- Strömungsvisualisierung (Task_15), Strahlung (Task_16).
- Nichtlineare Wasserdichte nahe 4 °C, Low-Mach-Formulierung (nach v1.0).

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

- **Zu klärende Fragen:** Boussinesq-Kopplung und Gültigkeit, Referenztemperatur und hydrostatischer Druck, konjugierte Wärmeübertragung auf einem Gitter, Operator-Splitting und Zeitskalen, Kennzahlen (Ra, Nu, Re) und Regime-Schwellen, Benchmarks (de Vahl Davis, Hortmann, Rayleigh-Bénard).
- **Vorgegebene Quellen / Normen / Referenzwerte:** Gjesdal et al. (arXiv physics/0305049), Le Quéré et al. 2005, Barletta (arXiv 2206.03046), Boffetta & Ecke 2012; `research_notes/physik_stand_der_technik.md`
- **Ausgangspunkt – vorhandene Recherche:** Zuerst den Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und die Notizen unter `research_notes/Energy2D Nachfolger Recherche und Plan/` (physik_stand_der_technik.md, numerik_und_solver.md, gpu_technik_und_architektur.md, energy2d_bestandsaufnahme.md, vergleichbare_tools_und_features.md) zu diesem Thema auswerten. Was dort belegt ist, wird übernommen und nur zitiert; neu recherchiert wird nur, was fehlt, dort als ungeprüft/Lehrbuchwissen/Schätzung markiert ist oder sich widerspricht. Die Aufarbeitung verweist auf die genutzten Stellen statt sie zu kopieren.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_14-<thema>.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** [`docs/research/Task_14-konvektion-kopplung.md`](../../docs/research/Task_14-konvektion-kopplung.md)

## Umsetzungsschritte

1. Research abarbeiten (Kopplung, Splitting, Benchmarks, Kennzahl-Definitionen, Regime-Schwellen).
2. Auftriebsterm und Referenztemperatur implementieren.
3. Temperatur-Advektion mit Limiter in Flussform implementieren und mit Diffusion koppeln.
4. Splitting und Zeitschrittsteuerung anpassen (CFL, Diffusions-Intervall).
5. Ventilator-Objekt in Dokumentmodell, Rasterung und Solver einbauen.
6. Kennzahlen, Nusselt-Auswertung und Regime-Anzeige implementieren.
7. Benchmarks als Tests umsetzen und Durchsatz dokumentieren.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- De Vahl Davis Hohlraum, Pr = 0,71: mittlere Nusselt-Zahl 2,245 / 4,522 / 8,825 (Ra 1e4 / 1e5 / 1e6, Hortmann) innerhalb 1 % im Modus „Genau“, 5 % im Modus „Interaktiv“.
- Rayleigh-Bénard zwischen starren Platten: Ra = 1600 klingt ab, Ra = 1800 wächst (kritisch 1707,76).
- Konjugation: Wand zwischen zwei Fluidräumen – Fluss durch die Wand stationär gleich Fluss in beiden Fluiden (Bilanz < 1e-4).
- Energieerhaltung geschlossene Box mit Konvektion: Bilanzfehler < 1e-5 relativ.
- Regime-Anzeige: 10-cm-Spalt ΔT = 10 K → laminar; 2,5-m-Raum ΔT = 10 K → turbulent-Hinweis.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Klassische Szenen (Heizkörper unter Fenster, Kühlkörper mit Ventilator) laufen stabil und plausibel; Kennzahlen und Regime sichtbar.
- Ergebnis des Hohlraums wird im Modus „Genau“ in vertretbarer Zeit erreicht (Zeit dokumentiert).

## Offene Fragen / Annahmen

- Offen bis Research: genaue Regime-Schwellen (Ra-Grenzen relativ zur Auflösung).

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

**Umsetzung (2026-12-02, alle Entscheidungen per Delegation des Nutzers):**

- **Schema:** Heun ungesplittet über Leitung + Advektion je Strömungsteilschritt (Fixpunkt = exakter stationärer Zustand), Δt = min(CFL, viskos, 0,8·Δt_pos); Auftrieb und Ventilatorkraft als Kraftfeld in beiden Strömungsstufen; Advektion der Temperatur in Flussform (MUSCL/van Leer wie Task_13), innere Flüsse heben sich exakt auf; Enthalpie über Ränder und aus festen Zellen in denselben Bilanzpuffern wie die Leitung. Abweichung vom Plan: kein „Splitting pro Frame mit Diffusion über das Intervall“ (Lie-Splitting hat keinen exakten stationären Zustand, und das Bildintervall entsteht auf der GPU) – Begründung Aufarbeitung 3.2.
- **Testorakel (alle grün):** f64 – Erhaltung exakt (geschlossen und mit Einlass/Auslass, < 1e-10), TVD, Hydrostatik (|u| klingt auf 2·10⁻¹¹ m/s ab); GPU ↔ f64 3,5·10⁻⁸ (T) / 1,1·10⁻⁷ (u); Bilanz geschlossene Box 1,5·10⁻⁷; de Vahl Davis Genau +0,25/+0,22/+0,19 %, Interaktiv +1,00/+0,83/+0,71 % (Toleranzen 1 %/5 %); Rayleigh-Bénard 1600 ×0,13, 1800 ×7,4; Konjugation West/Wand/Ost auf 10⁻⁵; Ventilator GPU ↔ f64 1,3·10⁻⁷; Regime 10-cm-Spalt laminar, 2,5-m-Raum turbulent; Abnahmeszenen stabil (Bilanz ≤ 2,5·10⁻⁵).
- **Befunde unterwegs:** (1) Rasterungssplitter (θ ≈ 10⁻¹⁵) ließen den f32-Drucklöser divergieren → `MIN_OPEN_FRACTION` = 10⁻³; (2) abgeschlossene Fluidtaschen → `anchorClosedPockets`; (3) Drucktoleranz 10⁻⁷ liefert im geschlossenen Kasten falsche GPU-Felder (README „Auffälligkeiten“). Die Heizkörperszene wurde auf einen Heizkörper fester Oberflächentemperatur (55 °C) umgestellt: 300 W/m erwärmen einen gusseisernen Heizkörper in 20 s nur um ≈ 0,15 K, dann dominiert der Kaltluftabfall am Fenster (physikalisch richtig, aber kein Abnahmebild).
- **TDD:** f64-Kern (`convection.ts`) und GPU-Kern wurden vor ihren Tests geschrieben (nicht streng test-first); Kennzahlen, β, Strömungsränder, Taschen-Verankerung und Splitter-Fix test-first.
- **Nicht umgesetzt / offen:** Beispielszenen nicht im Datei-Menü (Task_21); kein Anemometer, keine Stromlinien (Task_15); Leitungs-Zeitraffer mit eingefrorener Strömung (Task_15); CPU-Modus ohne Strömung (wie Task_13).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Aufarbeitung `docs/research/Task_14-konvektion-kopplung.md`; f64-Orakel `src/sim/ref/convection.ts` (+ `stepFlow`-Option `force`); GPU `src/sim/gpu/convection.ts` + `convection.wgsl` (force, faceflux, advect), `heat.wgsl` mit `MODE_ADV` und τ-Uniform, `GpuHeatSolver.encodeCoupledStage/finishCoupledStep/setExternalClock/couplingBuffers`, `GpuFlowSolver.encodeSubstep/buffers`, `Node.force`; Laufzeit immer gekoppelt bei Strömung; β in Bibliothek/Szene (`Material.beta`, Einheit `expansion`), `prandtl`; Rolle `fan`; `SceneChanges.flow`; Einheit `velocity`; Kennzahlen `src/sim/regime.ts`; UI Szenen-Tab „Strömung“, Rolle Ventilator, Kennzahlen im Messbereich, „Stationär lösen“ gesperrt; Beispielszenen `heizkoerper-fenster.json`, `kuehlkoerper-ventilator.json`. Abweichung: Heun ungesplittet statt Splitting pro Frame (Notizen).
- **Learnings & Stolpersteine:** (1) Rasterungssplitter θ ≈ 10⁻¹⁵ an Kanten auf Zellgrenzen machen den f32-Druck-Operator unbrauchbar (η > 1) – immer `MIN_OPEN_FRACTION` beachten; (2) mehrere geschlossene Fluidgebiete brauchen je einen Anker; (3) Uniform-Puffer können per `copyBufferToBuffer` aus Storage-Puffern gefüllt werden – so kommt ein GPU-berechnetes Δt ohne Readback in die Stufenkoeffizienten (Faktor 1 im Normalbetrieb hält alte Pfade bitgleich); (4) die Rollenwahl Ventilator muss das Material auf das Fluid setzen, sonst blockiert der Ventilator die Strömung; (5) Tests mit Drucktoleranz < 10⁻⁶ meiden; (6) gemischte Zeilenenden in Svelte-Dateien: Ersetzungsskripte müssen LF und CRLF je Stelle prüfen (`multi_edit.py`-Muster).
- **Wichtige Entscheidungen und ihre Gründe:** Heun ungesplittet (exakter stationärer Zustand, gleiche Uhr, exakte Bilanz) statt RKL2-Splitting; T_b = Szenen-Anfangstemperatur (Druck nimmt jede Konstante auf; bei Auslässen = Umgebung); Ventilator als weiche Vorgabe (κ = ½/Δt) über Formrolle, damit Zeichnen/Drehen/Inspector wiederverwendet werden; Bilanzbuchung der Advektion in die vorhandenen Akkumulatoren (keine neuen Reduktionen).
- **Auswirkungen auf Folge-Tasks:** Task_15 (Zeitraffer muss Kopplung abschalten; Anemometer aus `GpuFlowSolver.buffers`), Task_16/17 (Quellen in beiden Pfaden, Bilanzzeit extern), Task_18 (API-Felder flow/fan/beta, Kennzahlen), Task_21 (Benchmarks + Beispielszenen in die Galerie) – Hinweise in den Task-Dateien.
- **Hinweise zu Tests und Befehlen:** Unit `npx vitest run tests/unit/sim/ref/convection.test.ts tests/unit/sim/ref/flow-pockets.test.ts tests/unit/sim/regime.test.ts tests/unit/core/materials/expansion.test.ts tests/unit/core/scene/flow-edit.test.ts`; GPU `npx vitest run --project browser tests/browser/sim/gpu/convection.test.ts --silent=false` (GPU↔f64, Bilanz, Ventilator, ≈ 5 s); Benchmarks `convection-benchmarks.bench.test.ts` (≈ 10 min, `-t "64²|32²|Rayleigh"` für die schnellen Fälle) und `convection-scenes.bench.test.ts` (≈ 1 min); App `tests/browser/ui/convection.test.ts`.
