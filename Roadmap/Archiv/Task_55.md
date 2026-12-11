# Task_55: Parameterstudie und Optimierer (Research)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_55.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der Nutzer wählt **Stellgrößen** (z. B. Lage, Größe, Drehung eines Körpers, Leistung, Wanddicke, Material aus einer Liste) mit Grenzen und eine **Zielgröße** (z. B. Sensorwert, T_max eines Körpers, Wärmestrom) – Heat2D rechnet daraus automatisch Varianten durch: als **Parameterstudie** (Raster) oder mit einem **Optimierer**, der das Beste sucht. Die besten Kandidaten werden Varianten des Projekts und erscheinen in Vergleich und Bericht. Auftrag des Nutzers (2026-12-11): „… um das Beste herauszufinden … und gegebenenfalls auch ein Optimierer.“

## Kontext & Abhängigkeiten

- **Task_50–54:** Varianten, Diff, `CaseResult`/Vergleichstabelle, „Alle Varianten rechnen“ mit Lauf-Einstellungen, Vergleichsbericht (`src/report/compare/`, `report.compare`). Erkenntnisse lesen.
- **Stand aus Task_52 (Schnittstellen):** Zielgröße = Zeilenschlüssel von `compareTable` (`src/core/project/compare.ts`, z. B. `sensor.Q1`, `body.<id>.max`, `field.max`) mit `Direction` `min`/`max`; Lauf-Einstellungen `project.run` (`RunSettings`, `runSettingsOf`). Rechnen eines Kandidaten: `runCases(ctx, ids, { force })` in `src/api/case-results.ts` (Variante wählen → Reset → `ApiHost.settle` → stationär/Dauer → `collectCaseResult` → `ProjectSession.setResult`; Fortschritt `onCaseRun`, Abbruch `cancelCaseRun`; ein Lauf je Host, zweiter → `rejected`). Ein stationärer Lauf ist erst nach der laufenden Variante abbrechbar. Kandidaten anlegen mit `ProjectSession.addCase` (Kopie übernimmt kein `result`).
  - Diff (Stand Task_51): `diffScenes` in `src/core/project/diff.ts` (toleranzfrei, Einträge `moved`/`rotated`/`geometry`/`material`/`role`/`order`/`property`, Szenenwerte als `{ field, from, to }`) – geeignet für den Test „Bindung ändert genau das Zielfeld“.
  - Stand Task_53: Ein ganzes Projekt mit neuen Varianten ersetzt `ProjectSession.replaceProject(next)` (Historien unveränderter Varianten bleiben, Wechsel nur bei neuer aktiver Szene) – geeignet, um viele Kandidaten auf einmal einzuhängen und mit einer Rücknahme (Muster `revertSliceCases` in `src/core/project/mesh-slices.ts`) wieder zu entfernen. Varianten aus 3D-Schnitten haben `origin.kind = "mesh-slice"`; als Stellgröße „Lage der Schnittebene“ wäre `resliceCommand` + `ProjectSession.executeWithOrigin` nutzbar (braucht das Netz in der Sitzung oder eingebettet in `project.models`) – nur falls der Research das sinnvoll findet, sonst Nicht-Umfang.
  - Stand Task_50: Übernahme als Variante über `ProjectSession.addCase({ from, scene, name, note })` bzw. API `case.add` (Standard: wählt die neue Variante aus, `select: false` lässt die aktive); Namen sind frei (Standard nächster freier Buchstabe).
- **Laufzeit:** `sim.solveSteady`, `sim.runFor`; Kosten einer Auswertung = ein vollständiger Lauf (Sekunden) → Verfahren mit wenigen Auswertungen, abbrechbar, mit Budget.
- **Kommandos:** Stellgrößen wirken über die vorhandenen Dokument-Kommandos (`src/core/scene/commands.ts`), Sperren (Task_27) und Gültigkeitsprüfung (`validate.ts`) werden respektiert; ungültige Kandidaten (Körper außerhalb, Selbstüberschneidung, Behälter-Wanddicke zu groß) zählen als unzulässig, nicht als Absturz.
- **Design:** per Delegation; Dialog „Optimieren“ in `docs/design.md` + Muster, nur Tokens.

