# Task_45 – Konturerkennung aus Bildern (Aufarbeitung)

Stand 2026-12-04. Ziel: aus einem Pixelbild (PNG/JPEG) Umrisse mit Löchern erkennen und als Pfadformen über die Übernahme-Pipeline aus Task_44 (`ImportSource` → `planImport` → `importCommand`) in die Szene übernehmen. Diese Aufarbeitung legt Verfahren, Standardwerte und Testorakel fest; Empfehlungen werden per Delegation übernommen (Nutzer, 2026-12-03).

## 1. Ablauf

```
RGBA (decodiert im Browser)
  → Arbeitsgröße (lange Seite ≤ 1024 px, Flächenmittel)
  → Kanal v ∈ [0, 1], hoch = Vordergrund (Helligkeit invertiert | Alpha | Farbabstand), optional invertiert
  → Gauß-Glättung (σ in px, Standard 0,7)
  → Schwelle t (fest oder Otsu)
  → Iso-Konturen v = t (Marching Squares, Teilpixel) mit Hintergrundrand
  → Mindestfläche, Hierarchie (Teile, Löcher, Inseln)
  → Ecken, Vereinfachung, Kurvenanpassung (Strecken + Schneider), Flächensicherung
  → ImportSource (Pixelkoordinaten, y nach unten, viewport = Bild) → Task_44-Dialog
```

## 2. Kanal und Farbraum

- **Helligkeit:** Luma Y′ = 0,2126 R′ + 0,7152 G′ + 0,0722 B′ (ITU-R BT.709) auf den **sRGB-codierten** Werten, Alpha über Weiß zusammengesetzt (R′ = a·R + (1 − a)·255). Vordergrund ist dunkel: v = 1 − Y′/255. Begründung: Nutzer stellen die Schwelle danach ein, wie das Bild aussieht; die Kantenlage antialiasierter Grafiken entspricht in sRGB-Werten im Mittel der Hälfte (Grafikprogramme mischen Kanten in sRGB). Für Fotos ist die Linearisierung ohne Nutzen (die Schwelle ist ohnehin frei).
- **Alpha:** v = a/255 (transparente PNG, Vordergrund deckend).
- **Farbabstand:** v = ‖(R, G, B) − c‖ / (255·√3) zu einer gewählten Hintergrundfarbe c (Vordergrund weit weg). Einfacher euklidischer Abstand in sRGB genügt für die Hintergrund-Trennung; ΔE in Lab wäre genauer, lohnt bei einer frei wählbaren Schwelle aber nicht.
- **Invertieren:** v ← 1 − v.

## 3. Arbeitsgröße und Glättung

- **Arbeitsgröße 1024 px** (lange Seite) statt der in der Task-Datei angenommenen 2048 px: Messung unten; 1 MP genügt für Umrisse in einem Simulationsgebiet mit typ. 256–1024 Zellen. Verkleinern per Flächenmittel (Box-Filter mit Bruchgewichten), wahrt die Kantenlage im Mittel.
- **Gauß-Glättung** separabel, Kern bis 3σ, Rand fortgesetzt (Klemmen). Sie verschiebt gerade Kanten nicht (Symmetrie) und gekrümmte Kanten um ≈ σ²/(2r) nach innen (Krümmungsfluss erster Ordnung, Lindeberg 1994, *Scale-Space Theory in Computer Vision*, Kap. 2): bei σ = 0,7 px und r = 10 px 0,025 px – unter der Toleranz. Standard σ = 0,7 px glättet JPEG-Blockkanten und 1-px-Rauschen; Regler 0 … 4 px.
- Morphologisches Öffnen/Schließen ist nicht nötig: Rauschinseln verschwinden über die Mindestfläche, Glättung schließt 1-px-Löcher.

## 4. Schwelle nach Otsu

N. Otsu, „A Threshold Selection Method from Gray-Level Histograms“, IEEE Trans. SMC 9 (1979) 62–66, doi:10.1109/TSMC.1979.4310076: Histogramm mit 256 Klassen, Schwelle maximiert die Zwischenklassenvarianz σ_B²(k) = (μ_T ω(k) − μ(k))² / (ω(k)(1 − ω(k))). Bei Gleichstand (Plateau, z. B. zwei Dirac-Gipfel) wird die **Mitte des Plateaus** genommen – das ergibt die erwartete Schwelle zwischen den Gipfeln. Rückgabe als Klassengrenze (k + 1)/256 ∈ (0, 1). Adaptive Schwellen (Sauvola, Bradley) sind nicht umgesetzt: mit Glättung, Invertieren und Ausschnitt sind typische Zeichnungen und Fotos vor ruhigem Hintergrund lösbar; Fotos vor unruhigem Hintergrund brauchen ohnehin Handarbeit (Ausblick).

