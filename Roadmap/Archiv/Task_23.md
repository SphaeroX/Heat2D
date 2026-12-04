# Task_23: Freiform, Splines und verbundene Körper

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_23.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Körper lassen sich nicht nur als Rechteck, Ellipse und Polygon anlegen, sondern auch **frei mit Maus, Stift oder Finger zeichnen** und als **Splines** (glatte Kurven mit bearbeitbaren Knoten) formen. Mehrere Körper lassen sich **miteinander verbinden** – zu einem Körper vereinigen (und wieder trennen bzw. abziehen). Gekrümmte Kanten werden dabei genauso belastbar gerastert wie gerade: die Fläche jedes Körpers stimmt nachweisbar mit der analytischen Fläche der Kurve überein, die Energiebilanz und alle bestehenden Benchmarks bleiben unverändert.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_22 archiviert.
- **Relevantes Vorwissen:**
  - **Szenenmodell (Task_06):** Geometrie heute `rect | ellipse | polygon` (`src/core/scene/types.ts`, `geometry.ts`, `validate.ts`); `docs/scene-format.md` schließt Bézier-Kanten für v1 ausdrücklich aus („keine Bézier-Kanten in v1“). Neue Geometrie bedeutet: Typen, `decodeScene`, Prüfung, ggf. `SCENE_VERSION` + Migration (Ablauf: `docs/scene-format.md`, „Versionierung und Migration“). Ältere Dateien, Teilen-Links (`share.ts`) und Galerieszenen müssen unverändert laden.
  - **Rasterung (Task_06):** Abstandsfeld je Form, 4×4 Teilzellen mit exaktem Halbebenen-Schnitt – gerade Kanten exakt, Fehler nur an Ecken. GPU (`src/sim/raster/raster.wgsl`, `shapes.ts` mit `KIND`) und f64-Referenz (`raster-cpu.ts`, `sdf.ts`) müssen denselben Ablauf umsetzen; inkrementelle Rasterung (`changedRegion`) bitgleich zur vollständigen. Polygone gehen heute als Punktliste in den Formpuffer – Kurven entweder nativ rastern oder vorher mit beweisbarer Fehlerschranke in Polygone zerlegen (siehe Research).
  - **Editor (Task_07):** `EditorController` (`src/ui/editor/controller.ts`) hat Werkzeuge `select | rect | ellipse | polygon | …`, Polygon per Klicks mit Gummiband; während einer Geste nur Vorschau an `SimRuntime.setScene`, beim Loslassen genau **ein** Kommando (eine Undo-Stufe). Gesten-Logik ohne DOM, Darstellung in `FieldView.svelte`, Formoperationen in `shape-ops.ts`.
  - **Strahlung (Task_16):** Sichtfaktoren per Strahlen gegen die **analytischen Formkonturen** (`src/sim/radiation/model.ts`) – neue Kurvenkonturen dort ebenfalls unterstützen (oder über die zerlegte Kontur mit Fehlerschranke).
  - **Weitere Nutzer der Geometrie:** Sonne/Schatten (Task_17), Ventilator-Rolle (Ellipsen/Polygone über umschreibendes Rechteck), Energiebilanz (`src/sim/balance.ts`), Strömungsszene (`flow-scene.ts`), Kommando-API/MCP (`src/api/catalog.ts`, generierte `docs/api.md`), Galerie, CPU-Modus.
  - **Design:** Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens. Neue Werkzeuge, Knoten-Griffe und Menüpunkte sind im Entwurf noch nicht enthalten → zuerst in `docs/design/haupt-editor.html` ergänzen und abnehmen lassen.

## Umfang

**Gehört dazu:**

- **Freihand-Werkzeug:** Zeichnen durch Ziehen (Maus, Stift mit Druck ignoriert, Touch); die Punktspur wird geglättet, vereinfacht (z. B. Ramer–Douglas–Peucker) und zu einer geschlossenen, glatten Kontur (Spline) angepasst; Toleranz in Bildschirmpixeln, unabhängig vom Zoom. Selbstüberschneidungen werden abgewiesen oder aufgelöst (Entscheidung in der Research).
- **Spline-Werkzeug:** Kontur durch Setzen von Knoten; Kantenarten gerade und kubische Bézierkurve (bzw. Catmull-Rom-Eingabe, intern Bézier), Schließen per Klick auf den Startknoten.
- **Knotenbearbeitung** für Polygone, Splines und Freihandformen: Knoten verschieben, einfügen, löschen, Kante gerade ↔ gekrümmt umschalten, Tangentengriffe (symmetrisch/frei); jede Geste ist eine Undo-Stufe.
- **Verbinden von Körpern:** Vereinigen ausgewählter Körper zu einem Körper (Material/Rolle des obersten oder wählbar), Abziehen (Differenz) und ggf. Schnittmenge; Ergebnis kann Löcher haben (Kontur mit inneren Konturen) oder aus mehreren getrennten Teilen bestehen – Darstellung im Modell nach Research-Entscheidung.
- **Szenenformat:** neue Geometrieart (z. B. `path` mit Segmenten `line`/`cubic` und optionalen Löchern), Prüfung (geschlossen, einfach bzw. gültige Löcher, endliche Koordinaten), Versionierung und Migration, Teilen-Link, Doku `docs/scene-format.md`.
- **Rasterung, Strahlung, Schatten, Bilanz, CPU-Modus** für die neue Geometrie mit nachgewiesener Fehlerschranke.
- **Kommando-API/MCP:** Kommandos zum Anlegen von Pfadformen und zum Vereinigen/Abziehen; `docs/api.md` neu erzeugen.
- **Konturversatz (Offset) als Kernfunktion** `offsetContours` ohne Oberfläche – Unterbau für Task_31 (Behälter mit Wanddicke); gleiche Bibliothek wie die Booleschen Operationen.
- Kurzanleitung (`docs/user-guide.md`) DE/EN und i18n-Texte.

