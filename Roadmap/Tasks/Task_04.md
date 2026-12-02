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

<!-- RESEARCH-OFFEN: Nach Abschluss der Aufarbeitung Link eintragen und diese Zeile löschen. -->

- **Zu klärende Fragen:** Exaktes FV-Schema für heterogene Leitung (harmonisches Mittel, Randflüsse, Robin-Rand), Wahl des iterativen Lösers für den Referenzlöser, analytische Lösungen und MMS-Felder als Testorakel, Umgang mit Körpern fester Temperatur, Energiebilanz-Definition.
- **Vorgegebene Quellen / Normen / Referenzwerte:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und `research_notes/` (physik_stand_der_technik.md, numerik_und_solver.md); Patankar „Numerical Heat Transfer and Fluid Flow“ als Standardreferenz
- **Ausgangspunkt – vorhandene Recherche:** Zuerst den Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und die Notizen unter `research_notes/Energy2D Nachfolger Recherche und Plan/` (physik_stand_der_technik.md, numerik_und_solver.md, gpu_technik_und_architektur.md, energy2d_bestandsaufnahme.md, vergleichbare_tools_und_features.md) zu diesem Thema auswerten. Was dort belegt ist, wird übernommen und nur zitiert; neu recherchiert wird nur, was fehlt, dort als ungeprüft/Lehrbuchwissen/Schätzung markiert ist oder sich widerspricht. Die Aufarbeitung verweist auf die genutzten Stellen statt sie zu kopieren.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_04-<thema>.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** `docs/research/…`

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

- Offen bis zum Research: ob Körper fester Temperatur als Dirichlet-Zellen oder als sehr große Quelle mit Relaxation abgebildet werden (Empfehlung: Dirichlet-Zellen).
- Annahme: Referenzlöser in TypeScript mit Float64Array; eine andere Sprache nur nach Rücksprache.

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
