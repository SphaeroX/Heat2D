# Task_14 – Konvektion: Boussinesq-Auftrieb, konjugierte Wärmeübertragung, Kopplung

> Wann lesen: bevor du die Kopplung von Strömung und Temperatur (`src/sim/ref/convection.ts`, `src/sim/gpu/convection.ts` + `convection.wgsl`), den Auftrieb, Ventilatoren, die Kennzahlen/Regime-Anzeige oder die Konvektions-Benchmarks änderst. Strömungsschema: [`Task_13-stroemung-projektion.md`](Task_13-stroemung-projektion.md); Leitungsschema: [`Task_04-referenzloeser-waermeleitung.md`](Task_04-referenzloeser-waermeleitung.md), Abschnitt 3; f32-Regeln: [`Task_05-gpu-waermeleitung-rkl2.md`](Task_05-gpu-waermeleitung-rkl2.md).

Stand: 2026-12-02. SI-Einheiten, 2D-Schnitt, integrale Größen je Meter Tiefe.

## 1. Ausgangslage aus der vorhandenen Recherche

Übernommen (zitiert, nicht neu recherchiert):

- Boussinesq-Näherung als Standard für Wärmeströme weit über den Lehrbuchbereich: bei Ra = 10⁶ und 240…960 K weicht die mittlere Nusselt-Zahl nur um 0,4–1,6 % vom Boussinesq-Wert ab (Le Quéré et al. 2005), Feldgrößen dagegen deutlich – **belegt**: Bericht, Abschnitt „Boussinesq trägt weiter als gedacht“; `physik_stand_der_technik.md`, Abschnitt 2.
- Warnschwelle β·ΔT > 0,1 (für Luft ab ≈ 30 K) als Empfehlung der Rechercheure; feste Grenzen nach Gray & Giorgini **nicht geprüft** (Quelle nicht zugänglich) – ebd.
- Ehrliche Regime-Grenze: seitlich beheizter Hohlraum stationär-laminar bis Ra ≈ 10⁸; 2D-„Turbulenz“ hat eine inverse Kaskade und ist keine 3D-Turbulenz (Boffetta & Ecke 2012) – **belegt**: Bericht, ebd.
- Überschlag der Rechercheure: 10-cm-Luftspalt, ΔT = 10 K → Ra ≈ 9·10⁵ (laminar); 1-m-Hohlraum → ≈ 10⁹; 2,5-m-Raum → ≈ 1,4·10¹⁰ – Schätzung mit Lehrbuch-Stoffwerten: ebd.
- Benchmark-Sollwerte de Vahl Davis / Hortmann: Nu = 2,243/2,245 (Ra 10⁴), 4,519/4,522 (10⁵), 8,800/8,825 (10⁶), Pr = 0,71 – **belegt** über Gjesdal et al. (arXiv physics/0305049). Rayleigh-Bénard zwischen starren Platten Ra_c = 1707,76 – Suchausschnitt (Quart. Appl. Math.), Wikipedia gerundet 1708.
- Konjugation auf einem Gitter: Energiegleichung konservativ mit harmonisch gemittelter Leitfähigkeit über die Fest/Fluid-Grenze → Temperatur- und Flussstetigkeit automatisch, h ist Ergebnis: Bericht, „Boussinesq …“; Schema Task_04/06.
- Auflösungsfaustregel der Rechercheure: Grenzschicht ≥ 3 Zellen, δ ≈ L·Ra^(−1/4) → auflösbares Ra ≈ (N/3)⁴ (Schätzung): Bericht, „Strömung: inkrementelle Projektion …“.
- Zeitskalen: Leitung in Wänden Stunden, Luftumwälzung Sekunden (10⁴…10⁵) → expliziter Zeitraffer statt verfälschter Stoffwerte: Bericht, „Randbedingungen, Stoffdaten und Zeitskalen“.

Neu geprüft bzw. ergänzt:

