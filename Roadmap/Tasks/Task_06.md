# Task_06: Szenenmodell und Rasterung

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_06.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Szenen bestehen aus Vektorformen (Rechteck, Ellipse, Polygon) mit Material und Eigenschaften, die per Abstandsfeld in Teilzellen-Volumenanteile und Flächenanteile gerastert und daraus in die Stoffwertfelder des Lösers geschrieben werden. Ein Dokumentmodell mit Undo/Redo und ein versioniertes JSON-Dateiformat machen Szenen speicher- und ladbar.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_05 archiviert.
- **Aus dem Referenzlöser (Task_04):** Task_04 hat nur zellweise Stoffwerte festgelegt; die Mischungsregel für Teilzellen (k als Reihen-/Parallelschaltung, ρc_p volumengewichtet) ist **nicht** entschieden und gehört in diesen Task. Einhängepunkt: Die Flächenleitwerte `gx`/`gy` in `src/sim/ref/coefficients.ts` (Aufarbeitung Task_04, Abschnitt 3.3) – eine Teilzellen-Mischung kann sie direkt je Fläche setzen statt aus dem harmonischen Mittel der Zellwerte; Schema und Löser bleiben unverändert. Körper fester Temperatur = Dirichlet-Zellen (`fixed`/`fixedT`, Temperatur im Zellmittelpunkt).
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: Abschnitte „Finite Volumen mit Teilzellen-Abdeckung“ und „Architektur: Kern ohne Oberfläche“. Energy2D bildete Formen 20–50 % zu groß ab (Henning-Bericht) – genau das wird hier per Test ausgeschlossen.
- **Aus der GPU-Leitung (Task_05):** Szenen gehen als `ConductionProblem` (`src/sim/ref/problem.ts`) an `HeatSolver.setProblem()` (`src/sim/solver.ts`); bei gleichem Gitter bleibt das Temperaturfeld erhalten, nur feste Zellen werden gesetzt – Rasterung muss also nur `k`, `rhoCp`, `q`, `fixed`, `fixedT` und Randwerte liefern. Teilzellen-Mischung ändert `gx`/`gy` bzw. `k`; GPU-Layout `cell = (1/Cap, qV, G_Ost, G_Nord)` übernimmt jeden Flächenleitwert direkt aus `buildCoefficients`. Die bisherige Testszene (`src/sim/scenes.ts`, Kupferstab in PVC) ist durch das Szenenmodell zu ersetzen. `setProblem` ist billig genug für Live-Änderungen (Koeffizienten-Upload, kein Readback), `maxStableDt` wird dabei auf der CPU in f64 neu berechnet (O(n)).

## Umfang

**Gehört dazu:**

- Dokumentmodell im Kern (ohne DOM): Szene, Formen mit stabilen IDs, Transformation (Position, Rotation), Materialreferenz, Rolle (Material, Wärmequelle mit Leistung, feste Temperatur).
- Kommandobasierte Änderungen mit Undo/Redo (Simulationszustand gehört nicht in die Historie; „Reset auf t=0“ ist eigene Aktion).
- Rasterung auf der GPU: analytische SDFs je Form → Volumenanteil je Zelle und offener Flächenanteil je Zellfläche (Supersampling oder analytische Approximation); Mischung der Stoffwerte (ρc_p volumengewichtet, k als Reihen-/Parallelschaltung nach Research aus Task_04).
- Nur geänderte Bereiche bzw. bei Änderung neu rastern.
- JSON-Format v1 mit expliziten SI-Einheiten, Versionsfeld und Migrationsgerüst; Laden/Speichern (Download bzw. File System Access API, wo verfügbar).

**Gehört nicht dazu:**

- Zeichenwerkzeuge und Inspector in der Oberfläche (Task_07).
- Materialbibliothek (Task_08) – hier genügen wenige fest definierte Testmaterialien.
- Strömungs-Flächenanteile für die Projektion (werden in Task_13 genutzt, das Feld aber hier schon erzeugt).

## Umsetzungsschritte

1. Dokumentmodell und Kommandos (add, update, delete, transform) mit Undo/Redo implementieren.
2. SDF-Funktionen für Rechteck (auch gedreht), Ellipse und Polygon implementieren (CPU-Referenz und WGSL).
3. Rasterungs-Kernel für Volumen- und Flächenanteile implementieren.
4. Stoffwert-Mischung in die Solver-Felder schreiben; Wärmequellen als volumetrische Quelle (W/m³ aus W/m Leistung pro Fläche) verteilen.
5. Änderungserkennung für Neu-Rasterung bauen.
6. JSON-Schema v1, Serialisierung, Deserialisierung, Validierung und Migrationsgerüst implementieren.
7. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Flächentreue: Summe der Volumenanteile eines Rechtecks/einer Ellipse entspricht der analytischen Fläche auf < 0,5 % bei ≥ 10 Zellen Durchmesser (Energy2D-Regressionsfall: 1×1- und 10×10-Rechteck).
- Eine Wärmequelle mit Leistung P (W/m) speist unabhängig von Auflösung und Lage exakt P ein (Energiebilanz).
- Gedrehtes Rechteck: Fläche invariant unter Rotation (< 0,5 %).
- Undo/Redo: beliebige Kommandofolge, danach vollständiges Undo ergibt die Ausgangsszene.
- JSON-Rundreise: speichern → laden ergibt identisches Dokument; ungültige Dateien werden mit verständlichem Fehler abgelehnt.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Eine Testszene aus JSON lädt und simuliert mit korrekt gerasterten Körpern (sichtbar im Feld).
- Dateiformat ist in `docs/` dokumentiert (Felder, Einheiten, Versionierung).

## Offene Fragen / Annahmen

- Offen: ob Polygone Bézier-Kanten bekommen – Annahme: nein in v1.
- Annahme: Rasterung per Supersampling (z. B. 4×4 je Zelle), falls die analytische Approximation im Research von Task_04/05 nicht anders entschieden wurde.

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
