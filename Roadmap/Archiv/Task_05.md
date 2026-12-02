# Task_05: GPU-Wärmeleitung mit RKL2 (Research)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_05.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Die Wärmeleitung läuft konservativ in WGSL auf der GPU nach exakt dem Schema des Referenzlösers, mit Runge-Kutta-Legendre-Superzeitschritten (RKL2) für große Zeitschritte ohne Gleichungslöser, und stimmt innerhalb definierter Toleranz mit dem f64-Referenzlöser überein. Die Energiebilanz wird per GPU-Reduktion berechnet.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_04 archiviert (Schema in `docs/research/Task_04-*.md`).
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: Abschnitte „Wärme: implizit mit Mehrgitter, davor einfach und explizit“, „float32 reicht, wenn man die Fallen kennt“, „Was an Leistung realistisch ist“; Messwerte aus Task_03 in der README.
- **Aus dem Referenzlöser (Task_04):** Schema verbindlich in `docs/research/Task_04-referenzloeser-waermeleitung.md` (Abschnitt 3: Indizes, `gx`/`gy`-Flächenleitwerte, Randtripel `A`/`Tb`/`B` je Seite, feste Zellen). Code: `src/sim/ref/` – `buildCoefficients()` liefert genau die flachen Arrays, die als Storage-Buffer hochgeladen werden (in Differenzform `T`, `Tb`, `fixedT` um `T_ref` verschieben, `B` bleibt). Orakel für den GPU-Vergleich: `stepExplicit`/`stepImplicit`/`solveSteady` und `energyBalance` (exakte Bilanz, Term für Term). **Stabilitätsgrenze:** nicht `ρc_pΔx²/(4k)`, sondern zellweise `Cap_p/D_p` (`maxStableDt`, Aufarbeitung 4.1) – an Dirichlet-Rändern bis Faktor 1,5 strenger; RKL2-Stufenzahl daraus ableiten. Die Testfälle aus `tests/unit/sim/ref/` (Zweischichtwand, Fourier-Mode, erf, MMS, Erhaltung, zwei Körper) als Szenarien für den GPU-Vergleich wiederverwenden.
- **Aus dem Durchstich (Task_03):** Der Platzhalter `src/sim/gpu/diffusion-field.ts` + `diffusion.wgsl` (naiver expliziter Kernel) wird durch den echten Löser ersetzt; Layout (Storage-Buffer, zeilenweise `j·nx + i`, ohne Halo, `j = 0` unten), Ping-Pong mit zwei festen Bind-Gruppen und „ein Compute-Pass, ein Dispatch je Teilschritt“ sind erprobt (`docs/architecture.md`, „GPU-Datenlayout“). Weiterverwenden: `GpuContext` (`src/sim/gpu/gpu-context.ts`, Geräteverlust per `onLost`/`onRestored`), `FieldRenderer` (liest den aktuellen Buffer über `currentIndex`/`buffers`), `SimRuntime` (`src/ui/sim-runtime.ts`, rAF + `onSubmittedWorkDone`-Drosselung, Schritte/s). Messwerte: Dispatch-Kosten ~2 µs, 256² mit 1000 Teilschritten/Übermittlung ≈ 446 000 Schritte/s, 1024² ≈ 106 000 Schritte/s (RTX 4080 Laptop); in der App begrenzt 60 Bilder/s × Teilschritte je Bild. `shader-f16` ist im Hardware-Testmodus nicht verfügbar (FXC, siehe `docs/testing.md`) – f16 nur optional einplanen. GPU-Tests laufen mit echter GPU und mit `HEAT2D_WEBGPU=swiftshader`; die f64-Hilfsreferenz in `tests/browser/helpers/gpu.ts` ist nur für den Platzhalter gedacht, das Orakel ist der Referenzlöser aus Task_04.

## Umfang

**Gehört dazu:**