## Umfang

**Gehört dazu:**

- **Kern `src/core/optimize/` (ohne DOM, ohne Laufzeit – die Zielfunktion wird als asynchrone Funktion übergeben):**
  - **Stellgrößen:** stetig (Zahl mit Unter-/Obergrenze, optional Schrittweite) und diskret (Auswahlliste, z. B. Materialien). Bindung an die Szene über beschriebene Ziele: Form-Lage x/y, Breite/Höhe, Drehung, gleichmäßige Skalierung, Leistung/feste Temperatur einer Rolle, Behälter-Wanddicke/Füllstand, Material einer Form, Randwerte (h, T), Materialwert eines eigenen Materials. Mehrere Körper gemeinsam verschiebbar (gleicher Versatz).
  - **Zielgröße:** eine Zeile der Vergleichstabelle (Task_52) mit Richtung min/max oder „Sollwert treffen“ (|Wert − Soll|); optionale **Nebenbedingungen** (Kennwert ≤/≥ Grenze) über Strafterm oder Zulässigkeitsregel (Research).
  - **Parameterstudie:** volles Raster über 1–3 Stellgrößen (Stufen je Größe) mit Obergrenze der Auswertungen.
  - **Optimierer:** ableitungsfreies Verfahren nach Research (siehe unten), mit Grenzen, Abbruchkriterien (Budget, Toleranz in Stellgröße und Ziel), Zwischenspeicher bereits gerechneter Punkte, deterministisch bei gleichem Startwert/Seed.
  - **Protokoll:** jede Auswertung (Stellgrößen, Zielwert, zulässig, Ampel) – Grundlage für Verlaufsgraph und Bericht.
- **Laufzeit-Anbindung:** Kandidat = Kopie der Ausgangsvariante + Stellgrößen → rechnen mit den Lauf-Einstellungen des Projekts (Task_52) → `CaseResult`. Fortschritt, Abbruch jederzeit (bester bisheriger Stand bleibt), danach ist die Ausgangsvariante wieder aktiv. Ergebnisse mit roter Genauigkeitsampel werden gekennzeichnet und standardmäßig nicht als „bestes“ gewertet.
- **Übernahme:** bestes Ergebnis (und wahlweise die besten N bzw. alle Rasterpunkte) als neue Varianten mit `basedOn` = Ausgangsvariante, Name aus den Stellgrößen, Notiz mit Zielwert; Überlagerung/Änderungsliste (Task_51) zeigen dann, was der Optimierer verändert hat.
- **Dialog „Optimieren“:** Stellgrößen wählen (aus der Auswahl im Feld bzw. Liste, Grenzen in Anzeigeeinheiten, Vorschlag ± aus der aktuellen Größe), Zielgröße und Richtung, Verfahren (Studie/Optimierer), Budget; während des Laufs Verlaufsgraph (Zielwert je Auswertung, bester bisher), Tabelle der Auswertungen, bei 1–2 Stellgrößen Antwortkurve bzw. -karte; „Übernehmen“. i18n de/en, Tastatur/Touch.
- **Bericht:** Abschnitt „Optimierung“ im Vergleichsbericht (Task_54): Aufgabe, Verfahren, Budget, Verlauf, Ergebnis, Hinweise zur Belastbarkeit (lokales Optimum möglich, Gitterauflösung begrenzt die erreichbare Feinheit).
  - Andockstelle (Stand Task_54): neue ID (z. B. `optimization`) in `COMPARE_SECTION_IDS` von `src/report/compare/model.ts` vor `assumptions` (und in `COMPARE_TEMPLATES.full`), Feld z. B. `optimization` in `CompareReportInput` (gefüllt in `compareReportInputFromHost`, `src/api/report-compare.ts`), Erzeuger im `make`-Verzeichnis von `buildCompareReport` (`src/report/compare/build.ts`), Texte `cmp.*` in `src/report/texts/de.ts`/`en.ts`, Dialog-Beschriftung `report.cmpSection.<id>` in `src/ui/i18n`. Verlaufsgraph als SVG wie `src/report/compare/graph.ts`; Tabellen mit `Cell.mark: "best"` für den besten Kandidaten. Der Einzelbericht muss bytegleich bleiben (`tests/unit/report/single-bytes.test.ts`). Zielgröße und Richtung entsprechen `CompareTarget` (`{ key, direction: "min" | "max" }`) des Vergleichsberichts; Kommando `report.compare` nimmt `target`/`direction` schon an.
