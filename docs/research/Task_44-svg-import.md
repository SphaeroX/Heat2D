# Task_44: SVG-Import als Formen

Aufarbeitung zu Task_44. Eigene Herleitung, kein Energy2D-Quelltext, Test-SVGs selbst geschrieben. Quellen:
W3C, *Scalable Vector Graphics (SVG) 1.1 (Second Edition)*, 2011 – Kap. 7 (Koordinatensysteme, `viewBox`,
`preserveAspectRatio`, `transform`), Kap. 8 (Pfaddaten-Grammatik), Kap. 9 (Grundformen), Kap. 11.3 (Füllregeln),
Anhang F.6 („Elliptical arc implementation notes“); W3C *SVG 2* (Abschnitt Pfaddaten, Grundformen als
äquivalente Pfade); W3C *CSS Values and Units Level 3* (absolute Längen, 1 in = 96 px = 2,54 cm = 72 pt = 6 pc);
OWASP *XML External Entity Prevention Cheat Sheet*; A. Riškus, „Approximation of a cubic Bézier curve by circular
arcs and vice versa“, ITC 35 (2006) (Fehler des Bézier-Kreisbogens); Task_23-Aufarbeitung
([`Task_23-freiform-splines.md`](Task_23-freiform-splines.md), Abschnitte 2, 5, 6, 7).

## 1. Parser: eigener Leser statt Bibliothek

**Befund:** Kandidaten für XML (`fast-xml-parser`, `saxes`, `txml`) und Pfaddaten (`svgpath`,
`svg-path-parser`, `path-data-parser`) sind MIT/ISC-lizenziert und klein, lösen aber nur einen Teil
(Elementbaum bzw. Pfadbefehle); Stil-Vererbung, `use`, Transformationsketten, Einheiten und Bögen → Bézier
bleiben eigene Arbeit. Das Sicherheitsverhalten (DTD, Entitäten, Schranken) hinge vom Bibliotheksstand ab.
`DOMParser` ist im Kern verboten (kein DOM in `src/core/`, Unit-Tests in Node).

**Entscheidung per Delegation:** eigener kleiner Leser in `src/core/scene/import/` – XML-Teilmenge ohne DTD
(Elemente, Attribute in `"`/`'`, Kommentare, CDATA, Verarbeitungsanweisungen überspringen, die fünf
vordefinierten Entitäten und numerische Zeichenreferenzen), Pfaddaten-Grammatik nach SVG 1.1 Kap. 8.3.9
(Zahlen ohne Trenner `M0.5.5`, Exponenten, Flags ohne Trenner `a1 1 0 104 4`). Keine neue Abhängigkeit.

## 2. Bögen → kubische Bézierkurven

Endpunkt- → Mittelpunkt-Parametrisierung nach Anhang F.6.5: Radien |rx|, |ry|; Λ = x₁′²/rx² + y₁′²/ry²; ist
Λ > 1, werden beide Radien mit √Λ skaliert (F.6.6). rx = 0 oder ry = 0 oder gleiche Endpunkte → Strecke bzw.
weglassen (F.6.2). Mittelpunkt, Startwinkel θ₁ und Δθ nach F.6.5.4–6 (Δθ nach `sweep-flag` auf (−2π, 0] bzw.
[0, 2π) gelegt).

Aufteilung in n = ⌈|Δθ|/(π/2)⌉ Teilbögen (≤ 90°); je Teilbogen φ: Kontrollpunkte P₁ = P₀ + k·r·t₀,
P₂ = P₃ − k·r·t₁ mit k = 4/3·tan(φ/4) (am Einheitskreis, danach mit rx, ry, Drehung und Mittelpunkt abgebildet).