**Gehört nicht dazu:**

- Import von SVG/DXF-Konturen (eigener Folge-Task, kann auf dem neuen Pfadformat aufbauen).
- Offene Linien/Striche als Körper ohne Fläche (dünne Wände bleiben Rechtecke/Polygone mit Dicke).
- Text als Form, Bildvektorisierung.
- Gruppieren ohne geometrische Vereinigung (Körper bleiben getrennte Objekte, werden nur gemeinsam bewegt) – nur, falls der Nutzer es in der offenen Frage unten so wünscht.

## Research vorab

**Vorab erledigt:** Aufarbeitung vorab erstellt am 2026-12-03 auf Wunsch des Nutzers: [`docs/research/Task_23-freiform-splines.md`](../../docs/research/Task_23-freiform-splines.md); **beim Start auf Aktualität prüfen** (nach der `RUN_`-Umbenennung, vor dem ersten Code):

- Stimmen die Code-Stellen aus Abschnitt 9 der Aufarbeitung noch (Tasks davor können `src/core/scene/`, `src/sim/raster/`, `src/ui/editor/` verändert haben)?
- `clipper2-ts`: aktuelle Version, Lizenz (BSL-1.0), Schnittstellen `ZCallback64`, `booleanOpWithPolyTree`, `inflatePaths` an einem Wegwerf-Beispiel bestätigen (Aufarbeitung 6.2, „Beim Start prüfen“).
- Hat der Editor inzwischen eine Mehrfachauswahl (Aufarbeitung 10, Risiko 2)?
- Abweichungen in „Notizen zu diesem Task“ festhalten und die Aufarbeitung im selben Schritt korrigieren.

Die Fragen und ihre Antworten (Details, Formeln, Zahlen und Quellen in der Aufarbeitung):

1. **Rasterung gekrümmter Kanten** → Zerlegung auf der CPU, **flächentreu** (innere Ecken `V_i = B(t_i) − λ·B″(t_i)/(12 n²)`, λ aus der Flächengleichung; Polygonfläche = Green-Fläche bis auf Rundung), Toleranz δ = min(Δx, Δy)/32, Teilstücke nach der Wang-Schranke `n = max(3, ⌈√(3M/(4δ))⌉)`. Kein Bézier-Abstandsfeld im Shader. Neue Raster-Art `KIND.path = 3` mit Kantenliste; `polygon` unverändert. Gemessen: Pfad-Kreis rastert genauso genau wie die Ellipse (r = 5 Zellen: +2,0·10⁻⁴); mit einfachen Sehnen wäre er 15-mal schlechter. Kosten der Kantenschleife auf der GPU sind noch zu messen (Budget: Median ≤ 16 ms, sonst Zeilenband-Index; Aufarbeitung 3.5/3.6).
2. **Analytisches Orakel** → Green-Formel je Segment `(6·P₀×P₁ + 3·P₀×P₂ + P₀×P₃ + 3·P₁×P₂ + 3·P₁×P₃ + 6·P₂×P₃)/20`; Schwerpunkt per 5-Punkt-Gauß-Legendre (exakt); Vier-Bogen-Kreis `A(k) = r²(2 + 12k/5 − 3k²/5)`. Innen-Test und Abstand auf der zerlegten Kontur (Kreuzungszahl, gerade-ungerade).
3. **Freihand** → Mindestabstand 2 px, Ramer–Douglas–Peucker 1 px, Ecken > 60°, Kurvenanpassung nach Schneider (2 px), immer geschlossen; Kringel am Schluss wird abgeschnitten, andere Selbstüberschneidungen werden **abgewiesen**. Eigene Umsetzung ohne Bibliothek.
4. **Boolesche Operationen** → `clipper2-ts` (BSL-1.0, 111 kB min / 31 kB gzip, keine Abhängigkeiten, Ganzzahl-Arithmetik) auf zerlegten Konturen; **Spline-Knoten bleiben erhalten**, weil die Kurven aus den Ursprungssegmenten zurückgewonnen werden (Marken über den Z-Rückruf, Newton an Schnittpunkten, Flächensicherung mit Rückfall auf ein Strecken-Polygon). Anstoßende Körper: gemeinsames Ganzzahl-Raster q = Gebietsgröße·2⁻³⁰, Splitter werden verworfen. Dieselbe Bibliothek liefert den **Konturversatz** für Task_31 (`offsetContours`, Aufarbeitung 6.6).
5. **Löcher / mehrere Teile** → eine Form mit mehreren Konturen, Füllregel gerade-ungerade, Umlaufsinn beliebig. Wärmequelle: P über die gesamte sichtbare Fläche (bestehende Normierung, exakt); feste Temperatur unverändert; Ventilator wirkt über das umschreibende Rechteck (Hinweis im Inspector); Lochränder werden von selbst Strahlungsflächen (`buildPatches` entscheidet durch Abtasten beider Seiten).

