# Task_80 – Konturen glätten: gerade Linien und saubere Kurven statt Zickzack

Aufarbeitung vor dem Code (Roadmap-Regel „Research vorab“). Ziel: Aus einer verrauschten Pixelkontur (Marching
Squares auf KI-Maske, Pinsel- oder Schwellenfeld, Live-Wire-Weg, Freihand) eine Pfadkontur mit **wenigen** Knoten,
**echten Geraden**, **G1-stetigen** Kurven und **scharfen Ecken** machen. Format v1 bleibt unverändert (kubische
Bézier-Knoten; Strecke = beide Griffe null).

## 1. Warum die bisherige Kontur zackt

`vectorizeContour(c, tol)` (Task_45) passt mit Toleranz `tol` = Detailgrad (Standard 1 px) Schneider-Kurven an die
Iso-Kontur an. Das Rauschen einer Maskenkante liegt bei Fotos bei ± 0,5 … 1 px; mit 1 px Toleranz folgt die
Anpassung jedem Ausreißer, die Teilungstangenten an den Schneider-Spaltpunkten stammen aus nur zwei Nachbarpunkten
(rauschanfällig) und Ecken werden auf einer einzigen Skala (Spanne 2·tol) gesucht. Ergebnis: viele kurze Stücke,
Richtungssprünge an „glatten“ Knoten, leicht gewellte Geraden.

## 2. Bausteine aus der Literatur

### 2.1 Ecken auf verrauschten Konturen (Krümmung über Skalen)

- **Teh & Chin (1989)** bestimmen für jeden Punkt eine eigene Stützregion und unterdrücken dann Nicht-Maxima
  der Signifikanz (Krümmung). Kernaussage: Die Qualität hängt an der Wahl der **Stützregion (Skala)**; das Verfahren
  ohne Parameter ist aber rauschempfindlich.
  Quelle: C.-H. Teh, R. T. Chin, „On the Detection of Dominant Points on Digital Curves“, IEEE PAMI 11(8):859–872,
  1989 – https://researchportal.hkust.edu.hk/en/publications/on-the-detection-of-dominant-points-on-digital-curves/
- **IPAN99 (Chetverikov & Szabó 1999)**: Ecke = Stelle, an der ein Dreieck mit Schenkellängen zwischen d_min und
  d_max und Öffnungswinkel ≤ α_max in die Kurve passt; danach Nicht-Maximum-Unterdrückung im Fenster d_max. Zwei
  Durchläufe, einfache Parameter in Pixeln.
  Quelle: D. Chetverikov, Zs. Szabó, „A Simple and Efficient Algorithm for Detection of High Curvature Points in
  Planar Curves“ – https://homepages.inf.ed.ac.uk/rbf/CVonline/LOCAL_COPIES/CHETVERIKOV2/index.html,
  https://eprints.sztaki.hu/2046/

**Übernommen:** IPAN-artiger Winkel über Sehnen der Bogenlänge s vor/hinter dem Punkt, aber auf **zwei Skalen**
(s und 2s, s = max(4 px, 2·tol)). Eine echte Ecke dreht auf beiden Skalen um ≥ θ_E; Rauschen (± 1 px) dreht
nur auf der kleinen Skala nennenswert (atan(2/s)), eine Verrundung mit Radius r nur auf der großen (Bogenlänge
2s/r). Nicht-Maxima-Unterdrückung im Fenster ± s. **θ_E = 35°** (Fahrzeug: Scheibe/Haube ≈ 30…50°, Rad-Karosserie
≥ 60°; Rauschen auf Skala 2s < 15°).

### 2.2 Gerade Abschnitte (Total-Least-Squares, RANSAC-Gedanke)

- **Douglas–Peucker (1973)** liefert das gröbste Polygon mit Abweichung ≤ ε; lange Kanten markieren Geraden-
  Kandidaten. D. H. Douglas, T. K. Peucker, Cartographica 10(2):112–122, 1973 –
  https://doi.org/10.3138/FM57-6770-U75U-7727
