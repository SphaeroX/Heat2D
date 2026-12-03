# Task_21: Beispiel- und Validierungsgalerie

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_21.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Eine Galerie mit eigenen Beispielszenen (keine Energy2D-Dateien) zeigt, was Heat2D kann; eine Validierungsgalerie führt alle Benchmarks in der App aus und zeigt Soll- und Ist-Werte bei aktueller Auflösung und Modus. Das macht die Belastbarkeit öffentlich sichtbar – das zentrale Unterscheidungsmerkmal gegenüber Energy2D.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_20 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: Benchmark-Tabelle mit Sollwerten und Belegstatus; Positionierung „Tiefe statt Breite“. Benchmark-Szenen existieren bereits als Tests aus Task_11, 13, 14, 16. Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.

- **Aus dem Szenenmodell (Task_06):** Galerie-Szenen als JSON-Dateien im Format v1 ablegen (Muster `src/core/scene/examples/kupferstab.json`); ein Test sollte jede Galerie-Datei mit `parseScene` laden. Kandidat für die Validierungsgalerie: Vergleich der Teilzellen-Mischung bei schrägen Materialgrenzen (Aufarbeitung Task_06, Abschnitt 3.3 – bisher nur für ebene, achsparallele Schichten exakt belegt).
- **Aus Task_08:** Galerie-Szenen nur mit Bibliotheksmaterialien (Schlüssel = Bibliotheks-ID, Werte unverändert; `matchLibrary` erkennt sie), damit jede Zahl eine Quelle hat. Der Test „Beispielszene nutzt ausschließlich Bibliotheksmaterialien“ in `tests/unit/core/materials/library.test.ts` lässt sich auf die Galerie übertragen.
- **Aus Task_09 (Ampel):** Der Smoke-Test „ohne Warnung der Genauigkeitsampel“ kann `accuracyVerdict` mit `summarizeBalance(readEnergy())`, `plan.dt/plan.dtPos` und `minCellsAcrossBodies(doc)` direkt prüfen (Beispiel: `tests/browser/sim/gpu/balance.test.ts`). Achtung: Körper unter 10 Zellen lösen „prüfen“ aus – Galerie-Szenen entsprechend auflösen.

- **Aus Task_11:** ISO 10211 Fall 1 und 2 liegen als Szenen vor (`src/core/scene/examples/iso10211-fall1.json`, `iso10211-fall2.json`, mit Thermometern an den Normpunkten; ISO-Materialien sind normdefiniert, keine Bibliotheksmaterialien – Ausnahme von der Task_08-Regel bewusst). Auswertung (Punkte auf Zellecken/Oberflächen, Wärmestrom) und Sollwerte: `tests/helpers/iso10211.ts`, Definition: Aufarbeitung Task_11, Abschnitt 6. „Stationär lösen“ liefert die Galerieergebnisse in < 0,1 s.