- **API/MCP:** `optimize.run` (Stellgrößen, Ziel, Verfahren, Budget → Protokoll und beste Variante), `optimize.status`, `optimize.cancel`.
- **Doku:** Aufarbeitung `docs/research/Task_55-optimierer.md`, `docs/architecture.md`, `docs/user-guide.md` (+ `.en`, mit Grenzen), `docs/design.md`, `docs/testing.md`, `docs/api.md`, Changelog.

**Gehört nicht dazu:**

- Topologieoptimierung, Formoptimierung auf Knotenebene, Adjungierten-/Gradientenverfahren im Löser, Mehrzieloptimierung (Pareto-Front), neuronale Ersatzmodelle, paralleles Rechnen von Kandidaten.

## Research vorab

Vor dem Code vollständig abarbeiten und in `docs/research/Task_55-optimierer.md` aufarbeiten (Link hier eintragen):

- **Verfahren:** Welches ableitungsfreie Verfahren passt zu teuren (Sekunden je Auswertung), leicht verrauschten (Gitterrasterung macht die Zielfunktion stückweise glatt/stufig), box-beschränkten Problemen mit 1–6 Stellgrößen? Kandidaten vergleichen: Goldener Schnitt/Brent (1D), Nelder-Mead mit Grenzen, Mustersuche (Hooke-Jeeves, MADS), Powell/BOBYQA-artige Modelle, CMA-ES, Bayes’sche Optimierung. Kriterien: Auswertungen bis zur Lösung, Robustheit gegen Stufen aus der Rasterung, Umgang mit Grenzen und unzulässigen Punkten, Determinismus, Umfang einer eigenen Implementierung (keine schwere Abhängigkeit; Lizenz prüfen, falls doch eine Bibliothek).
- **Diskrete Stellgrößen** (Materialliste): Aufzählen × stetige Suche oder gemischte Strategie.
- **Nebenbedingungen:** Strafterm vs. Zulässigkeitsregeln.
- **Rasterungsrauschen:** Mindestschrittweite relativ zur Zellweite (Teilzellen-Anteile machen Lageänderungen unterhalb einer Zelle sichtbar, aber nicht beliebig fein) – Empfehlung für Toleranzen.
- **Testorakel:** analytisch bekannte Optima festlegen, z. B. Testfunktionen (Quadrik, Rosenbrock mit Grenzen) für den Kern; physikalisch: kritischer Dämmradius eines Rohrs r_kr = k/h (Wärmestrom maximal; in 2D-Schnitt als Kreisring mit Robin-Rand, soweit im Modell darstellbar), Rippe/ebene Wand mit analytischer Zielgröße (Dämmdicke für Soll-Wärmestrom: d = k·ΔT/q), Lage einer Quelle zwischen zwei festen Rändern mit bekanntem Extremum. Mindestens zwei physikalische Orakel mit geschlossener Lösung auswählen und herleiten.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – Empfehlung der Research wird übernommen (Entscheidung per Delegation, im Task notieren).

Aufarbeitung: [docs/research/Task_55-optimierer.md](../../docs/research/Task_55-optimierer.md) (Stand 2026-12-11).

