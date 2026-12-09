# Task_47: 3D-Modell schneiden (STL/OBJ → Schnittkontur → Körper)

Aufarbeitung zu [Roadmap/Archiv/Task_47.md](../../Roadmap/Tasks/RUN_Task_47.md). Ziel: aus einem Dreiecksnetz die Schnittfläche mit einer achsparallelen Ebene als geschlossene Polygone gewinnen und an die Übernahme-Pipeline aus Task_44 geben.

## 1. Dateiformate

**STL binär** (3D Systems, „StereoLithography Interface Specification“, 1989; Beschreibung z. B. Burns, *Automated Fabrication*, 1993): 80 Byte Kopf, `uint32` Dreiecksanzahl N (little endian), danach N × 50 Byte: Normale (3 × `float32`), drei Ecken (9 × `float32`), `uint16` Attribut. Dateigröße exakt `84 + 50·N`.

**STL ASCII:** `solid name` / `facet normal nx ny nz` / `outer loop` / 3 × `vertex x y z` / `endloop` / `endfacet` / `endsolid`. Fallstrick: viele Exporter schreiben in den **binären** Kopf ebenfalls „solid …“. Entscheidung daher nicht am Kopf, sondern an der Größe: passt `84 + 50·N` exakt zur Dateigröße, ist die Datei binär; sonst ASCII (Text muss `facet`/`vertex` enthalten).

**OBJ** (Wavefront, „Object Files (.obj)“, Anhang B1 des Advanced Visualizer Manual): Zeilen `v x y z [w]`, `f i j k …` mit Indexformen `i`, `i/t`, `i//n`, `i/t/n`; Indizes 1-basiert, negative Indizes relativ zum Ende der bisherigen Eckliste. Polygone mit mehr als drei Ecken werden als Fächer trianguliert (für konvexe und die üblichen planaren Vierecke korrekt; für die Schnittfläche zählt nur, dass jede Kante der Oberfläche erhalten bleibt, und Fächer erzeugen nur Innendiagonalen derselben Fläche). Andere Zeilen (`vt`, `vn`, `o`, `g`, `usemtl`, `mtllib`, `s`, `l`) werden übergangen.

Einheiten: STL und OBJ tragen keine Einheit. In der Praxis (3D-Druck, CAD-Export) ist **Millimeter** üblich → Standard mm, wählbar mm/cm/m/in. Absolute Größe nur relevant für „Originalgröße“ im Übernahme-Dialog; Einpassen funktioniert unabhängig davon.

Grenzen: höchstens 5 Mio. Dreiecke (binär 250 MB), sonst Fehler „zu groß“.

## 2. Verschweißen

STL speichert jede Ecke je Dreieck neu. Für die Verkettung der Schnittsegmente müssen Nachbardreiecke dieselbe Kante erkennen. Ecken werden über Koordinaten zusammengeführt, die auf `ε = 1e-9 · Diagonale` (absolut, mindestens Gleitkomma-Auflösung der float32-Werte) gerundet sind; Schlüssel in einer `Map`. Exakt gleiche float32-Werte (der Normalfall aus Exportern) fallen garantiert zusammen. Dreiecke mit zwei gleichen Ecken (entartet) werden verworfen.

## 3. Schnitt Dreieck–Ebene

