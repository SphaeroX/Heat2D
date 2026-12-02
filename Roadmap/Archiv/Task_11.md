# Task_11: Mehrgitterlöser und „stationär lösen“ (Research)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_11.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein matrixfreies geometrisches Mehrgitter als Vorkonditionierer für CG löst die implizite Wärmeleitung (Rückwärts-Euler/BDF2) und den stationären Zustand auf der GPU bis zu einer kontrollierten Toleranz. Die App bekommt die Modi „Interaktiv“ und „Genau“ und den Knopf „stationär lösen“; ISO 10211 Fall 1 und 2 werden innerhalb der Normtoleranz erfüllt.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_10 archiviert.
- **Aus dem Referenzlöser (Task_04):** Der f64-Referenzlöser (`src/sim/ref/`, Jacobi-PCG) ist das Orakel für MGPCG/BE/stationär. Drei gemessene Fallstricke (Aufarbeitung Task_04, Abschnitt 5): (1) Abbruchmaß `‖r‖/‖b‖` stagniert bei großem Δt in adiabaten Gebieten → normweisen Rückwärtsfehler `‖r‖/(‖b‖+‖diag(M)⊙x‖)` verwenden; (2) in absoluter Form verrauscht die Auslöschung `D·T − ΣG·T_N` die Energiebilanz → in **Zuwachsform** `Mδ = R(Tⁿ)` lösen; (3) globale Energie über eine Grobkorrektur entlang des Konstantvektors schließen (beim Mehrgitter: gröbste Stufe). Abschnittsweise Ränder für ISO 10211 sind über flächenweise Randwerte (`SideValue` als Array) schon möglich. Stationär singuläre Probleme (reine Neumann-Box) wirft der Referenzlöser als `SingularProblemError` – dasselbe Verhalten auf der GPU vorsehen.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: „Wärme: implizit mit Mehrgitter“, „float32 reicht …“, Benchmark-Tabelle (ISO-10211-Sollwerte). Derselbe Löser wird in Task_13 für den Druck wiederverwendet – generisch für variable Koeffizienten bauen.
- **Aus der GPU-Leitung (Task_05):** Löserschnittstelle `HeatSolver` und `planTimeStep` (`src/sim/solver.ts`): implizit als weiteres `TimeScheme` ergänzen. RKL2 (`τ ≤ Δt_pos·(s²+s−2)/4`) bleibt für mäßige Schritte; Mehrgitter lohnt laut Abschätzung ab ~100–200·Δt_pos – mit den gemessenen Raten (Aufarbeitung Task_05, Abschnitt 8; README) neu bewerten. f32-Lehre: Zustand in Differenzform mit Kompensationsterm (TwoSum, `one`-Uniform gegen FXC-Vereinfachung) – für den Zuwachs `δ` des impliziten Lösers dasselbe Muster verwenden. Reduktionen: `GpuReducer` (paarweise, f32) wiederverwenden; Skalarprodukte von CG brauchen eine Variante mit zwei Eingaben.
- **Aus Task_09 (Ampel):** `accuracyVerdict` (`src/sim/balance.ts`) prüft Bilanzfehler, τ/Δt_pos und kleinsten Körper; Schwellen in `ACCURACY_THRESHOLDS` und `docs/design.md`. Dieser Task ergänzt das Kriterium „Löser nicht konvergiert = unzuverlässig“ (und ggf. modusabhängige Schwellen) sowie die Aktion „Zu „Genau“ wechseln“ im Warn-Toast (`App.svelte`, `accuracyToast`). Implizite Schritte: Die Ampel nutzt `plan.dt/plan.dtPos` – für BE/BDF2 ein eigenes Zeitschritt-Kriterium festlegen (τ/Δt_pos sagt dort nichts über Stabilität). „Stationär lösen“ setzt die Löserbilanz zurück; die Bilanzanzeige hält bis zur nächsten Diagnose den letzten Wert.

## Umfang

**Gehört dazu:**

