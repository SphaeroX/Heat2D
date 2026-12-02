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

<!-- RESEARCH-OFFEN: Nach Abschluss der Aufarbeitung Link eintragen und diese Zeile löschen. -->

- **Zu klärende Fragen:** RKL2-Verfahren (Koeffizienten, Stufenzahl, Stabilität, Genauigkeit bei variablem k), f32-Strategie (Differenzform, Referenztemperatur, Kahan/paarweise Summation), Toleranzen für den GPU-Referenz-Vergleich, effiziente Reduktion in WGSL.
- **Vorgegebene Quellen / Normen / Referenzwerte:** Meyer, Balsara & Aslam 2014 (J. Comput. Phys. 257, 594); Henning-Bericht zu Energy2D 2.9 (im Bericht verlinkt); `research_notes/numerik_und_solver.md`
- **Ausgangspunkt – vorhandene Recherche:** Zuerst den Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und die Notizen unter `research_notes/Energy2D Nachfolger Recherche und Plan/` (physik_stand_der_technik.md, numerik_und_solver.md, gpu_technik_und_architektur.md, energy2d_bestandsaufnahme.md, vergleichbare_tools_und_features.md) zu diesem Thema auswerten. Was dort belegt ist, wird übernommen und nur zitiert; neu recherchiert wird nur, was fehlt, dort als ungeprüft/Lehrbuchwissen/Schätzung markiert ist oder sich widerspricht. Die Aufarbeitung verweist auf die genutzten Stellen statt sie zu kopieren.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_05-<thema>.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/…`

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
- RKL2 mit s Stufen ist stabil für Δt ≈ s²/2 · Δt_explizit (gegen Formel aus dem Research) und monoton bei Kupfer/Luft-Kontrast.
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