- **Total-Least-Squares-Gerade** (Hauptachse der Kovarianz) ist der ML-Schätzer für isotropes Rauschen senkrecht
  zur Kante; RANSAC (Fischler & Bolles 1981, https://doi.org/10.1145/358669.358692) begründet das
  Annahmekriterium „alle Punkte innerhalb der Toleranz“ (Konsensmenge) statt eines Residuen-Mittels.
- **Potrace (Selinger 2003)** wählt das Polygon mit **minimaler Kantenzahl** unter der Bedingung, dass jede Kante
  die Pixelpfade innerhalb ½ px umschließt, und entscheidet danach je Ecke zwischen Ecke und Kurve (Parameter α);
  zu viele Ecken → polygonal, zu wenige → zu rund. P. Selinger, „Potrace: a polygon-based tracing algorithm“, 2003 –
  https://potrace.sourceforge.net/potrace.pdf

**Übernommen:** Douglas–Peucker mit ε = tol auf dem Abschnitt zwischen zwei Ecken; Kanten ab der Mindestlänge
L_min = max(20 px, 4·tol) sind Geraden-Kandidaten; benachbarte Kanten werden zusammengefasst, solange eine
TLS-Gerade passt. Angenommen wird eine Gerade nur, wenn **alle** Punkte ≤ tol von ihr liegen, der Bogentest
(mittleres gegen äußere Drittel ≤ 0,25·tol) besteht und sie nicht Flachstück eines Bogens ist (`onArc`: Kåsa-Kreis
über den verlängerten Lauf mit Residuum ≤ tol und Pfeilhöhe > 0,25·tol → verworfen; nachgeschärft bei der
Umsetzung, weil Radläufe sonst in kurze Geraden zerfielen). Eine Gerade, die tangential in eine Kurve übergeht, wird an nicht-eckigen
Enden um min(L/4, 3·tol) gekürzt, damit der Übergang als Kurve mit vorgegebener Tangente (G1) gerechnet wird. Jede
Kurve mit Pfeilhöhe ≤ tol über der Kante ist im Rahmen der Toleranz gerade – das ist gewollt („schön gerade“).

### 2.3 Bézier-Anpassung mit G1-Stetigkeit

- **Schneider (1990)**: kubische Bézier per kleinsten Quadraten bei **vorgegebenen Endtangenten**, Newton-
  Reparametrisierung, Teilung am Punkt größter Abweichung mit gemeinsamer Tangente → G1 an den Teilungsknoten.
  P. J. Schneider, „An Algorithm for Automatically Fitting Digitized Curves“, Graphics Gems I, 1990, S. 612–626 –
  https://dl.acm.org/doi/10.5555/90767.90941 (Code: https://github.com/erich666/GraphicsGems/blob/master/gems/FitCurves.c)
- Potrace optimiert danach die **Segmentzahl** (Zusammenfassen benachbarter Kurvenstücke, solange die Abweichung
  bleibt) – „Glättungsterm“ in Form einer Strafe je Segment.

**Übernommen:** vorhandenes `fitCubics` (Schneider) um Endtangenten erweitert (`fitCubicsTangent`). Vor der
Anpassung werden die Kurvenpunkte entlang der Bogenlänge mit einem Gauß-Kern σ = 0,75·tol geglättet (Umsetzung; Entwurf σ = tol/2) (Enden fest) –
dadurch stammen die Teilungstangenten nicht mehr aus dem Rauschen. Schrumpfung eines Kreises durch die Glättung
σ²/(2r): bei σ = 1 px, r = 30 px 0,02 px, vernachlässigbar. Stücke unter 3 px (außer an Ecken) werden durch
Neuanpassung mit 1,5-facher Toleranz vermieden (Segmentstrafe à la Potrace, vereinfacht).

### 2.4 Kreisbögen (Radläufe, Räder)

- Algebraischer Kreis-Fit nach **Kåsa (1976)** (lineare kleinste Quadrate in x² + y² + Dx + Ey + F = 0), für
  Bögen ab ≈ 30° ausreichend genau; Pratt/Taubin verbessern kurze Bögen.
  I. Kåsa, IEEE Trans. Instrum. Meas. IM-25(1):8–14, 1976 – https://doi.org/10.1109/TIM.1976.6312298;
  N. Chernov, „Circular and Linear Regression“, CRC 2010 (Überblick) – https://people.cas.uab.edu/~mosya/cl/
- Bogen → kubische Stücke ≤ 90° mit k = 4/3·tan(θ/4) (vorhanden: `arcCubics`, Task_73).

**Übernommen:** Ein gekrümmter Abschnitt (zwischen Ecken bzw. Geraden) wird als Kreisbogen ausgegeben, wenn der
Bogen durch Anfang, Mitte, Ende (`arcThrough3`) alle Punkte radial ≤ tol trifft (in der Eckzone neben einer Ecke
≤ 2·tol, weil die Ecklage dort um bis zu tol springen kann), mindestens 30° überstreicht und
– wo eine Nachbargerade die Tangente vorgibt – höchstens 3° von ihr abweicht (sonst Knick an einem glatten
Knoten). Eine Kontur ohne Ecke und ohne Gerade wird zuerst als Vollkreis (Kåsa) versucht.

### 2.5 Toleranz relativ zur Auflösung

Rauschen einer Maskenkante liegt in **Arbeitspixeln** (Iso-Kontur auf dem Arbeitsbild, lange Seite ≤ 1024 px);
die Toleranz wird daher in Arbeitspixeln angegeben (wie der Detailgrad). Für Fahrzeugfotos mit ≈ 600…1000 px
Fahrzeuglänge liegt ein ruhiger Kompromiss bei **tol ≈ 1,5…2 px** (≈ 0,2 % der Länge): kleiner folgt dem Rauschen,
größer schneidet Spiegel/Antenne/Radkontur ab. Für vorhandene Formen (`shape.smooth`) ist die Toleranz eine Länge
im Modell; die Fläche ändert sich höchstens um ≈ Toleranz × Umfang (jeder Punkt der neuen Kontur liegt ≤ tol von
der alten).

## 3. Verfahren (umgesetzt in `src/core/trace/smooth.ts`)

1. Geschlossenen Linienzug auf Schritt h = min(1, tol/2) px entlang der Bogenlänge neu abtasten.
2. Ecken auf zwei Skalen (2.1); mit `corners: false` keine.
3. Abschnitte zwischen Ecken (ohne Ecke: der Umlauf; ohne Ecke und Gerade: Vollkreis oder geschlossener Schneider).
4. Je Abschnitt Geraden-Kandidaten (2.2), Ecklage = Schnitt der Ausgleichsgeraden zweier anstoßender Geraden
   (≤ 2·tol + 2 px vom erkannten Punkt); zwischen Gerade und Kurve Schnitt der Geraden mit dem Kåsa-Kreis über
   s…12s der Kurvenseite (nur bei Residuum ≤ tol), sonst Lot auf die eine Gerade, sonst erkannter Punkt.
   Ein Bogen bis 3° über k·90° bleibt bei k Bézier-Stücken (`arcPieces`), damit die Knotenzahl monoton bleibt.
5. Lücken zwischen Geraden/Ecken: Kreisbogen (2.4) oder Schneider mit Endtangenten (2.3).
6. Flächensicherung: weicht die Fläche um mehr als 0,5·tol·Umfang + 0,5 px² ab oder wird die Kontur ungültig, fällt
   die Kontur auf `vectorizeContour` zurück.

## 4. Testorakel (aus den Quellen abgeleitet)

| Orakel | Schranke | Begründung |
|---|---|---|
| Rechteck 200 × 120 px gerastert, ± 0,7 px Rauschen | genau 4 Strecken, Ecken ≤ 0,5 px, alle Griffe null | TLS-Gerade mittelt n ≈ 100 Punkte: Fehler σ/√n ≪ 0,5 px; Eck-Schnittpunkt zweier Geraden |
| Kreis r = 50 px, ± 0,7 px Rauschen | ≤ 8 Segmente, radial ≤ 0,5 px | Kåsa-Fit über 314 Punkte; Bézier-Viertelkreis radial 2,7·10⁻⁴·r |
| Halbkreis (Radlauf) auf Gerade | Gerade + Bogen, Übergang ≤ 1 px vom Sollpunkt, Bogen radial ≤ 0,5 px | Übergang ist eine 90°-Ecke (beide Skalen) |
| synthetisches Auto (`photo-fixtures.ts`, Szene A) | ≤ 60 Knoten, d̄ ≤ 1 px, max ≤ 2,5 px; an glatten Knoten Richtungssprung ≤ 20°, Stücke ≥ 3 px außer an Ecken | Toleranz 1,5 px + Glättung |
| Regler | Knotenzahl monoton fallend in tol | größere Toleranz → DP-Polygon gröber, Schneider teilt seltener |
| Kantenfang entlang gerader Bildkante | genau eine Strecke | DP + TLS-Gerade |
| `shape.smooth` | Undo stellt Original her; |ΔA| ≤ tol × Umfang | Hausdorff-Abstand ≤ tol |
