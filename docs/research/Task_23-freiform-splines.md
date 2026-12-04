# Task_23 – Freiform, Splines und verbundene Körper: Pfadgeometrie, flächentreue Zerlegung, Kurvenanpassung, Boolesche Operationen

> Wann lesen: bevor du die Geometrieart `path`, ihre Rasterung, das Freihand-/Spline-Werkzeug, die Knotenbearbeitung oder das Vereinigen/Abziehen von Körpern umsetzt oder änderst. Baut auf `docs/research/Task_06-szenenmodell-rasterung.md` (Teilzellen-Abdeckung) und `docs/research/Task_16-flaechenstrahlung.md` (Konturen als Flächenstücke) auf; was dort belegt ist, wird hier nur zitiert.

Stand: 2026-12-03, **vorab erstellt** (vor dem Start des Tasks, auf Wunsch des Nutzers). Beim Start des Tasks auf Aktualität prüfen: Bibliotheksversionen (Abschnitt 6.2), Code-Stellen (Abschnitt 9). Alle Größen in SI, Längen in m, lokale Koordinaten der Form vor der Drehung.

Kennzeichnung der Zahlen: **[gerechnet]** = am 2026-12-03 mit einem Wegwerf-Skript nachgerechnet (Formeln dieses Dokuments, Rasterung über den vorhandenen `rasterizeScene` aus `src/sim/raster/raster-cpu.ts`); **[Quelle]** = aus der genannten Quelle; **[Schätzung]** = nicht gemessen, beim Umsetzen zu messen.

## 1. Ergebnis in Kürze (Entscheidungen)

| # | Frage | Entscheidung | Begründung (Abschnitt) |
|---|---|---|---|
| E1 | Gekrümmte Kanten rastern | **Zerlegung auf der CPU** in ein Polygon, und zwar **flächentreu** (Ecken leicht nach außen versetzt, Fläche des Polygons = Green-Fläche der Kurve bis auf Rundung); Toleranz δ = min(Δx, Δy)/32. Kein Bézier-Abstandsfeld im Shader. | 3 |
| E2 | GPU-Formpuffer | Neue Art `KIND.path = 3` mit **Kantenliste** (2 Punkte je Kante) im vorhandenen Punktpuffer; Innen-Test per Kreuzungszahl über alle Kanten (gerade-ungerade). `polygon` bleibt unverändert (alte Szenen rastern bitgleich). | 4 |
| E3 | Flächenorakel | Geschlossene Green-Formel je kubischem Segment (6-3-1-3-3-6)/20; Schwerpunkt per 5-Punkt-Gauß-Legendre (exakt, Grad 8). | 2 |
| E4 | Freihand | Abtastpunkte in Bildschirmpixeln → Mindestabstand 2 px → Ramer–Douglas–Peucker (1 px) → Ecken (> 60°) → Kurvenanpassung nach Schneider (Fehler ≤ 2 px) → geschlossener Pfad. Eigene Umsetzung, keine Bibliothek. Selbstüberschneidung: Überlappung am Schluss wird abgeschnitten, alles andere abgewiesen. | 5 |
| E5 | Boolesche Operationen | Bibliothek **`clipper2-ts`** (BSL-1.0, reines TypeScript, Ganzzahl-Koordinaten, robust) auf zerlegten Konturen; Kurven werden danach aus den Ursprungssegmenten **zurückgewonnen** (Marken je Ecke über den Z-Rückruf), mit Flächenprüfung und Rückfall auf das Polygonergebnis. | 6 |
| E5b | Konturversatz (Offset) für Task_31 | Kernfunktion `offsetShape` über `inflatePaths` derselben Bibliothek, ohne Oberfläche; Ergebnis ist eine Strecken-Kontur mit Bogentoleranz. | 6.6 |
| E6 | Löcher / mehrere Teile | **Eine Form mit mehreren Konturen**, Füllregel gerade-ungerade, Umlaufsinn beliebig. | 7 |
| E7 | Dateiformat | Geometrie `{ "kind": "path", "contours": [[Knoten, …], …] }`, Knoten `[x, y]` oder `[x, y, ix, iy, ox, oy]`. **Empfehlung: kein Versionssprung** (rein additiv, wie `depth`, `sensors`, `flow`). | 7.2 |
| E8 | Umfang | Der Task ist für einen Durchgang zu groß; Vorschlag zur Aufteilung in drei Tasks steht im Task unter „Offene Fragen“. | 10 |

## 2. Analytisches Orakel für kubische Bézierkonturen

### 2.1 Bezeichnungen

Ein Segment hat die Kontrollpunkte P₀…P₃, B(t) = (1−t)³P₀ + 3(1−t)²t P₁ + 3(1−t)t² P₂ + t³P₃, t ∈ [0, 1]. Eine Strecke ist der Sonderfall P₁ = P₀, P₂ = P₃. Mit a × b = a_x b_y − a_y b_x.

### 2.2 Fläche (Satz von Green, eigene Herleitung)

Für eine geschlossene, stückweise glatte Kontur gilt A = ½∮(x dy − y dx) (Green; z. B. Bronstein, *Taschenbuch der Mathematik*, Kurvenintegrale). Der Beitrag eines Segments ist ½∫₀¹ B(t) × B′(t) dt. Einsetzen der Bernstein-Darstellung und Integrieren (Integrand ist ein Polynom 5. Grades) ergibt

```
a(P₀,P₁,P₂,P₃) = [ 6·P₀×P₁ + 3·P₀×P₂ + 1·P₀×P₃ + 3·P₁×P₂ + 3·P₁×P₃ + 6·P₂×P₃ ] / 20
```

