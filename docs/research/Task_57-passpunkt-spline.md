# Task_57 – Spline durch Passpunkte (Fit Point Spline wie in Fusion 360)

> Wann lesen: bevor du das Spline-Werkzeug (B), die automatische Tangentenanpassung in der Knotenbearbeitung oder `src/core/scene/fit-spline.ts` änderst. Baut auf `docs/research/Task_23-freiform-splines.md` (Pfadgeometrie, kubische Bézier-Segmente, Knoten `[x, y, ix, iy, ox, oy]`) auf.

Stand: 2026-12-11, erstellt vom umsetzenden Agenten im selben Arbeitsgang (Research vorab). Kennzeichnung: **[gerechnet]** = mit einem Wegwerf-Skript im Scratchpad nachgerechnet (Formeln dieses Dokuments, unabhängig vom Produktivcode); **[Quelle]** = aus der genannten Quelle.

## 1. Ergebnis in Kürze

| # | Frage | Entscheidung |
|---|---|---|
| E1 | Verfahren | **Lokaler Hobby-Spline**: Tangentenrichtung an jedem Passpunkt = Tangente des Kreises durch den Punkt und seine beiden Nachbarn; Grifflängen je Segment aus Hobbys Geschwindigkeitsfunktion f(θ, φ) mit der METAFONT-Schranke „tension atleast 1“ (keine Schleifen). Ausgabe direkt als kubische Bézier-Segmente (exakt, keine Umrechnung nötig). |
| E2 | Glattheit | Tangentenstetig (G1: Ein- und Ausgangsgriff eines glatten Knotens sind gegenläufig parallel, Längen je Seite verschieden – genau der Knotentyp „glatt“ aus Task_23). Keine Krümmungsstetigkeit (G2 gehört nicht zum Umfang). |
| E3 | Ecken | Eckpunkt = Kettenende: die Kurve wird dort in Ketten zerlegt; am Kettenende wird die Tangente der Nachbarrichtung an der Sehne gespiegelt (Kreis-Ende). Zwei aufeinanderfolgende Eckpunkte (oder eine Kette aus zwei Punkten) ergeben ein gerades Segment ohne Griffe. |
| E4 | Tangentenvorgabe | Vorgegebene Tangente T an einem Passpunkt: Ausgangsgriff = T, Eingangsgriff = −T (wie bisher beim Ziehen); die Nachbarn rechnen ihre Grifflängen mit der Richtung T/|T|. |
| E5 | Offene Kurve (Vorschau) | Endpunkte wie Ecken (gespiegelte Kreistangente). |
| E6 | Geschlossen | Periodisch: jeder Punkt hat zwei Nachbarn, kein Knick am Start. |
| E7 | Dateiformat | Unverändert. „Automatischer“ Knoten wird **nicht gespeichert**, sondern beim Bearbeiten erkannt: Ein Knoten ist automatisch, wenn seine Griffe der Rechnung aus den Nachbarlagen entsprechen (Abschnitt 6). |

## 2. Anforderungen (aus dem Task)

1. Kurve geht exakt durch alle Passpunkte.
2. Glatt (tangentenstetig) an inneren Punkten, geschlossen periodisch.
3. **Formtreue beim Klicken:** ein neuer Punkt darf weit entfernte Abschnitte nicht sichtbar verändern.
4. Keine Überschwinger/Schleifen bei eng und weit gemischten Abständen.
5. Ecken und Tangentenvorgaben einbaubar.
6. Exakte Darstellung als kubische Bézier-Segmente (Format v1).
7. Geringer Aufwand, gut testbar.

## 3. Verfahren im Vergleich

### 3.1 Natürlicher kubischer C2-Spline (global)

Klassische Interpolation mit stetiger zweiter Ableitung; Tangenten aus einem tridiagonalen (geschlossen: zyklisch tridiagonalen) Gleichungssystem, z. B. mit Sehnenlängen-Parametrisierung (de Boor, *A Practical Guide to Splines*, 1978/2001, Kap. IV). **[Quelle]**

- Global: jeder Punkt beeinflusst alle Tangenten; der Einfluss fällt je Knoten um den Faktor 2 − √3 ≈ 0,268 (Eigenwert der Rekursion m_{i−1} + 4m_i + m_{i+1} = …) **[gerechnet]** – nach drei Knoten noch ≈ 2 %. Ein neuer Klick verschiebt also die letzten 2–3 Segmente spürbar und den Rest geringfügig.
- Gleichförmige Parametrisierung schießt bei gemischten Abständen über; Sehnenlänge hilft, garantiert aber nichts.
- Vier Punkte im Quadrat auf einem Kreis (geschlossen, gleichförmig): Griff 0,5·r, Radius in der Bogenmitte 0,9723·r (−2,8 %) **[gerechnet]**.
- Ecken: Kette an den Ecken trennen und natürliche Endbedingungen setzen – machbar; Tangentenvorgaben als feste Werte im System – machbar.