- Mehrgitterhierarchie bis ca. 16²–32², Glätter (z. B. gewichtetes Jacobi oder Red-Black-GS), Restriktion/Prolongation, Vergröberung der Koeffizienten (harmonisch für Sprünge bis 1e4).
- MGPCG in WGSL mit Residuumsprüfung (relative Toleranz 1e-4…1e-5); Neuaufbau der groben Ebenen nur bei Geometrieänderung.
- Implizite Zeitschritte (BE, optional BDF2) und stationärer Löser (Full Multigrid als Start).
- Modi „Interaktiv“ und „Genau“ (Toleranzen, Auflösung, Teilschritte) in UI und Solver-Konfiguration.
- Knopf „stationär lösen“ mit Fortschritt und Abbruch.
- ISO-10211-Fälle 1 und 2 als JSON-Szenen und automatisierte Tests.

**Gehört nicht dazu:**

- Druck-Poisson der Strömung (Task_13) – aber Schnittstelle dafür vorsehen.
- Validierungsgalerie in der App (Task_21).

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

**Aufarbeitung:** [`docs/research/Task_11-mehrgitter-stationaer.md`](../../docs/research/Task_11-mehrgitter-stationaer.md)

- **Zu klärende Fragen:** Geometrisches Mehrgitter für stark heterogene Koeffizienten (Vergröberung, Glätter, Zyklustyp), MGPCG-Details und f32-Konvergenzgrenze, BE vs. BDF2, Full Multigrid für stationär, exakte Definition der ISO-10211-Fälle 1 und 2 (Geometrie, Materialien, Randbedingungen, Sollwerte).
- **Vorgegebene Quellen / Normen / Referenzwerte:** McAdams, Sifakis & Teran 2010 (MGPCG); Briggs „A Multigrid Tutorial“; ISO 10211:2017 Anhang C; Mecway- und QuickField-Verifikationen (im Bericht verlinkt)
- **Ausgangspunkt – vorhandene Recherche:** Zuerst den Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und die Notizen unter `research_notes/Energy2D Nachfolger Recherche und Plan/` (physik_stand_der_technik.md, numerik_und_solver.md, gpu_technik_und_architektur.md, energy2d_bestandsaufnahme.md, vergleichbare_tools_und_features.md) zu diesem Thema auswerten. Was dort belegt ist, wird übernommen und nur zitiert; neu recherchiert wird nur, was fehlt, dort als ungeprüft/Lehrbuchwissen/Schätzung markiert ist oder sich widerspricht. Die Aufarbeitung verweist auf die genutzten Stellen statt sie zu kopieren.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_11-<thema>.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** [`docs/research/Task_11-mehrgitter-stationaer.md`](../../docs/research/Task_11-mehrgitter-stationaer.md)

## Umsetzungsschritte

1. Research abarbeiten, insbesondere ISO-10211-Geometrie, Materialien und Randbedingungen an der Primärquelle prüfen.
2. Mehrgitter-Bausteine (Glätter, Restriktion, Prolongation, Koeffizienten-Vergröberung) in WGSL implementieren und einzeln gegen CPU-Referenz testen.
3. MGPCG mit Residuumsreduktion und Abbruchlogik implementieren.
4. Implizite Zeitschritte und stationären Modus an die Löserschnittstelle anbinden.
5. Modi Interaktiv/Genau und „stationär lösen“ in der UI umsetzen.
6. ISO-10211-Fälle als Szenen anlegen und Tests schreiben.
7. Konvergenzverhalten (Iterationen, Zeit) bei 512²–2048² messen und dokumentieren.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- ISO 10211 Fall 1: alle 28 Referenztemperaturen innerhalb ±0,1 K (Sollwerte im Bericht).
- ISO 10211 Fall 2: Punkte A–I innerhalb ±0,1 K, Wärmestrom 9,5 W/m innerhalb ±0,1 W/m.
- MGPCG reduziert das Residuum um ≥ 1 Größenordnung je ≤ 3 Iterationen unabhängig von der Auflösung (256², 512², 1024²).
- Implizit-GPU vs. f64-Referenz (gleiches Δt): Abweichung innerhalb dokumentierter Toleranz.
- Zwei-Körper-Regressionsfall: Endtemperatur unabhängig von Δt (1 s bis 1000 s) auf ±0,01 K.
- Kupfer/Luft-Kontrast 1e4: Löser konvergiert (kein Stocken) – Test mit Iterationsobergrenze.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- „Stationär lösen“ liefert bei 1024² in < 2 s (Entwicklungsrechner, dokumentiert) die stationäre Lösung.
- Modi Interaktiv/Genau sind in der UI umschaltbar und wirken nachweisbar (Test der Konfiguration).