**Fehlerschranke:** Radialer Fehler eines Teilbogens mit Winkel φ am Einheitskreis: maximal
e(φ) ≈ 2,73·10⁻⁴·(φ/(π/2))⁶ (Riškus 2006; für φ = 90° ist das der Wert des Vier-Bogen-Kreises aus Task_23,
Abschnitt 2.4, |r(t) − 1| ≤ 2,7·10⁻⁴). Für Ellipsen gilt die Schranke relativ zu max(rx, ry). Flächenorakel
daher nie πr², sondern A(k)·r² (Task_23, 2.4) bzw. A(k)·a·b für Ellipsen; Halbkreis mit 2 Teilbögen = A(k)·r²/2.

`circle`/`ellipse` werden wie in Task_23 als vier Bögen mit K_CIRCLE (Minimax-Konstante 0,55192, radial
±1,96·10⁻⁴) übernommen (identisch zu `pathFromEllipse`); `rect` mit `rx`/`ry` (SVG 1.1 Kap. 9.2: fehlt einer,
gilt der andere; begrenzt auf halbe Breite/Höhe) als vier Strecken + vier Viertelbögen mit K_CIRCLE → Fläche
w·h − (4 − A(K_CIRCLE))·rx·ry. Bogenbefehle `A` nutzen k = 4/3·tan(φ/4) (für φ = 90° die klassische Konstante
0,55228, A = 3,14247 je Einheitskreis). A(k) = 2 + 12k/5 − 3k²/5 (Task_23, 2.4).

Quadratische Kurven exakt: Q₁ = P₀ + 2/3·(Q − P₀), Q₂ = P₃ + 2/3·(Q − P₃). `S`/`T`: Spiegelung des letzten
Kontrollpunkts nur, wenn der Vorgänger C/S bzw. Q/T war (sonst aktueller Punkt).

## 3. Transformationen, Einheiten, `viewBox`

- `transform`-Liste von links nach rechts verketten (M = M₁·M₂·…), Eltern vor Kind; `rotate(a, cx, cy)` =
  translate·rotate·translate⁻¹; `skewX(a)` = [1 tan a; 0 1]. Affine Abbildung ist auf Bézier-Kontrollpunkten
  exakt (Bézierkurven sind affin invariant) – Bögen werden vorher in kubische Teilbögen zerlegt, danach
  abgebildet (eine gedrehte Ellipse bleibt so exakt im Rahmen von Abschnitt 2).
- Flächenfaktor |det M| = |ad − bc|: `rotate` und `skewX` erhalten die Fläche, `scale(2,3)` ×6.
- **Einheiten** (CSS Values 3): px = 1/96 in, in = 2,54 cm, cm = 10 mm, pt = 1/72 in, pc = 12 pt; einheitenlos =
  px. Am äußeren `svg`: Hat es `width`/`height` mit absoluter Einheit und eine `viewBox`, gilt
  1 Nutzereinheit = width/vbWidth (bzw. Höhe) in dieser Einheit; ohne `viewBox` sind Nutzereinheiten px. `%` am
  äußeren `svg` bedeutet „keine absolute Größe“. Typische Exporte: Inkscape `width="210mm"` + `viewBox` in mm
  (wahre Größe möglich), Illustrator/Figma px ohne Bezug zur Wirklichkeit (wahre Größe = 96 px/in, für
  Maschinenbauteile selten sinnvoll).
- `preserveAspectRatio` (Standard `xMidYMid meet`): s = min(sx, sy) bei `meet`, max bei `slice`, `none` →
  sx, sy getrennt; Versatz nach Ausrichtung. Für den Import zählt nur der Maßstab je Nutzereinheit und die
  Lage im Darstellungsrahmen; abgeschnitten wird nicht (Abschnitt 8).

**Entscheidung per Delegation:** Standard „ins Gebiet einpassen“ (10 % Rand, Seitenverhältnis erhalten), das
Bezugsmaß-Feld ist mit dem daraus folgenden Wert vorbelegt; „wahre Größe“ nur, wenn die Datei absolute Einheiten
hat. Lage: Mitte des Gebiets (Standard) oder Boden (Zeichnung steht auf dem unteren Rand, z. B. Auto auf der
Straße).

