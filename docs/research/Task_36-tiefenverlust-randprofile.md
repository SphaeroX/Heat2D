# Task_36 – Wärmeverlust in die Tiefe und Randprofile

Aufarbeitung für Task_36 (Lücken L10 und L16 aus dem Energy2D-Funktionsabgleich, Task_28). Eigene Herleitung aus Lehrbuchwissen; kein Energy2D-Quelltext.

## 1. Modell: dünnes Bauteil mit Wärmeübergang an Vorder- und Rückseite

Ein 2D-Schnitt der Dicke d (Feld `scene.depth`) gibt über beide großen Flächen Wärme an die Umgebung T∞,z ab, mit dem Wärmeübergangskoeffizienten h_z je Seite. Die Temperatur über die Dicke wird als gleichmäßig angenommen. Die Energiebilanz eines Volumenelements dx·dy·d ergibt dann

ρc ∂T/∂t = ∇·(k∇T) + q − (2 h_z / d)(T − T∞,z).

Der letzte Term ist eine **volumetrische Senke mit h_V = 2h_z/d** in W/(m³·K). Das ist dieselbe Herleitung wie bei der Rippengleichung (Incropera, *Fundamentals of Heat and Mass Transfer*, Abschnitt 3.6, mit P/A_c = 2/d für eine breite Rippe; VDI-Wärmeatlas, Kapitel M1).

**Gültigkeit.** Die Annahme gilt bei Bi_z = h_z·d/(2k) ≪ 1. Ab 0,1 weicht die Temperatur über die halbe Dicke um mehr als etwa 5 % ab, und der Verlust wird überschätzt. Bei Fluiden (Luftschicht zwischen zwei Platten) beschreibt das Modell nur den Verlust an die Deckflächen. Die App bewertet deshalb Bi_z nur für feste Stoffe und zeigt ab 0,1 einen Hinweis.

**Zusammenspiel mit `scene.depth`.** Bisher hat die Tiefe nur Anzeigen umgerechnet (W/m ↔ W). Mit Tiefenverlust wirkt sie auch physikalisch über h_V. Ohne `depthLoss` bleibt alles bitgleich.

## 2. Diskretisierung

Im FV-Schema von Task_04 wird je freier Zelle mit dem Volumen V = dx·dy (je Meter Tiefe) Folgendes addiert:

Q_p = A (T∞ − T_p) mit A = h_V·V in W/(m·K).

- **Explizit/RKL2:** Der Term wird im Operator zuletzt addiert, nach den Flächen und der Strahlung. A geht in die Diagonalsumme D_p ein, und die explizite Grenze Cap/D_p sinkt entsprechend. RKL2 bleibt damit stabil.
- **Implizit/stationär:** Der Term gehört in die Diagonale wie die Kopplung an eine feste Zelle (Mehrgitter: s0 += A) und auf die rechte Seite. Er ist also voll implizit und für jedes Δt stabil. Er verankert außerdem das stationäre Problem: Auch ohne Ränder ist die Lösung eindeutig.
- **Bilanz:** Es gibt einen eigenen Posten `depth` = Σ ∫ Q_p dt über die freien Zellen, berechnet mit den Stufengewichten β (RKL2) bzw. im Rückwärts-Euler mit Tⁿ⁺¹. Auf der GPU hat jede Zelle einen eigenen Eintrag im Randpuffer mit Akkumulator, die Reduktion steht in Diagnosefeld 7.
- **Konvektion:** Der Term gehört zur Leitung. Der gekoppelte Heun-Schritt sieht ihn über denselben Operator.

## 3. Randprofil (L16)

Eine feste Randtemperatur kann als Profil T(s) vorgegeben werden. s ist die Position entlang der Seite: West/Ost von unten (y), Süd/Nord von links (x). Zwischen den Stützstellen wird linear interpoliert, davor und danach gilt der erste bzw. letzte Wert. Ausgewertet wird an den Flächenmitten s = (f + ½)·Δ. Der Löser kannte schon Randwerte je Fläche (`SideValue` als Array), dafür war keine Änderung am Löser nötig.

## 4. Testorakel

| Fall | Orakel | Kriterium |
|---|---|---|
| Gerade Rippe, Fuß T_b, Spitze adiabat, stationär | θ/θ_b = cosh(m(L − x))/cosh(mL), m² = h_V/k | Fehler < 0,05 K bei 80 Zellen, Ordnung > 1,8 |
| Platte ohne Randverluste, RKL2 | T = T∞ + (T₀ − T∞)·e^(−h_V t/ρc) | < 1e-4·ΔT, Bilanz < 1e-9 |
| Rückwärts-Euler, ein Schritt | (C/Δt + A)(T₁ − T₀) = A(T∞ − T₀) | 1e-9 |
| Stationär ohne Ränder | T ≡ T∞ | 1e-8 |
| Gekoppelter Schritt (Konvektion) | ΔE = Σ Zufuhr inkl. `depth` | 1e-10 |
| GPU ↔ f64 (RKL2, implizit, stationär) | f64-Referenzlöser | < 1e-4·ΔT_max, Posten `depth` 1e-3 |
| Blech im CPU-Rechenkern | Exponentialgesetz | < 1 % von ΔT₀, Bilanz < 1e-6 |
| Randprofil | lineare Interpolation an den Flächenmitten | 1e-9 |

## 5. Entscheidungen (per Delegation)

- Tiefenverlust je Szene, nicht je Material. Das Feld „optional je Material“ entfällt vorerst: Für eine Platte aus einem Stoff genügt die Szene, und h je Material bräuchte eine neue Materialeigenschaft mit Quelle. Das bleibt als offener Punkt.
- Vorgabe beim Einschalten: h = 10 W/(m²K) (freie Konvektion an Luft), T∞ = Umgebungstemperatur.
- Profil nur für feste Randtemperaturen. Für Wärmeübergang und Wärmestrom gibt es keine Profile; die Löserstruktur würde sie erlauben.