## Offene Fragen / Annahmen

- ~~Offen bis Research: BDF2 in v1 oder nur BE.~~ → nur Rückwärts-Euler (Aufarbeitung 4.3).
- ~~Ungeprüft im Bericht: ISO-10211-Geometrie und Materialdaten~~ → an QuickField, WUFI, SimScale und Mecway geprüft (Aufarbeitung 6). Die Norm selbst war nicht zugänglich; der Nutzer hatte alle Entscheidungen delegiert, daher keine Rückfrage. Die Bereichsbelegung von Fall 2 ist aus Maßkette und Punktkoordinaten rekonstruiert und durch Nachrechnen bestätigt (alle Sollwerte getroffen, Gegenprobe mit vertauschten Materialien verfehlt um > 3 K).

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

**Abweichungen vom Plan (alle per Delegation entschieden, Nutzer sieht am Ende drüber):**

1. **Abbruchmaß/Toleranzen:** statt „relative Toleranz 1e-4…1e-5“ der relative Fehler in der Energienorm √(rᵀz/r₀ᵀz₀) mit Interaktiv 1e-5 und Genau 1e-6. Gemessen: `‖r‖/(‖b‖+‖diag⊙x‖)` ließ ISO Fall 2 nach 3 Iterationen 0,17 K danebenliegen und zwei Körper bei Δt = 1000 s 24 K; `‖r‖/‖b‖` ist in f32 bei Kupfer/Luft mit Quelle nicht unter ≈ 1 zu bringen (Darstellung von x) und zeigt langsame Moden nicht an (Beispielszene: 1e-5 → 1,8 % Feldfehler). Energienorm 1e-5 → 1,4·10⁻⁴, 1e-6 → 1,5·10⁻⁵ der Spanne (gegen f64). Der f64-Referenzlöser behält den Task_04-Rückwärtsfehler.
2. **Kein Full Multigrid:** MGPCG ab dem aktuellen Feld löst 1024² in ≈ 0,05 s; FMG passt nicht zu stückweise konstanten Aggregaten (Aufarbeitung 5).
3. **Nur Rückwärts-Euler**, kein BDF2 (Monotonie, Bilanz, Neustart nach Änderungen; Aufarbeitung 4.3).
4. **V(3,3) statt V(2,2):** V(2,2) verfehlte bei 1024² Kupfer/Luft das Kriterium „1 Dekade je ≤ 3 Iterationen“ knapp (3,6), V(3,3) erreicht 3,0.
5. **Vergröberung:** keine „harmonische Mittelung“ grober Koeffizienten, sondern Galerkin-Summen über 2×2-Aggregate mit Überkorrektur ½ (die feinen Leitwerte enthalten das harmonische Mittel schon); robust bis Kontrast 1,5·10⁴.
6. **BE-Schritte in der Bildschleife** mit festem Iterationsbudget (16, nach Konvergenz eingefroren) statt Readback je Schritt; Verfehlen wird als Ampel „unzuverlässig“ gemeldet, nicht still hingenommen.
7. **Browser-Testdateien laufen nacheinander** (`fileParallelism: false`): parallel verfälschte die neue GPU-Last die Zeitmessungen der Bench-Tests (bestehender `edit-latency.bench` 29–32 ms statt < 16 ms). Der bestehende Test wurde nicht verändert.

**Delegierte Festlegungen:** Modus „Genau“ = 4·Δt_pos (RKL2 s = 4), Toleranz 1e-6, strengere Ampel (Bilanz 1e-5/1e-3, τ/Δt_pos 10/100, kleinster Körper 20/5 Zellen); neue Ampelkriterien „Löser nicht konvergiert“ und „Änderung je implizitem Schritt“ (2 %/20 %, Genau 0,5 %/5 %); `IMPLICIT_FROM` = 10⁵·Δt_pos (gemessene Kostengleichheit BE ↔ RKL2 bei 1024² ≈ 1,1·10⁵); Modus als Browser-Einstellung `heat2d.mode`; Design-Ergänzung Block „Stationär lösen und Modi“ + Ansicht „Stationär lösen“ (Abbrechen-Knopf mit Prozent und 2-px-Balken `--accent`, Ergebnis-Toast `.toast--ok`/`--error`, Aktion „Zu „Genau“ wechseln“ in `.t-action`); ISO-Szenen mit normdefinierten Materialien (ρ, c_p von SimScale, stationär ohne Einfluss) und Thermometern an den Normpunkten; Gitter Fall 1 128 × 256 (Δ = 1/32 m), Fall 2 1000 × 95 (Δ = 0,5 mm, alle Maße auf Zellflächen); Punktauswertung k-gewichtet an Zellecken bzw. Oberflächentemperatur aus dem Randtripel (Aufarbeitung 6.3).