**y-Spiegelung:** SVG hat y nach unten, das Gebiet y nach oben. Welt = (x·s + tx, −y·s + ty); die Spiegelung
kehrt den Umlaufsinn um, was für gerade-ungerade bedeutungslos ist, für nonzero aber konsistent für alle
Konturen eines Elements gilt (Vorzeichen der Umlaufzahl kehrt sich um, ihr Betrag nicht) – die Füllregel bleibt
gültig.

## 4. Füllregeln → Heat2D-Pfadformen

Heat2D-Pfade sind gerade-ungerade und überschneidungsfrei (`validatePath`). Jedes gefüllte Element wird mit
clipper2-ts normalisiert: Union des Elements mit sich selbst unter seiner Füllregel (`FillRule.NonZero` bzw.
`EvenOdd`) → PolyTree → Außenkonturen mit Löchern; Inseln in Löchern werden eigene Teile (wie `groups` in
`boolean.ts`). Die Kurvenrückgewinnung aus Task_23 (Marken z = Segment·2048 + i, Kreuzungstabelle) bleibt
unverändert und liefert die Bézierstücke zurück; scheitert sie (Flächenabweichung > 10⁻⁴), fällt die Gruppe auf
Strecken zurück (Hinweis). Neue Exporte in `boolean.ts` (bleibt einzige clipper2-Stelle): `normalizeFill`
(Konturen mehrerer Elemente einer Materialgruppe, je mit eigener Füllregel → normalisiert → NonZero-Union der
Elemente) und `strokeOutline` (Strich als Wand).

Orakel (Sollwerte geschlossen, unabhängig vom Code):

- zwei konzentrische Quadrate a = 20, b = 10, gleicher Umlaufsinn: nonzero → 400, evenodd → 300; gegenläufig
  → beide 300.
- Pentagramm mit Umkreisradius R (Punkte P_k = R·(sin(4πk/5), cos(4πk/5)) in Zeichenreihenfolge): Innenfünfeck
  hat den Umkreisradius r = R·cos(72°)/cos(36°). Fläche des regelmäßigen Fünfecks mit Umkreisradius ρ:
  F(ρ) = (5/2)·ρ²·sin 72°. Stern (nonzero) = 5·Zacke + Fünfeck; die Zacken sind gleichschenklige Dreiecke mit
  Basis = Seite des Innenfünfecks s = 2r·sin 36° und Spitze bei R: Zackenfläche = ½·s·(R − r·cos 36°).
  evenodd = 5·Zacke (Fünfeck ist Loch, Umlaufzahl 2).
- Acht (Kontur kreuzt sich selbst) → zwei Teile, gültig nach `validatePath`.
- Splitter: Clipper-Splitterschwelle aus Task_23 (|A| < 8·q·Umfang) plus Mindestfläche des Imports
  (Standard (Zellweite/4)², Warnung mit Anzahl).

**Überdeckung zwischen Elementen (Entscheidung per Delegation):** Zeichenreihenfolge bleibt (spätere Formen
liegen oben, wie die SVG-Malreihenfolge). Die Rasterung (`src/sim/raster/`) schreibt Formen in
Dokumentreihenfolge mit Teilzellen-Anteilen; die obere Form ersetzt den überdeckten Anteil der unteren – das ist
das gewünschte Verhalten (Fenster über Karosserie). Keine automatische Subtraktion: Sie bringt keinen Gewinn für
Leitung/Konvektion und vergrößert Knotenzahl und Teilen-Link. Innerhalb einer Materialgruppe werden die Elemente
vereinigt (eine Fläche gleichen Materials, keine inneren Kanten).

## 5. Vereinfachung

Ziel: wenige Knoten bei garantierter Formtreue.

- **Reine Polygonkonturen** (SVG `polygon`/`polyline`/`L`-Ketten, Treppenkonturen aus Task_45): Ramer–
  Douglas–Peucker (`simplifyRdp`, geschlossen: an den zwei am weitesten auseinander liegenden Punkten
  aufgeteilt). Hausdorff-Abstand zur Eingangskontur ≤ ε (Eigenschaft des Verfahrens).