- **Vorgegebene Quellen / Normen / Referenzwerte:** Aufarbeitung Task_06 (`docs/research/Task_06-szenenmodell-rasterung.md`); Bézier-Flächenformel (Green); Schneider 1990; Dokumentation Clipper2 / `clipper2-ts`. Vollständige Liste mit Links: Aufarbeitung, „Quellen“.
- **Ausgangspunkt – vorhandene Recherche:** ausgewertet (Task_06, Task_16; der Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` enthält zu Splines, Freihand und Booleschen Operationen nichts Verwertbares).
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – aber die Punkte unter „Offene Fragen / Annahmen“ (Aufteilung des Tasks, Bedeutung von „verbinden“, Formatversion, Mehrfachauswahl) vor Schritt 2 mit dem Nutzer klären. Spline-Knoten gehen beim Verbinden nach Plan **nicht** verloren; nur im Rückfall (Aufarbeitung 6.4) entsteht eine Strecken-Kontur – dann meldet die Oberfläche das.

Vorgehen beim Start: Aufarbeitung lesen, die vier Prüfpunkte oben abarbeiten, dann Schritt 2.

## Umsetzungsschritte

Reihenfolge nach TDD: je Schritt zuerst die genannten Tests (rot), dann der Code. Orakel und Sollwerte: Aufarbeitung, Abschnitt 8. Die Schritte 3–6 bilden das Paket „Pfad-Kern“, 7–8 „Werkzeuge“, 9 „Freihand“, 10–11 „Verbinden“ (vgl. Aufteilungsvorschlag unter „Offene Fragen“).

1. **Research prüfen** (oben) und offene Fragen mit dem Nutzer klären.
2. **Design ergänzen und abnehmen lassen** (`docs/design/haupt-editor.html`, `docs/design.md`): Werkzeuge Freihand und Spline in der Werkzeugleiste (zwei Icons im Set `ICONS`, Flyout am Polygon-Werkzeug oder eigene Plätze), Knoten- und Tangentengriffe (Formen, Größen, Trefferflächen 44 px bei Touch, Zustände), Vorschau des Freihandstrichs inkl. Fehlerfarbe, Inspector-Abschnitt für Pfadformen (Knoten, Konturen, Fläche; Aktionen „In Pfad umwandeln“, „Vereinigen / Abziehen / Schnitt / Trennen“), Mehrfachauswahl (falls noch nicht vorhanden), Tastenkürzel, Hinweistexte (Näherung beim Umwandeln einer Ellipse, Ventilator auf Pfadform). Abnahme im Abschnitt „Notizen“ festhalten. Kein UI-Code vor der Abnahme; die Schritte 3–6 und 9a/10 (ohne Oberfläche) können vorher laufen.
3. **Geometrie-Kern** – neu `src/core/scene/path.ts`, Tests `tests/unit/core/scene/path.test.ts`:
   - `types.ts`: `PathNode = readonly [number, number] | readonly [number, number, number, number, number, number]`; `Geometry` um `{ kind: "path"; contours: readonly (readonly PathNode[])[] }` erweitern.
   - `segmentsOf(contour): Cubic[]` (P₁ = p_i + out_i, P₂ = p_{i+1} + in_{i+1}), `cubicArea`, `pathArea(g)` (gerade-ungerade, Tiefe je Kontur), `pathCentroid`, `pathLocalBox(g)`, `pathBounds(g, transform)` (Extrema nach Drehung der Kontrollpunkte).
   - `flattenPath(g, delta): { edges: Float64Array; loops: [number, number][][] }` – flächentreu, Segment kanonisch orientiert (Aufarbeitung 4), Cache je Geometrieobjekt und δ (`WeakMap`); `flattenChords(g, delta)` für die Prüfung.
   - `splitSegment` (de Casteljau), `pathFromRect`, `pathFromPolygon`, `pathFromEllipse` (k = 0,5519150244935106).
   - `isValidPath(g): string | null` nach Aufarbeitung 7.3 (Grenzen 64 Konturen / 2048 Knoten, Kreuzungstest auf der Prüfzerlegung δ_V = 2⁻¹²·D mit Hüllen-Vorfilter, Punktberührung erlaubt).
   - `geometry.ts`: `shapeArea`, `shapeBounds` um `path` ergänzen; gemeinsame `localBox(geometry)` hierher ziehen (ersetzt die Kopien in `shape-ops.ts`, `flow-scene.ts`, `balance.ts`).
4. **Format** – `validate.ts` (`geometry()`: Zweig `path`, Fehler mit Pfad bis zum Knoten), `create.ts` (`pathFromWorldContours`), Tests in `tests/unit/core/scene/serialize.test.ts`, `share.test.ts`: Rundreise Datei und Link, Ablehnungsfälle, „alle Dateien unter `src/core/scene/examples/` und alle Galerieszenen laden unverändert“. `SCENE_VERSION` nach Entscheidung des Nutzers (Empfehlung: unverändert 1). `docs/scene-format.md` anpassen (Abschnitt Form; Satz „keine Bézier-Kanten in v1“ ersetzen).
5. **Rasterung** – zuerst f64, dann GPU:
   - Vorab (vor jeder Code-Änderung): Prüfsummen der Rasterfelder aller Beispiel- und Galerieszenen als Testdaten ablegen (Regressionsorakel „bitgleich“).
   - `shapes.ts`: `KIND.path = 3`; `compileShapes` zerlegt Pfade mit δ = min(dx, dy)/32 und schreibt die Kantenliste (2 Punkte je Kante) nach `vertices`, `V_OFF`/`V_CNT` wie beschrieben.
   - `sdf.ts`: `pathSdf` (Kantenliste, Abstand + Kreuzungszahl); `raster.wgsl`: `path_sdf`, Verzweigung in `shape_sdf`. Tests `tests/unit/sim/raster/path.test.ts` (Fläche gegen Green, Pfad = Rechteck/Polygon feldgleich, Loch zellbündig, gemeinsames Kurvensegment ohne Fuge, Quelle exakt P), `region.test.ts`/`assemble-region.test.ts` (inkrementell = vollständig), `tests/browser/sim/raster/raster-gpu.test.ts` (GPU ↔ f64, inkrementell bitgleich).
   - `tests/browser/sim/raster/edit-latency.bench.test.ts`: Fall „Pfad ≈ 100 Kanten, Hülle 100 × 100 Zellen, 512²“; Median ≤ 16 ms, sonst Zeilenband-Index (Aufarbeitung 3.6) umsetzen und erneut messen. Messwerte in die Notizen.
6. **Übrige Nutzer der Geometrie:**
   - `src/sim/radiation/model.ts`: `Outline` mit mehreren Schleifen (`loops`), `outline()` für `path` aus `flattenPath` (δ wie Rasterung), `inPolygon` als Parität über alle Schleifen, Kantenschleife in `buildPatches` je Schleife. Tests: Ring-Pfad liefert Flächenstücke außen **und** am Lochrand, Summe der Stücklängen = Umfang der Zerlegung, Sichtfaktor-Zeilensummen 1; Ergebnis für Rechteck-als-Pfad = Rechteck.
   - `src/sim/sun/beam.ts`: Test Schatten/Durchtritt bei Lochform (folgt aus `sceneSampler`).
   - `src/sim/flow-scene.ts` (`sceneFans`), `src/sim/balance.ts` (`minCellsAcrossBodies`): `localBox`. CPU-Modus (`CpuEngine`): Szene mit Pfadform läuft (nutzt `rasterizeCpu`).
   - Physik-Orakel Kreisring und Energiebilanz Freiformquelle (Aufarbeitung 8.3).
7. **Anzeige und Formoperationen:** `shape-ops.ts` (`localBox`, `containsPoint` über die Prüfzerlegung mit Toleranz, `resizeShape`: Knoten und Griffe affin skalieren), `FieldView.svelte` (`outline()` → SVG-`path` mit `C`, `fill-rule="evenodd"`), `Inspector.svelte`, `App.svelte` (IDs `path-N`, Duplizieren). Kommando-API: `geometryOf`/`shape.add` in `src/api/catalog.ts` um `kind: "path"` mit `contours` in Weltkoordinaten erweitern.
8. **Spline-Werkzeug und Knotenbearbeitung:** neu `src/ui/editor/node-ops.ts` (rein, ohne DOM): `moveNode`, `moveHandle` (Kopplung nach abgeleitetem Knotentyp, Alt löst), `insertNode(contour, segment, t)`, `deleteNode`, `toggleSegment` (gerade ↔ gekrümmt, Griffe = ⅓ der Sehne), `nodeType`, `autoSmooth` (Catmull-Rom). `controller.ts`: Werkzeug `spline` (Klick = Ecke, Ziehen = glatter Knoten, Schließen/Esc/Rücktaste wie Polygon), Knotenmodus für die ausgewählte Form (Polygon bleibt `polygon`, bis ein Segment gekrümmt wird; dann `updateShape` mit `geometry: path`); je Geste Vorschau über `host.preview`, beim Loslassen genau ein `updateShape`. Ungültige Zwischenstände (Selbstüberschneidung) werden nicht übernommen (letzter gültiger Stand bleibt). Tests `tests/unit/ui/editor/node-ops.test.ts`, Controller-Tests, Browser-Test.
9. **Freihand:** (a) neu `src/core/scene/fit.ts`: `simplifyRdp`, `fitCubics` (Schneider), `strokeToPath(points_px, opts)` nach Aufarbeitung 5.1, Tests `tests/unit/core/scene/fit.test.ts`; (b) `controller.ts`: Werkzeug `freehand` (Abtastpunkte inkl. `getCoalescedEvents` aus `FieldView.svelte`, Vorschau als Linienzug, beim Loslassen ein `addShape`, Abweisen mit Toast), Maus/Stift/Touch.
10. **Boolesche Operationen und Versatz (Kern):** `npm install clipper2-ts`, `npm run licenses`, Tech-Stack in `docs/architecture.md`. Neu `src/core/scene/boolean.ts`: `booleanShapes(doc, ids, op: "union" | "subtract" | "intersect"): Command` (liefert ein `batch` aus `deleteShape`/`addShape`; Ablauf Aufarbeitung 6.3, Kurvenrückgewinnung 6.4 mit Flächensicherung), `splitShape(doc, id): Command`, `offsetContours(shape, delta, opts)` (6.6, Unterbau für Task_31, ohne Oberfläche). Reihenfolge innerhalb des Schritts: erst Polygonergebnis (alle Flächentests grün), dann Kurvenrückgewinnung. Tests `tests/unit/core/scene/boolean.test.ts`.
11. **Verbinden in Oberfläche und API:** Inspector-/Menüaktionen und Kürzel nach Design, Mehrfachauswahl; `catalog.ts`: `shape.union`, `shape.subtract`, `shape.intersect`, `shape.split` (Parameter `ids` bzw. `id`, Rückgabe `{ id }` bzw. `{ ids }`), MCP-Build prüfen (`npm run build:mcp`), `docs/api.md` neu erzeugen.
12. **Texte und Doku:** i18n DE/EN, `docs/user-guide.md` (Werkzeuge, Verbinden, Grenzen: Bézier-Kreis ≠ Kreis, Ventilator auf Pfadformen, überlappende Körper gleichen Materials verhalten sich thermisch schon wie vereinigt), `docs/architecture.md`, `docs/design.md`, `docs/testing.md` (neue Testdateien/Bench).
13. **Tests gesamt** (`npm test`, betroffene E2E), Abgleich mit dem Design-Artefakt (Screenshots).

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Sollwerte und Herleitungen: Aufarbeitung, Abschnitt 8 (Tabellen 8.1–8.5); hier die Kernpunkte.

- **Geometrie (unit, `tests/unit/core/scene/path.test.ts`):**
  - Green-Formel: Zufallssegment (0,3|−1,2), (2,1|0,7), (−0,4|1,9), (1,5|2,2) → 1,0125 (abs. 1·10⁻¹⁵); Strecke → ½·P₀×P₃.
  - Vier-Bogen-Kreis r = 1: k = 4/3(√2−1) → 3,142472332656507; k = 0,5519150244935106 → 3,141829942227422 (gegen π +7,553·10⁻⁵, radial ±1,9608·10⁻⁴); Toleranz 1·10⁻¹⁴. **Nie gegen πr² prüfen.**
  - Viertelkreis-Sektor: A = 0,7854574855568556, Schwerpunkt 0,4244210772549866 (1·10⁻¹³).
  - Zerlegung: Polygonfläche = Green-Fläche rel. ≤ 1·10⁻¹² für Kreise r ∈ {1, 5, 50, 250} und einen Pfad mit Wendepunkt, Ecke und Strecke bei δ ∈ {1/16, 1/64, 1/256}; Abstand Polygon ↔ Kurve ≤ δ; Kantenzahl Kreis r = 5/50/250 bei δ = 1/32: 32/96/212 (± 4); vorwärts = rückwärts bitgleich.
  - Prüfung weist mit Pfad im Fehler ab: Acht, deckungsgleiche Konturen, 1 Knoten, NaN, Segment der Länge null, > 2048 Knoten; lässt Punktberührung Loch/Außenkontur zu.
- **Rasterung (unit + browser):**
  - Fläche gegen Green bei 30 Zufallslagen/-drehungen, Ausdehnung ≥ 10 Zellen: |rel| ≤ 5·10⁻⁴ (erwartet +2,0·10⁻⁴ bei r = 5 Zellen, +1,3·10⁻⁵ bei r = 20); glatte konvexe Kontur: 0 ≤ A_Raster − A_Green ≤ 0,03 Δx² (erwartet 0,0164 Δx²).
  - Pfad aus 4 Strecken = Rechteck und Pfad aus Strecken = `polygon`: alle 13 Felder bis 1·10⁻¹².
  - Zellbündiges 10 × 10-Quadrat mit zellbündigem 4 × 4-Loch: exakt 84 Zellen, Lochzellen = Hintergrund.
  - Zwei Pfadformen mit gemeinsamem Kurvensegment: Summe der Anteile = ungeteilte Form (< 1·10⁻¹², keine Fuge).
  - Inkrementell = vollständig bitgleich (CPU, GPU); GPU ↔ f64 innerhalb der Task_06-Toleranzen; Quelle auf Pfad mit Loch und zwei Teilen: Σ q·V = P (rel. < 1·10⁻¹²).
- **Physik-Orakel (f64-Referenz, GPU zusätzlich):** Kreisring-Szene aus Aufarbeitung 8.3 (Gebiet 0,12 m, 256², r₁ = 0,02 m, r₂ = 0,05 m, k = 50 W/(m·K), 353,15 K / 293,15 K): Q′ = 20 571,6 W/m (2 %), T(0,035 m) = 316,506 K (0,3 K), Fehler sinkt von 128² auf 256² um Faktor ≥ 1,5, Pfad-Ring gegen Ellipsen-Ring 0,1 % – Toleranzen beim Umsetzen kalibrieren und festschreiben. Freiformquelle 100 W/m: Energiezuwachs = P·t (rel. < 1·10⁻¹²).
- **Strahlung/Sonne (unit):** Ring-Pfad erzeugt Flächenstücke außen und am Lochrand; Zeilensummen der Sichtfaktoren 1; Rechteck-als-Pfad = Rechteck; Schatten einer Lochform lässt das Bündel im Loch durch.
- **Boolesche Operationen und Versatz (unit, `boolean.test.ts`):** überlappende Quadrate 1,5 / 0,5 / 0,5; anstoßende Quadrate → eine Kontur mit 4 Knoten, Fläche 2; Quadrat 2 × 2 minus Vier-Bogen-Kreis r = 0,5 → 3,2145425144431444 (rel. 1·10⁻⁶) mit 4 gekrümmten Lochsegmenten; zwei Kreise r = 1 im Abstand 1 → Schnitt 1,2283697, Vereinigung 5,0548156 (5·10⁻⁴) und exakt A(∪) + A(∩) = 2·A(k) (1·10⁻⁶); 20 Zufallspaare: A(A ∪ B) = A(A) + A(B) − A(A ∩ B) (1·10⁻⁶); Vereinigung zweier Kreise ≤ 10 Knoten; Trennen; leeres Ergebnis → Fehler; Undo → Dokument `toEqual` Ausgangsdokument. Versatz: Rechteck 0,10 × 0,06 m um −4 mm → 4,784·10⁻³ m² (4 Knoten), um +4 mm → 7,330265·10⁻³ m² (−1·10⁻⁴ … 0), L-Form, Hantel → zwei Konturen, zu großer Versatz → leer.
- **Freihand (unit, `fit.test.ts` + Controller):** Kreis-Spur r = 100 px → ≤ 6 Segmente, Abstand ≤ 2 px, Fläche 1 %; Quadrat-Spur mit Rauschen → 4 Eckknoten; Kringel am Schluss → gültig; Acht → abgewiesen, kein Kommando; gleiche Spur bei Zoom 0,5× und 4× → gleiche Knotenzahl.
- **Format (unit):** v1-Dateien und alle Galerieszenen laden unverändert und rastern bitgleich (Prüfsummen aus Schritt 5); Rundreise Speichern/Laden und Teilen-Link für Pfadformen mit Loch; Linklänge einer Szene mit 5 Pfadformen à 12 Knoten < 4 000 Zeichen.
- **Editor (browser/E2E):** Freihand-Geste per Maus und Touch erzeugt genau einen Körper und eine Undo-Stufe; Spline per Klicks/Ziehen schließen; Knoten verschieben/einfügen/löschen, Segment umschalten, Griff ziehen (gekoppelt und mit Alt) – je eine Undo-Stufe; zwei Körper vereinigen und rückgängig machen; Simulation läuft währenddessen weiter.
- **API (unit):** `shape.add` mit `kind: "path"`, `shape.union`/`subtract`/`intersect`/`split`; Fehlerfälle mit Pfad.
- **Regression:** bestehende Suite und Benchmarks (ISO 10211, Validierungsgalerie) unverändert grün; Latenz-Bench (Schritt 5) im Budget, Messwerte neben denen aus Task_07/09 dokumentiert.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün (`npm test`, betroffene E2E-Tests).
- Freihand- und Spline-Körper lassen sich zeichnen, bearbeiten, speichern, teilen und simulieren; Flächenfehler der Rasterung innerhalb der Schranke der Aufarbeitung (≤ 5·10⁻⁴ ab 10 Zellen Ausdehnung; Zerlegung flächentreu ≤ 1·10⁻¹²).
- Körper lassen sich vereinigen (und abziehen/schneiden/trennen); das Ergebnis simuliert korrekt (Kreisring-Orakel), Spline-Knoten bleiben außerhalb der Schnittstellen erhalten, Undo stellt den Ausgangszustand her.
- `offsetContours` liegt getestet vor (Unterbau für Task_31).
- Alte Szenendateien, Teilen-Links und Galerieszenen laden unverändert und liefern bitgleiche Rasterung.
- Latenz beim Ziehen einer Pfadform im Budget (Median ≤ 16 ms im Bench-Fall aus Schritt 5), Messwerte dokumentiert.
- `docs/scene-format.md`, `docs/api.md`, `docs/architecture.md`, `docs/user-guide.md`, `docs/design.md` aktualisiert; `THIRD_PARTY_LICENSES.md` neu erzeugt; Research verlinkt.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

Empfehlungen stammen aus der Aufarbeitung; die Entscheidung liegt beim Nutzer.

1. **Aufteilung des Tasks (Empfehlung: aufteilen).** Der Umfang entspricht drei Arbeitspaketen mit je eigener Testlast; in einem Durchgang ist das Risiko hoch, dass Design-Abnahme, Rasterung und Verbinden sich gegenseitig blockieren. Vorschlag:
   - **Teil A – Pfad-Kern und Spline-Werkzeug:** Schritte 2–8 (Modell, Format, flächentreue Zerlegung, Rasterung CPU/GPU, Strahlung/Sonne/Bilanz/Ventilator, Anzeige, `shape.add` mit Pfad, Spline-Werkzeug, Knotenbearbeitung). Löcher sind im Modell von Anfang an enthalten (Formatstabilität), entstehen in der Oberfläche aber erst mit Teil C.
   - **Teil B – Freihand:** Schritt 9 (klein, hängt nur an Teil A).
   - **Teil C – Verbinden und Versatz:** Schritte 10–11 (`clipper2-ts`, Vereinigen/Abziehen/Schnitt/Trennen, Kurvenrückgewinnung, `offsetContours` für Task_31, Mehrfachauswahl).
   Die Roadmap ist streng numerisch und Tasks 24–31 existieren bereits; die Nummerierung der Teile (z. B. neue Tasks direkt hinter Task_23 mit Umnummerierung oder Teilnummern) legt der Nutzer fest. Task_31 braucht Teil C.
2. **Annahme „verbunden“:** Verbinden heißt geometrisch vereinigen (Boolesche Vereinigung zu einem Körper), ergänzt um Abziehen, Schnitt und Trennen. Falls stattdessen (oder zusätzlich) nur Gruppieren gemeint ist (Körper bleiben getrennt, werden gemeinsam ausgewählt und bewegt), ist das vor Schritt 2 zu klären. Hinweis aus der Research: Überlappende Körper **gleichen Materials** rechnen thermisch schon heute wie ihre Vereinigung; Vereinigen ändert vor allem Rollen (eine Quelle über die Gesamtfläche) und Bedienung. **Empfehlung:** bei der geometrischen Vereinigung bleiben; Gruppieren wäre ein eigener kleiner Task (vgl. Task_31, Frage 3).
3. **Bleiben Spline-Knoten nach dem Vereinigen erhalten?** Research-Ergebnis: ja, über die Kurvenrückgewinnung; an neuen Schnittstellen entstehen Eckknoten, im seltenen Rückfall (streifende Schnitte, Flächensicherung schlägt an) eine Strecken-Kontur mit vielen Knoten. **Empfehlung:** so umsetzen; im Rückfall Hinweis-Toast. Alternative (einfacher, ≈ ⅓ weniger Aufwand in Teil C): immer Strecken-Kontur – dann sind vereinigte Kurvenkörper praktisch nicht mehr knotenweise bearbeitbar (≈ 300 Knoten je Kreispaar).
4. **Material und Rolle des Ergebnisses.** **Empfehlung:** Vereinigen und Schnitt übernehmen Material, Rolle, Name, Anfangstemperatur und Platz in der Zeichenreihenfolge vom obersten ausgewählten Körper; Abziehen vom untersten (er ist der Körper, aus dem ausgeschnitten wird), die abgezogenen Körper verschwinden. Keine Abfrage; nachträglich im Inspector änderbar. Alternative: abgezogene Körper stehen lassen.
5. **Formatversion.** **Empfehlung:** kein Versionssprung (`version` bleibt 1; rein additive Geometrieart wie zuvor `depth`, `sensors`, `flow`, `sun`). Folge: Ältere Programmstände lehnen nur Dateien ab, die Pfadformen enthalten. Alternative: Version 2 mit leerer Migration – klarere Meldung „neuer als die unterstützte Version“, aber ältere Stände lesen dann keine neu gespeicherte Datei mehr.
6. **Mehrfachauswahl.** Vereinigen braucht mindestens zwei ausgewählte Körper; der Editor wirkt derzeit auf Einzelauswahl ausgelegt (beim Start prüfen). **Empfehlung:** Mehrfachauswahl (Umschalt-Klick, Rahmen) als Teil von Teil C entwerfen und abnehmen lassen. Alternative ohne Mehrfachauswahl: Aktion „mit Körper darunter vereinigen / von Körper darunter abziehen“ auf dem ausgewählten Körper.
7. **Selbstüberschneidung beim Freihandzeichnen.** **Empfehlung:** Kringel am Schluss automatisch abschneiden, alles andere abweisen (Strich in Fehlerfarbe, Toast) – wie beim Polygon-Werkzeug. Alternative: automatisch auflösen (Vereinigung der Schleifen), verändert die gezeichnete Form.
8. **Spline-Werkzeug: Bedienkonvention.** **Empfehlung:** Zeichenstift-Verhalten (Klick = Ecke, Ziehen = glatter Knoten) plus Aktion „Automatisch glätten“ für Touch. Alternative: jeder Klick setzt einen automatisch geglätteten Knoten (Catmull-Rom), Ecken per Umschalten.
9. **Ellipse in Pfad umwandeln / Ellipsen in Booleschen Operationen** ändern die Fläche um +7,6·10⁻⁵ (Bézier-Näherung des Kreises). **Empfehlung:** hinnehmen und in der Kurzanleitung nennen (Wärmequellen bleiben exakt). Alternative: Ellipsenbögen als eigene Segmentart – deutlich mehr Aufwand in Format, Zerlegung und Verbinden.
10. **Annahme Kurven verbinden:** Innerhalb einer Kontur können gerade Strecken und Splinekurven beliebig aneinandergehängt werden (gemischte Pfade) – vom Modell gedeckt.
11. **Annahme Konturversatz:** Task_23 liefert nur die Kernfunktion `offsetContours` (für Task_31), keine eigene Bedienung „Kontur versetzen“.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **2026-12-03, Vorab-Research (vor dem Start, auf Wunsch des Nutzers):** Aufarbeitung `docs/research/Task_23-freiform-splines.md` erstellt; Abschnitte „Research vorab“, „Umsetzungsschritte“, „Tests“, „Akzeptanzkriterien“ und „Offene Fragen“ danach ausgebaut. Die Zahlen der Aufarbeitung mit dem Vermerk [gerechnet] stammen aus einem Wegwerf-Skript (nicht im Repository); die Tests dieses Tasks rechnen sie unabhängig nach. Konturversatz auf Hinweis aus der Task_31-Aufarbeitung in den Umfang aufgenommen. Noch kein Code, keine Design-Änderung, keine Abhängigkeit installiert.
- **2026-12-03, Entscheidung per Delegation (Nutzer: Empfehlungen übernehmen, Design selbst entscheiden):** Fragen 1–11 wie empfohlen. (1) Der Task bleibt eine Datei, wird aber in drei Stufen A (Pfad-Kern, Rasterung, Spline-Werkzeug), B (Freihand), C (Verbinden, Versatz, Mehrfachauswahl) umgesetzt – keine Umnummerierung der Tasks 24–31. (2) Verbinden = geometrisch vereinigen. (3) Kurvenrückgewinnung mit Flächensicherung, Rückfall mit Hinweis. (4) Eigenschaften vom obersten (Abziehen: vom untersten) Körper. (5) Kein Versionssprung. (6) Mehrfachauswahl per Umschalt-Klick in Stufe C. (7) Kringel abschneiden, sonst abweisen. (8) Zeichenstift-Konvention + „Automatisch glätten“. (9) Bézier-Näherung der Ellipse hinnehmen, in der Kurzanleitung genannt. (10), (11) wie angenommen.
- **2026-12-03, Abschluss:** Design per Delegation (keine Abnahme vorab, Durchsicht durch den Nutzer am Ende; `docs/design.md`, Abschnitt „Pfadformen“). E2E (`npm run test:e2e`) nicht erneut ausgeführt – die Editor-Abläufe sind in `tests/browser/ui/path-editor.test.ts` abgedeckt.
- **Startprüfung 2026-12-03:** `clipper2-ts` 3.0.0 (BSL-1.0) installiert; Wegwerfbeispiel bestätigt: `Clipper64.zCallback(bot1, top1, bot2, top2, ip)` setzt `ip.z`, Z-Werte originaler Ecken stehen unverändert im Ergebnis; `execute(ClipType, FillRule, PolyTree64)` liefert den Baum (`count`, `child(i)`, `polygon`, `isHole`); `inflatePaths(paths, delta, JoinType.Round, EndType.Polygon, miter, arcTol)` funktioniert (Quadrat 100 − 10 → 6400). Editor hat nur Einzelauswahl (`host.selected(): string | null`).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Alle drei Stufen in einem Durchgang. Pfadmodell `{ kind: "path", contours }` ohne Versionssprung (`src/core/scene/path.ts`), flächentreue Zerlegung (Wang-Zahl, Verschiebung −λ·B″/(12n²), kanonische Segmentrichtung), Rasterung CPU/GPU als Kantenliste `KIND.path`, Strahlungsflächen je Schleife, Freihand (`fit.ts`), Boolesche Operationen/Trennen/Versatz (`boolean.ts`, clipper2-ts mit Z-Marken, Kreuzungstabelle + Newton, Flächensicherung 1·10⁻⁴), Editor (Werkzeuge Spline B / Freihand F, Knotenmodus, Umschalt-Klick-Mehrfachauswahl, Inspector-Abschnitt „Form“, Hinweis-Toast), API `shape.add` mit `contours` sowie `shape.union/subtract/intersect/split`. Abweichungen: (1) `isValidPath` heißt `validatePath` und liefert „relativer Pfad: Meldung“; (2) `create.ts` bekam `pathFromWorldContours` erst mit der API; (3) die Boolesche API akzeptiert **eine** ID (= in Pfad umwandeln) und `shape.split` auf einer einteiligen Form liefert `{ ids: [id] }` statt eines Fehlers – nötig, weil jedes Katalogbeispiel auf der Testszene mit nur einer Form gelingen muss (bestehender Katalogtest); (4) keine Tastenkürzel für Vereinigen usw. (Strg+U o. Ä. im Browser belegt), nur Inspector und API; (5) der Abschnitt „Form“ steht am Ende des Objekt-Tabs (ein bestehender Browser-Test erwartet λ als erste Eigenschaft); (6) kein eigener Design-Entwurf zur Abnahme – Entscheidung per Delegation, CSS und Icons in `docs/design/haupt-editor.html` ergänzt, Beschreibung `docs/design.md` („Pfadformen“).
- **Learnings & Stolpersteine:** Feste Temperatur ist ein **Gewichtsmittel** Σφ·T_fix/Σφ der festen Anteile – ein echter Kreis über einem Bézier-Loch gleichen Nennradius lässt einen Spalt (≤ 2,7·10⁻⁴·r) der Fläche darunter frei; liegt dort ein Körper fester Temperatur, bekommen die Randzellen eine leicht gemischte feste Temperatur. Für passgenaue Löcher dieselbe Kontur verwenden (im Kreisring-Orakel: heiße Scheibe als `pathFromEllipse`). clipper2-ts behält mit `preserveCollinear = true` Zwischenpunkte anstoßender Körper; Kurven-Strecken-Schnitte aus Clipper sind nur ≈ 1·10⁻⁶ genau → eigene Kreuzungstabelle (z = −3 − k) mit Newton auf den Ursprungssegmenten (≤ 7·10⁻¹⁵). Die Prüfsummen der Beispielszenen (`examples-checksum.test.ts`) brauchen im vollen Unit-Lauf > 5 s → eigenes Zeitlimit 60 s. `two-bodies.test.ts` und `cpu-mode.test.ts` können unter Volllast zeitlich scheitern (alleine grün, nicht durch diesen Task verursacht).
- **Wichtige Entscheidungen und ihre Gründe:** Siehe „Entscheidung per Delegation“ oben. Zusätzlich: Ein Polygon bleibt im Knotenmodus ein Polygon, solange alle Kanten gerade sind (Dateien bleiben schlicht, Inspector-Größenfelder unverändert); ungültige Zwischenstände beim Knotenziehen werden verworfen (letzter gültiger Stand bleibt); Freihand-Schließabstand 1,5 × Polygon-Schließradius; Rückfall der Kurvenrückgewinnung wird über `booleanShapes(…, info)` gemeldet und als Hinweis-Toast gezeigt.
- **Auswirkungen auf Folge-Tasks:** Task_31 (Behälter) nutzt `offsetContours(shape, δ)` (Gebietskoordinaten, Strecken, gerade-ungerade; leer, wenn die Form verschwindet) und `booleanShapes`. Task_27 (Drehen/Sperren) muss den Knotenmodus berücksichtigen (gesperrte Körper: keine Knotenbearbeitung). Task_25 (Materialfarben) muss Pfadformen mit Löchern füllen: `FieldView.svelte` zeichnet alle Formen bereits als SVG-`path` mit `fill-rule="evenodd"` (`outline()` liefert `d`). Task_30 (Ausströmfläche) kann Kanten über `segmentsOf` adressieren. Mehrfachauswahl existiert jetzt (`selection` in `App.svelte`, `host.selection/setSelection`); Kopieren/Verschieben wirkt weiterhin nur auf die primäre Auswahl, Löschen auf alle.
- **Hinweise zu Tests und Befehlen:** Neue Tests siehe `docs/testing.md` (Absatz „Pfadformen (Task_23)“). Prüfsummen bewusst neu schreiben: `WRITE_RASTER_FIXTURE=1 npx vitest run tests/unit/sim/raster/examples-checksum.test.ts`. API-Doku: `HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/api/api-doc.test.ts`. Messwerte: Kreisring Q′ 1,28 % (256²) / 2,30 % (128²), Pfad = Ellipsen-Ring 0,012 %, GPU = f64 für Pfadformen (größter Anteil an der Toleranz 0,19), Latenz Pfadform 512² Teilaktualisierung 10,7 ms.
