# Task_73 – Kreisbogen als kubische Bézier-Stücke

> Wann lesen: bevor du Kreisbögen im Pfad-Werkzeug, `src/core/scene/arc.ts` oder die Bogen-Abschnitte in `src/core/scene/mixed-path.ts` änderst. Baut auf `docs/research/Task_23-freiform-splines.md` (Pfadformat, kubische Bézier-Segmente) auf.

Stand: 2026-12-17, erstellt vom umsetzenden Agenten (Research vorab, kurz). Kennzeichnung: **[gerechnet]** = mit einem Wegwerf-Skript nachgerechnet (unabhängig vom Produktivcode); **[Quelle]** = aus der genannten Quelle.

## 1. Ergebnis in Kürze

| # | Frage | Entscheidung |
|---|---|---|
| E1 | Darstellung | Kreisbogen wird in gleich große Stücke mit Öffnungswinkel θ ≤ 90° zerlegt, jedes Stück eine kubische Bézierkurve. Dateiformat v1 bleibt unverändert (kein Bogen-Objekt). |
| E2 | Griffe | Stück von Winkel a nach b = a + θ auf dem Kreis (Mittelpunkt c, Radius r): Griffe tangential, Länge **k·r mit k = 4/3 · tan(θ/4)**. P1 = P0 + k·r·t(a), P2 = P3 − k·r·t(b), t = Tangenteneinheitsvektor in Laufrichtung. |
| E3 | Fehler | Radialfehler max. **e(θ) = 2·sin⁶(θ/4) / (27·cos²(θ/4)) · r**, immer nach außen, Mitte des Stücks exakt auf dem Kreis. θ = 90°: e = 2,7257·10⁻⁴ · r; 45°: 4,25·10⁻⁶ · r. |
| E4 | Bogen über drei Punkte | Mittelpunkt = Umkreismittelpunkt von A, M, B; Drehsinn = Vorzeichen von (M − A) × (B − M); Öffnungswinkel ∈ (0, 2π). Kollinear (|Kreuzprodukt| ≤ 1e-12 · Länge²) → Strecke A → B. |
| E5 | Tangentialer Bogen | Gegeben A, Einheitsrichtung d am Start, Endpunkt B: Mittelpunkt auf der Normalen von A; mit s = B − A gilt r_signed = |s|² / (2·(n·s)), n = d um +90° gedreht. Öffnungswinkel = 2·Winkel(d, s) (vorzeichenbehaftet). B auf der Geraden durch A in Richtung d → Strecke. |
| E6 | Grenzen | Öffnungswinkel > 359° wird abgewiesen (Bogen fast ein Vollkreis: Endpunkt praktisch auf dem Start). |

## 2. Herleitung und Quellen

- **Griffe k = 4/3·tan(θ/4)** [Quelle]: Goldapp, M. (1991). *Approximation of circular arcs by cubic polynomials.* Computer Aided Geometric Design 8(3), 227–238, doi:10.1016/0167-8396(91)90007-X. Die Wahl ist die, bei der der Mittelpunkt B(½) exakt auf dem Kreis liegt; für θ = 90° ergibt sie k = 0,552285. Dieselbe Formel nutzt der SVG-Bogenimport (`arcToCubics`, Task_23, SVG 1.1 Anhang F.6) – die Zerlegung ≤ 90° ist dort schon im Einsatz.
- **Fehlerformel** [Quelle + gerechnet]: Riškus, A. (2006). *Approximation of a cubic Bézier curve by circular arcs and vice versa.* Information Technology and Control 35(4), 371–378, gibt für diese Wahl den maximalen Radialfehler e(θ) = 2 sin⁶(θ/4) / (27 cos²(θ/4)) an. Nachgerechnet mit 10⁵ Stützstellen je Stück: θ = 90° → max(|B(t)| − 1) = 2,72530·10⁻⁴ (Formel 2,72567·10⁻⁴), 45° → 4,2455·10⁻⁶, 22,5° → 6,632·10⁻⁸; Minimum 0 (Fehler nie nach innen).
- **Mitte exakt** [gerechnet]: Für ein symmetrisches Stück (Endpunkte bei ±θ/2) ist B(½)·x = cos(θ/2) + ¾·k·sin(θ/2) = cos(θ/2) + tan(θ/4)·sin(θ/2) = 1.
- **Hobby-Spline und Kreis** [gerechnet]: Hobbys Geschwindigkeitsfunktion (Task_57) liefert bei gleichen Winkeln θ = φ an beiden Enden ρ = 2/(3(1 + cos θ)); mit der Sehne 2r·sin θ ergibt das dieselbe Grifflänge 4/3·tan(θ/2)·r. Folge für die Knotenbearbeitung: Zwischenknoten eines Bogens, deren Nachbarn ebenfalls auf dem Kreis liegen, können von `classifyContour` als „automatisch“ erkannt werden (glatt, Griffe stimmen mit der Rechnung) – das ist gewollt und formtreu.

## 3. Testorakel (aus E2–E5 abgeleitet)

1. Umkreis aus drei Punkten gegen die analytische Lösung (z. B. A = (r, 0), M = (0, r), B = (−r, 0) um c → Mittelpunkt c, Radius r, Öffnungswinkel π).
2. Für jedes Stück: max_t |B(t) − c| − r ≤ 2,8·10⁻⁴ · r (Schranke E3 mit Rundungsreserve), ≥ −1e-12·r.
3. Tangentialer Bogen: Tangente am Start (Richtung des ersten Griffs) parallel zu d (Winkel < 1e-9); Endpunkt exakt B.
4. Fläche eines Halbkreises aus Linie (Durchmesser) + Bogen: siehe Abschnitt 4 (Schranke präzisiert).
5. Kollineare Punkte → reine Strecke (Knoten ohne Griffe).

## 4. Präzisierung der Flächenschranke

Der Task schlägt „Fläche eines Halbkreises … relativ ≤ 1e-6“ vor. [gerechnet] Mit zwei 90°-Stücken (k = 4/3·tan(π/8)) liegt die Fläche des Halbkreises (Green-Integral, 2·10⁵ Mittelpunkt-Stützstellen je Stück) bei A = 1,5712362 · r² gegenüber π/2 · r² = 1,5707963 · r², relativ **+2,80·10⁻⁴** – das passt zu E3 (Fehler nach außen, im Mittel etwa die Hälfte des Höchstwerts, Fläche ≈ 2·mittlerer Radialfehler relativ). Die Schranke 1e-6 ist mit 90°-Stücken unerreichbar und wäre ein falsches Orakel. Die Tests prüfen deshalb zweistufig:

1. **Pfadflächenformel gegen unabhängige Quadratur** derselben Bézier-Stücke (Green-Integral numerisch im Test, nicht `cubicArea`): relativ ≤ 1e-6 – prüft, dass die Kontur wirklich aus den erwarteten Stücken besteht.
2. **Gegen den Kreis:** π r²/2 ≤ A ≤ (1 + 2,9·10⁻⁴) · π r²/2 (Fehler nur nach außen, Schranke aus der Rechnung oben mit Reserve).
