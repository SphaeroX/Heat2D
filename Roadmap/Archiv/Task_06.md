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

- **2026-12-02, Entscheidungen per Delegation** („Du darfst die Entscheidungen etc. selber treffen.“). Kein Abschnitt „Research vorab“ im Task; die offene Mischungsregel ist trotzdem in `docs/research/Task_06-szenenmodell-rasterung.md` hergeleitet und belegt.
- **Mischungsregel:** ρc_p volumengewichtet; k als Halbzellen-Leitfähigkeit je Richtung (Laminat je Teilzelle, Reihe längs, parallel quer), Fläche = harmonische Task_04-Formel über die beiden Halbzellen. Exakt für Schichten quer **und** längs zum Fluss an beliebiger Lage (Tests 1e-14). Alternativen (Zellwert arithmetisch/harmonisch, Wiener-Mittel) sind nur für eine der beiden Orientierungen oder gar nicht exakt.
- **Abdeckung:** Abstandsfeld + exakte Formel Halbebene ∩ Rechteck je Teilzelle (4×4); mehrere Formen über ein Restpolygon (Sutherland-Hodgman) statt Alpha-Überblendung – Alpha ließ zwischen anstoßenden Formen eine Hintergrundfuge (bis 25 % einer Teilzelle) und damit einen künstlichen Kontaktwiderstand.
- **Laminat-Orientierung:** zuerst „Normale der obersten Kante“, dann „der gemischtesten Kante“ – beide unstetig, GPU↔f64 wich bis 9 % in k ab. Endgültig: gewichtetes Mittel n·nᵀ mit Gewicht w(1−w)(1−c) (stetig).
- **Quellen:** Normierung auf die gerasterte Fläche in freien Zellen (exakt P). Stabile Slots je Quelle im `SceneCompiler`, sonst würden sich beim Einfügen einer Quelle alle Quellzellen ändern (kein inkrementelles Rastern).
- **Abweichung vom Task-Text:** Die Rasterung läuft auf der GPU, aber das Ergebnis wird einmal je Änderung zurückgelesen und in f64 auf der CPU zu `ConductionProblem` zusammengebaut – `setProblem` erwartet CPU-Felder und berechnet `maxStableDt` in f64. Akzeptanztest „1×1-Rechteck“: zellbündig exakt; an beliebiger Lage Fehler bis 5,3 % (Eckabschätzung ≤ 1/16 Zelle), das 0,5-%-Kriterium gilt laut Task ab 10 Zellen (gemessen 4,2·10⁻⁴).
- **`src/sim/scenes.ts`** bleibt als Benchmark-Szene für `step-rate.ts` (vergleichbare Durchsatzzahlen, bestehender Test unverändert); die App nutzt das Dokumentmodell mit `src/core/scene/examples/kupferstab.json`.
- **App:** Datei-Menü (Öffnen/Speichern) als Popover mit den Design-Klassen `.menu`/`.menu-item`, Fehler-Toast (`.toast`), Undo/Redo-Knöpfe, Dokumentname + „gespeichert/geändert“, Auflösung als Szenen-Kommando. Sichtprüfung in der laufenden App (localhost:5173): Heizkörper und Kupferstab mit glatten Teilzellen-Kanten im Feld, keine Konsolenfehler.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (kein solcher Abschnitt; Aufarbeitung trotzdem: `docs/research/Task_06-szenenmodell-rasterung.md`)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** Dokumentmodell `src/core/scene/` (Typen, Geometrie, Prüfung `decodeScene`, Kommandos add/delete/update/transform/reorder/updateScene/setMaterial/batch mit Inversen, `SceneHistory` Undo/Redo, JSON v1 mit Einheitenkopf und Migrationsgerüst, Beispielszene `examples/kupferstab.json`); Rasterung `src/sim/raster/` (Abstandsfelder Rechteck/Ellipse/Polygon, exakte Teilzellen-Abdeckung, Mischung, 13 Ausgabefelder inkl. Fluid-Flächenanteile für Task_13, f64-Referenz `raster-cpu.ts` und GPU-Kernel `raster.wgsl`/`raster-gpu.ts`, Zusammenbau `assemble.ts`, Änderungserkennung `region.ts`, `SceneCompiler`); Schema-Erweiterung `ConductionProblem.kHalf`; Laden/Speichern `src/ui/scene-file.ts` (FSA-API, sonst Download/Dateiauswahl); App lädt die Szene aus JSON, `SimRuntime.setScene(doc)`, Undo/Redo, Datei-Menü, Auflösung als Kommando. Formatdoku `docs/scene-format.md`, Aufarbeitung `docs/research/Task_06-szenenmodell-rasterung.md`. Abweichungen: GPU-Ergebnis wird je Änderung zurückgelesen und in f64 zusammengebaut (nicht GPU-direkt); `scenes.ts` bleibt als Benchmark-Szene; 1×1-Zellen-Formen an beliebiger Lage bis ≈ 5 % Flächenfehler (Kriterium gilt ab 10 Zellen).
- **Learnings & Stolpersteine:** (1) Alpha-Überblendung von Abdeckungen erzeugt zwischen anstoßenden Formen eine Hintergrundfuge → Restpolygon schneiden. (2) Jede **unstetige** Wahl (z. B. „Normale der obersten Kante“) macht GPU (f32) und CPU (f64) an Kanten um Prozente verschieden; Gewichte stetig in der Geometrie halten. (3) f32-Koordinaten (≈ 1e-7·L) reichen für Flächen, aber Splitter in Kontrasten 10³–10⁴ verstärken den Anteilfehler in k (arithmetisch ∝ k_max, harmonisch ∝ 1/k_min) – Vergleichstoleranzen danach bemessen, nicht pauschal relativ. (4) Indizes, die sich beim Einfügen verschieben (Quellnummer), zerstören inkrementelles Rastern → stabile Slots. (5) Ein vergessenes Zurücksetzen eines Akkumulators (`heat`) fiel erst durch den Test „inkrementell = vollständig“ auf – dieser Test ist ein guter Allzweck-Detektor. (6) `half` ist in WGSL ein reserviertes Wort. (7) Heredocs mit vielen Sonderzeichen in Git-Bash brechen leicht; Python-Skripte über das Write-Werkzeug sind robuster.
- **Wichtige Entscheidungen und ihre Gründe:** Mischungsregel Halbzellen + Laminat (exakt für Schichten quer und längs, reduziert sich bitgleich auf Task_04); feste Zelle ab Anteil ½ (entspricht dem Zellmittelpunkt bei gerader Kante, Task_04-Dirichlet-Zellen); Quellen auf ihre sichtbare Fläche in freien Zellen normiert (exakt P, verdeckte Teile speisen nicht); Anfangsfeld ρc_p-gewichtet (energietreu); `T_ref` = Anfangstemperatur der Szene; Materialien in der Datei (selbstständige Dateien, Bibliothek füllt nur); strenge Prüfung mit unbekannten Feldern als Fehler (Tippfehler fallen auf); Kommandos als reine Daten (Basis für Task_18); Dokument unveränderlich mit struktureller Teilung.
- **Auswirkungen auf Folge-Tasks:** Task_07 (Kommandos, Live-Ziehen über `setScene` ohne Historie, Kosten je Änderung, Umriss-Overlay, Tastenkürzel), Task_08 (Materialien in der Datei, `setMaterial`), Task_12 (CPU-Rasterung fertig), Task_13 (Fluid-Flächenanteile, Fallstrick zellbündige Kanten), Task_14 (Laminat-Regel an Wänden), Task_16 (analytische Kanten, Formatversion für Emissionsgrad), Task_18 (Kommando-Typen), Task_20 (serialize/parse), Task_21 (Galerie als JSON v1, schräge Grenzen validieren) – Hinweise in den Task-Dateien ergänzt.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/core tests/unit/sim/raster tests/unit/sim/ref/half-cell.test.ts` (≈ 2 s); GPU: `npx vitest run --project browser tests/browser/sim/raster --silent=false` (zeigt GPU↔f64 je Feld als Anteil der Toleranz, ≈ 2 s; SwiftShader ≈ 10 s inkl. UI-Tests). Testhilfen: `tests/unit/core/scene/fixtures.ts` (`sampleScene`, `randomCommand`), `tests/unit/sim/raster/helpers.ts` (Clipping-Orakel, `scene`, `shape`). Erreichte Werte: Aufarbeitung Abschnitt 6.