Ergebnis: Eigenimplementierung ohne neue Abhängigkeit, alles auf einem ganzzahligen Auflösungsraster je Stellgröße (Lage/Größe ¼ Zellweite, sonst 1/256 des Bereichs) mit Zwischenspeicher. **1 Stellgröße:** Vorabtastung mit 5 Punkten + Brent (9–14 Auswertungen). **2–6 Stellgrößen:** Mustersuche (Koordinatenabfrage, Startschritt ¼ Bereich, Halbieren) mit quadratischem Ersatzmodell im Suchschritt (≈ 20·n Auswertungen bei glatten Zielen), optional Neustart am entferntesten Halton-Punkt. **Nebenbedingungen:** Zulässigkeitsregeln nach Deb, ungültige Kandidaten als extreme Barriere, in nD Ersatzmodell je Nebenbedingung. **Diskrete Größen:** Aufzählen × stetige Suche mit gestaffeltem Budget. **Parameterstudie:** volles Faktorraster (Standard 5 Stufen, höchstens 200, hart 1000 Auswertungen), kein Latin Hypercube. **Kern-Orakel** mit Budgets: Abschnitt 10.1 der Aufarbeitung (K1–K5, M1–M8). **Physikalische Orakel** (am f64-Kern nachgerechnet, Abschnitt 10.2): A Dämmdicke für Soll-Wärmestrom (d\* = 0,110833 m ± 1,25 mm), B Lage einer Quelle zwischen zwei Robin-Rändern (`field.mean`: s\* = 0,075 m ± 1,25 mm; `field.max`: s\* = 0,060 m ± 2,5 mm), C Lage (x, y) einer Quelle im Rechteck ((0,06; 0,04) m ± 2,5 mm), D wie B mit Nebenbedingung (s\* = 0,080157 m ± 2,5 mm, zulässig). Kritischer Dämmradius verworfen (Wärmeübergang nur an den Gebietsseiten, Optimum zu flach).

## Umsetzungsschritte

1. Research aufarbeiten, Verfahren und Orakel festlegen.
2. Kern (TDD): Stellgrößen-Bindung, Parameterstudie, Optimierer, Protokoll.
3. Laufzeit-Anbindung mit Abbruch und Zwischenspeicher.
4. Design-Muster, Dialog, Verlaufsgraph, Übernahme als Varianten.
5. Berichtsabschnitt, API/MCP.
6. Doku, Browser-/E2E-Tests.

## Tests

- **Unit (Kern, synthetische Zielfunktionen):** Quadrik und Rosenbrock mit Grenzen – Optimum innerhalb der Toleranz mit höchstens dem in der Research festgelegten Budget; Optimum auf der Grenze; unzulässige Punkte werden gemieden; diskrete Größe; „Sollwert treffen“; Determinismus (gleiche Eingabe → gleiche Auswertungsfolge); Zwischenspeicher vermeidet Doppelauswertung; Abbruch liefert besten bisherigen Punkt; Raster deckt alle Kombinationen genau einmal ab.
- **Stellgrößen-Bindung:** jede Bindung ändert genau das Zielfeld der Szene (Vergleich über `case.diff`), gesperrte Formen werden abgelehnt, ungültige Kandidaten als unzulässig gemeldet.
- **Physik (CPU/f64, Orakel aus der Research):** z. B. Dämmdicke für Soll-Wärmestrom einer ebenen Wand trifft d = k·ΔT/q innerhalb der in der Research begründeten Toleranz (Zellweite); zweites Orakel laut Research. Nie gegen die eigene GPU-Ausgabe.
- **API:** Schema und Fehlerfälle für `optimize.*`.
- **E2E:** Optimierung mit einer Stellgröße und kleinem Budget starten, Verlauf sichtbar, „Übernehmen“ legt eine Variante an; Abbruch funktioniert.

## Entscheidungen per Delegation