- Löserschnittstelle (gemeinsam für GPU- und CPU-Implementierung): Szene/Stoffwerte setzen, Schritt ausführen, Felder/Diagnosen abfragen.
- WGSL-Kernels: Flächenkoeffizienten (harmonisch), Flussdivergenz, Randbedingungen, explizites Update, RKL2-Stufen.
- Temperatur in Differenzform (T − T_ref) in f32; Schrittanzahl der RKL2-Stufen aus Stabilitätsgrenze und gewünschtem Δt.
- Mehrere Teilschritte pro Frame ohne Readback; Frame-Zeitbudget.
- Paarweise Reduktion (Pyramide) für gespeicherte Energie und Randflüsse; asynchrones Auslesen über einen Ring von Staging-Buffern; Endbilanz in f64 auf der CPU.
- Vergleichsharness GPU vs. Referenz mit feldweisen Toleranzen.

**Gehört nicht dazu:**

- Implizite Schritte und Mehrgitter (Task_11).
- Formen und Editor (Task_06/07).
- Visualisierungsoptionen über die Farbskala hinaus (Task_10).

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

**Aufarbeitung:** [`docs/research/Task_05-gpu-waermeleitung-rkl2.md`](../../docs/research/Task_05-gpu-waermeleitung-rkl2.md) (Stand 2026-12-02).