### 3.2 Catmull-Rom, zentripetal (lokal)

Yuksel, Schaefer, Keyser: *Parameterization and applications of Catmull–Rom curves*, Computer-Aided Design 43 (2011) 747–755 **[Quelle]**: Mit Knotenabständen |P_{i+1} − P_i|^α und α = ½ hat die Kurve innerhalb eines Segments weder Spitzen noch Selbstüberschneidungen und folgt den Punkten eng. Tangente im Punkt i:

```
v_i = (P_i − P_{i−1})/d₀ − (P_{i+1} − P_{i−1})/(d₀ + d₁) + (P_{i+1} − P_i)/d₁,   d = |·|^α
Griffe: in = −v_i·d₀/3, out = v_i·d₁/3
```

- Lokal: ein neuer Punkt ändert nur die Tangente des bisherigen Endpunkts und die letzten beiden Segmente.
- C1 bezüglich des globalen Parameters (Griffe gegenläufig parallel, Längenverhältnis d₀ : d₁).
- Schwäche: Kreise werden mit wenigen Punkten deutlich abgeflacht. Vier Punkte im Quadrat: Griff r/3, Bogenmitte 5√2/8·r = 0,8839·r (−11,6 %) **[gerechnet]** – das Ergebnis sieht wie ein abgerundetes Quadrat aus.

### 3.3 Hobby-Spline (METAFONT/MetaPost)

Hobby: *Smooth, easy to compute interpolating splines*, Discrete & Computational Geometry 1 (1986) 123–140; Knuth: *The METAFONTbook* (1986), Kap. 14, und Programmtext `mf.web`/`mp.web`, Prozeduren `velocity` und `solve_choices` **[Quelle]**.

Zwei Teile:

1. **Richtungen** aus einem (zyklisch) tridiagonalen System für die Winkel, das die „gemischte Krümmung“ stetig macht – global, Einfluss fällt ähnlich wie beim C2-Spline.
2. **Grifflängen** lokal aus den Winkeln θ (Abweichung der Startrichtung von der Sehne) und φ (Abweichung der Sehne von der Endrichtung):

```
f(θ, φ) = (2 + √2·(sin θ − sin φ/16)·(sin φ − sin θ/16)·(cos θ − cos φ))
          / (3·(1 + ½(√5 − 1)·cos θ + ½(3 − √5)·cos φ))
u = z₀ + L·f(θ, φ)·(Richtung bei z₀),   v = z₁ − L·f(φ, θ)·(Richtung bei z₁),   L = |z₁ − z₀|
```

mit Obergrenze f ≤ 4 (`velocity` in `mf.web`) und bei gleichsinniger Biegung der Schranke „tension atleast 1“: f(θ, φ) ≤ |sin φ| / sin(|θ| + |φ|), f(φ, θ) ≤ |sin θ| / sin(|θ| + |φ|) – die Griffe reichen dann nicht über den Schnittpunkt der Tangenten hinaus, das Segment bleibt im Dreieck aus Sehne und Tangenten und bildet keine Schleife.

Eigenschaft, die hier den Ausschlag gibt: Für θ = φ ist f = 2 / (3(1 + cos θ)) und damit die Grifflänge L·f = 4/3·r·tan(α/4) bei einem Kreisbogen mit Öffnungswinkel α = 2θ und Sehne L = 2r·sin θ – **genau die übliche beste kubische Näherung eines Kreisbogens**. **[gerechnet]** (Abweichung zur Formel 4/3·tan(α/4) ≤ 1,2·10⁻¹⁶ für α = 120°, 90°, 60°, 45°.)

### 3.4 Was über Fusions Passpunkt-Spline öffentlich dokumentiert ist

Autodesk-Hilfe „Create splines in a sketch“ / „Splines in sketches“ (help.autodesk.com, Fusion-Sketch, Stand Dezember 2026) und die Fusion-API (`SketchFittedSpline`, `getTangentHandle`, `getCurvatureHandle`, `activateTangentHandle`) **[Quelle]**: Der Passpunkt-Spline geht durch alle angeklickten Punkte; jeder Passpunkt hat einen Tangentengriff und einen Krümmungsgriff, die man bei Bedarf aktiviert; die Kurve wird mit Enter bzw. Häkchen beendet, Klick auf den Startpunkt schließt. Ein Autodesk-Blogbeitrag zu Kontrollpunkt-Splines nennt als Nachteil der Passpunkt-Splines, dass Griffe „andere Bereiche des Splines unerwartet beeinflussen“ können – Fusion interpoliert also global. Das Interpolationsverfahren selbst ist nicht dokumentiert. Übernommen wird nur das **Bedienverhalten** (Klick = Passpunkt, Live-Vorschau der ganzen Kurve, Tangentengriff beim Nachbearbeiten).

