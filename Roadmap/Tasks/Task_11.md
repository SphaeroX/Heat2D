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

<!-- RESEARCH-OFFEN: Nach Abschluss der Aufarbeitung Link eintragen und diese Zeile löschen. -->

- **Zu klärende Fragen:** Geometrisches Mehrgitter für stark heterogene Koeffizienten (Vergröberung, Glätter, Zyklustyp), MGPCG-Details und f32-Konvergenzgrenze, BE vs. BDF2, Full Multigrid für stationär, exakte Definition der ISO-10211-Fälle 1 und 2 (Geometrie, Materialien, Randbedingungen, Sollwerte).
- **Vorgegebene Quellen / Normen / Referenzwerte:** McAdams, Sifakis & Teran 2010 (MGPCG); Briggs „A Multigrid Tutorial“; ISO 10211:2017 Anhang C; Mecway- und QuickField-Verifikationen (im Bericht verlinkt)
- **Ausgangspunkt – vorhandene Recherche:** Zuerst den Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und die Notizen unter `research_notes/Energy2D Nachfolger Recherche und Plan/` (physik_stand_der_technik.md, numerik_und_solver.md, gpu_technik_und_architektur.md, energy2d_bestandsaufnahme.md, vergleichbare_tools_und_features.md) zu diesem Thema auswerten. Was dort belegt ist, wird übernommen und nur zitiert; neu recherchiert wird nur, was fehlt, dort als ungeprüft/Lehrbuchwissen/Schätzung markiert ist oder sich widerspricht. Die Aufarbeitung verweist auf die genutzten Stellen statt sie zu kopieren.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_11-<thema>.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/…`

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

- Offen bis Research: BDF2 in v1 oder nur BE.
- Ungeprüft im Bericht: ISO-10211-Geometrie und Materialdaten – im Research an der Norm bzw. verlässlicher Sekundärquelle prüfen; fehlt der Zugang zur Norm, den Nutzer fragen.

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