- **Zu klärende Fragen:** RKL2-Verfahren (Koeffizienten, Stufenzahl, Stabilität, Genauigkeit bei variablem k), f32-Strategie (Differenzform, Referenztemperatur, Kahan/paarweise Summation), Toleranzen für den GPU-Referenz-Vergleich, effiziente Reduktion in WGSL.
- **Vorgegebene Quellen / Normen / Referenzwerte:** Meyer, Balsara & Aslam 2014 (J. Comput. Phys. 257, 594); Henning-Bericht zu Energy2D 2.9 (im Bericht verlinkt); `research_notes/numerik_und_solver.md`
- **Ausgangspunkt – vorhandene Recherche:** Zuerst den Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und die Notizen unter `research_notes/Energy2D Nachfolger Recherche und Plan/` (physik_stand_der_technik.md, numerik_und_solver.md, gpu_technik_und_architektur.md, energy2d_bestandsaufnahme.md, vergleichbare_tools_und_features.md) zu diesem Thema auswerten. Was dort belegt ist, wird übernommen und nur zitiert; neu recherchiert wird nur, was fehlt, dort als ungeprüft/Lehrbuchwissen/Schätzung markiert ist oder sich widerspricht. Die Aufarbeitung verweist auf die genutzten Stellen statt sie zu kopieren.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_05-<thema>.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/Task_05-gpu-waermeleitung-rkl2.md` (oben verlinkt)

## Umsetzungsschritte

1. Research abarbeiten: RKL2-Koeffizienten, Stufenzahl s vs. Δt, Monotonie bei variablem k, f32-Fehlerverhalten.
2. Löserschnittstelle definieren und den Referenzlöser aus Task_04 dahinter einhängen.
3. Koeffizienten-Kernel und Divergenz-Kernel in WGSL implementieren (identische Indizierung wie Referenz).
4. Randbedingungen und Dirichlet-Zellen auf der GPU umsetzen.
5. Expliziten Schritt und RKL2-Stufen implementieren; Δt-Steuerung.
6. Reduktionskernel und asynchronen Readback-Ring implementieren.
7. Vergleichstests GPU gegen Referenz und Erhaltungstests schreiben.
8. Durchsatz bei 512², 1024², 2048² messen und in README ergänzen.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- GPU vs. f64-Referenz für die Testfälle aus Task_04: max. Abweichung < 1e-4 · ΔT_max (expliziter Schritt) bzw. dokumentierte Toleranz für RKL2.
- RKL2 mit s Stufen ist stabil für Δt = (s²+s−2)/4 · Δt_explizit (Formel aus dem Research; der ursprüngliche Text „s²/2“ ist die RKL1-Grenze, siehe Aufarbeitung 2.3) und monoton bei Kupfer/Luft-Kontrast.
- Erhaltung: adiabate Box über 1e5 Schritte, relative Energieänderung < 1e-6.
- Henning-Szenario (beheizte Metallplatte, viele kleine Schritte): keine Stagnation gegenüber der Referenz (Abweichung der Endtemperatur < 0,5 %).
- Reduktion: Summe über 1024² Zufallswerte stimmt mit f64-Summe auf 1e-6 relativ.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün, inklusive GPU-Tests.
- In der App läuft die neue Leitung (Testszene mit zwei Materialien) sichtbar flüssig; gemessene Teilschrittraten dokumentiert.
- Kein Readback pro Teilschritt (Code-Review-Punkt, in den Erkenntnissen bestätigt).

## Offene Fragen / Annahmen

- Offen bis Research: ob RKL1 für sehr große Kontraste zusätzlich nötig ist.
- Annahme: Storage-Buffer-Layout wie in Task_03 entschieden.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **2026-12-02, Research:** Aufarbeitung `docs/research/Task_05-gpu-waermeleitung-rkl2.md`. Abweichungen vom Plan (Nutzer per Delegation informiert, Freigabe nicht verlangt): (1) RKL2-Stabilitätsgrenze ist `Δt_pos·(s²+s−2)/4 ≈ s²/4·Δt_pos`, nicht `s²/2` (das ist RKL1) – Testtext angepasst; (2) `Δt_explizit` = zellweise Positivitätsgrenze aus Task_04 (Gershgorin: sicher); (3) RKL1 nicht nötig (Amplifikationsfaktor im ganzen Stabilitätsintervall positiv, Kupfer/Luft ohne Über-/Unterschwingen).
- **Umsetzung, Entscheidungen per Delegation:** Stufen in Zuwachsform `d_j = Y_j − Y_0`; exakte Bilanzgewichte β je Stufe; Bilanz auf der GPU über Flussakkumulatoren (je Randfläche in `bnd.w`, je fester Zelle in `m0`) statt einer Reduktion je Stufe; genau 8 Storage-Buffer je Kernel (Mindestlimit). Testszene der App: Kupferstab in PVC mit Heizkörper 70 °C, RKL2 mit τ = 27·Δt_pos (s = 10).
- **Stolperstein f32:** Ohne Kompensation verfehlte die adiabate Box über 10⁵ explizite Schritte die Vorgabe um Faktor 70 (7·10⁻⁵). Kompensierter Zustand (TwoSum, `lo`-Puffer) behebt es – aber erst, nachdem FXC daran gehindert wurde, den Fehlerterm wegzuoptimieren (`one`-Faktor aus dem Uniform). Aufarbeitung 3.1, Punkt 6.
- **Bestehende Tests angepasst (Begründung):** Der Platzhalter `DiffusionField`/`diffusion.wgsl` wurde laut Plan ersetzt und gelöscht. Dadurch (a) entfiel `tests/browser/sim/gpu/diffusion-field.test.ts` (seine Prüfungen – Upload/Readback, Ping-Pong in Teilen, Spiegelsymmetrie, Erhaltung, Referenzvergleich – sind in `heat-solver.test.ts` gegen den echten Löser und die f64-Referenz übernommen und verschärft); (b) `field-renderer.test.ts` und `gpu-context.test.ts` erzeugen ihr Feld jetzt über `staticField()` bzw. `GpuHeatSolver` statt `DiffusionField` – Erwartungswerte unverändert; (c) `step-rate.bench.test.ts` misst jetzt den echten Löser (512²/1024²/2048²) statt des Platzhalters; (d) `referenceSteps()` aus `tests/browser/helpers/gpu.ts` entfernt (nur Platzhalter-Orakel). Keine Toleranz wurde gelockert.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Löserschnittstelle `HeatSolver` + `planTimeStep` (`src/sim/solver.ts`); f64-RKL2 `src/sim/ref/rkl2.ts` (Koeffizienten, Bilanzgewichte β, `stepRkl2`, `stepRkl2Balanced`); `RefHeatSolver` (`src/sim/ref-solver.ts`); GPU-Löser `GpuHeatSolver` (`src/sim/gpu/heat-solver.ts` + `heat.wgsl`: ein Stufenkernel für explizit/RKL2, Randtripel und feste Zellen wie Task_04, Bilanz-Flussakkumulatoren, Diagnose über Ring aus 3 Staging-Buffern); Reduktion `GpuReducer` (`reduce.ts`/`.wgsl`, paarweise Pyramide); Testszene `src/sim/scenes.ts` (Kupferstab in PVC, Heizkörper 70 °C, Robin ringsum) in der App statt des Platzhalters, RKL2 mit τ = 27·Δt_pos (s = 10), Frame-Budget `src/ui/frame-budget.ts` (12 ms), Statusleiste zeigt Δt und Stufen. Platzhalter `diffusion-field.ts`/`diffusion.wgsl` gelöscht. Abweichungen: RKL2-Grenze `(s²+s−2)/4` statt `s²/2` (Task-Text war RKL1); kompensierter f32-Zustand (zusätzlicher `lo`-Puffer) – ursprünglich nicht geplant, aber nötig für das Erhaltungskriterium; „Teilschritte je Bild“ ist jetzt ein Maximum.
- **Learnings & Stolpersteine:** (1) f32 verliert bei vielen kleinen Schritten **systematisch** Energie (Zuwächse < ½ ulp verschwinden): adiabate Box 10⁵ Schritte 7·10⁻⁵ statt < 10⁻⁶. TwoSum-Kompensation behebt es (2·10⁻¹⁰). (2) **FXC optimiert `(a+b)−a` zu `b`** – der Kompensationsterm war stumm 0. Abhilfe: `s = (a + b)·one`, `one` aus dem Uniform. Bei jeder künftigen kompensierten Summe in WGSL prüfen, dass `lo` wirklich ≠ 0 wird. (3) Feste Zellen brauchen `M(Y_0)` nie → ihr `m0`-Eintrag dient als Bilanzakkumulator; so passt der Kernel in 8 Storage-Buffer. (4) Zwei Entry-Points eines Moduls dürfen nicht dieselbe group/binding mit verschiedenen Typen nutzen – `clear_acc` verwendet `arrayLength` statt Uniform. (5) SwiftShader ist mit dem echten Kernel ~15× langsamer als mit dem Platzhalter (512²: ≈ 75 Durchläufe/s); lange Tests brauchen dort Minuten (Timeout 600 s). (6) Die Browser-Pane im Hintergrund drosselt rAF – In-App-Raten dort nicht messbar.
- **Wichtige Entscheidungen und ihre Gründe:** Explizit bis `Δt_pos`, darüber RKL2 mit kleinster stabiler Stufenzahl (`planTimeStep`, `MAX_STAGES` = 1000). Stufen in Zuwachsform `d_j = Y_j − Y_0` (f32-Genauigkeit, wie Task_04-Zuwachsform). Bilanz über Akkumulatoren mit exakten Gewichten β statt Reduktion je Stufe (eine Reduktion je Diagnose statt je Stufe). Differenzform mit `T_ref` je Löser (Standard 293,15 K). Toleranzen: Aufarbeitung Abschnitt 5. **Kein Readback pro Teilschritt (Code-Review bestätigt):** `encodeSteps` kodiert nur Dispatches; gelesen wird nur in `readTemperature` (Tests/Diagnose), `readEnergy` und `requestDiagnostics` (32 B, asynchron, je 0,5 s in `SimRuntime`, bei vollem Ring übersprungen).
- **Auswirkungen auf Folge-Tasks:** Task_06 liefert `ConductionProblem` an `setProblem` (Feld bleibt erhalten) und ersetzt `scenes.ts`; Task_07 zeigt `simTime`/`plan` aus `RuntimeStats`; Task_09 nutzt `latestEnergy()`/`EnergyReport` und `GpuReducer`; Task_10 liest `FieldSource`; Task_11 ergänzt implizit in `planTimeStep`/`HeatSolver` und übernimmt das TwoSum-Muster; Task_12 kapselt `RefHeatSolver` im Worker (Software-Adapter ist langsam); Task_14 ruft `encodeSteps` im Operator-Splitting. Hinweise in Task_06, 07, 09, 10, 11, 12, 14 ergänzt.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/sim` (RKL2, Schnittstelle, Szene); `npx vitest run --project browser tests/browser/sim/gpu` (GPU gegen f64, ≈ 1 min auf Hardware, ≈ 6 min mit `HEAT2D_WEBGPU=swiftshader`); Durchsatz: `npx vitest run --project browser tests/browser/sim/gpu/step-rate.bench.test.ts --silent=false`. Szenarien für GPU-Vergleiche: `tests/browser/helpers/scenarios.ts`. Erreichte Abweichungen: Aufarbeitung Abschnitt 8 (alle ≤ 5,4·10⁻⁷·ΔT_max).