## 4. Empfehlung: lokaler Hobby-Spline

Kombination der lokalen Richtungswahl (wie Catmull-Rom nur von den Nachbarn abhängig) mit Hobbys Längenformel:

**Richtung am glatten Passpunkt i** = Tangente des Kreises durch P_{i−1}, P_i, P_{i+1}. Mit a = P_i − P_{i−1}, b = P_{i+1} − P_i:

```
t_i ∝ â·|b| + b̂·|a|          (â = a/|a|, b̂ = b/|b|)
```

Herleitung (eigene, mit dem Sehnen-Tangenten-Winkelsatz): Für Punkte auf dem Einheitskreis bei den Winkeln −β, 0, γ ist |a| = 2 sin(β/2), |b| = 2 sin(γ/2) und die x-Komponente von |b|²a + |a|²b gleich 8 sin²(γ/2) sin²(β/2) − 8 sin²(β/2) sin²(γ/2) = 0, also senkrecht zum Radius **[gerechnet]**. Kollineare Punkte liefern die Geradenrichtung. Sonderfälle: Kehrtwende mit gleichen Längen (t = 0) → â um 90° gedreht; doppelter Punkt (|a| = 0 oder |b| = 0) → Richtung der anderen Sehne.

**Kettenende** (Eckpunkt oder Ende der offenen Kurve) mit Nachbarrichtung t_j und Sehnenrichtung ĉ: t = 2(t_j·ĉ)ĉ − t_j (Spiegelung an der Sehne). Für Punkte auf einem Kreis ist das wieder die Kreistangente (Sehne bildet an beiden Enden gleiche Winkel mit dem Kreis). Liegen beide Segmentenden auf Kettenenden (zwei Ecken nacheinander, Kette aus zwei Punkten), wird das Segment gerade (Griffe null).

**Längen** je Segment mit f(θ, φ) samt Obergrenze 4 und der Atleast-Schranke (immer angewandt; Abweichung von METAFONT, wo sie nur bei negativer Spannung gilt – hier gewollt, weil Schleifen beim Klicken nie erwünscht sind).

Bewertung gegen die Anforderungen:

| Kriterium | C2 global | Catmull-Rom zentripetal | Hobby global | **Hobby lokal (gewählt)** |
|---|---|---|---|---|
| Interpoliert exakt | ja | ja | ja | ja |
| Glattheit | C2 | C1 | G1, „gemischte Krümmung“ stetig | G1 |
| Neuer Klick ändert | alles (abklingend 0,27/Knoten) | 2 Segmente | alles (abklingend) | 2 Segmente (Tangente am alten Endpunkt, Längen der beiden letzten Segmente) |
| Kreis aus 4 Punkten (Bogenmitte) | −2,8 % | −11,6 % | ≈ beste Näherung | beste Näherung: max. Radiusfehler 2,73·10⁻⁴·r **[gerechnet]** |
| Gerade aus kollinearen Punkten | ja | ja | ja | ja, exakt (Griffe auf den Drittelpunkten, f(0, 0) = 1/3) |
| Schleifen bei gemischten Abständen | möglich | nein (im Segment) | nein mit atleast | nein mit atleast |
| Ecken/Tangentenvorgabe | Ketten + Systemwerte | Ketten | Ketten | Ketten, lokal |
| Automatische Knoten ohne Speicherung erkennbar | nein (global) | ja | nein (global) | **ja** (Abschnitt 6) |
| Aufwand | mittel | gering | hoch | gering |

Die Lokalität ist für die Knotenbearbeitung entscheidend: Nur bei einem lokalen Verfahren hängt „passen die Griffe dieses Knotens zur Rechnung?“ allein von den Nachbarn ab, so dass sich automatische Knoten ohne Zusatzfeld im Dateiformat wiedererkennen lassen.

## 5. Testorakel