## 5. Iso-Konturen: Marching Squares statt Randverfolgung

Verglichen: (a) Randverfolgung auf dem Binärbild (S. Suzuki, K. Abe, CVGIP 30 (1985) 32–46, doi:10.1016/0734-189X(85)90016-7; Moore-Nachbarschaft) liefert Treppen auf ganzen Pixeln und braucht danach Glättung, die Antialiasing-Information ist verloren. (b) **Marching Squares** (2D-Fall von W. E. Lorensen, H. E. Cline, SIGGRAPH 1987) auf dem Graubild mit linearer Interpolation liefert Teilpixel-Kanten und nutzt die Kantenglättung. **Entscheidung (b).**

- Stützstellen in den Pixelmitten (i + ½, j + ½); Pixel i deckt [i, i + 1). Ein Rand aus Hintergrundpixeln (v = 0) um das Bild schließt alle Konturen.
- **Sattelpunkte** (Fälle 5/10): Mittelwert der vier Ecken entscheidet (> t: Vordergrund verbunden). Damit ist die Topologie bei symmetrischen Fällen eindeutig und deterministisch.
- Verkettung über Kanten-IDs (jede gekreuzte Zellkante hat genau ein Segment, das dort beginnt) – lineare Zeit.
- **Genauigkeit:** Für eine gerade Kante mit exakter Flächenabdeckung c im Randpixel liegt die interpolierte Kante um höchstens 3 − 2√2 ≈ 0,086 px neben der wahren (Maximum bei c = 1 − 1/√2), mit wechselndem Vorzeichen über die Kante; auf Pixelgrenzen ist sie exakt. Ecken werden um eine halbe Zelle abgeschnitten (Fase 0,125 px²) – Rekonstruktion in Abschnitt 7.
- Ohne Bibliothek: d3-contour (ISC) hätte Marching Squares, aber ohne Teilpixel-Verkettung mit fester Sattelregel und ohne Hierarchie in der benötigten Form; OpenCV.js (Apache-2.0) wiegt mehrere MB; imagetracerjs (Unlicense) arbeitet auf Farbklassen mit eigener Pfadlogik; **Potrace ist GPL und ausgeschlossen**. **Entscheidung: eigene Umsetzung** (≈ 500 Zeilen, keine Abhängigkeit, kopflos testbar).

## 6. Hierarchie und Filter

- Vorzeichenbehaftete Fläche je Kontur (Schuhband). Erst die **Mindestfläche** (Standard 0,1 % der Bildfläche, Regler) – entfernt Rauschen, bevor die Hierarchie quadratisch wird.
- Schachtelungstiefe = Zahl der Konturen, die einen Punkt der Kontur enthalten (Strahltest, Hüllrechteck vorab). Gerade Tiefe = Rand eines Teils, ungerade = Loch; der direkte Elternteil ist die enthaltende Kontur kleinster Fläche. Inseln in Löchern sind wieder Teile.
- Ergebnis je Teil: eine `ImportOutline` (`contours` = Rand + Löcher, `fillRule: "evenodd"`, Gruppe „trace“). Konturen schneiden sich nach Konstruktion nicht.

## 7. Vereinfachung und Kurvenanpassung