Ebene `x_a = p` (a ∈ {0, 1, 2}). Vorzeichenabstand d_i = x_a(i) − p. **Regel für Ecken auf der Ebene:** d = 0 zählt als positiv (Simulation of Simplicity, Edelsbrunner & Mücke, ACM TOG 9 (1990) 66–104, https://doi.org/10.1145/77635.77639 – hier die einfachste Form: die Ebene ist infinitesimal nach unten verschoben). Damit hat jedes Dreieck entweder 0 oder genau 2 Kanten mit Vorzeichenwechsel, und es entstehen keine entarteten Segmente; ein Schnitt genau durch Ecken (Würfel bei z = Ecke) bleibt topologisch sauber. Fläche wird dabei nicht verfälscht, weil die Lage des Schnittpunkts auf einer Kante mit d = 0 an der Ecke selbst liegt.

Schnittpunkt auf Kante (i, j): t = d_i / (d_i − d_j), P = X_i + t (X_j − X_i). Schlüssel der Kante: `min(i,j)·V + max(i,j)` (V = Eckenzahl). Jedes geschnittene Dreieck liefert ein Segment zwischen zwei Kantenschlüsseln.

Ebenenkoordinaten (u, v): X-Schnitt → (y, z), Y-Schnitt → (x, z), Z-Schnitt → (x, y). Bei der üblichen „Z oben“-Konvention zeigt v damit bei X- und Y-Schnitten nach oben (Seitenansicht eines Autos = Y-Schnitt).

## 4. Verkettung

Graph Kantenschlüssel → Segmente. Bei einem dichten (2-mannigfaltigen, geschlossenen) Netz hat jeder Schlüssel genau zwei Segmente; die Schleifen werden durch Weiterlaufen gefunden. Nicht dichte Netze ergeben offene Ketten: deren Enden werden der Reihe nach mit dem nächsten freien Ende verbunden, wenn die Lücke ≤ 1 % der Modelldiagonale ist; verbleibende offene Ketten werden verworfen und gezählt (Hinweis im Dialog). Nicht-mannigfaltige Kanten (mehr als zwei Segmente an einem Schlüssel) werden paarweise in Fundreihenfolge verkettet – das kann falsche, aber gültige Schleifen erzeugen; das Ergebnis bleibt durch `validatePath` der Pipeline abgesichert.

## 5. Füllregel

Der Umlaufsinn hängt von der Dreiecksorientierung ab, die in Dateien oft inkonsistent ist. Daher werden alle Schleifen in **einem** Umriss mit Füllregel **evenodd** übergeben: Innen ist, was von einer ungeraden Zahl Schleifen umschlossen wird. Für dichte, selbstüberschneidungsfreie Körper ist das exakt die Schnittfläche (Jordan), Löcher (Torus, Rohr) entstehen automatisch. Getrennte Teile werden in der Pipeline zu Teilen derselben Form oder (ohne „Zusammenfassen“) zu eigenen Formen.

## 6. Vereinfachung

Feine Netze liefern Schleifen mit zehntausenden Punkten. Vorstufe: Ramer–Douglas–Peucker (`simplifyRdp`, Task_23) mit Toleranz `1e-4 · Diagonale` (unterhalb jeder Zellweite), geschlossene Schleifen werden am Startpunkt und am davon entferntesten Punkt geteilt. Die eigentliche Vereinfachung auf ½ Zellweite macht die Pipeline (Task_44).

## 6a. Silhouette in der Vorschau (Nachtrag)

Die blasse Projektion des Modells in beiden Ansichten wurde zuerst als **ein** Canvas-Pfad mit einem Teilpfad je Dreieck gefüllt („nonzero“). Mit einem echten Modell (3,5 MB STL, 69 970 Dreiecke) brauchte Chrome dafür 23 s und 34 s je Canvas; jedes Verschieben der Ebene zeichnete die Seitenansicht neu – die Oberfläche fror ein. Lesen (68 ms) und Schnitt (3–11 ms) waren nicht der Engpass. Lösung ohne GPU: `silhouetteMask` rastert die Projektion selbst (Pixelmitte im Dreieck per Kantenfunktionen, Aufwand ~ Dreiecke + bedeckte Pixel, einige Millisekunden), der Dialog färbt die Maske einmal ein und speichert das Bild je Ansicht, Canvasgröße und Farbe; jedes Bild ist danach nur `drawImage`. Ergebnis: Dialog offen in 0,35 s statt 58 s, keine langen Aufgaben beim Ziehen. WebGPU wäre für diese Größenordnung unnötig; bei Netzen nahe der Obergrenze (Millionen Dreiecke) könnten Lesen, Verschweißen und Schnitt in einen Worker wandern.

## 7. Testorakel

- **Würfel** Kante 2, Mitte 0: jeder Schnitt |p| < 1 auf jeder Achse → ein Quadrat, Fläche exakt 4; auch p = Eckhöhe ±1 − 0 (Ecke auf der Ebene) gültig.
- **Kugel** aus unterteiltem Ikosaeder (alle Ecken auf Radius R): Schnitt in Höhe h ergibt eine Schleife. Fläche liegt zwischen der eines einbeschriebenen Polygons und πρ² mit ρ² = R² − h²; da Netzkanten Sehnen sind, gilt A ≤ πρ² und bei feiner Unterteilung A → πρ² (Schranke 3 % bei 4-facher Unterteilung).
- **Torus** (R, r) als Parameter-Gitter: Z-Schnitt durch die Mitte → 2 Schleifen, evenodd-Fläche ≈ π((R+r)² − (R−r)²) = 4πRr; X-Schnitt durch die Mitte → 2 getrennte Kreise je ≈ πr².
- Formatgleichheit: binäres und ASCII-STL desselben Netzes sowie OBJ (Vierecke, negative Indizes) → gleiche Schnittfläche.
- Schnitt außerhalb der Hülle → leer.
- **Silhouette:** Würfel → Quadrat mit exakt (2s)² Pixeln in jeder Ansicht, Kugel → π r² s² Pixel, Torus von oben → Kreisring π((R+r)² − (R−r)²) s² mit leerer Mitte.