Die vorzeichenbehaftete Fläche einer Kontur ist die Summe über ihre Segmente (positiv gegen den Uhrzeigersinn). Kontrollen: (a) für eine Strecke (Kontrollpunkte auf den Drittelpunkten) ergibt die Formel ½·P₀×P₃, also die Gaußsche Trapezformel; (b) **[gerechnet]** Zufallssegment (0,3|−1,2), (2,1|0,7), (−0,4|1,9), (1,5|2,2): Formel 1,0125000000000004, 3-Punkt-Gauß-Legendre 1,0124999999999997, Mittelpunktsregel mit 20 000 Stützstellen 1,01250000177. Dieselbe Formel steht (in anderer Schreibweise) bei Pomax, „A Primer on Bézier Curves“ (https://pomax.github.io/bezierinfo/), und folgt aus Sederberg, *Computer Aided Geometric Design – Course Notes*, Kap. 2 (https://scholarsarchive.byu.edu/facpub/1/).

Fläche einer Pfadform mit mehreren Konturen (gerade-ungerade, Abschnitt 7): A = Σ_c (−1)^tiefe(c)·|A_c|, tiefe(c) = Zahl der anderen Konturen, die einen Punkt von c enthalten.

### 2.3 Schwerpunkt

S_x = (1/A)·½∮x² dy, S_y = −(1/A)·½∮y² dx (Green). Der Integrand je Segment ist ein Polynom 8. Grades in t; die **5-Punkt-Gauß-Legendre-Regel** ist bis Grad 9 exakt (Abramowitz/Stegun 25.4.30, https://dlmf.nist.gov/3.5#v) und liefert damit den exakten Wert ohne Koeffiziententabelle. **[gerechnet]** Kreis aus vier Bögen: Schwerpunkt (−5·10⁻¹⁷, −4·10⁻¹⁷). Gebraucht wird der Schwerpunkt nur für Anzeige/Tests; Position und Drehpunkt einer Pfadform bleiben wie beim Polygon die Mitte der Hülle (`polygonFromPoints` in `src/core/scene/create.ts`).

### 2.4 Kreis aus vier kubischen Bögen (Referenzwerte)

Viertelbogen von (r, 0) nach (0, r) mit Kontrollpunkten (r, k·r), (k·r, r). Aus 2.2 folgt die geschlossene Fläche des Vollkreises **A(k) = r²·(2 + 12k/5 − 3k²/5)** (eigene Herleitung, **[gerechnet]** gegen die Summenformel: Übereinstimmung auf 16 Stellen).

| Konstante | k | A/r² | A/(πr²) − 1 | radiale Abweichung |
|---|---|---|---|---|
| klassisch 4/3·(√2 − 1) | 0,5522847498307935 | 3,142472332656507 | **+2,800·10⁻⁴** | 0 … +2,725·10⁻⁴ |
| Minimax (Mortensen) | 0,5519150244935106 | 3,141829942227422 | **+7,553·10⁻⁵** | ±1,9608·10⁻⁴ |

Alle Werte **[gerechnet]**; die radiale Abweichung ±0,019608 % der zweiten Zeile deckt sich mit S. Mortensen, „Approximate a circle with cubic Bézier curves“ (https://spencermortensen.com/articles/bezier-circle/). **Folge:** Ein Bézier-„Kreis“ ist kein Kreis. Tests prüfen Pfadflächen deshalb gegen A(k), nie gegen πr². „Ellipse in Pfad umwandeln“ nutzt k = 0,5519150244935106 und ändert die Fläche um +7,55·10⁻⁵ relativ – das muss in der Oberfläche als Näherung erkennbar sein (Abschnitt 8).

### 2.5 Hüllrechteck

Affine Invarianz: erst die Kontrollpunkte in Gebietskoordinaten drehen, dann je Achse die Nullstellen von B′(t) (quadratische Gleichung) in (0, 1) und die Endpunkte auswerten – exakt (Sederberg, Kap. 2). Die flächentreue Zerlegung (Abschnitt 3) ragt um höchstens ≈ 0,7·δ ≈ Δx/45 über die Kurve hinaus; die Rasterung sucht Formen ohnehin mit einem Rand von einer halben Teilzellen-Diagonale (`CpuRaster.culled`, `pad`), `changedRegion` mit einer Zelle Rand – das reicht.

### 2.6 Innen-Test und Abstand

Kein analytisches Abstandsfeld für Bézierkurven: Der nächste Punkt einer kubischen Kurve ist Nullstelle eines Polynoms 5. Grades (I. Quilez, „2D distance functions“, https://iquilezles.org/articles/distfunctions2d/, nennt für die quadratische Kurve bereits eine kubische Gleichung); in f32/WGSL wäre das je Teilzelle und Segment teuer und zwischen f32 und f64 unstetig (Task_06-Erfahrung: unstetige Wahl → Prozentabweichungen GPU ↔ CPU). Innen-Test und Abstand laufen deshalb überall auf der **zerlegten Kontur** (Abschnitt 3), mit derselben Kreuzungszahl wie `polygonSdf`.

## 3. Rasterung gekrümmter Kanten

### 3.1 Varianten

| Variante | Fläche | Aufwand | Urteil |
|---|---|---|---|
| Bézier-Abstandsfeld im Shader (Wurzelsuche 5. Grades) | wie Ellipse | hoch, f32-heikel, eigener CPU/GPU-Doppelbau | verworfen (2.6) |
| Zerlegung in Sehnen (Ecken auf der Kurve), Toleranz δ | systematisch zu klein: ΔA/A ≈ −(2/3)·δ·Umfang/A | einfach; für 10⁻⁴ braucht ein Kreis r = 5 Zellen ≈ 250, r = 50 Zellen ≈ 800 Kanten | verworfen (zu viele Kanten) |
| **Flächentreue Zerlegung** (gewählt) | exakt bis auf Rundung, bei jeder Toleranz | wie Sehnen, ein paar Zeilen mehr | gewählt |

Warum Sehnen schlecht sind **[gerechnet]**: Kreis r = 5 Zellen, δ = Δx/64 → 44 Kanten, ΔA/A = −3,4·10⁻³; gerastert −3,2·10⁻³. Das ist 15-mal schlechter als die vorhandene Ellipse (+2,1·10⁻⁴).

### 3.2 Zahl der Teilstücke (Wang-Schranke, eigene Herleitung)

Gleichmäßige Teilung von [0, 1] in n Stücke, Δt = 1/n. Lineare Interpolation hat den Fehler ≤ (Δt²/8)·max|B″| (Standardabschätzung der linearen Interpolation). B″(t) = 6(1−t)(P₀ − 2P₁ + P₂) + 6t(P₁ − 2P₂ + P₃) ist eine Konvexkombination, also |B″| ≤ 6M mit **M = max(|P₀ − 2P₁ + P₂|, |P₁ − 2P₂ + P₃|)**. Der Sehnenabstand bleibt ≤ δ für

```
n = max(n_min, ⌈ √( 3·M / (4·δ) ) ⌉)        (Strecke: M = 0 → n = 1)
```

Das ist die als „Wang's formula“ bekannte Schranke (G. Wang, 1984; wiedergegeben bei Sederberg, Course Notes, Abschnitt „Flatness“ sowie R. Levien, https://raphlinus.github.io/graphics/curves/2019/12/23/flatten-quadbez.html). Für gekrümmte Segmente gilt **n_min = 3** (sonst fehlen innere Ecken für 3.3), Obergrenze n ≤ 1024 je Segment.

### 3.3 Flächentreue Ecken (eigene Herleitung)

Zwischen zwei Sehnen-Ecken fehlt dem Polygon die Fläche zwischen Sehne und Kurve, in führender Ordnung (B′ × B″)·Δt³/12 (Parabelabschnitt). Verschiebt man die Ecke i um einen Vektor w_i, ändert sich die Polygonfläche um ½(V_{i+1} − V_{i−1}) × w_i ≈ Δt·B′(t_i) × w_i. Gleichsetzen ergibt w_i = −B″(t_i)·Δt²/12. Die inneren Ecken eines Segments sind also

```
V_i(λ) = B(t_i) − λ · B″(t_i) / (12 n²),   t_i = i/n,  i = 1 … n−1;     V_0 = P₀, V_n = P₃ (unverschoben)
```

- λ = 1 hebt den Flächenfehler in führender Ordnung auf (Kreis: Ecken um ⅔ der Pfeilhöhe nach außen). Weil die Endpunkte fest bleiben (Knoten bleiben Knoten, Ecken der Kontur bleiben scharf, Nachbarkörper stoßen exakt an), sind die beiden Randsehnen nur halb ausgeglichen – deshalb:
- **λ aus der Flächengleichung:** Die Fläche des offenen Linienzugs ½Σ V_i × V_{i+1} ist ein quadratisches Polynom in λ. Aus den drei Werten bei λ = −1, 0, 1 folgen die Koeffizienten; λ wird so gewählt, dass der Linienzug genau den Green-Beitrag a(P₀…P₃) aus 2.2 hat (Nullstelle näher an 1). Zulässig ist λ ∈ [0, 2]; sonst (oder ohne reelle Nullstelle) gilt λ = 1, bei Flächenabweichung < 10⁻¹⁸ (Segment ist praktisch gerade) λ = 0.
- Erwartung λ ≈ n/(n−1) (n−1 Ecken gleichen n Sehnen aus). **[gerechnet]** n = 3: λ = 1,60; n = 8: 1,12; n = 34: 1,035.

Eigenschaften **[gerechnet]** (Kreise r = 1…250 Δx, ein unregelmäßiger Testpfad mit Wendepunkten, Ecke und Strecke; δ = Δx/16 … Δx/256):

| Größe | Sehnen | flächentreu |
|---|---|---|
| Fläche Polygon gegen Green, relativ | −4,5·10⁻² … −7·10⁻⁵ | **≤ 1·10⁻¹⁵** |
| größter Abstand Polygon ↔ Kurve | 0,56 … 0,95 δ | **0,57 … 0,75 δ** |
| Kanten Kreis r = 5 / 50 / 250 Δx bei δ = Δx/32 | 32 / 96 / 212 | 32 / 96 / 212 |

Wendepunkte brauchen keine Sonderbehandlung (B″ wechselt das Vorzeichen, die Verschiebung mit).

### 3.4 Toleranz und Fehlerschranke der Rasterung

**δ = min(Δx, Δy)/32** (⅛ Teilzelle bei S = 4), je Form in lokalen Koordinaten (die Transformation skaliert nicht). Damit:

1. **Zerlegung:** Flächenfehler 0 (Rundung), Lagefehler der Kontur ≤ 0,75·δ ≈ Δx/43 – kleiner als die Auflösung einer Teilzelle (Δx/4) und in der Größenordnung, die das Halbebenen-Verfahren innerhalb einer Teilzelle ohnehin nicht sieht.
2. **Krümmungsfehler der Rasterung selbst (bestehend, eigene Herleitung):** Jede Teilzelle ersetzt die Kontur durch die Tangential-Halbebene. Zwischen Tangente und Kurve liegt je Teilzelle die Fläche ≈ κ·ℓ³/24 (ℓ = Sehnenlänge in der Teilzelle), summiert ≈ (h²/24)·∮|κ| ds mit der Teilzellenweite h = Δx/S. Für eine konvexe glatte Kontur ist ∮κ ds = 2π, also **ΔA ≈ +2π·h²/24 = 0,0164 Δx²** bei S = 4, unabhängig von der Größe (konvex: zu groß). **[gerechnet]** über `rasterizeScene`, je 12 Zufallslagen: Ellipse r = 2 / 5 / 20 Δx: ΔA/A = +1,31·10⁻³ / +2,09·10⁻⁴ / +1,30·10⁻⁵, das sind 0,0165 / 0,0164 / 0,0163 Δx² – die Formel trifft auf 1 %.
3. **Pfad gegen Ellipse [gerechnet]:** flächentreu zerlegter Vier-Bogen-Kreis, als Polygon gerastert, gegen A(k): r = 2 Δx: Mittel +1,04…1,36·10⁻³ (max 1,7·10⁻³); r = 5 Δx: +2,0·10⁻⁴ (max 3,0·10⁻⁴); r = 20 Δx: +1,3·10⁻⁵ (max 2,0·10⁻⁵) – **gleich der Ellipse**, und unabhängig von δ zwischen Δx/16 und Δx/256. Unregelmäßiger Testpfad (≈ 27 × 27 Zellen, eine Ecke, Wendepunkte): +1,9·10⁻⁵ (max 3,0·10⁻⁵); mit Sehnen −1,9·10⁻³.

**Zugesicherte Schranke (Testkriterium):** Für eine Pfadform mit kleinster Ausdehnung ≥ 10 Zellen gilt |A_Raster − A_Green|/A_Green ≤ 5·10⁻⁴ (wie Task_06: < 0,5 % mit Reserve Faktor 10); für glatte konvexe Konturen zusätzlich |A_Raster − A_Green| ≤ 0,03 Δx². Echte Ecken der Kontur tragen wie beim Polygon bis ≈ ¼ Teilzelle je Ecke bei (Task_06, 2.4). Die im Task-Text genannte Wunschgröße „Flächenfehler ≤ 10⁻⁴ der Zellfläche“ erfüllt die Zerlegung (exakt); die Rasterung insgesamt ist durch Punkt 2 begrenzt – das ist bestehendes Verhalten der Ellipse und kein Rückschritt.

Wärmequellen bleiben unabhängig davon exakt (Normierung auf die gerasterte Fläche, Task_06, Abschnitt 4).

### 3.5 Kosten

- Zerlegen: O(Kanten), f64 auf der CPU, je Form und δ zwischengespeichert (Schlüssel: Geometrieobjekt + δ; Verschieben/Drehen ändert nur `transform`, nicht die Zerlegung).
- Rastern: `polygonSdf` läuft je Teilzelle über alle Kanten der Form (nur innerhalb der Hülle). **[gerechnet, CPU-Referenz, Node 26, 512², Vieleck-Kreis r = 50 Zellen = Hülle 100 × 100 Zellen, vollständige Rasterung]:** 8 / 64 / 128 / 256 / 1024 Kanten → 172 / 344 / 509 / 861 / 2982 ms (Ellipse 149 ms). Das sind ≈ 2,8 ms je Kante und 10⁴ Zellen der Hülle, ≈ 11 ns je Kante und Abtastung. Ein Pfad dieser Größe hat bei δ = Δx/32 etwa 96 Kanten → ≈ +270 ms in der f64-Referenz (CPU-Modus: Gitter ≤ 256², Formen entsprechend kleiner; 50 × 50 Zellen und 70 Kanten ≈ 45 ms **[Schätzung]**).
- GPU **[Schätzung, zu messen]:** Messwerte Task_07 (RTX 4080 Laptop): Ziehen einer kleinen Form 512² 7,1 ms, 1024² 9,5 ms; Median der Übernahme in der App ≈ 2,6 ms (Task_09). Die Kantenschleife macht den Kernel für Pfadformen etwa (Kanten/4)-mal teurer als für ein Rechteck in derselben Hülle. **Budget:** `tests/browser/sim/raster/edit-latency.bench.test.ts` um einen Fall „Pfad mit ≈ 100 Kanten, Hülle 100 × 100 Zellen, 512²“ erweitern; Median ≤ 16 ms (ein Bild). Wird das Budget gerissen, kommt der **Zeilenband-Index** (3.6) dazu – erst dann.

### 3.6 Zeilenband-Index (nur bei Bedarf)

Kanten je Form in K waagerechte Bänder der lokalen v-Achse einsortieren (eine Kante steht in jedem Band, das ihr um r = halbe Teilzellen-Diagonale erweitertes v-Intervall berührt). Für einen Punkt mit lokalem v genügen die Kanten seines Bands: (a) die Kreuzungszahl braucht nur Kanten, die v überspannen; (b) liegt die wahre nächste Kante näher als r, steht sie im Band; liegt sie weiter weg, ist `halfPlaneCoverage` gesättigt (0 oder 1) und das Ergebnis hängt nur vom Vorzeichen ab. Das Ergebnis ist damit dasselbe wie ohne Index (in der Sättigung tragen Normalen nicht bei: Gewicht w(1−w)(1−c) = 0). Aufwand je Abtastung O(Kanten/K + Kanten im Band). Nicht Teil der ersten Umsetzung.

## 4. Formpuffer und Abstandsfeld für Pfade

- `compileShapes` (`src/sim/raster/shapes.ts`) zerlegt jede Pfadform mit δ aus dem Gitter des Dokuments und schreibt die **Kantenliste** in `vertices`: je Kante zwei Punkte (x₀, y₀, x₁, y₁), alle Konturen hintereinander; `V_OFF` = erster Punkt, `V_CNT` = Zahl der Punkte (= 2 × Kanten). `KIND.path = 3`. CPU und GPU bekommen dieselben Zahlen → derselbe Ablauf, keine Kurvenmathematik im Shader.
- `pathSdf` (`sdf.ts`) bzw. `path_sdf` (`raster.wgsl`): Schleife über Kanten e = 0 … V_CNT/2 − 1 mit a = Punkt 2e, b = Punkt 2e+1; Abstand zur nächsten Kante und Kreuzungszahl exakt wie in `polygonSdf`/`polygon_sdf` (Formel nach Quilez; die Paritätsregel ist von der Reihenfolge und Orientierung der Kanten unabhängig, also für mehrere Konturen und Löcher ohne Änderung gültig = Füllregel gerade-ungerade).
- Speicher: 16 Byte je Kante (f32). 64 Formen mit je 200 Kanten = 205 kB.
- `polygon` behält sein Layout (`KIND.polygon = 2`, Punktliste) – bestehende Szenen ändern kein Bit.
- Anstoßende Körper: Stoßen zwei Pfadformen mit **identischen** Segmenten (dieselben Kontrollpunkte, gleiche oder umgekehrte Richtung) aneinander, sind auch die zerlegten Kanten identisch, wenn die Zerlegung richtungssymmetrisch ist: t_i = i/n von P₀ aus und von P₃ aus ergeben dieselben Punkte nur, wenn die Auswertung symmetrisch formuliert ist. **Vorgabe:** Segment vor dem Zerlegen kanonisch orientieren (lexikographisch kleinerer Endpunkt zuerst), danach ggf. die Punktfolge umdrehen. Dann gilt die Task_06-Eigenschaft „keine Fuge“ (Restpolygon-Schnitt) auch für Kurven. Stoßen Kurve und Sehnen-Polygon o. Ä. nur näherungsweise aneinander, bleibt ein Spalt/eine Überlappung ≤ δ – das ist Geometrie des Nutzers, kein Rasterfehler.

## 5. Freihand: Glätten, Vereinfachen, Kurvenanpassung

### 5.1 Ablauf (alle Schwellen in Bildschirmpixeln, also unabhängig vom Zoom)

1. **Abtasten:** Zeigerpositionen der Geste sammeln; `PointerEvent.getCoalescedEvents()` nutzen, damit bei schnellen Strichen keine Punkte fehlen (https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/getCoalescedEvents). Nur der Zeiger, der die Geste begonnen hat; ein zweiter Finger bricht ab und wechselt wie bisher zu Pinch (`controller.ts`). Stiftdruck wird ignoriert. Kein Fangraster (Freihand).
2. **Zittern:** Punkt verwerfen, wenn er < 2 px vom letzten behaltenen entfernt ist (Touch-Rauschen liegt bei 1–2 px).
3. **Schließen:** Loslassen schließt immer (Körper sind geschlossen). Liegt das Ende ≤ 12 px (Touch 20 px) vom Anfang, wird es auf den Anfang gezogen; sonst verbindet eine Strecke Ende und Anfang.
4. **Überlappung am Schluss:** Schneidet der Strich sich selbst genau einmal und liegt der Schnitt zwischen einem Stück der ersten 15 % und einem Stück der letzten 15 % der Bogenlänge, werden die beiden überstehenden Enden abgeschnitten (typischer „Kringel“ beim Schließen).
5. **Vereinfachen:** Ramer–Douglas–Peucker mit ε = 1 px (U. Ramer, CGIP 1 (1972) 244–256, https://doi.org/10.1016/S0146-664X(72)80017-0; D. Douglas, T. Peucker, Cartographica 10 (1973) 112–122, https://doi.org/10.3138/FM57-6770-U75U-7727): behält den Punkt mit dem größten Abstand zur Sehne, wenn dieser > ε, rekursiv.
6. **Ecken:** An einem RDP-Punkt mit Richtungsänderung > 60° (Winkel zwischen ein- und auslaufender Sehne) entsteht ein Eckknoten; dort wird der Strich geteilt.
7. **Kurvenanpassung** je Teilstück auf den Punkten aus Schritt 2 (nicht den RDP-Punkten) nach P. J. Schneider, „An Algorithm for Automatically Fitting Digitized Curves“, *Graphics Gems* (1990) 612–626 (Originalcode: https://github.com/erich666/GraphicsGems/blob/master/gems/FitCurves.c): Sehnenlängen-Parametrisierung; Endtangenten aus den Nachbarpunkten; kleinste Quadrate für die zwei Tangentenlängen α₁, α₂ (2×2-System); größter Abstand > Toleranz → bis zu 4 Newton-Schritte der Parameter (u ← u − (B(u)−d)·B′(u) / (B′(u)² + (B(u)−d)·B″(u))), danach am schlechtesten Punkt teilen (Tangente dort aus den Nachbarn) und rekursiv weiter. **Toleranz 2 px** (Schneider rechnet mit dem quadrierten Abstand: 4 px²). Rückfall wie im Original: liefert das 2×2-System keine positiven α, gilt α = Sehnenlänge/3.
8. **Geschlossene glatte Kontur:** Ohne Ecken wird am Anfangspunkt geteilt, mit gemeinsamer Tangente aus den Nachbarpunkten beider Seiten (kein Knick am Start).
9. **Nach Welt:** Punkte ÷ Zoom (`screenToWorld`), Ursprung = Mitte der Hülle, Drehung 0.
10. **Prüfen:** gültiger Pfad (Abschnitt 7.3), kleinste Ausdehnung ≥ der bisherigen Mindestgröße (`minSize` im Controller). Sonst entsteht keine Form; Meldung per Toast (Selbstüberschneidung) bzw. stilles Verwerfen (zu klein, wie beim Rechteck).

### 5.2 Selbstüberschneidung: abweisen statt auflösen (Entscheidung)

Auflösen (z. B. Vereinigung nach der Nicht-Null-Regel) ändert die gezeichnete Form unvorhersehbar und braucht die Clipping-Bibliothek schon im Freihand-Werkzeug. Der häufige Fall (Kringel am Schluss) wird in Schritt 4 behandelt; alles andere wird abgewiesen, die Vorschau zeigt den Strich in der Fehlerfarbe. Das entspricht dem Polygon-Werkzeug (Task_07: kreuzende Punkte werden abgelehnt).

### 5.3 Bibliothek oder eigen

`fit-curve` (npm, MIT, 4,9 kB min, letzte Version 0.2.0 von 2022, Portierung von Schneiders Code) und `simplify-js` (BSD-2, 1 kB, 2022) wären nutzbar, sind aber klein, ungepflegt und decken Ecken/Schließen nicht ab. **Empfehlung: eigene Umsetzung** nach den Veröffentlichungen (≈ 250 Zeilen in `src/core/scene/fit.ts`, ohne DOM, mit Tests gegen bekannte Kurven) – keine neue Abhängigkeit. Schneiders Verfahren ist veröffentlicht; es wird nach dem Aufsatz umgesetzt, nicht kopiert.

### 5.4 Spline-Werkzeug und Knotentypen

- Zeichenstift-Verhalten (verbreitete Konvention der Vektorprogramme): Klick = Eckknoten (Strecke), Klicken-und-Ziehen = glatter Knoten, die Ziehrichtung setzt den auslaufenden Griff, der einlaufende ist gespiegelt. Schließen wie beim Polygon (Klick auf den Startknoten, Enter); Esc bricht ab, Rücktaste entfernt den letzten Knoten.
- „Automatisch glätten“ (für Touch, wo Ziehen unhandlich ist): Griffe aus den Nachbarknoten nach der Catmull-Rom-Umrechnung out_i = (p_{i+1} − p_{i−1})/6, in_i = −out_i (uniforme Catmull-Rom-Kurve als Bézier; E. Catmull, R. Rom 1974; Umrechnung z. B. Pomax, Primer, Abschnitt „Catmull-Rom“).
- Der Knotentyp wird **nicht gespeichert**, sondern aus den Griffen abgeleitet: beide null → Ecke; kollinear entgegengesetzt und gleich lang (relativ 10⁻⁹) → symmetrisch; kollinear entgegengesetzt → glatt; sonst → Ecke mit freien Griffen. Ziehen eines Griffs an einem symmetrischen/glatten Knoten führt den Gegengriff mit; Alt bricht die Kopplung.
- Kurve einfügen: Teilen eines Segments bei t per de Casteljau (exakt, die Form ändert sich nicht; Sederberg, Kap. 2). Knoten löschen: Nachbarsegmente durch eines ersetzen (Griffe der Nachbarn bleiben) – die Form ändert sich, das ist gewollt.

## 6. Boolesche Operationen

### 6.1 Exakt auf Kurven oder auf zerlegten Konturen?

Exakte Bézier-Boolesche-Operationen (Kurvenschnitte, Sonderfälle bei Berührung und Deckungsgleichheit) sind fehleranfällig; die verfügbaren Bibliotheken sind groß oder schwer zu prüfen (Tabelle). Polygon-Clipping auf Ganzzahlen ist dagegen robust und gut getestet. **Entscheidung:** Clipping auf zerlegten Konturen, danach **Kurven aus den Ursprungssegmenten zurückgewinnen** (6.4) – so bleiben Spline-Knoten überall erhalten, wo keine neue Schnittstelle entsteht.

### 6.2 Bibliotheken (Stand 2026-12-03, npm-Registry und bundlephobia abgefragt)

| Paket | Version, zuletzt geändert | Lizenz | Größe min / gzip | Abh. | Urteil |
|---|---|---|---|---|---|
| **`clipper2-ts`** (https://github.com/countertype/clipper2-ts) | 3.0.0, 2026-12-02 | BSL-1.0 | 111 kB / 30,6 kB | 0 | **gewählt**: Portierung von Clipper2 (A. Johnson; Vatti-Verfahren, Ganzzahlen, „numerically robust“), gegen dessen Referenztests geprüft, ES-Modul, aktiv gepflegt; `PolyTree64` (Löcher), `ZCallback64` (Marken), Füllregeln EvenOdd/NonZero |
| `clipper2-wasm` | 0.4.0, 2026-05 | BSL-1.0 | WASM ≈ 1,2 MB entpackt | 1 | schneller, aber WASM-Laden in PWA/Tauri/MCP zusätzlich; unnötig für wenige Formen |
| `clipper2-js` | 1.2.4, 2024-01 | BSL-1.0 | – | 1 | älterer Port, nicht mehr gepflegt |
| `polygon-clipping` | 0.15.7, 2023-12 | MIT | 27,6 kB / 8,7 kB | 2 | Gleitkomma (Martinez-Familie); README nennt Schleifengrenzen gegen Rundungsfehler; seit 2023 ohne Version |
| `polyclip-ts` | 0.16.8, 2024-12 | MIT | 42 kB / 14,8 kB | 2 (`bignumber.js`) | Nachfolger von `polygon-clipping` (Turf 7); kein Marken-Rückruf, keine Baumausgabe |
| `martinez-polygon-clipping` | 0.9.1, 2026-11 | MIT | 19 kB / 6,6 kB | 3 | Gleitkomma, bekannte Sonderfälle bei deckungsgleichen Kanten |
| `@velipso/polybool` | 2.0.11, 2024-09 | 0BSD | 30 kB / 8,8 kB | 1 | Gleitkomma mit Epsilon |
| `paper` (paper.js) | 0.17.0, 2026-11 | MIT | 345 kB / 122 kB | 0 | Boolesche Operationen direkt auf Bézierpfaden (`unite`, `subtract`, `intersect`), aber groß, auf Canvas/DOM-Projektmodell ausgelegt, Robustheit laut Änderungsprotokoll fallweise nachgebessert |
| `flo-boolean` | 6.0.5, 2026-10 | MIT | 9,9 MB entpackt | 8 | exakte Bézier-Operationen, sehr große Abhängigkeitskette |
| `pathkit-wasm` (Skia) | 1.0.0, 2025-04 | BSD-3 | WASM | 0 | Skia-PathOps, WASM, experimentell |

Quellen: `npm view <paket>` und https://bundlephobia.com am 2026-12-03; Clipper2-Dokumentation https://www.angusj.com/clipper2/Docs/Overview.htm (Ganzzahlen, Füllregeln, Ausgabe: Außenkonturen gegen, Löcher im Uhrzeigersinn; „Solutions may contain touching polygons“); B. R. Vatti, „A generic solution to polygon clipping“, CACM 35 (1992) 56–63, https://doi.org/10.1145/129902.129906; F. Martínez, A. J. Rueda, F. R. Feito, Computers & Geosciences 35 (2009) 1177–1185, https://doi.org/10.1016/j.cageo.2008.08.009.

**Lizenz:** Boost Software License 1.0 ist eine freizügige Lizenz ohne Copyleft; sie verlangt den Lizenztext nur bei Weitergabe von Quelltext. Mit MIT/Apache-2.0 des Projekts verträglich. Nach `npm install clipper2-ts`: `npm run licenses` (erzeugt `THIRD_PARTY_LICENSES.md`), Eintrag in `docs/architecture.md` (Tech-Stack).

**Beim Start prüfen (nicht verifiziert, nur aus Typdefinition `dist/index.d.ts` und README abgeleitet):** genaue Signatur von `ZCallback64` und ob Z-Werte originaler Ecken unverändert im Ergebnis stehen; Verhalten von `booleanOpWithPolyTree`; Hinweis der README zu `BigInt` und älteren Terser-Versionen (Vite 8/Rolldown betrifft das voraussichtlich nicht – Produktions-Build testen).

### 6.3 Ablauf einer Operation

1. Alle beteiligten Formen in **Gebietskoordinaten** bringen und zerlegen: Rechteck (4 Ecken), Polygon (Punkte), Ellipse (als Pfad aus vier Bögen, 2.4, dann wie Pfad), Pfad (flächentreu, 3.3) mit der gitterunabhängigen Toleranz **δ_B = 10⁻⁴ · D** (D = Diagonale der gemeinsamen Hülle der Operanden).
2. **Ganzzahl-Raster:** Koordinate → round(x/q) mit q = max(Breite, Höhe des Gebiets) · 2⁻³⁰ (≈ 10⁻⁹ der Gebietsgröße; Beträge < 2³¹ auch für Formen, die über das Gebiet hinausragen bis zum Doppelten; Clipper verlangt |x| < 2⁵³). Rundungsfehler ≤ q/2: relativer Flächenfehler ≲ 10⁻⁹.
3. Operation paarweise: Ergebnis ← op(Ergebnis als „subject“, nächste Form als „clip“), Füllregel **EvenOdd** (jede Form ist für sich gerade-ungerade gefüllt; die Füllregel wirkt je Menge getrennt – deshalb nie mehrere überlappende Formen gemeinsam als „subject“ übergeben, das ergäbe XOR).
4. Ergebnis als Baum (`PolyTree64`) lesen; Konturen mit |Fläche| < 8·q·Umfang (Splitter aus Rundung an anstoßenden Kanten) verwerfen.
5. Kurven zurückgewinnen (6.4), in lokale Koordinaten legen (Ursprung = Mitte der Hülle, Drehung 0), als Pfad prüfen (7.3).
6. Leeres Ergebnis (z. B. Schnitt ohne Überlappung, Abziehen von allem) → Fehler „Ergebnis ist leer“, Dokument unverändert.

**Anstoßende Körper:** Zwei Formen mit einer gemeinsamen Kante haben nach Schritt 2 identische Ganzzahl-Koordinaten (außer wenn zwei um 1 ulp verschiedene Werte genau über eine Rundungsgrenze fallen – dann entsteht ein Splitter der Breite q, den Schritt 4 entfernt). Die Vereinigung zweier anstoßender Rechtecke ist ein Rechteck (Clipper entfernt kollineare Ecken). Test in 8.4.

### 6.4 Kurven zurückgewinnen

- Jede zerlegte Ecke trägt eine Marke z = Segmentnummer · 2048 + i (i = Index der Ecke im Segment, 0 … n; Segmentnummern laufen über alle Operanden; Strecken-Ecken z = −1). Neue Schnittpunkte bekommen im Z-Rückruf z = −2.
- Im Ergebnis werden Läufe aufeinanderfolgender Ecken desselben Segments mit lückenlos auf- oder absteigendem i zu **einem** Kurvenstück: Teilkurve des Ursprungssegments über [i_a/n, i_b/n] per de Casteljau (exakt; in absteigender Richtung umgedreht). Die Endpunkte sind die **unverschobenen** Kurvenpunkte B(i/n).
- An einem Schnittpunkt X (z = −2) zwischen einem Lauf auf Segment A und einem auf Segment B: Startwerte t_A, t_B aus der Lage von X auf den beteiligten Sehnen, dann 2D-Newton für B_A(t_A) = B_B(t_B) (Jacobi-Matrix aus B′_A, −B′_B). Konvergiert er in ≤ 8 Schritten auf < 10⁻¹² · D und bleibt in den Nachbar-Teilintervallen, enden beide Kurvenstücke exakt im Schnittpunkt. Sonst (streifender Schnitt, |B′_A × B′_B| klein) bleibt X ein Eckknoten, der mit Strecken an die Nachbarecken angeschlossen ist.
- **Sicherung:** Fläche des zurückgewonnenen Pfads (Green, 2.2) gegen die Fläche des Clipper-Polygons: Abweichung > 10⁻⁶ relativ oder ungültiger Pfad → Rückfall auf das reine Polygonergebnis (nur Strecken). Die Operation liefert in jedem Fall ein gültiges, flächenrichtiges Ergebnis; verloren gehen im Rückfall nur die Knoten.
- Größenordnung ohne Rückgewinnung: Vereinigung zweier Kreise ≈ 300 Knoten (δ_B = 10⁻⁴·D) – für die Knotenbearbeitung unbrauchbar und im Teilen-Link ≈ 5 000 Zeichen je Form (Grenze 32 000, `MAX_SHARE_CHARS`). Mit Rückgewinnung: 6–8 Knoten.

### 6.5 Bedeutung der Operationen (Vorschlag, Nutzerentscheidung offen)

| Operation | Ergebnis | Eigenschaften | Eingangskörper |
|---|---|---|---|
| Vereinigen | Fläche aller ausgewählten Körper | Material, Rolle, Name, Anfangstemperatur und Platz in der Zeichenreihenfolge vom **obersten** | werden ersetzt |
| Abziehen | unterster ausgewählter Körper minus alle anderen | vom untersten | alle werden ersetzt (die abgezogenen verschwinden) |
| Schnittmenge | gemeinsame Fläche | vom obersten | werden ersetzt |
| Trennen | je Außenkontur (mit ihren Löchern) ein Körper | vom Ausgangskörper, IDs neu | wird ersetzt |

Umsetzung als **`batch`-Kommando** aus `deleteShape` … und `addShape` (`src/core/scene/commands.ts`): Das Inverse fügt die Eingangskörper mit ihren Indizes wieder ein – Undo stellt den Ausgangszustand bitgleich her, ohne neuen Kommandotyp. Die ID des Ergebnisses: `path-N` (`nextShapeId`).

Physikalischer Hinweis für die Kurzanleitung: Für die Wärmeleitung verhalten sich zwei überlappende Körper **gleichen Materials** schon heute wie ihre Vereinigung (Rasterung in Zeichenreihenfolge). Vereinigen ändert die Rechnung nur bei Rollen (eine Wärmequelle über die Gesamtfläche statt zwei) und bei der Bedienung. Abziehen ist dagegen neu: Im Loch erscheint, was darunter liegt (Hintergrund oder tiefere Körper).

### 6.6 Konturversatz (Offset) – Unterbau für Task_31

Die Aufarbeitung `docs/research/Task_31-behaelter-fuellung.md` (Abschnitt 3.6) braucht für Behälter aus Polygonen und Pfadformen eine nach innen versetzte Kontur (Erosion um die Wanddicke t). Das war bei der Bibliothekswahl ein Kriterium: Von den Kandidaten in 6.2 bringen nur die Clipper-Abkömmlinge einen Versatz mit (`inflatePaths`, `ClipperOffset`, `JoinType`, `EndType` stehen in `dist/index.d.ts` von `clipper2-ts` 3.0.0); `polygon-clipping`, `polyclip-ts`, `martinez` und `polybool` haben keinen.

**Entscheidung:** Task_23 liefert die **Kernfunktion** mit Tests, aber keine Oberfläche und kein API-Kommando (Behälter-Bedienung ist Task_31):

```ts
// src/core/scene/boolean.ts
/** Versetzt die Kontur(en) der Form um `delta` (m; > 0 nach außen, < 0 nach innen), runde Verbindungen.
 *  Ergebnis in Gebietskoordinaten, gerade-ungerade; leer, wenn die Form ganz verschwindet. */
export function offsetContours(shape: Shape, delta: number, opts?: { arcTolerance?: number }): WorldContour[];
```

- Ablauf: Form wie in 6.3 zerlegen (δ_B) und auf das Ganzzahl-Raster legen → `inflatePaths(paths, delta/q, JoinType.Round, EndType.Polygon, …, arcTolerance/q)` → Baum lesen, Splitter verwerfen → Strecken-Konturen. Löcher werden von Clipper mitbehandelt (ein Versatz nach innen vergrößert Löcher); zerfällt die Form, entstehen mehrere Konturen.
- **Fehlerschranke:** Bogentoleranz (größter Abstand Sehne ↔ Kreisbogen an runden Verbindungen), Standard `arcTolerance = |delta|/100` (Vorgabe aus Task_31: Pfeilhöhe ≤ 1 % der Wanddicke), dazu δ_B der Eingangszerlegung und q/2 Rundung. Die Bögen sind einbeschrieben, die Fläche also um höchstens (2/3)·arcTolerance·Bogenlänge zu klein bzw. (innen) zu groß.
- **Keine Kurvenrückgewinnung:** Die Parallelkurve einer Bézierkurve ist keine Bézierkurve (Sederberg, Course Notes, Kap. „Offset Curves“); das Ergebnis besteht aus Strecken. Für Task_31 genügt das (die Füllung ist eine abgeleitete, nicht von Hand bearbeitete Kontur). Soll der Nutzer versetzte Konturen später bearbeiten, kann `fitCubics` (Abschnitt 5) sie nachträglich glätten – nicht Teil von Task_23.
- Nach innen versetzte gerade Kanten bleiben exakt parallel (Miter an konvexen Ecken ist bei Erosion die Regel; `JoinType.Round` wirkt nur an einspringenden Ecken) – Rechteck-Behälter ergeben exakt das Rechteck aus Task_31, 3.2.

Testorakel (eigene Herleitung über die Steiner-Formel A(K ⊕ B_t) = A + U·t + π·t² für konvexe K; R. Schneider, *Convex Bodies: The Brunn–Minkowski Theory*, Kap. 4): siehe 8.4.

## 7. Modell für Löcher und mehrere Teile

### 7.1 Entscheidung: eine Form, mehrere Konturen, gerade-ungerade

| Kriterium | eine Form mit Konturen (gewählt) | mehrere Formen |
|---|---|---|
| Loch | eigene Kontur, im Loch gilt, was darunter liegt | nicht darstellbar (ein „Lochkörper“ müsste das Darunterliegende nachbilden) |
| Wärmequelle | eine Leistung P über die gesamte sichtbare Fläche – `assemble.ts` normiert je Quelle über alle Zellen des Slots, unabhängig vom Zusammenhang | P müsste von Hand nach Flächen aufgeteilt werden |
| feste Temperatur | ein Wert für alle Teile | mehrere Werte zu pflegen |
| Auswahl, Material, Undo | ein Objekt | Gruppierung nötig (nicht im Umfang) |
| Rasterung | Kreuzungszahl über alle Kanten (Abschnitt 4), keine Sonderfälle | – |

Gerade-ungerade statt Nicht-Null: braucht keinen Umlaufsinn (passt zu „Umlaufsinn beliebig“ beim Polygon), ist die Regel des vorhandenen Paritätstests und in SVG `fill-rule="evenodd"` direkt darstellbar.

Folgen je Rolle:

- **Wärmequelle:** unverändert exakt P (Task_06, Abschnitt 4), auch bei mehreren Teilen und Löchern. Leistungsdichte = P / sichtbare Fläche.
- **Feste Temperatur:** unverändert (Zellen mit Anteil ≥ ½).
- **Ventilator:** wirkt wie bei Polygon/Ellipse über das **umschreibende Rechteck** der lokalen Hülle (`sceneFans` in `src/sim/flow-scene.ts`) – bei Formen mit Loch oder mehreren Teilen also auch im Loch und zwischen den Teilen. Das ist für einen Ventilator selten sinnvoll: Inspector-Hinweis und Satz in der Kurzanleitung; keine Modelländerung.
- **Strahlung/Sonne:** Jede Kontur liefert Flächenstücke; ob ein Stück strahlt und wohin die Normale zeigt, entscheidet `buildPatches` schon heute durch Abtasten beider Seiten (`clear(inner) !== clear(outer)`, `outward`), nicht über den Umlaufsinn. Innere Konturen (Lochränder) werden damit von selbst eigene Strahlungsflächen. Anzupassen ist nur `outline` (mehrere Schleifen) und `inPolygon` (Parität über alle Schleifen). Als Kontur dient dieselbe Zerlegung wie für die Rasterung (δ = h/32; Kantenlängen ≈ 0,5–2,5 Zellen, also im Bereich der Ellipse mit Kanten ≤ ¼ Stücklänge) – Raster und Strahlungsflächen liegen deckungsgleich (Abtastabstand in `buildPatches`: 0,25·h ≫ δ).

### 7.2 Dateiformat (Vorschlag)

```json
{ "kind": "path", "contours": [ [ [x, y], [x, y, ix, iy, ox, oy], … ], … ] }
```

- Je Kontur eine Liste von Knoten in Umlaufreihenfolge, die Kontur ist geschlossen (letzter → erster). Knoten: `[x, y]` (Eckknoten ohne Griffe) oder `[x, y, ix, iy, ox, oy]` mit den Griffen **relativ zum Knoten** (einlaufend, auslaufend), m, lokal.
- Segment von Knoten i nach i+1: P₀ = p_i, P₁ = p_i + out_i, P₂ = p_{i+1} + in_{i+1}, P₃ = p_{i+1}. Sind beide Griffe null, ist es eine Strecke.
- Kompakt (wichtig für den Teilen-Link) und im Stil von `polygon.points`. Typ: `{ kind: "path"; contours: readonly (readonly PathNode[])[] }`, `PathNode = readonly [number, number] | readonly [number, number, number, number, number, number]`.
- `transform` wie beim Polygon: Position = Ursprung der Knoten, Drehung um ihn.
- **Version:** Empfehlung **kein Versionssprung**. Begründung: Die Regel in `docs/scene-format.md` verlangt einen Sprung nur, wenn alte Dateien ungültig werden oder Bedeutungen sich ändern; `depth`, `sensors`, `flow`, `sun`, `radiation`, Rolle `fan` kamen ebenso additiv dazu. Ältere Programmstände lehnen eine Datei mit `path` ab („geometry.kind: muss …“), aber nur solche Dateien; mit Versionssprung könnten sie **keine** neu gespeicherte Datei mehr lesen. Alternative (Version 2 mit leerer Migration) steht als offene Frage im Task.

### 7.3 Gültigkeit (Prüfung in `validate.ts`)

1. 1 … 64 Konturen; je Kontur ≥ 2 Knoten, bei genau 2 Knoten mindestens ein gekrümmtes Segment; insgesamt ≤ 2048 Knoten; alle Zahlen endlich; Knoten haben 2 oder 6 Zahlen.
2. Kein Segment der Länge null (P₀ = P₃ und beide Griffe null).
3. **Einfachheit auf der Prüfzerlegung:** Sehnenzerlegung (ohne Versatz) mit δ_V = 2⁻¹² · D (D = Diagonale der Hülle der Kontrollpunkte). Keine zwei nicht benachbarten Kanten – auch verschiedener Konturen – kreuzen sich echt oder liegen kollinear übereinander; **Berührung in einem Punkt ist erlaubt** (Clipper-Ergebnisse können sich berühren, 6.2; für die Paritätsregel unschädlich). Vorfilter über Hüllrechtecke der Segmente, damit der Test nicht quadratisch in der Kantenzahl läuft.
4. Fläche jeder Kontur ≠ 0, Gesamtfläche (2.2) > 0.
5. Fehlermeldungen mit Pfad wie bisher (`scene.shapes[3].geometry.contours[1][4]: …`).

Grenze: Ein Pfad, der bei δ_V gültig ist, kann sich in der gröberen Rasterzerlegung (δ = h/32) an Engstellen < 2δ selbst berühren; die Paritätsregel macht daraus einen Splitter „außen“ der Größe der Überlappung (≪ eine Teilzelle) – kein Absturz, Fehler unter der Auflösung des Gitters.

## 8. Testorakel mit Sollwerten

### 8.1 Geometrie (`tests/unit/core/scene/path.test.ts`)

| Orakel | Sollwert | Toleranz |
|---|---|---|
| Green-Formel, Zufallssegment aus 2.2 | 1,0125 | 1·10⁻¹⁵ abs |
| Strecke als Kubik | ½·P₀×P₃ | 1·10⁻¹⁵ rel |
| Vier-Bogen-Kreis r = 1, k = 4/3(√2−1) | 3,142472332656507 = 2 + 12k/5 − 3k²/5 | 1·10⁻¹⁴ |
| Vier-Bogen-Kreis r = 1, k = 0,5519150244935106 | 3,141829942227422; gegen π: +7,553·10⁻⁵ | 1·10⁻¹⁴; 1·10⁻⁸ |
| radiale Abweichung, k = 0,5519150244935106 | max |r − 1| = 1,9608·10⁻⁴ | 1·10⁻⁷ |
| Schwerpunkt Viertelkreis-Sektor (Bogen + 2 Strecken, k wie oben) | A = 0,7854574855568556, S_x = S_y = 0,4244210772549866 | 1·10⁻¹³ |
| Rechteck a × b als Pfad aus 4 Strecken | a·b, Hülle exakt | 1·10⁻¹⁵ rel |
| Kreisring: zwei Konturen r = 2 und r = 1 (beliebiger Umlaufsinn) | 3·A(k) | 1·10⁻¹⁴ rel |
| Hülle des Vier-Bogen-Kreises unter Drehung 0,3 rad | [−r_max, r_max]² mit r_max ≤ 1,000196 | Hülle ⊇ 20 000 Kurvenpunkte, Überstand ≤ 1·10⁻¹² |
| Zerlegung flächentreu: Fläche Polygon = Green | Kreise r ∈ {1, 5, 50, 250}, Testpfad mit Wendepunkt/Ecke/Strecke, δ ∈ {1/16, 1/64, 1/256} | 1·10⁻¹² rel |
| Zerlegung Lage: Abstand Polygon ↔ Kurve (dichte Abtastung) | ≤ δ (gemessen ≤ 0,75 δ) | – |
| Zerlegung Kantenzahl, Kreis r = 5 / 50 / 250 bei δ = 1/32 | 32 / 96 / 212 | ± 4 (Rundung von n) |
| Zerlegung symmetrisch: Segment vorwärts = umgekehrtes Segment rückwärts | identische Punkte | bitgleich |
| Segment teilen (de Casteljau) bei t = 0,3 | beide Teile zusammen: gleiche Fläche, B(0,3) ist Knoten | 1·10⁻¹⁵ |
| Prüfung weist ab: Acht (kreuzende Kurven), deckungsgleiche Konturen, Kontur mit 1 Knoten, NaN, Länge-null-Segment, > 2048 Knoten | Fehler mit Pfad | – |
| Prüfung lässt zu: Loch berührt Außenkontur in einem Punkt | gültig | – |

### 8.2 Rasterung (`tests/unit/sim/raster/path.test.ts`, `tests/browser/sim/raster/raster-gpu.test.ts`)

| Orakel | Kriterium |
|---|---|
| Pfadform (Vier-Bogen-Kreis r ∈ {5, 20} Zellen; Testpfad ≈ 27 × 27 Zellen), 30 Zufallslagen und -drehungen, Fläche = Σ Quellenanteil · Zellfläche gegen Green | \|rel\| ≤ 5·10⁻⁴ (erwartet +2,0·10⁻⁴ bzw. +1,3·10⁻⁵ bzw. +1,9·10⁻⁵) |
| glatte konvexe Kontur: A_Raster − A_Green | 0 … 0,03 Δx² (erwartet 0,0164 Δx²) |
| Pfad aus 4 Strecken = Rechteck, gleiche Lage/Drehung | alle 13 Felder gleich der Rechteckform bis 1·10⁻¹² (anderer SDF-Weg, gleiche Geometrie) |
| Pfad aus Strecken = `polygon` mit denselben Punkten | alle Felder bis 1·10⁻¹² |
| zellbündiges Quadrat mit zellbündigem quadratischem Loch (Pfad, 2 Konturen), 10 × 10 minus 4 × 4 | exakt 84 Zellen (< 1·10⁻¹²), Lochzellen = Hintergrund |
| zwei Pfadformen mit gemeinsamem Kurvensegment (Kreis, entlang einer S-Kurve geteilt) | Σ Anteile beider Formen je Zelle = Anteil des ungeteilten Kreises, < 1·10⁻¹² (keine Fuge) |
| inkrementell = vollständig nach Verschieben/Knotenänderung einer Pfadform | bitgleich (CPU und GPU) |
| GPU ↔ f64 für eine Szene mit Pfad, Loch und Nachbarkörpern | Task_06-Toleranzen je Feld (Research Task_06, Abschnitt 6) |
| alle v1-Beispiel- und Galerieszenen | Rasterfelder bitgleich zum Stand vor dem Task (Vergleich gegen vorab gespeicherte Prüfsummen) |
| Wärmequelle auf Pfad mit Loch und zwei Teilen, teils verdeckt | Σ q·V = P, rel. < 1·10⁻¹² |

### 8.3 Physik (`tests/unit/sim/...`, f64-Referenzlöser; GPU als Zusatz im Browser-Projekt)

**Kreisring, stationäre radiale Leitung** (Lehrbuchlösung der Zylinderwand, z. B. Incropera/DeWitt, *Fundamentals of Heat and Mass Transfer*, Kap. 3.3; VDI-Wärmeatlas, Abschnitt E1): T(r) = T₁ + (T₂ − T₁)·ln(r/r₁)/ln(r₂/r₁), Q′ = 2πk(T₁ − T₂)/ln(r₂/r₁).

Szene: Gebiet 0,12 m × 0,12 m, Gitter 256², Mittelpunkt (0,06 | 0,06). Unten: Rechteck über das ganze Gebiet, feste Temperatur T₂ = 293,15 K. Darüber: **Pfadform Ring** aus zwei Vier-Bogen-Konturen r₂ = 0,05 m und r₁ = 0,02 m, k = 50 W/(m·K), ohne Rolle. Darüber: Ellipse r₁ = 0,02 m, feste Temperatur T₁ = 353,15 K. Ränder adiabat.

| Größe | Sollwert | Toleranz (vorläufig, beim Umsetzen kalibrieren und dann festschreiben) |
|---|---|---|
| Q′ = 2π·50·60/ln 2,5 | **20 571,6 W/m** | 2 % (Dirichlet-Zellen sind binär, Task_06 Abschnitt 7: Fehler 1. Ordnung in h) |
| T(r = 0,035 m) = 353,15 − 60·ln 1,75/ln 2,5 | **316,506 K** | 0,3 K, Mittel über 8 Winkel |
| Konvergenz 128² → 256² | Fehler von Q′ sinkt | Faktor ≥ 1,5 |
| dieselbe Szene mit Ring als „Ellipse r₂ unter Ellipse r₁“ (bestehende Geometrie) | Q′ gleich | 0,1 % (prüft, dass der Pfad nichts verschlechtert) |

Der Bézier-Ring weicht radial um ≤ 2·10⁻⁴ vom Kreis ab; Einfluss auf Q′ ≲ 2·10⁻⁴/ln 2,5 ≈ 2·10⁻⁴ relativ, weit unter der Toleranz.

**Energiebilanz Freiformquelle:** Pfadform (Testpfad, ein Loch) als Wärmequelle P = 100 W/m in adiabatem Gebiet, Referenzlöser: Energiezuwachs = P·t, rel. < 1·10⁻¹² (wie Task_06).

### 8.4 Boolesche Operationen (`tests/unit/core/scene/boolean.test.ts`)

| Fall | Sollfläche | Toleranz |
|---|---|---|
| Quadrate [0,1]² und [0,5; 1,5]×[0; 1]: Vereinigung / Schnitt / A − B | 1,5 / 0,5 / 0,5 | 1·10⁻⁸ |
| anstoßende Quadrate [0,1]² und [1,2]×[0,1]: Vereinigung | 2, **eine** Kontur mit 4 Knoten, keine Löcher | 1·10⁻⁸ |
| Quadrat 2 × 2 minus mittiger Vier-Bogen-Kreis r = 0,5 (k = 0,5519150244935106) | 4 − 0,7854574855568556 = **3,2145425144431444**; 2 Konturen; Lochkontur hat 4 gekrümmte Segmente (Kurven erhalten) | 1·10⁻⁶ rel |
| zwei Vier-Bogen-Kreise r = 1, Mittelpunktabstand 1: Schnitt / Vereinigung | Kreislinse 2π/3 − √3/2 = 1,2283697; 2π − 1,2283697 = 5,0548156 (echte Kreise; Bézier weicht ≈ 10⁻⁴ ab) | 5·10⁻⁴ rel; zusätzlich **exakt**: A(∪) + A(∩) = 2·A(k), rel. 1·10⁻⁶ |
| beliebige Paare (20 Zufallspaare aus Rechteck, Ellipse, Polygon, Pfad, gedreht) | A(A ∪ B) = A(A) + A(B) − A(A ∩ B); A(A − B) = A(A) − A(A ∩ B) | 1·10⁻⁶ rel |
| Kurvenrückgewinnung: Vereinigung zweier Kreise | ≤ 10 Knoten, alle Segmente gekrümmt, Schnittpunkte liegen auf beiden Ursprungskurven (< 1·10⁻⁹) | – |
| getrennte Körper vereinigen | eine Form mit 2 Konturen (mehrteilig); „Trennen“ ergibt wieder zwei Formen gleicher Fläche | 1·10⁻¹² |
| Schnitt ohne Überlappung | Fehler „leer“, Dokument unverändert | – |
| Undo nach jeder Operation | Dokument `toEqual` Ausgangsdokument (Formen, Reihenfolge, IDs) | exakt |
| Rasterprobe: Fläche(gerastertes Ergebnis) gegen Green-Fläche des Ergebnisses | wie 8.2 | 5·10⁻⁴ |
| Versatz: Rechteck 0,10 × 0,06 m, delta = −0,004 m | Rechteck 0,092 × 0,052 m, Fläche **4,784·10⁻³ m²**, 4 Knoten | 1·10⁻⁸ rel |
| Versatz: dasselbe Rechteck, delta = +0,004 m (runde Ecken) | Steiner: 6·10⁻³ + 0,32·0,004 + π·0,004² = **7,330265·10⁻³ m²** | −1·10⁻⁴ … 0 rel (Bögen einbeschrieben, arcTolerance = 4·10⁻⁵ m) |
| Versatz: Vier-Bogen-Kreis r = 0,05 m, delta = −0,004 m | zwischen π·0,046²·(1 − 4·10⁻⁴) und π·0,046²·(1 + 4·10⁻⁴) = 6,6476·10⁻³ m² ± 4·10⁻⁴ | (Bézier-Abweichung 2·10⁻⁴ radial) |
| Versatz: L-förmiges Polygon nach innen | Fläche = analytisch aus den versetzten Kanten (einspringende Ecke: Viertelkreis-Zwickel t²(1 − π/4) fehlt) | 1·10⁻⁴ rel |
| Versatz größer als die halbe Breite | leeres Ergebnis | – |
| Versatz einer Hantel (zwei Kreise mit dünnem Steg) nach innen | zwei Konturen | – |

### 8.5 Freihand und Kurvenanpassung (`tests/unit/core/scene/fit.test.ts`, `tests/unit/ui/editor/…`)

| Orakel | Kriterium |
|---|---|
| RDP: Punkte auf einer Geraden mit Rauschen < ε | 2 Punkte bleiben; Rechteckspur → 4 Ecken ± Start |
| Anpassung an 200 Abtastpunkte eines Kreises r = 100 px | ≤ 6 Segmente, größter Abstand der Kurve zu den Punkten ≤ 2 px, Fläche innerhalb 1 % von πr² |
| Anpassung an Abtastpunkte einer bekannten kubischen Kurve (ohne Rauschen) | 1 Segment, Abstand ≤ 0,5 px |
| Quadratspur mit 1 px Rauschen | 4 Eckknoten (± 3 px), Kanten gerade oder Pfeilhöhe ≤ 2 px |
| Spur mit Kringel am Schluss | gültiger Pfad, Enden abgeschnitten |
| Achter-Spur | abgewiesen, keine Form, kein Kommando |
| Zoom 0,5× und 4× mit derselben Bildschirmspur | gleiche Knotenzahl, Weltkoordinaten skaliert (Toleranz unabhängig vom Zoom) |
| Geste Maus und Touch im Controller | genau ein `addShape`, eine Undo-Stufe; während der Geste nur Vorschau |

## 9. Auswirkungen auf bestehende Module

| Datei | Funktion | Änderung |
|---|---|---|
| `src/core/scene/types.ts` | `Geometry` | Variante `path`, Typ `PathNode` |
| `src/core/scene/path.ts` (neu) | – | `segmentsOf`, `cubicArea`, `pathArea`, `pathCentroid`, `pathBounds`, `flattenPath(g, δ)` (flächentreu, Cache), `flattenChords`, `splitSegment`, `isValidPath`, `pathFromEllipse`, `pathFromPolygon`/`pathFromRect` |
| `src/core/scene/geometry.ts` | `shapeArea`, `shapeBounds` | Fälle `path` (delegieren an `path.ts`); `switch` ist dank Typ erschöpfend → der Compiler zeigt alle Stellen |
| `src/core/scene/validate.ts` | `geometry()` | Zweig `path` nach 7.3, Fehlermeldung der Arten ergänzen |
| `src/core/scene/serialize.ts`, `share.ts` | – | keine Logikänderung (Empfehlung ohne Versionssprung); Tests Rundreise/Link |
| `src/core/scene/create.ts` | – | `pathFromWorldContours` (Ursprung = Mitte der Hülle) |
| `src/core/scene/fit.ts` (neu) | – | `simplifyRdp`, `fitCubics` (Schneider), `strokeToPath` |
| `src/core/scene/boolean.ts` (neu) | – | `booleanShapes(doc, ids, op) → Command` (batch), `splitShape`, `offsetContours` (6.6, für Task_31); einzige Stelle mit `clipper2-ts` |
| `src/sim/raster/shapes.ts` | `KIND`, `compileShapes` | `path: 3`, Kantenliste, δ aus `doc.grid`/`doc.domain` |
| `src/sim/raster/sdf.ts`, `raster.wgsl` | `shapeSdf` / `shape_sdf` | `pathSdf` / `path_sdf` (Kantenliste) |
| `src/sim/raster/raster-cpu.ts`, `raster-gpu.ts`, `region.ts`, `assemble.ts` | – | keine Logikänderung erwartet (`rasterKey` enthält `geometry` bereits; Hülle über `shapeBounds`) – durch Tests bestätigen |
| `src/sim/radiation/model.ts` | `outline`, `inPolygon`, `sceneSampler`, `buildPatches` | `Outline.loops` (mehrere Schleifen), Parität über alle Schleifen, Kantenschleife je Schleife |
| `src/sim/sun/beam.ts` | – | nutzt `sceneSampler` → folgt automatisch; Test mit Lochform |
| `src/sim/flow-scene.ts` | `sceneFans` | lokale Hülle für `path` (gemeinsame Hilfsfunktion `localBox` statt dreifacher Kopie) |
| `src/sim/balance.ts` | `minCellsAcrossBodies` | lokale Hülle für `path` |
| `src/ui/editor/shape-ops.ts` | `localBox`, `containsPoint`, `resizeShape` | Fälle `path` (Skalieren = Knoten und Griffe affin skalieren, exakt); neue Knotenoperationen in `node-ops.ts` (neu): verschieben, einfügen, löschen, Segment gerade ↔ gekrümmt, Griff ziehen, Typ ableiten |
| `src/ui/editor/controller.ts` | `Tool`, Gesten | Werkzeuge `freehand`, `spline`; Knotenmodus für die ausgewählte Form; je Geste ein Kommando (`updateShape` mit `geometry`) |
| `src/ui/components/FieldView.svelte` | `outline()` | SVG-`path` mit `C`-Befehlen und `fill-rule="evenodd"`; Knoten- und Griffanzeige |
| `src/ui/components/Inspector.svelte`, `App.svelte` | – | Anzeige Pfad (Knoten, Konturen, Fläche), Aktionen Vereinigen/Abziehen/Schnitt/Trennen/In Pfad umwandeln; Mehrfachauswahl prüfen (siehe Risiken) |
| `src/api/catalog.ts` | `geometryOf`, `shape.add` | `kind: "path"` mit `contours` in Weltkoordinaten; neue Kommandos `shape.union`, `shape.subtract`, `shape.intersect`, `shape.split`; `docs/api.md` neu erzeugen |
| `docs/` | – | `scene-format.md` (Form, Satz „keine Bézier-Kanten in v1“ ersetzen), `architecture.md`, `user-guide.md`, `design.md`, `testing.md` falls neue Testdateien-Muster |

## 10. Risiken und Grenzen

1. **Umfang:** Modell + Rasterung + drei Werkzeuge + Boolesche Operationen + Design-Abnahme sind drei bis vier Arbeitspakete; siehe Aufteilungsvorschlag im Task.
2. **Mehrfachauswahl:** Vereinigen braucht mehrere ausgewählte Körper. Ob der Editor eine Mehrfachauswahl hat, ist beim Start zu prüfen (`EditorController`, `selectedId` in `FieldView.svelte` deutet auf Einzelauswahl) – sonst ist sie Teil des Tasks (Design!) oder die Operation läuft als „mit Körper darunter vereinigen“.
3. **Kurvenrückgewinnung** ist der anspruchsvollste eigene Teil; durch die Flächensicherung (6.4) kann sie nie ein falsches Ergebnis liefern, nur im Rückfall viele Knoten.
4. **GPU-Kosten** der Kantenschleife sind nicht gemessen (3.5); Ausweg Zeilenband-Index (3.6).
5. **Bézier-Kreis ≠ Kreis:** „In Pfad umwandeln“ ändert die Fläche einer Ellipse um +7,6·10⁻⁵; Boolesche Operationen mit Ellipsen ebenso. Dokumentieren (Kurzanleitung), Wärmequellen bleiben exakt.
6. **Krümmungsfehler der Rasterung** (+0,0164 Δx² je konvexer glatter Kontur) besteht schon für Ellipsen; kleine Freiformen (2 Zellen) haben ≈ 0,1 % Flächenfehler, mit Ecken mehr (Task_06: einige Prozent bei 1–3 Zellen).
7. **Prüf- und Rasterzerlegung unterscheiden sich** (7.3): Engstellen unter 2δ können in der Rasterung verschmelzen.
8. **Teilen-Link:** Pfade mit vielen Knoten (Rückfall der Booleschen Operation, lange Freihandstriche) nähern sich der 32 000-Zeichen-Grenze; Knotengrenze 2048 je Form begrenzt das, die bestehende Meldung „als Datei speichern“ greift.
9. **Ältere Programmstände** (installierte PWA 1.0) lehnen Dateien mit Pfadformen ab – mit verständlicher, aber technischer Meldung.
10. **Nicht geprüft:** Details der `clipper2-ts`-Schnittstelle (6.2), Verhalten mit `HEAT2D_WEBGPU=swiftshader` (Schleifenlänge im Shader), MCP-Build (`npm run build:mcp`) mit der neuen Abhängigkeit.

## Quellen

- Recherchebericht `reports/Energy2D Nachfolger Recherche und Plan.md` (enthält zu Splines, Freihand und Booleschen Operationen nichts Verwertbares; ausgewertet 2026-12-03) und `docs/research/Task_06-szenenmodell-rasterung.md`, `docs/research/Task_16-flaechenstrahlung.md`.
- T. W. Sederberg: *Computer Aided Geometric Design – Course Notes*, BYU, https://scholarsarchive.byu.edu/facpub/1/ – Bézierkurven, de Casteljau, Hülle, Flachheit (Wang).
- Pomax: „A Primer on Bézier Curves“, https://pomax.github.io/bezierinfo/ – Fläche, Extrema, Catmull-Rom-Umrechnung.
- R. Levien: „Flattening quadratic Béziers“, https://raphlinus.github.io/graphics/curves/2019/12/23/flatten-quadbez.html – Einordnung der Wang-Schranke.
- S. Mortensen: „Approximate a circle with cubic Bézier curves“, https://spencermortensen.com/articles/bezier-circle/.
- P. J. Schneider: „An Algorithm for Automatically Fitting Digitized Curves“, in A. Glassner (Hrsg.), *Graphics Gems*, Academic Press 1990, 612–626; Code https://github.com/erich666/GraphicsGems/blob/master/gems/FitCurves.c.
- U. Ramer (1972), https://doi.org/10.1016/S0146-664X(72)80017-0; D. H. Douglas, T. K. Peucker (1973), https://doi.org/10.3138/FM57-6770-U75U-7727.
- A. Johnson: Clipper2, https://www.angusj.com/clipper2/Docs/Overview.htm; Portierung https://github.com/countertype/clipper2-ts; B. R. Vatti (1992), https://doi.org/10.1145/129902.129906; Martínez/Rueda/Feito (2009), https://doi.org/10.1016/j.cageo.2008.08.009.
- I. Quilez: „2D distance functions“, https://iquilezles.org/articles/distfunctions2d/.
- NIST DLMF 3.5 (Gauß-Quadratur), https://dlmf.nist.gov/3.5.
- F. P. Incropera, D. P. DeWitt: *Fundamentals of Heat and Mass Transfer*, Kap. 3.3 (Zylinderwand).
- Eigene Herleitungen: Green-Formel je Segment (2.2), A(k) (2.4), flächentreue Ecken und λ (3.3), Krümmungsfehler der Halbebenen-Rasterung (3.4), Zeilenband-Argument (3.6), Kurvenrückgewinnung (6.4), Versatz-Orakel über die Steiner-Formel (6.6, 8.4).