- **Konturen mit Kurven:** bleiben unverändert (Kurven exakt erhalten). Nur wenn die Grenzen
  (`MAX_PATH_NODES` = 2048, `MAX_CONTOURS` = 64 je Form) überschritten sind: Sehnenzerlegung (δ = ε/4) →
  RDP (ε/2) → Schneider-Anpassung `fitCubics` (Toleranz ε/2); Hausdorff ≤ ε (Summe der Teilfehler).
- **Toleranz:** Standard ½ Zellweite min(dx, dy) – darunter sieht die Rasterung keinen Unterschied
  (Teilzellen-Anteile ändern sich um ≤ ½ Zelle Kantenlage). Regler 0 … 2 Zellweiten im Dialog.
- **Grenzen:** zu viele Konturen in einer Gruppe → je Teil eine Form (Warnung); ein Teil > 2048 Knoten → Toleranz
  verdoppeln, bis es passt (höchstens 8-mal, Warnung „stärker vereinfacht“); sonst Teil weglassen mit Warnung.
- **Dünne Teile:** mittlere Breite ≈ 2A/U (A Fläche, U Umfang, exakt für schmale Streifen); < 1 Zellweite →
  Warnung „dünner als eine Zelle“ (die Rasterung bildet sie nur über Teilanteile ab).

## 6. Strich als Wand

Nur-Strich-Elemente (`fill="none"`, `stroke` gesetzt): geschlossene standardmäßig **als Fläche gefüllt**
(Strichzeichnungen von Autos sind meist Umrisse), offene standardmäßig weggelassen (Warnung); Modus „als Wand“
versetzt die Mittellinie um ±w/2 (clipper2 `inflatePaths`: `JoinType` aus `stroke-linejoin` – miter/round/bevel
→ Miter/Round/Square, `EndType` aus `stroke-linecap` – butt/round/square → Butt/Round/Square; geschlossen
`Joined`). Strichbreite nach Transformation: w·√|det M| (mittlere Skalierung); bei stark ungleicher Skalierung
(Verhältnis der Singulärwerte > 1,5) Warnung „Strichbreite genähert“. Ergebnis sind Streckenkonturen.

## 7. Sicherheit beim Lesen fremder SVG

| Bedrohung | Gegenmaßnahme |
|---|---|
| XXE, externe DTD (`<!DOCTYPE … SYSTEM`), Entitäten-Expansion („Billion Laughs“) | Jede `<!DOCTYPE` mit interner Teilmenge `[` und jede `<!ENTITY` wird abgewiesen; nur die fünf vordefinierten Entitäten und `&#…;` werden ersetzt, nie rekursiv |
| `<script>`, Ereignisattribute (`onload` …), `foreignObject`, `image`, Stylesheets | Nie ausgeführt (reiner Text-Parser, kein DOM); Elemente werden ignoriert und gezählt; Attribute außer den bekannten werden nicht gelesen |
| externe Verweise (`href`, `xlink:href` mit http/file/data) | Nur `#id` wird aufgelöst; alles andere ignoriert und gemeldet; nichts wird geladen |
| tiefe `use`-Ketten, Zyklen | Tiefe ≤ 16, Zyklus (id im Stapel) → Element ignoriert und gemeldet |
| riesige Dateien, Elementzahl, Pfadlänge | Text ≤ 8·10⁶ Zeichen (wie Bilder in Task_34), ≤ 20 000 Elemente, Tiefe ≤ 64, ≤ 200 000 Pfadbefehle insgesamt, Zahl ≤ 64 Zeichen, Bogen-Teilung beschränkt durch Δθ ≤ 2π |
| Fehlertexte mit Dateiinhalt | Meldungen nennen nur Schranke, Elementname und Position (Zeichenindex) |