- 2026-12-11, Research vorab: Die Empfehlung aus [docs/research/Task_55-optimierer.md](../../docs/research/Task_55-optimierer.md) wird ohne Rückfrage übernommen – Verfahren (Vorabtastung + Brent in 1D; Mustersuche mit quadratischem Ersatzmodell in nD; optionale Neustarts), Auflösungsraster und Zwischenspeicher, Zulässigkeitsregeln nach Deb, Aufzählen × stetige Suche für Auswahllisten, volles Faktorraster für die Parameterstudie, Testorakel K1–K5, M1–M8 und A–D mit den dort begründeten Budgets und Toleranzen. Der kritische Dämmradius entfällt als Orakel (im Modell nicht darstellbar). Stellgröße „Lage der Schnittebene“ ist nicht Umfang (Aufarbeitung, Abschnitt 9).
- 2026-12-11, Umsetzung (umsetzender Agent, Design und Details delegiert):
  - **Rote Ampel in den Physik-Orakeln:** Alle Szenen der Aufarbeitung (Körper 0,8–4 Zellen über die schmalste Ausdehnung) zeigen im Modus „Genau“ die Ampel rot (Kriterium Auflösung, Genau-Schwellen strenger). Mit dem geforderten Standard „rot zählt nicht“ wären dort alle Auswertungen ungültig. Die Orakeltests rechnen deshalb mit der Nutzeroption `countRed` („rote Genauigkeitsampel trotzdem werten“); Orakelwerte, Budgets und Toleranzen sind unverändert. Der Standard ist in einem eigenen Test belegt (alle ungültig, Grund `infeasible`, Warnung „Alle Auswertungen haben eine rote Genauigkeitsampel …“).
  - **Laufzeit über eine Hilfsvariante** (Herkunft `optimize-run`): je Kandidat `replaceProject(setCaseScene(...))` und `runCases(ctx, [scratch], { force: true })`; am Ende entfernt, aktive Variante unverändert. Die Hilfsvariante ist in der Variantenleiste ausgeblendet. `case.run` ist während eines Laufs abgelehnt.
  - **Ergebnisse:** Die 16 besten `CaseResult` werden behalten und beim Übernehmen angehängt; übernommene Punkte außerhalb dieser 16 kommen ohne Ergebnis (müssen gerechnet werden).
  - **Abbruchgrund `infeasible`:** immer, wenn der Lauf nicht abgebrochen wurde und der beste Punkt nicht zulässig ist (auch bei aufgebrauchtem Budget).
  - **Stellgrößen:** stetige Größen brauchen `lo` und `hi` (kein stiller Standardbereich in der API; der Dialog schlägt ihn vor); Drehung mit Mindestschritt 0,25°; ein Kandidat ist ungültig, wenn die Hüllbox eines Körpers ganz außerhalb des Gebiets liegt oder ein Kommando ablehnt; Breite/Höhe von Polygon und Pfad skalieren die lokalen Koordinaten.
  - **Übernehmen:** ohne Lauf leeres Ergebnis (`{ cases: [] }`, kein Fehler); Standard der beste Punkt, `evaluations` bestimmte, `count` die besten N gültigen (beste zuerst; Gleichstand: frühere); Name aus den Stellgrößen in Standard-Anzeigeeinheit und Sprache des Hosts („x(Block) = 30 mm“), Notiz „field.max = … (Optimierung, Auswertung n)“, Herkunft `{ kind: "optimize", evaluation, objective, value, x }`; die aktive Variante bleibt.
  - **Kommandos** `optimize.run/status/cancel/adopt` in der Gruppe `project` (wie `case.*`); `OptimizeState.objectiveRow` (Zeile der Zielgröße über `rowMeta`) für Anzeige und Bericht.
  - **Design** (docs/design.md „Optimieren (Task_55)“): Dialog bis 960 px, Einstieg im Datei-Menü (auch mit einer Variante) und in der Variantenleiste; Verlauf mit gestrichelter Treppe „bester bisher“ (Akzent), neuer bester Punkt größer mit Ring, ungültige als Kreuz `--error`; Tabelle im Muster der Vergleichstabelle mit „★ bester“; Antwortkarte in der Farbskala der Ansicht.
  - **Bericht:** Abschnitt `optimization` nur mit abgeschlossenem Lauf, dessen Ausgangsvariante noch besteht; die zehn besten gültigen Auswertungen (Optimum zuerst); Stellgrößen in mm/°/Temperatureinheit, sonst SI-Einheit; keine Stern-Glyphe im Text (Markierung über `Cell.mark`).

