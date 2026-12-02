# Task_04: f64-Referenzlöser Wärmeleitung (Research)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_04.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein CPU-Löser in doppelter Genauigkeit für die instationäre und stationäre Wärmeleitung auf demselben diskreten Schema, das später die GPU verwendet, existiert und ist gegen analytische Lösungen verifiziert. Er ist das Testorakel für alle GPU-Löser und die Grundlage des CPU-Fallbacks (Task_12).

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_03 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: Abschnitte „Leitung ist normiert prüfbar“, „Finite Volumen mit Teilzellen-Abdeckung“, „Wärme: implizit mit Mehrgitter“, Benchmark-Tabelle. Energy2Ds Fehler (5 Gauss-Seidel-Sweeps ohne Konvergenz, arithmetisches Mittel, float32) sind ausdrücklich zu vermeiden.

## Umfang

**Gehört dazu:**

- Modul ohne DOM- und GPU-Abhängigkeit (läuft in Node/Worker und in Tests).
- Zellzentrierte Finite-Volumen-Diskretisierung auf gleichmäßigem Gitter mit ortsabhängigen k, ρ·c_p und volumetrischer Quelle q.
- Flächenleitfähigkeit als harmonisches Mittel (Reihenschaltung der Halbzellwiderstände).
- Randbedingungen: Dirichlet, Neumann (Fluss), Robin (Übergangskoeffizient h mit Umgebungstemperatur), adiabat; zusätzlich zellweise feste Temperatur (Körper mit fester Temperatur).
- Zeitintegration explizit (mit Stabilitätsprüfung) und implizit (Rückwärts-Euler) mit einem auf Toleranz konvergierenden Löser (z. B. CG mit Jacobi-Vorkonditionierer); stationärer Löser.
- Energiebilanz: gespeicherte Energie, Randflüsse, Quellen – exakt bilanziert.

**Gehört nicht dazu:**

- GPU-Implementierung (Task_05), Mehrgitter (Task_11), Strömung/Strahlung.
- Teilzellen-Anteile aus Formen (Task_06) – hier genügen zellweise Stoffwerte.

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.

**Aufarbeitung:** [`docs/research/Task_04-referenzloeser-waermeleitung.md`](../../docs/research/Task_04-referenzloeser-waermeleitung.md) (Stand 2026-12-02; verbindliches Schema in Abschnitt 3, Testorakel in Abschnitt 7).