- **Toleranz** (Regler „Detailgrad“) in Arbeitspixeln: 0,25 … 8 px logarithmisch, Standard **1 px**.
- **Ecken:** Richtungsänderung über die Bogenlänge s = max(2, 2·tol) px vor und hinter einem Punkt; Ecke ab 55°, nur lokale Maxima (Unterdrückung im Fenster s). Ein Kreis mit r ≥ 10 px dreht über 2 px höchstens 11° – keine Ecke; eine Rechteckecke (auch die gefaste) dreht ≈ 90°.
- **Abschnitte zwischen Ecken:** liegen alle Punkte ≤ tol neben der Sehne, wird der Abschnitt eine **Strecke** (Griffe null); sonst Kurvenanpassung nach Schneider (`fitCubics` aus Task_23, offen, Enden an den Ecken). Konturen ohne Ecke: geschlossene Anpassung ab dem Punkt mit kleinstem (y, x) – deterministisch.
- **Eckrekonstruktion:** Grenzen zwei Strecken an eine Ecke, wird die Ecke auf den Schnittpunkt der beiden Ausgleichsgeraden gesetzt (Punkte ohne die 1,5 px an den Enden), sofern dieser ≤ 2 px von der gefundenen Ecke liegt. Achsparallele Rechtecke auf Pixelgrenzen werden damit exakt (Fläche bis 10⁻⁶), gedrehte auf ≤ 0,1 px.
- Visvalingam–Whyatt (Cartographic J. 30 (1993) 46–51) erhält Flächen besser als RDP, hier aber unnötig: Ecken und Schneider bestimmen die Knoten, RDP nur für die Straight-Entscheidung.
- **Flächensicherung:** Weicht die Fläche der angepassten Kontur um mehr als 0,5 % (mindestens 0,5 px²) von der Iso-Kontur ab, wird sie mit halber Toleranz neu angepasst (höchstens dreimal).
- **Knotenzahl:** Kreis r = 50 px bei 1 px Toleranz → 4–6 Knoten (Schneider teilt bei Fehler > tol); Grenze ≤ 8.

## 8. Grenzen der Pfadform

Je Teil eine Form (Standard „Teile einzeln“, im Dialog zusammenfassbar). Mehr als 64 Konturen oder 2048 Knoten je Form behandelt die Task_44-Pipeline (Aufteilen bzw. Vereinfachen mit Warnung). Jede Form besteht `validatePath`.

## 9. Abbildung Pixel → Welt

Bild-Feldobjekt (Mitte x, y; Breite w; Höhe h) zeichnet das Bild gestreckt (`preserveAspectRatio="none"`). Mit Viewport (0, 0, W, H) in **Originalpixeln** ist x = x₀ − w/2 + u·w/W, y = y₀ + h/2 − v·h/H (`imageMatrix`, anisotrop). Die Konturen der Arbeitsgröße werden vorher mit W/W_a skaliert. Ohne Feldobjekt (Datei → Bild nachzeichnen) legt die App das Bild zuerst als Hintergrund-Feldobjekt an (Seitenverhältnis erhalten, eingepasst).

## 10. Laufzeit (Node, Entwicklungsmaschine)

Gemessen mit dem Laufzeittest in `tests/unit/core/trace/trace.test.ts` (synthetisches Bild, 20 × 15 Ringe mit Löchern): 2048 × 2048 komplett (Kanal, Glättung, Otsu, Konturen, Anpassung) ≈ 275 ms warm (≈ 560 ms kalt); ein 4-Megapixel-Bild auf Arbeitsgröße 1024 inkl. Kanal und Verkleinern ≈ 170 ms. Kanal + Glättung werden über `prepareTrace` zwischengespeichert, sodass Schwelle, Detailgrad und Mindestfläche nur Konturen und Anpassung neu rechnen (Auto-Bild 640 × 300 im Browser ≈ 20 ms). Die Vorschau läuft daher entprellt (60 ms) auf dem Hauptthread mit Arbeitsgröße 1024; ein Worker ist nicht nötig (Abweichung vom Plan, Erkenntnisse im Task). Dekodieren per `<img>` + Canvas `getImageData` (auch in WebView2).

## 11. Testorakel

Bilder mit **exakter Flächenabdeckung je Pixel** (Rechteck/Halbebene analytisch, Kreis per 16 × 16-Überabtastung, Fehler ≤ 1/512 je Pixel): Fläche (πr², π(R² − r²)), Hausdorff-Abstand zur analytischen Kontur (dichte Abtastung der Kurven, Abstand zum Kreis |‖p − c‖ − r|), Teile/Löcher per Konstruktion, Otsu gegen konstruierte Histogramme (zwei Dirac-Gipfel → Schwelle dazwischen, zwei symmetrische Gauß-Gipfel → Mitte), Glättung einer Halbebene verschiebt die Kante nicht, Rauschen mit Mindestfläche, Determinismus. Physik: aus einem Bild erkannte Scheibe gerastert wie eine gezeichnete (Fläche gegen πr² in Weltmaß).

## 12. Ausblick (nicht umgesetzt)

Mehrfarben-Zuordnung (k-means/Median-Cut je Farbklasse ein Material), adaptive Schwellen, Ausschnitt-Rechteck und Ausschließen einzelner Konturen per Klick in der Vorschau, Mittellinien für Strichzeichnungen.