Zeitbudget: Der Leser ist linear in der Dateigröße; 1 MB Test-SVG < 200 ms in Node (Test). Ein Worker ist nicht
nötig; die Vorschau wird entprellt (150 ms).

## 8. Übernahme-Pipeline (Schnittstelle für Task_45)

Quellenneutraler, reiner Schritt in `src/core/scene/import/outlines.ts`:

```ts
interface ImportContour { cubics: Cubic[]; closed: boolean }       // Quellkoordinaten
interface ImportOutline {
  contours: ImportContour[];
  fillRule: "nonzero" | "evenodd";
  fill: boolean;                                                   // gefüllte Fläche
  stroke?: { width: number; join: "miter"|"round"|"bevel"; cap: "butt"|"round"|"square" };
  group: string;                                                    // Materialgruppe (z. B. Füllfarbe)
  name?: string;
}
interface ImportSource { outlines: ImportOutline[]; yDown: boolean; unit: number | null; ignored: … }
planImport(doc, source, options) → ImportPlan { shapes, groups, stats, warnings, bounds }
importCommand(doc, plan) → Command (ein batch aus addShape = ein Undo-Schritt)
```

- `unit`: Meter je Quelleinheit (null = unbekannt → keine wahre Größe).
- Optionen: `placement` (`fit` mit Rand | `trueSize` | `reference` mit Achse und Länge), `anchor`
  (`center` | `bottom` | Punkt), `simplify` (m), `merge` (je Gruppe eine mehrteilige Form oder eine je Teil),
  `strokeMode` (`fill` | `wall` | `skip`), `openStrokes` (`wall` | `skip`), je Gruppe Material, Rolle,
  Anfangstemperatur, `minArea`.
- Task_45 liefert Treppen-/Marching-Squares-Konturen als reine Polygone (`cubics` aus Strecken) mit
  `yDown: true` und Pixel-Einheiten; die Pipeline vereinfacht sie effizient (RDP ist O(n log n) im Mittel).

## 9. Testorakel (Sollwerte)

| Fall | Soll |
|---|---|
| `rect` 30 × 20 | 600 exakt |
| `rect` 30 × 20, rx = ry = 4 | 600 − (4 − A(k))·16, A(k) aus Task_23 2.4 (rel. 10⁻¹²) |
| `circle` r = 10 | A(k)·100 |
| `ellipse` 12 × 5 | A(k)·60 |
| `polygon` | Gauß’sche Trapezformel |
| `A` Halbkreis r = 5 (2 Teilbögen à 90°) | A(k)·25/2 |
| `A` mit zu kleinem Radius | auf √Λ skaliert: Endpunkte und Mittelpunkt nach F.6 |
| Bogenabtastung | Abstand Punkt–Mittelpunkt weicht ≤ 2,8·10⁻⁴·r von r ab |
| `rotate(30)` / `skewX(20)` | Fläche unverändert (10⁻¹²) |
| `scale(2,3)` / `matrix(a b c d e f)` | Fläche × 6 bzw. × |ad − bc| |
| `width="100mm" viewBox="0 0 50 50"` | 1 Einheit = 2 mm |
| `width="1in"`, `72pt`, `96px` | gleich (0,0254 m) |
| Quadrate 20/10 | nonzero 400, evenodd 300 |
| Pentagramm | nonzero 5·Zacke + F(r), evenodd 5·Zacke |
| Treppenkontur Kreis r = 40 px | Hausdorff ≤ ε nach Vereinfachung, Knoten < 1/5 |
| Rundreise Pfadform → SVG → Import (wahre Größe) | Knoten 10⁻¹² gleich |
| Platte aus `rect` zwischen T₁/T₂ | Q′ = λ·ΔT·h/d (f64, stationär) |
| Kreisring (evenodd, zwei Kreise) | Kreisring-Orakel aus Task_23 (Q′ = 2πλΔT/ln(r₂/r₁)) mit derselben Toleranz |
