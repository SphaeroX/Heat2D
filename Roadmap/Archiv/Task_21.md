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

**Auswahl der Beispielszenen (per Delegation getroffen, zur Durchsicht durch den Nutzer):**

| Kategorie | Szene | Datei | neu |
|---|---|---|---|
| Wärmeleitung | Kupferstab in PVC | `kupferstab.json` | – |
| Wärmeleitung | Löffel im heißen Tee (Silber, Edelstahl, Eiche) | `loeffel-tee.json` | ja |
| Konvektion | Heizkörper unter dem Fenster (Fenster, Brüstung, Heizkörper 5 cm statt 3 cm) | `heizkoerper-fenster.json` | geändert |
| Konvektion | Heißer Zylinder in Luft (Auftriebsfahne) | `zylinder-auftrieb.json` | ja |
| Konvektion | Wasser im Topf (Rayleigh-Bénard-Zellen) | `topf-wasser.json` | ja |
| Konvektion | Kanal mit Hindernis (1024 × 256) | `kanal-hindernis.json` | feiner |
| Strahlung | Strahlungsschild aus Aluminium | `strahlungsschild.json` | ja |
| Strahlung | Infrarotheizung über dem Tisch | `infrarot-heizung.json` | ja |
| Sonne/Gebäude | Wärmebrücke Balkonplatte | `waermebruecke-balkon.json` | ja |
| Sonne/Gebäude | Sonne, Schatten und Boden | `sonne-mauer.json` | ja |
| Elektronik | Kühlkörper mit Ventilator (Rippen 4 mm, 512 × 208) | `kuehlkoerper-ventilator.json` | geändert |
| Elektronik | Leiterplatte mit Chip und Kühlkörper | `leiterplatte-chip.json` | ja |

- Erzeugt mit einem einmaligen Generator (Werte unverändert aus `materials.json`); jede Szene: Bibliotheksmaterialien, ≥ 10 Zellen je Körper, 100 Schritte ohne Ampelwarnung (CPU und GPU geprüft).
- Befund der vollen Suite: „Heizkörper unter dem Fenster“ bei 512² verletzte den Abnahmetest aus Task_14 (Abwärtsströmung am Messpunkt nach 20 s – andere Transiente bei feinerem Gitter). Statt den Test anzupassen: zurück auf 256², Fenster/Brüstung/Heizkörper 5 cm dick (10,7 Zellen); Abnahmetest grün.
- Der Zeitbenchmark `cost.bench.test.ts` (< 100 ms) verfehlt unter Volllast der vollen Suite gelegentlich knapp (100,8 ms; setzt sein Gitter selbst, unabhängig von dieser Änderung), einzeln stabil grün.
- „Haus in der Sonne“ bleibt Menü-Beispiel, nicht in der Galerie: das Glas (8 cm) hat 2 Zellen; ≥ 10 Zellen bräuchten 1250 Zellen Breite (mit Strömung zu langsam).
- **Validierungsfälle (12):** ISO 10211 Fall 1, Fall 2 (Temperaturen, Wärmestrom), Sichtfaktor paralleler Platten, de Vahl Davis 10⁴/10⁵/10⁶, Rayleigh-Bénard 1600/1800, Konjugation, Hohlraum Re 1000, DFG 2D-2. Erhaltungstests (Energiebilanz) zeigt die Ampel jeder Szene ohnehin; kein eigener Galeriefall.
- **Design:** Die Galerie-Ansicht wurde nicht vorab im Artefakt abgenommen (Delegation, wie seit Task_07); Beschreibung in `docs/design.md`, Screenshots [`task21-galerie.png`](../../docs/screens/task21-galerie.png), [`task21-validierung.png`](../../docs/screens/task21-validierung.png). Befund beim Abgleich: Toleranz der de-Vahl-Davis-Fälle muss vom Modus abhängen (Interaktiv 5 %) – behoben; Fälle mit Soll 0 als „≤ Toleranz“ angezeigt.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Beispielgalerie (12 Szenen, DE/EN), Validierungsgalerie (12 Fälle) mit gemeinsamer Quelle für Sollwerte, Szenen und Läufe (`src/validation/`), Dialog „Galerie und Validierung“. Abweichungen: Galerie-Ansicht ohne Abnahme im Artefakt (Delegation), Teilzellen-Mischung bei schrägen Grenzen nicht als eigener Fall (keine belastbare Referenz), Energieerhaltung nicht als eigener Galeriefall (Ampel jeder Szene).
- **Learnings & Stolpersteine:** (1) Die Ampel warnt bei Körpern unter 10 Zellen – viele „schöne“ Szenen sind zu grob; Galerie-Szenen mit dem Generator und dem Test „≥ 10 Zellen“ entwerfen. (2) Strahlung/Sonne begrenzen die simulierte Zeit je Bild – Smoke-Tests bis zu einer Schrittzahl laufen lassen, nicht eine feste Bildzahl. (3) Toleranzen der Testsuite hängen teils vom Modus ab (`tolFor`). (4) `tests/helpers` dürfen Sollwerte aus `src/validation/references.ts` weiterreichen (reine Daten), die unabhängige analytische Lösung bleibt im Helfer.
- **Wichtige Entscheidungen und ihre Gründe:** Sollwerte als TS-Konstanten (typisiert, mit Quelle) statt JSON; Läufe aus den Bench-Tests 1:1 nach `src/validation/` verschoben (Tests unverändert in Aussage und Toleranz). Gallery-Szenen nur aus Bibliotheksmaterialien (jede Zahl mit Quelle).
- **Auswirkungen auf Folge-Tasks:** Task_22: Galerie und Validierung im Desktop-Build prüfen (WebGPU in WebView2); die Validierungsgalerie eignet sich als Abnahmetest der Release-Builds. Neue Szenen/Benchmarks: in `GALLERY` bzw. `VALIDATION_CASES` eintragen, Tests prüfen sie automatisch.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/gallery`; Browser `npx vitest run --project browser tests/browser/ui/gallery.test.ts tests/browser/validation/cases.test.ts`; E2E `npx playwright test tests/e2e/gallery.spec.ts` (≈ 2,5 min). Neue Galerie-Szenen mit dem Generator-Muster (Materialien aus `materials.json`) bauen.