- **Aus Task_13 (Strömung):** Hohlraum Re = 1000 und DFG 2D-2 laufen bisher nur als Tests (`tests/browser/sim/gpu/flow-benchmarks.bench.test.ts`, Szenen dort im Code, DFG-Fluid mit ρ = 1, ν = 10⁻³ – kein Bibliotheksmaterial, bewusste Ausnahme wie ISO 10211). Auswertung: Stromfunktion `streamFunction`/`streamExtremum`, Kräfte über das Kontrollvolumen `boxMomentum` + `boxSurfaceForce`, St aus `upCrossings` (`src/sim/ref/flow-analysis.ts`). Laufzeiten ≈ 2 bzw. 3 min auf der Entwicklungs-GPU (instationär bis zum eingeschwungenen Zustand) – in der Galerie als „läuft …“ mit Fortschritt zeigen. Erreicht: Hohlraum −0,57 %, DFG St +0,62 %, C_D,max −2,08 %, C_L,max −7,5 % (offizielles Intervall verfehlt; ehrlich ausweisen). Strömung gibt es im CPU-Modus nicht.
- **Aus Task_12 (CPU-Modus):** Galerieszenen werden im CPU-Modus auf 128 Zellen je Seite heruntergerechnet (ISO 10211 Fall 2 hat 1000²) – Validierungseinträge, die eine Auflösung brauchen, das in der Galerie kennzeichnen bzw. im CPU-Modus als „nicht im CPU-Modus prüfbar“ markieren.
- **Aus Task_14 (Konvektion):** Benchmarks als Galeriefälle übernehmen: `tests/browser/sim/gpu/convection-benchmarks.bench.test.ts` (de Vahl Davis Ra 10⁴/10⁵/10⁶ gegen Hortmann, Rayleigh-Bénard 1600/1800, Konjugation) – Messwerte in `docs/architecture.md`, „Messwerte Konvektion“. Beispielszenen vorhanden: `src/core/scene/examples/heizkoerper-fenster.json` (Heizkörper 55 °C unter kaltem Fenster, 256²) und `kuehlkoerper-ventilator.json` (Ventilator 1,5 m/s, Alu-Kühlkörper mit Chip 40 W/m) – noch nicht im Datei-Menü.
- **Aus Task_15:** Strömungsbeispiele wirken mit eingeschalteten Tracern/Stromlinien (`ViewSettings.tracers/streamlines`) und dem Feld Wirbelstärke; das Anemometer (Poiseuille-Test < 1 %) eignet sich für Validierungsfälle mit Geschwindigkeitsprofil. Leitungsdominierte Szenen mit Strömung (Heizkörper, Wand) lassen sich im Leitungs-Zeitraffer vorspulen.
- **Aus Task_16:** Validierungsfälle Strahlung liegen als Tests vor (`tests/unit/sim/radiation/`): senkrechte Streifen/parallele Platten gegen Crossed-String, graue Platten mit rückstrahlenden Seiten (Incropera 13.30), Abkühlen einer Platte durch Strahlung (konzentrierte Lösung). Als Galerieszenen eignen sich: Thermoskanne/Strahlungsschild (zwei Platten mit Luftspalt), Fenster mit kalter Umgebung. Hinweis: mit Strahlung ist „stationär lösen“ gesperrt – Galerieergebnisse über Zeitraffer bis zum eingeschwungenen Zustand.

## Umfang

**Gehört dazu:**

- 10–20 Beispielszenen in Kategorien (Leitung, Konvektion, Strahlung, Sonne/Gebäude, Elektronik-Kühlung), jeweils mit kurzer Erklärung in DE/EN.
- Validierungsgalerie: ISO 10211 Fall 1/2, de Vahl Davis, Rayleigh-Bénard-Einsetzen, deckelgetriebener Hohlraum, DFG-Zylinder, Hottel-Sichtfaktoren, Erhaltungstests; je Fall Sollwert, Quelle, erreichter Wert, Abweichung, Ampel.
- Startseite/Galerie-Ansicht (Design vorher im Artefakt ergänzen und abnehmen lassen).
- Wiederverwendung der Test-Szenen (eine Quelle für Tests und Galerie).

**Gehört nicht dazu:**

- Geführte Lektionen/Aufgaben für Schulen (nach v1.0).

## Umsetzungsschritte

1. Galerie-Ansicht im Design-Artefakt ergänzen und vom Nutzer abnehmen lassen.
2. Beispielszenen bauen und Texte (DE/EN) schreiben.
3. Validierungsfälle als Szenen + Auswertefunktionen aus den Tests extrahieren und gemeinsam nutzen.
4. Galerie- und Validierungs-UI implementieren.
5. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Jede Beispielszene lädt, läuft 100 Schritte ohne Warnung der Genauigkeitsampel (Smoke-Test).
- Validierungsgalerie und Testsuite nutzen dieselben Szenen- und Sollwertdateien (Test prüft Identität).
- Validierungsfälle im Modus „Genau“ liefern grüne Ampeln (langsame Testgruppe).

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Galerie und Validierungsgalerie sind in der App erreichbar und auf DE/EN beschriftet.
- Der Nutzer hat die Auswahl der Beispielszenen gesehen (Liste in den Notizen).
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

- Offen: Auswahl der Beispielszenen – Vorschlag erstellen und vom Nutzer bestätigen lassen.
- Hinweis Task_20: Galerie-Einträge können als Link (`shareUrl` aus `src/core/scene/share.ts`) bzw. eingebettet (`?embed=1`) geöffnet werden; Vorschaubilder lassen sich mit `fieldPngWithLegend`/`fieldPng` (`src/ui/field-image.ts`) erzeugen.
- Hinweis Task_17: „Haus in der Sonne mit geregelter Heizung“ (`src/core/scene/examples/haus-sonne.json`) ist schon im Datei-Menü (`file-example-sun`) und gehört in die Galerie.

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