| Punkt | Ergebnis |
|---|---|
| Gitterbedarf Ra = 10⁶ | Ein gleichförmiges 128²-Gitter (DUGKS, zweite Ordnung) liefert Nu = 2,2431 / 4,5024 / **8,6796** (Ra 10⁴/10⁵/10⁶) – bei 10⁶ −1,4 % ([arXiv:1412.2866](https://arxiv.org/pdf/1412.2866)). Für 1 % bei Ra = 10⁶ wird hier **256²** verwendet; 10⁴/10⁵ mit 64²/128². |
| Herkunft der Sollwerte | de Vahl Davis: zentrale Differenzen zweiter Ordnung mit Richardson-Extrapolation ([Gjesdal et al.](https://arxiv.org/pdf/physics/0305049)); deshalb gegen die extrapolierten Werte vergleichen (Hortmann) – bei gleicher Toleranz trägt die Referenz selbst bis ≈ 0,3 % Fehler. |
| β Luft | ideales Gas: β = 1/T (exakt aus pV = nRT, [Wikipedia: Thermal expansion, „ideal gas“](https://en.wikipedia.org/wiki/Thermal_expansion)) → 3,411·10⁻³ 1/K bei 293,15 K. |
| β Wasser | 2,07·10⁻⁴ 1/K bei 20 °C, Engineering ToolBox, Tabelle „Water – Density, Specific Weight and Thermal Expansion Coefficients“, Zeile 20 °C ([d_595](https://www.engineeringtoolbox.com/water-density-specific-weight-d_595.html)); Nachbarzeilen 15 °C: 1,51, 25 °C: 2,57 (·10⁻⁴) – stark temperaturabhängig, nahe 4 °C null (nichtlineare Dichte ist Nicht-Ziel). |
| Pr | nicht gespeichert, sondern Pr = μ c_p / k aus den Bibliothekswerten (Luft: 1,813·10⁻⁵ · 1005 / 0,0257 ≈ 0,71). |

## 2. Modell

Im Fluid (konstante Dichte ρ, Viskosität μ, ν = μ/ρ, Wärmekapazität C_f = ρ c_p, Leitfähigkeit k):

```
∂u/∂t + ∇·(u⊗u) = −∇p'/ρ + ν∇²u + g β (T − T_b) e_y + f_fan
∇·u = 0
∂(C T)/∂t + ∇·(C_f u T) = ∇·(k∇T) + q
```

- **Auftrieb** mit g = 9,80665 m/s² nach unten (−y). p' ist die Abweichung vom hydrostatischen Druck der Bezugsdichte ρ(T_b): der hydrostatische Anteil ist damit **aus dem Druck herausgehalten**, die Projektion löst nur die dynamische Abweichung.
- **Bezugstemperatur T_b** = Anfangs-/Umgebungstemperatur der Szene (`initialTemperature`), konstant während der Rechnung. Begründung: Eine Konstante ändert in geschlossenen Gebieten nur p' (Gradient), nicht u; bei Auslässen (p' = 0 außen) muss T_b die Temperatur der Umgebung sein, aus der Luft nachströmt – das ist die Umgebungstemperatur. Energy2D bezog auf den Mittelwert **über das ganze Gitter inklusive Festkörper** – vermieden.
- **Konjugation:** Eine einzige Temperatur über Fluid und Festkörper; Leitung mit dem Task_04/06-Schema (Halbzellen, harmonisch), Advektion nur mit der Fluid-Wärmekapazität C_f über offene Flächen. In Mischzellen ist C die volumengemittelte Kapazität (Task_06); der advektive Fluss trägt C_f · (offener Volumenstrom) · T_Fläche.
- **Ventilator:** Rechteckgebiet mit Richtung d und Zielgeschwindigkeit U; Impulsquelle `f = w·κ(U d − u)` je Geschwindigkeitsknoten (w = Knotenanteil im Gebiet), κ = 1/(2Δt) (zieht je Teilschritt die halbe Differenz nach – eine weiche Vorgabe, die Projektion bleibt zuständig für ∇·u = 0). Volumenstrom ≈ U·Breite (m²/s je m Tiefe), Anzeige im Inspector.
- **Einlass:** Fluid tritt mit T_b ein (Einlasstemperatur = Umgebung). Rückströmung an Auslässen ebenfalls mit T_b.

## 3. Diskretisierung (gewählter Ansatz)

### 3.1 Advektion der Temperatur (Flussform)

Volumenströme auf den MAC-Flächen: `F_u(i, j) = θ_u u Δy`, `F_v(i, j) = θ_v v Δx` (m²/s). Fluss durch eine Fläche zwischen L und R (positiv L → R):

```
H = C_f · F · T_f,      T_f = MUSCL(F; T_LL, T_L, T_R, T_RR)  (van Leer, wie Task_13 `muscl`)
```

Fehlt der weitere Nachbar (Gebietsrand), gilt erste Ordnung. Gebietsrand: einströmend T_f = T_b, ausströmend T_f = T_P. Netto-Zufuhr je Zelle `A_P = Σ H_ein − Σ H_aus` (W/m). Jede Fläche wird von beiden Nachbarn mit **derselben Funktion und denselben Argumenten** berechnet → innere Flüsse heben sich exakt auf (diskrete Erhaltung; Testorakel 4.1).

### 3.2 Zeitintegration: Heun über Advektion + Leitung (ungesplittet)

Je Strömungsteilschritt (Δt aus der CFL-Reduktion, Task_13) nach dem Strömungsschritt:

```
T⁽¹⁾  = Tⁿ + Δt · (R(Tⁿ) + A(Tⁿ; uⁿ⁺¹)) / C
Tⁿ⁺¹ = ½ (Tⁿ + T⁽¹⁾) + ½ Δt · (R(T⁽¹⁾) + A(T⁽¹⁾; uⁿ⁺¹)) / C
```

R = Netto-Wärmezufuhr der Leitung (Task_04), A = Advektion (3.1). Gewählt, weil:

| Variante | für | gegen |
|---|---|---|
| Lie-Splitting (Strömung + Advektion, danach Diffusion über das Bildintervall mit RKL2) | große Leitungsschritte | Fixpunkt ist **nicht** der stationäre Zustand (Fehler O(τ)); bei Grenzschicht-dominierten Benchmarks (Nu auf 1 %) gefährlich; Bildintervall auf der CPU unbekannt (Δt entsteht auf der GPU) |
| Strang-Splitting | O(τ²) | doppelte Diffusionskosten, gleiche Zeitbuchhaltungsprobleme |
| **Heun ungesplittet** | Fixpunkt = exakter stationärer Zustand (R + A = 0); dasselbe Δt wie die Strömung; Energiebilanz mit Gewichten ½/½ exakt | expliziter Diffusionsschritt: Δt ≤ Δt_pos |

Stabilität: reelle Stabilitätsgrenze von Heun z ≥ −2. Leitung allein: z_max = 2 bei Δt_pos (Gershgorin, Task_05). Mit Advektion (CFL ≤ ½) gilt dieselbe Abwägung wie für die Viskosität in Task_13 (C_ν = 0,2 → z ≈ 1,6): **Δt ≤ 0,8·Δt_pos** zusätzlich zur CFL- und viskosen Grenze. Folge: In leitungsdominierten Szenen mit Strömung (Metalle, feine Gitter) bestimmt Δt_pos den Takt – der Leitungs-Zeitraffer mit eingefrorener Strömung ist Task_15.

Δt entsteht auf der GPU; die Wärmestufen lesen τ über eine Kopie aus der Strömungsuhr in einen eigenen Uniform-Puffer (kein Readback).

### 3.3 Auftrieb im Impuls

Konstant während eines Strömungsteilschritts (T aus dem Zustand vor dem Schritt) und in **beiden** Heun-Stufen addiert: `u⁽¹⁾ = uⁿ + Δt(L(uⁿ) − Gp/ρ + f)`, `u* = ½(uⁿ + u⁽¹⁾ + Δt(L(u⁽¹⁾) − Gp/ρ + f))` – damit ist der stationäre Zustand exakt der von `L − Gp/ρ + f = 0`. (Eine Vorab-Addition Δt·f nur auf uⁿ hätte einen stationären Fehler O(Δt·L′f).) T am v-Knoten = Mittel der beiden Zellen.

### 3.4 Energiebilanz

Zufuhr über den Rand = Leitung (Task_04) + Enthalpie `C_f F T_f` über Ränder; feste Zellen buchen zusätzlich die advektive Netto-Abgabe. Gewichte je Heun-Stufe ½·Δt. Damit gilt die Bilanz diskret exakt (Testorakel 4.2).

## 4. Testorakel

1. **Erhaltung (f64):** geschlossene Box mit quellenfreiem Strömungsfeld, adiabat: Σ C T konstant bis 10⁻¹²; mit Einlass/Auslass: ΔE = Σ verbuchte Zufuhr bis 10⁻¹².
2. **Bilanz (GPU):** geschlossene Box mit Konvektion, relativer Bilanzfehler < 10⁻⁵.
3. **Beschränktheit:** Advektion eines Sprungprofils in gleichförmiger Strömung erzeugt keine neuen Extrema (TVD).
4. **Hydrostatik:** stabil geschichtetes ruhendes Fluid (warm oben) bleibt in Ruhe (|u| < 10⁻⁹·U_ref) – prüft, dass der Auftrieb vollständig vom Druck aufgenommen wird.
5. **Einlass:** Kanal mit Einlass T_b und beheizter Wand – stationär `Q_Wand = C_f · Q_vol · (T̄_aus − T_b)` (Bilanz über die Zufuhrterme).
6. **de Vahl Davis** (Pr = 0,71, adiabate horizontale Wände): mittlere Nu an der heißen Wand gegen Hortmann 2,245 / 4,522 / 8,825 – „Genau“ 1 % (64², 128², 256²), „Interaktiv“ 5 %.
7. **Rayleigh-Bénard**, starre Platten, Gleitwände seitlich im Abstand λ_c/2 = π/3,117 · d (eine Rolle, exakte Eigenform für Gleitwände): Ra = 1600 klingt ab, Ra = 1800 wächst.
8. **Konjugation:** Wand zwischen zwei Fluidräumen (links heiß, rechts kalt): stationär Fluss links = Fluss durch die Wand = Fluss rechts (< 10⁻⁴ relativ).
9. **GPU ↔ f64:** gleiche Szene, gleiche Δt, 40 Teilschritte: T und u innerhalb 10⁻⁴ der Spannen.
10. **Regime:** 10-cm-Spalt, ΔT = 10 K → „laminar“; 2,5-m-Raum, ΔT = 10 K → „turbulent, 2D nicht repräsentativ“.

## 5. Kennzahlen und Regime (Festlegung)

Charakteristische Länge L = Höhe des Rechengebiets (Fluid füllt typischerweise das Gebiet; vereinfachend), ΔT = Spanne der Temperatur im Feld (Min/Max-Reduktion, Task_10), U = größte Geschwindigkeit.

```
Pr = μ c_p / k,  Ra = g β ΔT L³ / (ν α),  Re = U L / ν,  Gr = Ra/Pr
δ_th ≈ L · Ra^(−1/4)   (laminare Grenzschicht)
```

| Regime | Bedingung |
|---|---|
| turbulent – 2D nicht repräsentativ | Ra > 10⁹ (frei; Übergang an der senkrechten Platte, Lehrbuch Incropera Kap. 9, über die Recherchenotizen) oder Re > 2000 (erzwungen) |
| unteraufgelöst – qualitativ | sonst, wenn δ_th < 3 Zellen bzw. δ_v = L·Re^(−1/2) < 3 Zellen |
| laminar aufgelöst | sonst |

Zusätzlich Warnung „Boussinesq“ bei β·ΔT > 0,1. Nusselt an markierten Flächen: für jeden Wärmestromsensor `Nu = (Q/ℓ)·L/(k_f·ΔT)` (Q W/m durch die Linie, ℓ Linienlänge).

Die Schwellen sind Festlegungen dieses Projekts (Übergang frei 10⁹ aus der Literatur über die Recherchenotizen; Rohrströmung 2300 als Orientierung für erzwungen, hier gerundet 2000 für ebene Strömungen) – keine scharfen physikalischen Grenzen.

## 6. Grenzen und Fallstricke

- Ein Fluid je Szene (Task_13). Wasser nahe 4 °C: β fast 0 und Vorzeichenwechsel – lineares Modell nicht gültig (Nicht-Ziel).
- Expliziter Leitungsschritt in der Kopplung (Δt ≤ 0,8 Δt_pos): metallreiche Szenen mit Strömung laufen langsamer; kein RKL2 in der Kopplung.
- Konservativ nur bis auf f32-Rundung; Zustand weiterhin mit Kompensationsterm (Task_05).
- Advektion in Mischzellen mit kleiner Kapazität (sehr leichte Festkörper) könnte die CFL-Grenze der Temperatur verschärfen; mit realen Stoffen (C_Fest ≫ C_Luft) unkritisch.

## Quellen

- Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und `research_notes/…/physik_stand_der_technik.md` (Abschnitte 2, 8), `numerik_und_solver.md` – wie in Abschnitt 1 zitiert.
- K. Gjesdal et al.: Spectral element simulations of buoyancy-driven flow, [arXiv:physics/0305049](https://arxiv.org/pdf/physics/0305049) (Sollwerte de Vahl Davis/Hortmann, Methode).
- A coupled discrete unified gas-kinetic scheme for Boussinesq flows, [arXiv:1412.2866](https://arxiv.org/pdf/1412.2866) (Nu auf gleichförmigem 128²-Gitter).
- Engineering ToolBox: [Water Density, Specific Weight and Thermal Expansion Coefficients](https://www.engineeringtoolbox.com/water-density-specific-weight-d_595.html) (β Wasser, Zeile 20 °C: 2,07·10⁻⁴ K⁻¹).
- [Wikipedia: Thermal expansion](https://en.wikipedia.org/wiki/Thermal_expansion) (ideales Gas β = 1/T).
- Le Quéré et al. 2005; Barletta (arXiv:2206.03046); Boffetta & Ecke 2012 – über den Bericht.
- Eigene Herleitungen: Heun-Fixpunkt (3.2), Stabilitätsfaktor 0,8 (3.2), Auftrieb in beiden Stufen (3.3), Bilanzgewichte (3.4), Regime-Festlegung (5).
