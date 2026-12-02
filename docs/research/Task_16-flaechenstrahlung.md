# Task_16 – Flächenstrahlung (grau, diffus, 2D) – Aufarbeitung

Wann lesen: bevor Strahlung, Sichtfaktoren, Emissionsgrade oder die Kopplung Strahlung ↔ Leitung geändert werden.

Ausgangspunkt: Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` („Strahlung gehört in den Kern“) und `research_notes/Energy2D Nachfolger Recherche und Plan/physik_stand_der_technik.md`, Abschnitt 3 (S2S, Crossed-String, 2D-Kern, Echtzeit-Strategie, Pitfalls), `numerik_und_solver.md` (Pipeline Patches → Raycasting → Radiosität), `energy2d_bestandsaufnahme.md` (Schwächen von Energy2D: Patches 5 % der Gebietsbreite, 2 Gauss-Seidel-Sweeps, nur alle 20 Schritte, Ecken doppelt). Was dort belegt ist, wird nicht wiederholt. Dort als „Lehrbuch, ungeprüft“ markierte Formeln sind hier hergeleitet oder gegen eine Quelle geprüft.

## 1. Modell

- Undurchsichtige, graue, diffuse Oberflächen in einem transparenten Medium (Fluid der Szene, `phase: "fluid"`). Festkörper sind für Wärmestrahlung undurchsichtig (auch Glas: im langwelligen IR ist Natron-Kalk-Glas opak, ε ≈ 0,84). Keine teilnehmenden Medien, kein Spektrum, keine Spiegelung (Bericht, Abschnitt Strahlung; Grenzen unten).
- Emission je Meter Tiefe und Meter Oberflächenlänge: ε σ T⁴ (W/m²), σ = 5,670374419·10⁻⁸ W/(m²·K⁴) (CODATA 2018, exakt aus den SI-Definitionen).
- **Radiositätsgleichungen** (Netzwerk-/Radiositätsmethode, Incropera Kap. 13.3; Modest Kap. 5) für N Flächenstücke i mit Länge ℓᵢ, Emissionsgrad εᵢ, Temperatur Tᵢ:
  - Einstrahlung Hᵢ = Σⱼ Fᵢⱼ Jⱼ, Ausstrahlung Jᵢ = εᵢ σTᵢ⁴ + (1 − εᵢ) Hᵢ.
  - Nettoabgabe je Fläche qᵢ = Jᵢ − Hᵢ = εᵢ (σTᵢ⁴ − Hᵢ) (W/m²); die zweite Form gilt auch für εᵢ = 0 (q = 0) und εᵢ = 1.
- **Erhaltung:** Mit Reziprozität ℓᵢFᵢⱼ = ℓⱼFⱼᵢ und Zeilensummen ΣⱼFᵢⱼ = 1 (geschlossene Umschließung) gilt Σᵢ ℓᵢ qᵢ = Σᵢ ℓᵢJᵢ − Σⱼ Jⱼ Σᵢ ℓᵢFᵢⱼ = Σᵢ ℓᵢJᵢ − Σⱼ ℓⱼJⱼ = 0 – **für jeden** Vektor J, also auch bei nicht auskonvergierter Iteration. Deshalb werden beide Eigenschaften numerisch erzwungen (Pitfall (3) der Notizen).

## 2. Sichtfaktoren in 2D

### 2.1 Kern (eigene Herleitung)

3D-Kern dF = cos θ₁ cos θ₂ /(π r²) dA₂. Zwei in z unendlich lange Linienelemente im Abstand ρ (in der Ebene): r² = ρ² + z², cos θ₂ (bezogen auf die Flächennormale in der Ebene) ist cos θ₂ⁱⁿ · ρ/r, ebenso θ₁. Integration über z:
∫₋∞^∞ ρ²/(π (ρ² + z²)²) dz = ρ² · (π/(2ρ³))/π = 1/(2ρ).
Also **dF₁→₂ = cos θ₁ cos θ₂ /(2ρ) dl₂** (alle Winkel in der Ebene). Gleichwertig: die Richtung φ gegen die Normale ist **mit Dichte ½ cos φ auf (−π/2, π/2)** verteilt; mit u = sin φ ist u **gleichverteilt auf (−1, 1)**. Das ist die Abtastregel der Strahlen (Abschnitt 3).

### 2.2 Hottels Crossed-String-Regel (Referenz)

Für in einer Richtung unendlich lange Flächen gilt exakt F₁₂ = (Σ gekreuzte Fäden − Σ ungekreuzte Fäden)/(2 L₁) (Notizen, Abschnitt 3; [Wikipedia, View factor](https://en.wikipedia.org/wiki/View_factor); [Springer, DOI 10.1007/s00231-022-03203-4](https://link.springer.com/article/10.1007/s00231-022-03203-4)). Unverdeckte Fälle, die die Tests als Orakel nutzen:

| Fall | F₁₂ |
|---|---|
| zwei Streifen w₁, w₂ mit gemeinsamer Kante, senkrecht | (1 + r − √(1 + r²))/2, r = w₂/w₁ ([Wikipedia-Tabelle](https://en.wikipedia.org/wiki/View_factor); [Waterloo ME 353 nach Incropera](https://www.mhtlab.uwaterloo.ca/old/courses/me353/maple/rad/view21.html)); w₁ = w₂: 1 − √2/2 = **0,292893** |
| parallele, gegenüberliegende Platten Breite w, Abstand h | √(1 + (h/w)²) − h/w (Crossed-String: gekreuzt 2√(w² + h²), ungekreuzt 2h); h = w: **0,414214** |
| allgemein | Funktion `crossedStrings` in `tests/helpers/view-factor.ts` (vier Fadenlängen; nur unverdeckte, konvex sichtbare Paare) |

Die Formeln der Tabelle sind Sonderfälle derselben Fadenregel; die Tests rechnen das Orakel über die Fäden, nicht über die Implementierung.

## 3. Numerik der Sichtfaktoren

### 3.1 Varianten

| Variante | Vorteile | Nachteile |
|---|---|---|
| Crossed-String je Paar + Verdeckungstest | exakt ohne Verdeckung | Teilverdeckung braucht Unterteilung, O(N²) Paare, Sonderfälle |
| Hemicube/Rasterisierung | GPU-schnell (Notizen: TU Dresden) | in 2D ungebräuchlich, Aliasing |
| **Strahlen (Monte-Carlo/Quasi-MC)** + Zählen | Verdeckung automatisch, konkave Formen, GPU-geeignet (Notizen: ESA/NASA) | Stichprobenfehler, Reziprozität verletzt → Nachbehandlung |
| Strahlen durch das Zellraster (DDA in der Belegungsmaske) | nutzt Rasterung | Treppenkanten: Fläche bis √2 zu groß, falsche Normalen, Hohlraumeffekt bei ε < 1 |

**Gewählt:** Strahlen gegen **analytische Flächenstücke** (aus den Formkonturen der Szene, nicht aus dem Zellraster), beschleunigt durch ein gleichmäßiges Eimergitter (DDA über die Eimer, Strecken-Schnitt-Test je Eimer). Die Konturen sind exakt (Rechteck, Polygon, Ellipse als Polygon mit Strecken ≤ ¼ Patchlänge), Normalen und Längen stimmen – der Treppenfehler der Rasterkanten entfällt. **Abweichung vom Plan (nach Messung):** gerechnet wird in TypeScript in einem Web Worker statt auf der GPU – Interaktiv dauert die ganze Neuberechnung bei 256²/512² 16/37 ms (Akzeptanz < 100 ms), die Nachbehandlung (3.3) wäre ohnehin CPU-Arbeit, und die Oberfläche bleibt frei. Ein GPU-Raycaster bleibt Option für den Modus Genau bei großen Gittern (1024², 512 Strahlen: Strahlen ≈ 0,5 s).

### 3.2 Strahlen (deterministisch)

Je Patch K Strahlen aus einem **Rang-1-Gitter** (Fibonacci-Gitter): Strahl k hat Startparameter s = (k + ½)/K entlang der Strecke und Richtungsparameter u = 2·frac(k·g + ½) − 1 mit g = (√5 − 1)/2, Richtung φ = asin u gegen die Normale (Abschnitt 2.1). Quasi-Monte-Carlo-Fehler für glatte Integranden ~ (log K)/K statt K^(−½); unstetige Integranden (Verdeckungskanten) liegen dazwischen. Start bei p + n·10⁻⁶·L (L = Gebietsdiagonale), damit das eigene Stück nicht getroffen wird. Getroffen wird die nächste Strecke mit t > 0; zählt unabhängig davon, ob sie vorn oder hinten getroffen wird (rückseitige Treffer gibt es nur in undichten Ecken; sie bleiben in der Zeile, damit die Summe 1 bleibt). Strahlen, die das Gebiet ohne Treffer verlassen (Lücke zwischen Form- und Randstücken in Teilzellen), zählen zum Randstück der Austrittsseite, das dem Austrittspunkt am nächsten liegt.

Fᵢⱼ⁽⁰⁾ = (Treffer i→j)/K; Zeilensummen sind damit exakt 1.

### 3.3 Reziprozität und Bilanzschluss

1. Symmetrisieren der Austauschflächen: Gᵢⱼ = ½(ℓᵢFᵢⱼ⁽⁰⁾ + ℓⱼFⱼᵢ⁽⁰⁾) (symmetrisch, Zeilensummen ≈ ℓᵢ).
2. **Symmetrische Sinkhorn-Skalierung**: gesucht d > 0 mit Σⱼ dᵢGᵢⱼdⱼ = ℓᵢ; Iteration dᵢ ← √(dᵢ · ℓᵢ /(Σⱼ Gᵢⱼ dⱼ)); Gᵢⱼ ← dᵢ Gᵢⱼ dⱼ bleibt symmetrisch (Symmetrische Matrixskalierung, Sinkhorn & Knopp 1967; vgl. [arXiv 2511.04277, „Enforcing view factors“](https://arxiv.org/pdf/2511.04277)). Gemessen konvergiert sie nur linear (≈ 900 Schritte bis 10⁻¹³, bei 512² Genau > 1 s). Deshalb **höchstens 50 Schritte bzw. bis 10⁻⁴**, danach
3. **Ausgleich auf der Diagonale**: Gᵢᵢ = ℓᵢ − Σⱼ≠ᵢ Gᵢⱼ. Damit gelten Reziprozität und Zeilensumme 1 exakt (Energieerhaltung, Abschnitt 1); |Fᵢᵢ| ist der Rest der Skalierung, gemessen ≤ 4·10⁻⁴ (Abtastniveau). Gerade Stücke sehen sich physikalisch nicht selbst; der kleine Diagonalterm ist eine Korrektur des Stichprobenfehlers. Zeilen ohne jeden Treffer gibt es nicht (Gebiet geschlossen).

### 3.4 Patches

- **Formstücke:** Jede Kontur (Polygon in Weltkoordinaten, Ellipse mit ⌈Umfang/ℓ_p⌉ ≥ 32 Ecken) wird in Stücke ≤ ℓ_p unterteilt. Ein Stück ist eine Strahlungsfläche, wenn an seinem Mittelpunkt p die Materialien bei p + n·δ und p − n·δ (δ = ¼ min(Δx, Δy), Material der obersten Form bzw. Hintergrund) **eins undurchsichtig, eins durchsichtig** sind; die Normale zeigt ins Durchsichtige. Doppelte Kanten (deckungsgleiche Formen) entfallen, weil nur Stücke der Form zählen, der mindestens eine der beiden Seiten gehört (oberste Form an p ± nδ). Außerhalb des Gebiets gilt als undurchsichtig (keine Stücke auf dem Gebietsrand aus Formkanten).
- **Randstücke:** Je Gebietsseite, wo die angrenzende Zelle durchsichtig ist (Material bei Zellmitte der Randzelle), zusammenhängende Läufe in Stücke ≤ ℓ_p; Normale ins Gebiet. Art je Seite: **Umgebung** (schwarz, ε = 1, feste Temperatur T_sur, Standard = Anfangstemperatur der Szene) oder **reflektierend** (ε = 0, diffus; „adiabate Wand“ für Strahlung).
- **Außenflächen:** Liegt an einer Seite mit „Umgebung“ eine undurchsichtige Randzelle, tauscht ihre Randfläche direkt mit der Umgebung: q = ε σ (T⁴ − T_sur⁴) (kleiner Körper in großer Umgebung, F = 1). Sie nimmt nicht an der Radiosität teil.
- **Patchlänge** ℓ_p: Interaktiv 4·max(Δx, Δy), Genau 2·max(Δx, Δy); Strahlen K: Interaktiv 128, Genau 512 (Abschnitt 7).
- **Zellzuordnung:** Abtastpunkte entlang des Stücks im Abstand ≤ ½ min(Δx, Δy), je Punkt die Zelle bei p − n·½ min(Δx, Δy) (undurchsichtige Seite); Gewicht w_pc = Anteil der Punkte. Dieselben Gewichte für Temperatur (Tᵢ = Σ w T_c) und Rückgabe der Leistung → konservativ.

## 4. Radiosität lösen

- Referenz (f64): Jacobi J ← εE_b + (1 − ε) F J, Start J = E_b, bis max|ΔJ| < 10⁻¹⁰ · max E_b; bei ε_min klein (polierte Metalle) konvergiert Jacobi mit Rate ≈ (1 − ε_min) – höchstens 5000 Schritte, die Szene meldet Nichtkonvergenz.
- GPU je Bild: Jacobi **warm gestartet** vom J des vorigen Bilds, 8 Sweeps (Interaktiv) bzw. 32 (Genau). Weil qᵢ = Jᵢ − Hᵢ für jedes J konservativ ist (Abschnitt 1), verletzt eine unvollständige Iteration die Energieerhaltung nicht, sie verzögert nur die Einstellung bei sehr reflektierenden Flächen.
- Geschwindigkeit: dünn besetzt, je Zeile ≤ 2K Einträge.

## 5. Kopplung an die Leitung

- Je Zelle c eine **linearisierte Quelle** (W/m) im selben Format wie Randflächen der Leitung: Q_c(T) = A_c (T_c,lin − T) + B_c mit
  - A_c = Σᵢ w_ic ℓᵢ εᵢ 4σ Tᵢ,lin³ (W/(m·K)),
  - B_c = −Σᵢ w_ic ℓᵢ εᵢ (σ Tᵢ,lin⁴ − Hᵢ) (W/m),
  - T_lin, H vom Anfang des Bilds. Die Eigenemission wirkt damit in jeder RKL2-Stufe zustandsabhängig (Linearisierung für große Δt), die Einstrahlung der anderen Flächen ist um ein Bild verzögert.
- GPU: zusätzliche Einträge im Randpuffer `bnd` hinter den 2(nx + ny) Randflächen (je Zelle vec4 A, T_lin − T_ref, B, Akkumulator) – kein weiterer Storage-Buffer im Stufenkernel (Limit 8). Der Akkumulator zählt die zugeführte Strahlungsenergie für die Bilanz (eigener Term „Strahlung“).
- **Feste Zellen** (Körper fester Temperatur) strahlen und absorbieren, ihr eigener Term wird nicht gebucht (sie sind Energiequelle wie ein Dirichlet-Rand); die Bilanz bleibt geschlossen, weil nur Zufuhr in freie Zellen zählt.
- **Stabilität der Verzögerung:** Austausch zwischen zwei Flächen mit Kopplungsleitwert ~ A_c ist explizit im Bildtakt. Bedingung (eigene Abschätzung, explizites Euler auf C dT/dt = −A T): Δt_Bild ≤ ½ · min_c C_c/A_c mit C_c = ρc_p Δx Δy. Die Laufzeit begrenzt die simulierte Zeit je Bild entsprechend. Beispiel 2 mm-Zellen, Beton (ρc ≈ 2·10⁶ J/(m³K)), ε = 0,9, 293 K: A_c ≈ 0,9·5,4·0,002 ≈ 0,0098 W/(mK) bei ℓ ≈ Δx → C/A ≈ 8/0,0098 ≈ 800 s. Erst bei glühenden Flächen (1000 K: 4σT³ = 227 W/(m²K)) wird die Grenze im Zeitraffer spürbar.
- Implizite Schritte (Rückwärts-Euler, „stationär lösen“) kennen den Term nicht: mit Strahlung rechnet die Laufzeit nur RKL2/explizit/gekoppelt und sperrt „stationär lösen“ (Folgepunkt: Picard-Iteration mit A im Diagonalterm des Mehrgitters).

## 6. Gültigkeitsgrenzen und Annahmen

- Grau und diffus; spiegelnde Flächen (poliertes Metall, Low-E) verletzen die Diffus-Annahme (Notizen, Pitfall (2)). Kirchhoff α = ε gilt grau.
- Fluid vollkommen transparent (trockene Luft auf Raumskala: Notizen, Abschnitt 3 – teilnehmende Medien nur für Rauch/Feuer).
- 2D: Flächen unendlich tief; Strahlung aus der Ebene heraus gibt es nicht (Notizen: 2D-Besonderheiten).
- Auflösung: ℓ_p begrenzt die Ortsauflösung der Strahlungsquellen; Temperaturunterschiede innerhalb eines Stücks werden gemittelt.

## 7. Fehlerbudget und Parameter

- Quasi-MC mit K Strahlen je Stück und M Stücken je Fläche: Fehler einer flächengemittelten Größe ≈ c/(M·K) bis c/√(M·K) je nach Verdeckungskanten. Tests prüfen 1 % mit K = 512 (Genau); Interaktiv K = 128 erreicht ≈ 1–2 % (gemessen, Abschnitt 9).
- Kosten: N Stücke · K Strahlen; Eimergitter G² mit G = clamp(⌈√N⌉, 8, 128) – je Strahl ≈ G Eimer und wenige Strecken je Eimer.

## 8. Testorakel

1. Senkrechte gleich breite Streifen: F = 0,292893 (< 1 %) – Strahlen gegen Crossed-String.
2. Parallele Platten w, h (h/w = 1, ½, 2): F = √(1 + (h/w)²) − h/w (< 1 %).
3. Geschlossene Umschließung mit Verdeckung (Formen beliebig): Zeilensummen 1 (10⁻¹²), Reziprozität exakt, Σ ℓᵢqᵢ = 0 bis auf Rundung (10⁻¹⁰ relativ in f64), auch mit unvollständig iteriertem J.
4. Zwei schwarze Platten (ε = 1) im Vakuum, Umgebung 0 K: Nettoabgabe Platte 1 = ℓ₁σ(T₁⁴ − F₁₂T₂⁴) (< 1 % mit Strahlen; exakt mit Crossed-String-F).
5. Grau, Netzwerk mit rückstrahlender Fläche (Incropera Gl. 13.30, zwei Flächen + reflektierende Seiten, ε₁ = 0,8, ε₂ = 0,5): q₁₂ = σ(T₁⁴ − T₂⁴)/[(1 − ε₁)/(ε₁ℓ₁) + 1/(ℓ₁F₁₂ + 1/(1/(ℓ₁F₁R) + 1/(ℓ₂F₂R))) + (1 − ε₂)/(ε₂ℓ₂)] mit F aus Crossed-String – prüft den Radiositätslöser einschließlich ε = 0.
6. Kopplung: Energiebilanz der Gesamtszene mit Strahlung < 10⁻⁵ relativ (GPU), GPU ↔ f64 je Zelle < 10⁻⁴·ΔT_max; Außenfläche gegen ε σ (T⁴ − T_sur⁴).
7. Kosten: Neuberechnung der Sichtfaktoren einer typischen Szene < 100 ms (gemessen).

## 9. Messwerte

Entwicklungsrechner (Node 24, `tests/unit/sim/radiation/cost.bench.test.ts` und Messskript), ganze Neuberechnung (Stücke + Strahlen + Nachbehandlung):

| Szene | Gitter | Modus | Stücke | Zeit |
|---|---|---|---|---|
| Heizkörper unter dem Fenster | 256² | Interaktiv (4 Zellen, 128 Strahlen) | 301 | 16 ms |
| Heizkörper unter dem Fenster | 512² | Interaktiv | 598 | 37 ms |
| Heizkörper unter dem Fenster | 1024² | Interaktiv | 1191 | ≈ 115 ms |
| Kühlkörper mit Ventilator | 512² | Interaktiv | 687 | ≈ 36 ms |
| Heizkörper unter dem Fenster | 512² | Genau (2 Zellen, 512 Strahlen) | 1191 | ≈ 365 ms |

Genauigkeit (Tests): senkrechte Streifen und parallele Platten < 1 % gegen Crossed-String mit 512 Strahlen je Stück; graue Platten mit rückstrahlenden Seiten < 1 % gegen Incropera Gl. 13.30; Kupferplatte kühlt durch Strahlung < 0,5 % wie die konzentrierte Lösung; GPU-Zellquellen = f64 (A < 10⁻⁴, B < 10⁻³ des Größtwerts), 10 Bilder Strahlung + Leitung GPU ↔ f64 < 2·10⁻³·ΔT, Bilanz < 10⁻⁵.