- **Zu klärende Fragen:** Exaktes FV-Schema für heterogene Leitung (harmonisches Mittel, Randflüsse, Robin-Rand), Wahl des iterativen Lösers für den Referenzlöser, analytische Lösungen und MMS-Felder als Testorakel, Umgang mit Körpern fester Temperatur, Energiebilanz-Definition.
- **Vorgegebene Quellen / Normen / Referenzwerte:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und `research_notes/` (physik_stand_der_technik.md, numerik_und_solver.md); Patankar „Numerical Heat Transfer and Fluid Flow“ als Standardreferenz
- **Ausgangspunkt – vorhandene Recherche:** Zuerst den Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und die Notizen unter `research_notes/Energy2D Nachfolger Recherche und Plan/` (physik_stand_der_technik.md, numerik_und_solver.md, gpu_technik_und_architektur.md, energy2d_bestandsaufnahme.md, vergleichbare_tools_und_features.md) zu diesem Thema auswerten. Was dort belegt ist, wird übernommen und nur zitiert; neu recherchiert wird nur, was fehlt, dort als ungeprüft/Lehrbuchwissen/Schätzung markiert ist oder sich widerspricht. Die Aufarbeitung verweist auf die genutzten Stellen statt sie zu kopieren.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_04-<thema>.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/Task_04-referenzloeser-waermeleitung.md`

**Abweichungen vom Plan aus dem Research (per Delegation entschieden, Nutzer wird im Abschlussbericht informiert):**

- Umsetzungsschritt 4: Die Stabilitätsgrenze `Δt ≤ min(ρc_p Δx²/(4k))` gilt nur im Inneren homogener Bereiche. An Dirichlet-Rändern (bis `/(6k)` in Ecken) und an Materialgrenzen ist sie zu groß. Umgesetzt wird die zellweise Positivitätsbedingung `Δt ≤ min_p Cap_p/D_p` (Aufarbeitung, Abschnitt 4.1), die für den homogenen Innenbereich genau die Task-Formel ergibt.
- Körper fester Temperatur: Dirichlet-Zellen (Empfehlung bestätigt), Temperatur gilt im Zellmittelpunkt.

## Umsetzungsschritte

1. Das Research abarbeiten und das diskrete Schema verbindlich in `docs/research/` festschreiben (Indizes, Flächenkoeffizienten, Randbehandlung), damit Task_05 exakt dasselbe Schema umsetzt.
2. Datenstrukturen für Gitter, Stoffwertfelder und Randbedingungen definieren (auch für die GPU wiederverwendbar).
3. Flussberechnung mit harmonischem Mittel und alle Randbedingungen implementieren.
4. Expliziten Schritt mit Stabilitätsgrenze Δt ≤ min(ρc_p Δx²/(4k)) implementieren.
5. Impliziten Schritt und stationären Löser mit konvergierendem Iterationsverfahren und Residuums-Abbruch implementieren.
6. Energiebilanz-Funktion implementieren.
7. Testfälle aus den Testorakeln umsetzen.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- 1D-Zweischichtwand stationär: Fluss = ΔT / ΣR exakt (relativ < 1e-10).
- Halbunendlicher Körper mit Temperatursprung gegen erfc-Lösung; Konvergenzordnung 2 im Raum bei Gitterverfeinerung.
- Abklingrate einer Fourier-Mode gegen analytischen Wert.
- Erhaltung: adiabate Box, Gesamtenergie relativ konstant < 1e-12; Box mit Quelle: Zuwachs = eingespeiste Leistung.
- Regressionstest gegen Energy2D-Fehler: zwei sich berührende Körper erreichen dieselbe Endtemperatur unabhängig vom Zeitschritt (0,01 s bis 1000 s implizit).
- Hergestellte Lösung (MMS) mit variablem k: Konvergenzordnung 2.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle oben genannten Tests laufen grün in der normalen Testsuite ohne GPU.
- Das diskrete Schema ist in `docs/research/Task_04-*.md` so beschrieben, dass eine zweite Implementierung bitgenau dasselbe Gleichungssystem aufstellt.
- Stationärer Löser bricht nur bei erreichter Toleranz ab und meldet sonst einen Fehler (nie stilles Abbrechen nach fester Iterationszahl).

## Offene Fragen / Annahmen

- ~~Offen bis zum Research: ob Körper fester Temperatur als Dirichlet-Zellen oder als sehr große Quelle mit Relaxation abgebildet werden (Empfehlung: Dirichlet-Zellen).~~ **Entschieden:** Dirichlet-Zellen, Temperatur im Zellmittelpunkt, Halbzelle des Körpers als Widerstand (Aufarbeitung 2.5).
- Annahme bestätigt: Referenzlöser in TypeScript mit Float64Array.
- Offen für die Durchsicht durch den Nutzer: das Energy2D-Szenario „zwei Körper“ ist ein eigenes (der IFI-Artikel nennt keine Materialien/Maße); die Aussage „Energy2D liegt 4 K daneben“ wird nicht nachgerechnet, nur die Δt-Unabhängigkeit unseres Lösers belegt.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-02: Research ausgewertet. Vorhandene Recherche deckte Gleichung, harmonisches Mittel und Testmatrix ab, alles als „Lehrbuch, ungeprüft“. Ergänzt: Belege für das harmonische Mittel (Patankar-Herleitung, BYU-Vorlesung), eigene Herleitungen für Randtripel, Positivitätsgrenze, diskrete Fourier-Eigenwerte, Bilanz. Websuche zur Robin-Halbzellen-Form ergab keine FV-Primärquelle → eigene Herleitung, durch Tests (Zweischichtwand Robin exakt, MMS-2 Ordnung 2) belegt.
- Alle Entscheidungen per Delegation („Du darfst die Entscheidungen etc. selber treffen.“). Abweichungen vom Plan siehe „Research vorab“ (Stabilitätsgrenze) und Erkenntnisse (Zuwachsform, Rückwärtsfehler, Deflation).
- Umsetzung testgetrieben: 33 Tests in `tests/unit/sim/ref/` zuerst geschrieben (rot: Modul fehlt), dann Implementierung. Beim Grünwerden gefunden: ein echter Fehler (Matrixdiagonale ohne `D_p` im impliziten System) und drei Testaufbau-Fehler (Array-Aliasing beim Ping-Pong in zwei Tests, falsch abgeschätzte Eindringtiefe im erf-Test, `r = 1/6` beim FTCS-Ordnungstest). Keine Toleranz wurde gelockert; die Toleranzen standen vor der Implementierung fest.
- Erreichte Werte: Tabelle in der Aufarbeitung, Abschnitt 7.7.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** f64-Referenzlöser `src/sim/ref/` (Problem/Validierung, Koeffizienten, Operator, explizit mit Stabilitätsprüfung, Rückwärts-Euler, stationär, Jacobi-PCG, Energiebilanz) nach dem in `docs/research/Task_04-referenzloeser-waermeleitung.md` festgeschriebenen Schema; 33 Orakel-Tests in `tests/unit/sim/ref/` (alle Tests aus dem Task-Plan plus Fourier-Einschritt-Tests, Robin/Neumann/feste Zellen in der Wand, Bilanz mit allen Randarten, Lösergrenzen). Abweichungen: (1) Stabilitätsgrenze zellweise `Cap_p/D_p` statt `min ρc_pΔx²/(4k)` (die Task-Formel ist an Dirichlet-Rändern und Materialgrenzen zu groß); (2) Abbruchmaß ist der normweise Rückwärtsfehler statt `‖r‖/‖b‖`; (3) implizit/stationär in Zuwachsform mit Deflation entlang des Konstantvektors (exakte Bilanz). Randwerte je Seite als Zahl oder flächenweises Array (für MMS und später ISO 10211). Keine Löserschnittstelle/Klasse – die definiert Task_05.
- **Learnings & Stolpersteine:** (1) `‖r‖/‖b‖` stagniert bei großem Δt in adiabaten Gebieten (b klein gegen D·T) bei 1e-9…1e-11 – Rückwärtsfehler `‖r‖/(‖b‖+‖diag(M)⊙x‖)` nutzen. (2) In absoluter Form driftete die Energie im Zwei-Körper-Test um ~5e-9 K je Schritt, selbst bei 0 Iterationen (Auslöschung `D_p T_p − ΣG T_N`); Zuwachsform `Mδ = R(Tⁿ)` beseitigt das. (3) Deflation mit w = 1 macht `Σr = 0` → implizite Bilanz exakt (gemessen 9e-16). (4) Sinus-/Kosinus-Moden sind wegen der Halbzellen-Randform exakte diskrete Eigenvektoren – das gibt Ein-Schritt-Tests auf 1e-12. (5) Testfallen: Ping-Pong-Puffer nie mit dem Ausgangsfeld teilen; FTCS mit `r = 1/6` täuscht Ordnung 4 vor.
- **Wichtige Entscheidungen und ihre Gründe:** Dirichlet-Zellen für Körper fester Temperatur (kein Steifheits-/Bilanzartefakt einer Strafquelle). Einheitliches Randtripel `Q_b = A(Tb − T_P) + B` für alle Randarten (ein Code-Pfad, 1:1 auf die GPU übertragbar). Jacobi-PCG (SPD-System, parameterfrei, fängt k-Kontraste per Diagonalskalierung) statt SOR/Mehrgitter (Mehrgitter ist Task_11). Fehler statt stiller Rückgabe: `StabilityError`, `ConvergenceError`, `SingularProblemError`. Pro Meter Tiefe: Leistung W/m, Energie J/m, Zellvolumen `dx·dy`.
- **Auswirkungen auf Folge-Tasks:** Task_05 lädt `buildCoefficients()`-Arrays als Buffer hoch, nutzt `maxStableDt` für die RKL2-Stufenzahl und vergleicht gegen `stepExplicit`/`energyBalance`; Task_06 entscheidet die Teilzellen-Mischung (Einhängepunkt `gx`/`gy`); Task_11 übernimmt Zuwachsform, Rückwärtsfehler und Grobkorrektur; Task_12 kapselt `src/sim/ref/` im Worker. Hinweise in Task_05, 06, 11, 12 ergänzt; `docs/architecture.md` und `docs/testing.md` aktualisiert.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/sim/ref` (≈ 3 s). Orakel-Hilfen ohne `src/`-Import in `tests/unit/sim/ref/helpers/oracles.ts` (`erf`/`erfc` gegen Tabellenwerte geprüft, `order`, `rng`). Erreichte Genauigkeiten: Aufarbeitung Abschnitt 7.7. Messwerte ausgeben: temporär `console.log` + `--silent=false`.