## Offene Fragen

- (keine)

## Erkenntnisse für Folge-Agenten

- **Kennwerte = Vergleichstabelle:** `rowValue(result, key)` und `rowMeta(result, key)` in `src/core/project/compare.ts` liefern genau die Zeilen von `compareTable` (Feld max/mean = schlichtes Zellmaximum/-mittel aus `collectCaseResult`, wie in der Aufarbeitung angenommen). Neue Zielgrößen dort ergänzen, nicht im Optimierer.
- **Speicher und Determinismus:** Der Zwischenspeicher gilt über Läufe; damit ein zweiter Lauf mit demselben Speicher denselben Weg geht (und keine neuen Aufrufe braucht), hat jeder Teillauf (`Sub` in `evaluator.ts`) einen eigenen Besuchsbereich (`seen`/`order`, `reset()`); Modellpunkte nur aus besuchten Punkten. In gemischten Problemen ist `e.k[0]` der diskrete Index – immer `sub.local(e)` verwenden.
- **Budgetstaffel diskret × stetig:** Runden R = ⌈log₂ M⌉ + 1, je Runde ⌊B/R/|S|⌋ je Kombination, letzte Runde den Rest; eine glatte Quadrik schließt Brent in 9 Auswertungen ab, für Tests der Staffel deshalb eine nicht glatte Funktion (√|x − a|) nehmen.
- **Ampel und Modus:** Grobe Testszenen sind im Modus „Genau“ rot. Wer neue Orakel baut, braucht entweder feinere Gitter (≥ 10 Zellen über die schmalste Ausdehnung) oder `countRed`.
- **Orakel C:** Der Referenzwert 1,334938 der Aufarbeitung enthält die Korrektur der endlichen Quelle −w²/(24k); ohne sie passt die Fourier-Reihe nicht auf 1e-3.
- **Gemessen (Auswertungen / Budget der Aufarbeitung):** Kern K1 9/15, K2 9/15, K3 12/18, K4 13/20, K5 16/22, M1 37/60, M2 73/110, M2b 120/180, M3 124/190, M3b 101/150, M4 28/45, M5 47/70, M5b 101/150, M6 37/60, M6b 52/80, M7 44/70, M8 mit Neustart 77/120. Physik (f64, „Genau“, `countRed`): A 12/20 (d = 0,11125 m, Δ 0,42 mm), B `field.mean` 11/20 (s = 0,075 m), B `field.max` 9/20 (s = 0,060 m), C 39/60 ((0,06; 0,04) m, ΔT 1,6 mK), D 15/22 von beiden Starts (s = 0,080625 m, Δ 0,47 mm, zulässig).
- **UI:** Ein `type="number"`-Feld mit `bind:value` liefert eine Zahl (nicht `.trim()` aufrufen). Prop-Namen `state` kollidieren mit der Rune `$state` (svelte-check) – im Dialog heißt der Zustand `opt`. Der Dialog hält den Fokus selbst, damit Escape nach dem Lauf greift.
- **Bericht erweitern:** neue Abschnitte wie `optimization` – ID in `COMPARE_SECTION_IDS`, optionales Feld in `CompareReportInput` (bestehende Testhelfer bleiben gültig), Erzeuger in `make`, der bei fehlenden Daten `[]` liefert; Dialogbeschriftung `report.cmpSection.<id>`.