1. **Interpolation:** Segmentanfang und -ende sind die Passpunkte, bitgleich.
2. **Tangentenstetigkeit:** an jedem glatten Knoten Kreuzprodukt der normierten Griffe < 10⁻¹², Skalarprodukt < 0; numerisch: Einheitstangente der Kurve links und rechts des Knotens (Differenzenquotient mit h = 10⁻⁷) stimmt auf 10⁻⁵ überein.
3. **Kreis:** N Punkte (N = 3, 4, 6, 8, auch ungleich verteilt) auf einem Kreis, geschlossen → jedes Segment ist die Bogennäherung mit Grifflänge 4/3·r·tan(α/4) (α = Bogenwinkel, 10⁻¹²); maximaler Radiusfehler bei N = 4 gleich verteilt 2,7253·10⁻⁴·r (N = 8: 4,25·10⁻⁶·r) **[gerechnet]**.
4. **Gerade:** kollineare Punkte mit gemischten Abständen (1 : 10 : 0,1) → alle Kontrollpunkte auf der Geraden, je Segment Griffe auf den Drittelpunkten (monoton, kein Überschwingen).
5. **Ecken:** zwei Eckpunkte nacheinander → Segment ohne Griffe (gerade). Alle Punkte Ecken → Polygon.
6. **Invarianz:** Verschiebung, Drehung, Skalierung der Punkte → Knoten transformieren mit (10⁻¹²); Spiegelsymmetrische Eingabe → spiegelsymmetrische Ausgabe.
7. **Lokalität:** einen Punkt anhängen ändert nur die letzten beiden Segmente der offenen Kurve (alle anderen Knoten bitgleich).
8. **Tangentenvorgabe:** Griffe = ±T exakt; Nachbarsegment beginnt in Richtung T.
9. **Keine Schleife:** Zufallspunkte (deterministischer Generator) → jedes Segment bleibt im Dreieck aus Sehne und Tangenten bzw. die Kontrollpolygone ohne Selbstüberschneidung des Segments (Prüfung über `validatePath` der geschlossenen Kurve, wo die Punkte ein konvexes Polygon bilden).
10. **Erkennung automatischer Knoten:** Eine mit `fitSpline` erzeugte Kontur wird vollständig als automatisch erkannt, vorgegebene Tangenten als fest; Kreis aus `pathFromEllipse` (Griff K_CIRCLE ≠ Hobby-Länge) ist fest.

## 6. Nachbearbeiten ohne Formatänderung

Ein Knoten heißt **automatisch**, wenn seine Griffe dem lokalen Hobby-Spline aus den Nachbarlagen entsprechen (Toleranz 10⁻⁹ der Kontur-Hülle), sonst **fest**. Erkennung iterativ: (1) Rechnung mit allen glatten Knoten automatisch, Knicken (Typ Ecke/Spitze) als Kettenende; (2) Knoten, deren **Richtung** abweicht, werden fest, neu rechnen; (3) erst wenn keine Richtung mehr abweicht, werden Knoten mit abweichender **Länge** fest; wiederholen bis stabil (fest wächst nur, ≤ n Durchläufe). Die Reihenfolge Richtung vor Länge verhindert, dass ein fester Nachbar fälschlich seine automatischen Nachbarn mitreißt (deren Längen hängen von seiner Richtung ab).

Beim Ziehen eines Passpunkts werden alle automatischen Knoten neu gerechnet (betrifft wegen der Lokalität höchstens zwei Nachbarn je Seite), feste behalten ihre Griffe. Griff ziehen macht den Knoten fest und rechnet die automatischen Nachbarn neu. Einfügen auf einer gekrümmten Kante zwischen zwei automatischen Knoten setzt einen automatischen Passpunkt und rechnet neu (glatt, Kurve geht durch den neuen Punkt); sonst de Casteljau wie bisher (Form exakt unverändert). Löschen rechnet die automatischen Knoten neu. Umschalten glatt ↔ Ecke setzt den Knoten auf „automatisch Ecke“ bzw. „automatisch glatt“. Bestehende Pfade (Task_23, SVG-Import, Kreise, Freihand) haben in aller Regel feste Knoten und verhalten sich wie bisher.

## 7. Quellen

- J. D. Hobby: Smooth, easy to compute interpolating splines. Discrete & Computational Geometry 1 (1986) 123–140.
- D. E. Knuth: The METAFONTbook. Addison-Wesley 1986, Kap. 14 („Paths“); Programmtext mf.web, §§ 274–299 (`velocity`, `solve_choices`, „tension atleast“).
- C. Yuksel, S. Schaefer, J. Keyser: Parameterization and applications of Catmull–Rom curves. Computer-Aided Design 43 (2011) 747–755.
- C. de Boor: A Practical Guide to Splines. Springer 1978 (überarb. 2001), Kap. IV.
- Autodesk Fusion Hilfe: „Create splines in a sketch“ (https://help.autodesk.com/cloudhelp/ENU/Fusion-Sketch/files/SKT-CREATE-SPLINES.htm), Fusion-API `SketchFittedSpline` (https://help.autodesk.com/cloudhelp/ENU/Fusion-360-API/files/SketchFittedSpline.htm), Blog „Control Point Splines“ (https://www.autodesk.com/products/fusion-360/blog/sketch-control-point-splines-faq/) – abgerufen 2026-12-11, nur Bedienverhalten.