**Erreichte Werte (RTX 4080 Laptop, Dawn/D3D12):** ISO Fall 1 max. 0,048 K gegen die Norm (Rundung der Normwerte), 0,0002–0,0003 K gegen die analytische Reihe (GPU; f64 ebenso innerhalb der Testgrenze 0,02 K); Fall 2 (CPU und GPU gleich): A 7,062 · B 0,761 · C 7,895 · D 6,269 · E 0,828 · F 16,407 · G 16,333 · H 16,768 · I 18,334 °C, max. 0,039 K, Wärmestrom 9,489 W/m (QuickField 9,4968, SimScale 9,4882). MGPCG stationär GPU: 14/14/15 Iterationen bei 256²/512²/1024² (2,8–3,0 je Dekade), f64 ≤ 3 je Dekade bis 512². BE GPU ↔ f64 ≤ 1,8·10⁻⁷·ΔT_max, BE-Bilanzrest 1,2·10⁻⁷, zwei Körper Δt = 1…1000 s ≤ 5,9·10⁻³ K, stationär GPU ↔ f64 6,7·10⁻⁷·ΔT_max. Zeiten: stationär 1024² ≈ 0,05 s (Messung), in der App 0,29–0,33 s (E2E); Details Aufarbeitung Abschnitt 8. Prüfung: `npm test` (626 Tests), `npm run lint`, `npm run check`, `npm run build`, `npm run test:e2e` grün.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Aufarbeitung `docs/research/Task_11-mehrgitter-stationaer.md` (Mehrgitter, Abbruchmaß, BE vs. BDF2, FMG, ISO 10211 an Sekundärquellen geprüft, Modi). f64-Mehrgitter `src/sim/ref/multigrid.ts` (+ `multigrid`-Option in `implicit.ts`, `precondition`/`onIteration` in `pcg.ts`); GPU `GpuMultigrid` (`src/sim/gpu/multigrid.ts` + `.wgsl`) generisch für 5-Punkt-Operatoren mit Masken; Brücke `implicit.wgsl`; `GpuHeatSolver` mit Rückwärts-Euler (`setTimeStep(dt, "implicit")`, Budget `implicitIterations`), `solveSteady` (Fortschritt, Abbruch, `SingularProblemError`), `setLinearTolerance`, `latestSolverStats`; `RefHeatSolver` ebenso (f64-MGPCG). Modi `src/sim/modes.ts`, neue Ampelkriterien in `balance.ts`, `SimRuntime.setMode/solveSteady/cancelSteady`, UI: Modus-Segmented aktiv, `SteadyButton` (Abbrechen mit Fortschritt), Ergebnis-Toast, Aktion „Zu „Genau“ wechseln“, Strg+Enter; Design-Block „Stationär lösen und Modi“. ISO-10211-Szenen `src/core/scene/examples/iso10211-fall1.json`/`-fall2.json`. Abweichungen (Abbruchmaß Energienorm 1e-5/1e-6, kein FMG, nur BE, V(3,3), Galerkin statt harmonischer Vergröberung, BE mit Iterationsbudget, Browser-Testdateien nacheinander): Abschnitt „Notizen“.
- **Learnings & Stolpersteine:** (1) **In f32 sind Residuen kein Genauigkeitsmaß:** die Rundung von x selbst erzeugt in Metallen Residuen `w·ε·|x|`, die ‖b‖ erreichen können; der Task_04-Rückwärtsfehler wird durch `diag·x` in Metallen zu lax (ISO Fall 2 nach 3 Iterationen „konvergiert“, 0,17 K daneben). Energienorm √(rᵀz/r₀ᵀz₀) funktioniert und kostet nichts. (2) Kleines Residuum ≠ kleiner Fehler: langsame Moden in Dämmstoffen (Beispielszene: ‖r‖/‖b‖ = 1e-5 → 1,8 % Feldfehler). Immer gegen f64 im Max-Fehler prüfen, nicht nur Residuen. (3) Wahres Residuum in **Flussform** bilden (`s·x_p + Σ w (x_p − x_N)`), sonst Auslöschung. (4) Galerkin-Aggregation ohne Überkorrektur verliert mit der Tiefe (256²: 6 → 1,4 Iterationen je Dekade mit Faktor ½). (5) WGSL-Bezeichner wie `active`, `smooth`, `restrict`, `out`, `free` vorsorglich vermieden (GLSL-nahe Wörter sind in WGSL teils reserviert; nicht einzeln geprüft); jedes neue Modul hat einen `getCompilationInfo`-Test. (6) Testerwartungen mit `?.plan !== null` sind bei `undefined` wahr – `!!x?.plan` warten. (7) Hochgestellte Ziffern (`⁻⁵`) passen nicht auf `\d`. (8) Das Write-Werkzeug schreibt CRLF, Python-Ersetzungsskripte müssen Zeilenenden je Datei erkennen (gemischt LF/CRLF im Repo: `TopBar.svelte` ist LF). (9) Parallel laufende GPU-Testdateien verfälschen Zeitmessungen → `fileParallelism: false` im Browser-Projekt.
- **Wichtige Entscheidungen und ihre Gründe:** Aggregation 2×2 mit Galerkin-Summen, weil der grobe Operator dieselbe 5-Punkt-Form behält (ein Kernelsatz für alle Ebenen, Masken/Ränder/Δt automatisch richtig, Sprünge 10⁴ robust) und generisch für den Druck bleibt; `cap` und `s0` getrennt, damit Δt-Wechsel keinen Neuaufbau braucht. CG-Skalare auf der GPU mit Einfrieren, damit BE-Schritte ohne Readback in die Bildschleife passen. Stationär in Aufträgen à 4 Iterationen (Fortschritt/Abbruch). Nur BE (monoton, exakte Bilanz, keine Mehrschritt-Historie bei Live-Editing). `IMPLICIT_FROM` = 10⁵·Δt_pos aus der gemessenen Kostengleichheit; RKL2 ist bis dahin billiger und genauer.
- **Auswirkungen auf Folge-Tasks:** Task_12 (CPU-Modus: f64-MGPCG nutzen, neue Schnittstellenmethoden und `RuntimeStats`-Felder durchreichen), Task_13 (Druck über `GpuMultigrid`, Singularität behandeln, Speicherbedarf), Task_14 (implizite Diffusion im Splitting, Modus-CFL), Task_15 (Zeitraffer mit BE, adaptives Iterationsbudget), Task_19 (stationär lösen statt warten), Task_21 (ISO-Szenen, Auswertehilfen) – Hinweise in den Task-Dateien ergänzt.
- **Hinweise zu Tests und Befehlen:** Unit `npx vitest run tests/unit/sim/ref/multigrid.test.ts tests/unit/sim/ref-solver-implicit.test.ts tests/unit/sim/iso10211.test.ts tests/unit/sim/modes.test.ts tests/unit/ui/steady-mode.test.ts` (≈ 5 s); GPU `npx vitest run --project browser tests/browser/sim/gpu/multigrid.test.ts tests/browser/sim/gpu/heat-implicit.test.ts --silent=false` (Messwerte BE/stationär/ISO/Raten); Messung `npx vitest run --project browser tests/browser/sim/gpu/steady.bench.test.ts --silent=false`; App `tests/browser/ui/steady.test.ts`; E2E `npx playwright test tests/e2e/steady.spec.ts` (gibt die Lösezeit bei 1024² aus, Screenshot `app-stationaer.png` mit `HEAT2D_E2E_SHOTS`). ISO-Orakel und Punktauswertung: `tests/helpers/iso10211.ts` (ohne `src/`-Import). Testhaken: Testids `mode-interactive`, `mode-accurate`, `steady` (`data-running`), `steady-toast` (`data-level`), `switch-accurate`; `SimRuntime.mode`, `steadyRunning`.
