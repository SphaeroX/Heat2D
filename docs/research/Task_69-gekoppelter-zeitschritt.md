# Task_69 – Gekoppelter Zeitschritt ohne Leitungsgrenze: Auszählung, Verfahren, Empfehlung

> Wann lesen: bevor du die Zeitintegration der Kopplung (`src/sim/ref/convection.ts` `stepCoupled`/`coupledTimeStep`, `src/sim/gpu/heat-solver.ts` `encodeCoupledStage`, `src/sim/gpu/convection.ts`, `applyFlowMode` in `src/ui/sim-runtime.ts`) oder `COUPLED_DT_FACTOR` änderst. Grundlagen: [`Task_14-konvektion-kopplung.md`](Task_14-konvektion-kopplung.md) (3.2 Heun ungesplittet), [`Task_05-gpu-waermeleitung-rkl2.md`](Task_05-gpu-waermeleitung-rkl2.md) (RKL2), [`Task_64-performance.md`](Task_64-performance.md) (Paket 4, Messwerte).

Stand: 2026-12-17. SI-Einheiten. „gemessen“ = mit temporären Skripten auf dieser Maschine (RTX 4080 Laptop, Dawn/D3D12) bzw. in f64 gerechnet; die Skripte sind nicht im Repo (Aufbau in Abschnitt 2 und 4.3 beschrieben, so dass sie sich nachbauen lassen). „eigene Rechnung“ = hier hergeleitet, nicht aus der Literatur.

## 1. Kurzfassung

1. **Auszählung (gemessen):** Von den 8 Galerieszenen mit Strömung sind **6 rein CFL-gebunden** (Gewinn durch Aufheben der Leitungsgrenze exakt 1,00), darunter „Heizkörper unter dem Fenster“ (CFL-Schritt 3,5 ms gegen Leitungsgrenze 192 ms, Faktor 54 Abstand). **2 Szenen sind leitungsgebunden** („Kanal mit Hindernis“, „Auto im Windkanal“, beide Aluminium in Luft, 1024 × 256): möglicher Gewinn **1,9× im Modus Interaktiv, 1,14× im Modus Genau**. Danach bindet die CFL-Grenze.
2. **Das Akzeptanzkriterium des Tasks ist nicht erreichbar:** „Heizkörper unter dem Fenster ≥ 2×“ kann kein Verfahren liefern, das nur die Leitungsgrenze aufhebt; die beste Metall-in-Luft-Szene erreicht 1,9× statt ≥ 2×.
3. **Obergrenze außerhalb der Galerie (eigene Rechnung):** Hinter der Leitungsgrenze steht die viskose Grenze 0,2·h²/ν. Für Metall in Luft ist der Gewinn deshalb höchstens α_Metall/ν ≈ 6,5 (Aluminium) bis 7,8 (Kupfer), mit Feuchte/Markierung höchstens ≈ 4; für reine Luftszenen höchstens 1/Pr ≈ 1,4. Die Schätzung „1×–20×“ aus der Vorab-Analyse ist damit für Luft zu hoch.
4. **Verfahren (falls doch umgesetzt wird):** „b3“ – Heun-Form mit RKL2 für die Leitung und eingefrorener Advektion als Quelle, im Korrektor mit dem Trapezmittel der Advektion von Tⁿ aus neu gelöst. Im f64-Prototyp: stationärer Fixpunkt erhalten, Zeitordnung ≈ 2, Bilanz exakt (10⁻¹²), keine Überschwinger, lineare Stabilität bei CFL ≤ 0,5 für alle Stufenzahlen. Lie- und Strang-Splitting verlieren den Fixpunkt (Drift 1000× bzw. 140× größer), m Euler-Teilschritte und die naive Heun-Hülle sind nur erster Ordnung.
5. **Empfehlung: Task mit Befund beenden** (Abschnitt 6). Alternative mit reduziertem Umfang und geändertem Akzeptanzkriterium ist in 6.2 beschrieben, Testorakel und Umsetzungsplan dafür in 7 und 8.

## 2. Auszählung: welche Grenze bindet

### 2.1 Methode

Für jede Galerieszene mit `flow` (`src/core/scene/examples/*.json`; die Projektbeispiele in `src/core/project/examples/` haben keine Strömung):

- **Statische Grenzen (f64):** CPU-Rasterung → `assembleProblem` → `buildCoefficients`; Leitung 0,8·Δt_pos = 0,8·min Cap_p/D_p über alle freien Zellen (`maxStableDt`), zusätzlich getrennt nach Fluidzellen (Feld `SOLID` < ½) und Festkörperzellen; viskos `VISCOUS_DT_FACTOR`·h²/ν; Skalare `scalarDtLimit` für Markierung/Feuchte.
- **CFL bei entwickelter Strömung (GPU, gemessen):** gekoppelter Lauf wie `tests/browser/sim/gpu/convection-scenes.bench.test.ts` (`GpuHeatSolver` + `GpuFlowSolver` + `GpuConvection`, Ventilatoren, Zulufttemperatur), in beiden Modi (CFL 0,5 / 0,3, Druckbudget des Modus), mit der heutigen Grenze `dtMax` = 0,8·Δt_pos. Alle 100 Teilschritte `readClock()`: Δt und `maxRate`. `maxRate` enthält schon das Beschleunigungskriterium (`cell_rate`: max(|u|/Δx + |v|/Δy, √(CFL·|a|/h))). Daraus Δt_frei = min(CFL/`maxRate`, viskos, Skalar) = der Schritt ohne Leitungsgrenze. Laufzeit je Szene bis zur angegebenen simulierten Zeit oder 30 s Wanduhr.
- **Gewinnfaktor** = Σ Δt_frei / Σ Δt_heute über die zweite Hälfte der Abtastungen (entwickelt); über den ganzen Lauf (mit Anlauf) weicht er höchstens um 0,08 ab.
- **Nicht nachgebildet:** Strahlung, Sonne und Thermostat in „Haus in der Sonne“ (der Lauf rechnet nur die Strömung aus den Anfangstemperaturen), Feuchte-Auftrieb in „Stoßlüften“. Beide Szenen sind um Faktoren 500 bzw. 400 CFL-gebunden; der Befund hängt nicht daran.

### 2.2 Ergebnis (gemessen)

Zeiten in ms. „Leitung“ = 0,8·Δt_pos (alle freien Zellen); in Klammern die Grenze nur der Fluidzellen, wenn sie abweicht.

| Szene | Gitter, h | Leitung 0,8·Δt_pos | viskos | Skalar | Δt heute Int. / Genau | Δt_CFL Int. / Genau | bindet | Gewinn Int. / Genau |
|---|---|---|---|---|---|---|---|---|
| Heizkörper unter dem Fenster | 256², 4,69 mm | 192 (Luft; Festkörper 4160) | 292 | – | 3,53 / 2,08 | 3,53 / 2,08 | CFL | **1,00 / 1,00** |
| Zylinder im Auftrieb | 192 × 320, 1,56 mm | 5,87 (Luft; Kupfer ist fest) | 32,4 | – | 1,53 / 0,98 | 1,53 / 0,98 | CFL | 1,00 / 1,00 |
| Topf mit Wasser | 240 × 80, 1,0 mm | 1120 (Wasser; Stahl ist fest) | 199 | – | 20,2 / 11,0 | 20,2 / 11,0 | CFL | 1,00 / 1,00 |
| Stoßlüften im Winter | 384 × 192, 16,7 mm | 1760 (Luft; Festkörper 55 800) | 3690 | 2310 | 4,16 / 2,32 | 4,16 / 2,32 | CFL | 1,00 / 1,00 |
| Haus in der Sonne | 256 × 128, 39 mm | 10 000 (Luft; Festkörper 307 000) | 20 300 | – | 19,7 / 11,9 | 19,7 / 11,9 | CFL | 1,00 / 1,00 |
| Kühlkörper mit Ventilator | 512 × 208, 0,385 mm | 0,307 (Alu; Luft 0,379) | 1,96 | – | 0,0334 / 0,0193 | 0,0334 / 0,0193 | CFL | 1,00 / 1,00 |
| **Kanal mit Hindernis** | 1024 × 256, 0,977 mm | **1,95** (Alu; Luft an Alu 2,49) | 12,7 | – | 1,95 / 1,95 | 3,75 / 2,25 | **Leitung** | **1,90 / 1,14** |
| **Auto im Windkanal** | 1024 × 256, 0,977 mm | **1,95** (Alu; Luft an Alu 2,58) | 12,7 | – | 1,95 / 1,95 | 3,72 / 2,23 | **Leitung** | **1,92 / 1,15** |

Weitere Beobachtungen:

- In den beiden leitungsgebundenen Szenen läuft die Leitungsgrenze in 100 % (Genau: 96–100 %) der Schritte an. Nur 1,2 % (Kanal) bzw. 5,5 % (Auto) der Zellen haben eine eigene Grenze unter Δt_frei – das Aluminium und die Luftzellen direkt daran (harmonischer Leitwert zur Metallzelle).
- In Szenen mit festgehaltenen Metallkörpern (Rolle `fixed`: Kupferzylinder, Stahltopf, Heizkörper) zählt das Metall nicht zu Δt_pos (feste Zellen sind ausgenommen). Dort bindet höchstens die Luft selbst.
- Gemessene Teilschritte je Sekunde im Zähllauf (mit Rücklesung alle 100 Schritte, kein Maßstab für die App): 470–830 (Interaktiv), 360–660 (Genau).
- Strahlung, Thermostat, Sonne und Planer sind in keiner Szene die bindende Grenze: sie begrenzen die simulierte Zeit **je Rechen-Batch** (`THERMOSTAT_FRAME_DT` 10 s, `SUN_FRAME_DT` 120/60 s, `radDtLimit`), nicht den Teilschritt; bei ≈ 220 Batches/s liegen sie Größenordnungen über dem Erreichten.

### 2.3 Warum so wenige Szenen leitungsgebunden sind (eigene Rechnung)

Mit homogener Zelle ist Δt_pos = h²/(4α). Verhältnisse der Grenzen:

- **Leitung des Fluids gegen Viskosität:** (0,2·h²/ν) / (0,8·h²/(4α)) = α/ν = 1/Pr. Luft: 1,4. Wasser: 0,14 – dort bindet die viskose Grenze vor der Leitung. Eine Szene ohne freies Metall kann also höchstens 1,4× gewinnen.
- **Leitung des Metalls gegen Viskosität der Luft:** (0,2·h²/ν) / (0,2·h²/α_M) = α_M/ν. Aluminium (9,7·10⁻⁵ m²/s) 6,5; Kupfer (1,17·10⁻⁴) 7,8; Eisen (2,3·10⁻⁵) 1,5; Edelstahl (4·10⁻⁶) < 1. Mit Feuchte oder Markierung (D = 2,4·10⁻⁵ bzw. 2·10⁻⁵ m²/s) bindet vorher die Skalargrenze: α_M/D ≈ 4 (Aluminium).
- **Leitung des Metalls gegen CFL:** Δt_CFL/Δt_Leitung = (CFL·h/U)/(0,2·h²/α_M) = 5·CFL·α_M/(U·h). Die Leitung bindet nur, wenn U·h < 5·CFL·α_M, für Aluminium und CFL 0,5 also U·h < 2,4·10⁻⁴ m²/s: bei h = 1 mm nur für U < 0,24 m/s, bei h = 4 mm nur für U < 0,06 m/s. Freie Konvektion in Raumgröße (U ≈ 0,3 m/s, h ≈ 5 mm) ist immer CFL-gebunden.

Folge: Der Hebel wirkt nur bei **freiem (nicht festgehaltenem) gut leitendem Metall, feinem Gitter (h ≲ 1 mm) und langsamer Strömung** – typisch Elektronik im Millimetermaßstab mit freier Konvektion. In der Galerie trifft das zwei Szenen, und dort nur bis zur CFL-Grenze (1,9×).

## 3. Literatur

| Quelle | geprüft | Befund |
|---|---|---|
| Verwer, Sommeijer & Hundsdorfer: RKC time-stepping for advection-diffusion-reaction problems, *J. Comput. Phys.* 201 (2004) 61–79, [DOI 10.1016/j.jcp.2004.05.002](https://doi.org/10.1016/j.jcp.2004.05.002); gelesen als CWI-Bericht [MAS-E0405](https://ir.cwi.nl/pub/4034/04034D.pdf) | Volltext (Abschnitte 1, 3) | (1) Operator-Splitting „is not exact for steady states“ und kann große Splitting-Fehler geben, wenn sich schnelle und langsame Skalen fast ausgleichen (Einleitung) – deckt sich mit Task_14 und dem Prototyp (4.3). (2) Advektion **in** den Stufen eines stabilisierten Verfahrens verlangt große Dämpfung (ε = 10 statt 2/13); mit wachsendem ε wird der Stabilitätsstreifen breiter, aber kürzer; im Grenzfall ε → ∞ wächst die reelle Grenze nur noch linear, β(s) ≈ 2(s − 1) (Gl. 3.7). (3) Rein imaginäre Eigenwerte (zentrale Differenzen) sind ausgeschlossen; für Upwind dritter Ordnung CFL-Grenzen ν(s) von 0,87 (s = 2) bis 1,70 (s ≥ 9) (Gl. 3.10). Folgerung hier: Advektion nicht in die RKL2-Stufen legen, sondern als eingefrorene Quelle führen. |
| Verwer & Sommeijer: An implicit-explicit Runge-Kutta-Chebyshev scheme for diffusion-reaction equations, *SIAM J. Sci. Comput.* 25 (2004) 1824–1835; Zusammenfassung über den CWI-Bericht [MAS-R0305](https://ir.cwi.nl/pub/4152/) | nur Zusammenfassung | IMEX-RKC: Diffusion explizit in den Stufen, steife Reaktion implizit; unbedingt stabil für Reaktions-Jacobi-Matrizen mit reellem Spektrum, Diffusionsstabilität unverändert. Für Heat2D nicht direkt übertragbar (unsere Zusatzterme sind Advektion, nicht steife Reaktion). Details **nicht geprüft**. |
| Meyer, Balsara & Aslam: A stabilized Runge–Kutta–Legendre method for explicit super-time-stepping of parabolic and mixed equations, *J. Comput. Phys.* 257 (2014) 594–626, [DOI 10.1016/j.jcp.2013.08.021](https://doi.org/10.1016/j.jcp.2013.08.021), [OSTI-Zusammenfassung](https://www.osti.gov/scitech/biblio/22230848) | nur Zusammenfassung (Volltext nicht frei) | RKL1/RKL2, „convex monotonicity preserving“ auch bei variablen Koeffizienten, im Gegensatz zu RKC. Wie die Autoren „mixed equations“ (hyperbolisch + parabolisch) koppeln und ob die Monotonie-Aussage mit Quellterm gilt: **nicht geprüft**. Deshalb ist die Beschränktheit mit Quelle hier ein Experiment (4.3), keine zitierte Eigenschaft. |
| Vaidya, Prasad, Mignone, Sharma & Rickler: Scalable explicit implementation of anisotropic diffusion with Runge–Kutta–Legendre super-time-stepping, *MNRAS* 472 (2017), [arXiv:1702.05487](https://arxiv.org/html/1702.05487v2) | Abschnitte 3, 3.1, 3.3, 4.1 (bis Zeichen 100 000 der HTML-Fassung) | Parabolischer Teil „in an operator split fashion“ nach dem hyperbolischen Schritt; Superschritt = hyperbolischer CFL-Schritt (Gl. 17: Δt_h = Δt_p (s² + s − 2)/4 für RKL2); keine Aussage zur Ordnung der Kombination; Genauigkeit nimmt bei großen Verhältnissen ab (C_p ≳ 200–10³); keine negativen Temperaturen in den Teilstufen („enforced by construction“, mit Verweis auf Meyer et al.). Splitting ist dort akzeptiert, weil es um instationäre Astrophysik geht – für unsere stationären Benchmarks (Nu auf 1 %) nicht ausreichend. |

Nicht recherchiert: lokale Zeitschrittverfahren, IMEX mit impliziter Leitung in der Kopplung (Bewertung in 4.4 aus eigener Überlegung).

## 4. Verfahren

Bezeichnungen: R(T) = Netto-Zufuhr der Leitung inkl. Quellen und Ränder (W/m), A(T) = Advektion mit den Flächenflüssen aus uⁿ⁺¹ (W/m), C = Kapazität, τ = Strömungsschritt. Φ_D(T₀, g, τ) = Lösung von C·dY/dt = R(Y) + g über τ mit **konstanter** Zusatzquelle g ab Y(0) = T₀.

### 4.1 Kandidaten

| | Verfahren | Schritt |
|---|---|---|
| heute | Heun ungesplittet | T⁽¹⁾ = Tⁿ + τ(R + A)(Tⁿ)/C; Tⁿ⁺¹ = Tⁿ + ½τ[(R + A)(Tⁿ) + (R + A)(T⁽¹⁾)]/C |
| Lie | Advektion (Heun), danach RKL2-Leitung | – |
| Strang | RKL2 τ/2, Advektion τ, RKL2 τ/2 | – |
| naiv | Heun-Hülle ½(Tⁿ + Φ(Φ(Tⁿ))) mit Φ(T) = Φ_D(T, A(T), τ) | – |
| **b3** | **Heun-Form mit Trapezquelle** | T⁽¹⁾ = Φ_D(Tⁿ, A(Tⁿ), τ); **Tⁿ⁺¹ = Φ_D(Tⁿ, ½[A(Tⁿ) + A(T⁽¹⁾)], τ)** |
| b2 | Mittelpunktquelle | T^(½) = Φ_D(Tⁿ, A(Tⁿ), τ/2); Tⁿ⁺¹ = Φ_D(Tⁿ, A(T^(½)), τ) |
| a | wie b3, Φ_D = m Heun-Teilschritte der Leitung (m = ⌈τ/(0,8·Δt_pos)⌉) | – |
| a′ | wie b3, Φ_D = m Euler-Teilschritte | – |

Φ_D mit RKL2: dieselbe Rekursion wie `rkl2Core`, nur M(Y) = (R(Y) + g)/C statt R(Y)/C (auch im γ̃-Term mit M(Y₀)).

### 4.2 Eigenschaften (eigene Rechnung)

- **Fixpunkt:** Gilt R(T) + A(T) = 0, dann ist die rechte Seite von Φ_D(T, A(T), ·) bei Y = T null; jede RKL2-Stufe und jeder Teilschritt gibt T zurück. Damit T⁽¹⁾ = T, Trapez- bzw. Mittelpunktquelle = A(T), Tⁿ⁺¹ = T. **b3, b2, a, a′ und die naive Hülle erhalten den stationären Zustand exakt** (wie Heun ungesplittet). Lie und Strang nicht: nach dem Advektionsteil ist das Feld nicht mehr im Gleichgewicht der Leitung.
- **Zeitordnung:** Exakt gilt Y(τ) = e^{τL}Tⁿ + ∫₀^τ e^{(τ−s)L} a(s) ds. Ersetzt man a(s) durch das Trapezmittel (b3) oder den Mittelpunktwert (b2), ist der lokale Fehler O(τ³), sofern der Prädiktor O(τ²) genau ist und Φ_D zweiter Ordnung löst (RKL2, Heun-Teilschritte) → **zweite Ordnung**. Die naive Hülle ist nur erster Ordnung: ½(u + Φ(Φ(u))) ist nur dann zweiter Ordnung, wenn Φ ein Euler-Schritt ist; Φ_D enthält aber schon den Term ½τ²·L(Lu + a). Euler-Teilschritte (a′) haben einen Fehler erster Ordnung in Δt_pos, der mit τ nicht kleiner wird.
- **Grenzfälle:** Ohne Leitung (R ≡ 0) liefert RKL2 mit konstanter Quelle exakt Y₀ + τg/C; b3 ist dann **genau Heun** für die Advektion (SSP-Form bleibt, MUSCL/van Leer wie heute). Ohne Advektion ist b3 ein RKL2-Schritt (zweimal gerechnet). b2 ist im Advektionsgrenzfall die Mittelpunktregel – gleiche Stabilitätsfunktion wie Heun, aber keine konvexe Kombination von Euler-Schritten (SSP-Koeffizient 0), deshalb b3 bevorzugt.
- **Lineare Stabilität (Modellproblem, gerechnet):** y′ = λy + ay mit z_d = τλ ∈ [−(s² + s − 2)/2, 0], RKL2-Stabilitätsfunktion R_s, φ = (R_s − 1)/z_d. Verstärkung b3: G = R_s + ½φz_a(1 + R_s + φz_a). Abgetastet für s = 2 … 30, 401 Werte z_d, Advektionsspektren Upwind 1. Ordnung, Upwind 3. Ordnung (κ = 1/3) und Fromm (unlimitiertes MUSCL): **max |G| = 1,000000 bei CFL 0,3 und 0,5** für b3 und b2. Im Stabilitätsintervall gilt 0 < R_s ≤ 1 und 0 ≤ φ < 1 (gerechnet für s = 2, 3, 5, 10, 20). Das Modell setzt kommutierende Operatoren voraus und deckt den Limiter nicht ab – es ersetzt die Tests in 7 nicht.
- **Energiebilanz:** Σ_p C_p(Tⁿ⁺¹ − Tⁿ) = τ Σ_k β_k Σ_p R_p(Y_k) + τ Σ_p g_p, mit den RKL2-Bilanzgewichten β_k der **Korrektor**-Lösung (Σβ_k = 1) und g = ½[A(Tⁿ) + A(T⁽¹⁾)]. Die Advektion bucht also wie heute mit ½/½, die Leitungsposten mit β_k der zweiten Lösung; die Prädiktor-Lösung bucht nichts. Innere Advektionsflüsse heben sich weiter exakt auf.
- **Kompensation (TwoSum, Task_05):** Der Zustand wird nur einmal je Teilschritt geschrieben (Ende des Korrektors, Zuwachsform Tⁿ + d_s); der Prädiktor ist ein Hilfsfeld ohne Kompensationsterm. Die Kompensation bleibt damit wie bei RKL2 in der reinen Leitung.

### 4.3 Prototyp-Experiment (f64, gemessen)

Aufbau: Hohlraum 30 mm × 30 mm, 24², Luft (k 0,0257, ρ 1,204, c_p 1005, μ 1,813·10⁻⁵, β 1/293,15), West 303,15 K, Ost 293,15 K, oben/unten adiabat, Haftwände; freier Aluminiumblock 10 mm × 10 mm (k 237, ρ 2700, c_p 900) bei (11 mm, 14 mm). Δt_pos = 4,005 ms, 0,8·Δt_pos = 3,20 ms, Δt_CFL = 21,2 ms, viskos 20,8 ms → Δt_frei/Δt_heute = 6,48. Anlauf mit `stepCoupled` bis t = 40 s (12 484 Schritte), dann Flächenflüsse eingefroren.

**Fixpunkt** – ein Schritt mit τ = 5,2·Δt_pos ab dem (fast) stationären Feld, Drift max|ΔT|/τ:

| Verfahren | Drift, K/s |
|---|---|
| heute (Heun, 0,8·Δt_pos) | 4,81·10⁻⁴ (Restinstationarität des Anlaufs) |
| b3, b2, a, a′ | 4,81·10⁻⁴ |
| naive Hülle | 4,80·10⁻⁴ |
| Strang | 6,63·10⁻² (× 140) |
| Lie | 5,27·10⁻¹ (× 1100) |

**Zeitordnung** – Störung „Block + 5 K“, eingefrorene Flüsse, t_Ende = 0,6 s, Referenz Heun mit 0,05·Δt_pos; Fehler max|T − T_ref| in K; „Ausw.“ = Operator-Auswertungen (Leitungsstufen + Advektionen):

| Verfahren | τ = 5,17 Δt_pos | 2,58 | 1,29 | 0,65 | beobachtete Ordnung |
|---|---|---|---|---|---|
| heute (Heun, τ = 0,80 Δt_pos, 376 Ausw.) | – | – | – | 1,55·10⁻⁵ | – |
| **b3** RKL2 + Trapezquelle | 4,20·10⁻⁴ (348 Ausw.) | 1,09·10⁻⁴ | 3,21·10⁻⁵ | 1,26·10⁻⁵ | 1,95 / 1,76 / (Referenzgrenze) |
| b2 RKL2 + Mittelpunktquelle | 3,31·10⁻⁴ (319) | 9,08·10⁻⁵ | 2,78·10⁻⁵ | 1,15·10⁻⁵ | 1,87 / 1,71 |
| a Heun-Teilschritte + Trapezquelle | 4,13·10⁻⁴ (870) | 1,02·10⁻⁴ | 2,38·10⁻⁵ | 1,26·10⁻⁵ | 2,02 / 2,09 |
| a′ Euler-Teilschritte + Trapezquelle | 3,44·10⁻³ (464) | 3,05·10⁻³ | 3,06·10⁻³ | 3,07·10⁻³ | ≈ 0 (Sockel) |
| naive Hülle | 2,62·10⁻² | 1,27·10⁻² | 6,24·10⁻³ | 3,10·10⁻³ | 1,0 |
| Lie | 1,02·10⁻¹ | 5,31·10⁻² | 2,83·10⁻² | 1,46·10⁻² | 0,95 |
| Strang | 7,87·10⁻³ | 2,15·10⁻³ | 3,21·10⁻⁴ | 9,14·10⁻⁵ | ≈ 2 |

Die letzte Spalte der zweiten Ordnung flacht ab, weil die Referenz selbst ≈ 10⁻⁵ K Fehler hat. In allen Läufen: **kein Wert außerhalb der Anfangs- und Randspanne** (Überschreitung exakt 0) und für b3/b2/a/a′ **Bilanzabweichung ≤ 3·10⁻¹² J/m** je Schritt (Σ C ΔT gegen die verbuchte Zufuhr nach 4.2).

Einordnung: b3 ist bei 6,5-fachem Schritt 27× ungenauer als heute (4,2·10⁻⁴ K bei 5 K Störung, relativ 8·10⁻⁵) und braucht für dieselbe simulierte Zeit etwa gleich viele Leitungs-/Advektionsauswertungen, aber 6,5× weniger Strömungsschritte. a (Heun-Teilschritte) ist gleich genau, kostet 2,5× so viele Auswertungen und wächst linear statt mit √ des Schrittverhältnisses.

### 4.4 Alternativen

- **Lokales Zeitschrittverfahren nur im Festkörper:** verlangt eine konservative Flussanpassung an der Grenze zwischen Zellen mit verschiedenem Takt und bricht die „eine Temperatur, ein Operator“-Struktur des Kernels (`heat.wgsl`). Die betroffenen Zellen sind nur 1–5 % des Gitters, aber auf der GPU kostet eine Stufe über das ganze Gitter ohnehin nur 8,5 µs (512²) – der Aufwand lohnt nicht. Nicht empfohlen.
- **Implizite Leitung im gekoppelten Schritt (vorhandenes MGPCG):** Fixpunkt und Stabilität wären gegeben (IMEX-Trapez), aber ein Rückwärts-Euler-Schritt kostet gemessen ≈ 13 ms (512², Budget 16) gegen ≈ 1,1 ms des ganzen Strömungsteilschritts. Scheidet aus.
- **Faktor 0,8 anheben:** Heun ist reell nur bis z = −2 stabil, also höchstens 1,0·Δt_pos (× 1,25) ohne jede Reserve für die Advektion. Scheidet aus.
- **Advektion in die RKL2-Stufen (ungesplittet RKL2 über R + A):** die undämpfte RKL2-Stabilitätsregion ist ein schmaler Streifen an der negativen reellen Achse; nach Verwer, Sommeijer & Hundsdorfer braucht das starke Dämpfung und kostet die quadratische Reichweite. Scheidet aus.

### 4.5 Nebenbedingungen einer Umsetzung

- **Stufenzahl ohne Rücklesung:** τ entsteht auf der GPU (CFL-Reduktion). RKL2 ist für jedes τ ≤ `rkl2MaxDt(s, Δt_pos)` stabil; s wird deshalb auf der CPU festgelegt und `dtMax` = min(`rkl2MaxDt(s, Δt_pos)`, viskos ist schon im Kernel, Skalargrenze, Batch-Grenzen). Vorschlag: s ∈ {heutiger Pfad, 3, 5, 7} aus dem zuletzt gelesenen Δt der Strömungsuhr (`FlowClock.dt`) mit Hysterese; liegt Δt unter 0,8·Δt_pos, bleibt der heutige Pfad (bitgleich, keine Mehrkosten in CFL-gebundenen Szenen).
- **Skalargrenze wird explizit nötig:** Heute schützt 0,8·Δt_pos die Skalare nur zufällig mit (D = 2…2,4·10⁻⁵ m²/s ≈ α_Luft). `scalarDtLimit` muss in `dtMax` der Laufzeit eingehen (f64: `coupledTimeStep` tut das schon).
- **Stabile Schichtung (Task_32 offen):** Der Auftrieb ist explizit (Kraft aus Tⁿ, T mit uⁿ⁺¹). Für die gestaffelte Kopplung ist die lineare Grenze N·Δt < 2 (eigene Abschätzung, nicht bewiesen); Task_32 hat bei schräger Schichtung Δt ≤ 0,5/N gebraucht. Heute begrenzt 0,8·Δt_pos den Schritt in ruhender Luft; ohne diese Grenze steigt die Obergrenze auf die viskose (× 1,4 in Luft, bis × 7,8 mit Metall). In „Haus in der Sonne“ ist schon heute 0,8·Δt_pos = 10 s > 1/N ≈ 2,4 s (bei 5 K/m) – das Risiko besteht also bereits, das Aufheben vergrößert es. Eine Umsetzung braucht die Grenze Δt ≤ 0,5/N_max (N² = gβ·max(0, −g_dir·∇T)) im Kernel `cell_rate`; das ändert den heutigen Schritt in ruhender, geschichteter Luft und ist damit nicht bitgleich (eigener Schalter).
- **Batch-Grenzen:** Strahlung, Thermostat und Sonne begrenzen die Zeit je Batch; gekoppelt wird der einzelne Teilschritt nicht gekürzt (`cap` = max(1, …)). Mit größerem τ muss `dtMax` ≤ Batch-Grenze gelten, sonst überschreitet ein einzelner Schritt die Grenze (auf groben Gittern mit dämmenden Oberflächen liegt `radDtLimit` unter Δt_pos – das kann schon heute eintreten). Ob die linearisierte Strahlungsquelle (`coef.rad`) in Δt_pos der GPU vollständig enthalten ist, ist **nicht geprüft**.
- **Planer-Zeitgrenze:** bleibt (`flow.setTimeLimit` kürzt τ auf der GPU; festes s verträgt kleineres τ).
- **Verlauf/Fortsetzung (Task_26):** Wechselt s je Batch, muss das Bild-Journal s mitschreiben, sonst ist das Nachrechnen nicht bitgleich.
- **GPU-Aufwand:** je Teilschritt 2 × `advect` wie heute, 2·s Leitungsstufen statt 2; bei s = 3 also + 4 Stufen ≈ 34 µs (512²) bzw. ≈ 116 µs (1024²) gegen ≈ 1,1 bzw. 3,8 ms je Teilschritt (Task_65), d. h. + 3 %. Zusätzlich ein Puffer für A(Tⁿ) bzw. das Trapezmittel und ein Hilfsfeld für T⁽¹⁾. Pipelines über Rezepte (Task_68), kalte Übersetzungszeit messen.

## 5. Erwarteter Gewinn bei Umsetzung

| Szene | heute | erwartet (Interaktiv) | erwartet (Genau) |
|---|---|---|---|
| Kanal mit Hindernis (App, 1024 × 256) | ≈ 1,29 s/s (Task_66) | ≈ 2,3–2,4 s/s (× 1,8–1,9 nach ≈ 3 % Mehrkosten) | × 1,1 |
| Auto im Windkanal | – | × 1,8–1,9 | × 1,1 |
| alle anderen 6 Strömungsszenen | – | × 1,00 (heutiger Pfad) | × 1,00 |
| Nutzerszenen: freies Al/Cu in Luft, h ≲ 1 mm, U ≲ 0,2 m/s | – | bis × 6,5 / 7,8 (viskose Grenze), mit Feuchte bis × 4 | CFL 0,3 statt 0,5: entsprechend weniger |

Schätzungen aus der Auszählung; nicht in der App gemessen.

## 6. Empfehlung

### 6.1 Entscheidungsvorschlag: Task mit Befund beenden

Begründung:

1. Das Akzeptanzkriterium ist **prinzipiell unerfüllbar**: „Heizkörper unter dem Fenster“ ist um den Faktor 54 CFL-gebunden, Gewinn 1,00.
2. Die im Task selbst gesetzte Abbruchregel („ohne nennenswerte leitungsgebundene Szenen endet der Task mit diesem Befund“) greift: 6 von 8 Szenen gewinnen nichts, 2 gewinnen 1,9× nur in „Interaktiv“ und 1,14× in „Genau“ – unter der Schwelle 2×.
3. Dem steht der einzige Eingriff der Performance-Serie in die Zeitintegration gegenüber: neue Stufenfolge in f64 und GPU, zusätzliche Grenzen (Skalar, N, Batch), Journal-Erweiterung für die bitgleiche Fortsetzung, neue Pipelines.

Beim Beenden zu tun: Befund in die Task-Datei („Erkenntnisse“), `Roadmap/README.md` (Hebel für strömende Szenen ist die CFL-Grenze bzw. die Kosten je Teilschritt, nicht die Leitungsgrenze) und den Satz „Gekoppelt begrenzt oft die Leitung den Zeitschritt“ in `Task_64-performance.md` (Kernbefund 4, Paket 4 „1×–20×“) auf die Auszählung verweisen lassen. Für Task_70 folgt daraus: jede Einsparung je Teilschritt wirkt in allen 8 Szenen, dieser Task hätte in 2 gewirkt.

### 6.2 Alternative, falls der Nutzer den Hebel für Elektronik-Szenen will

- **Verfahren:** b3 (RKL2 + Trapezquelle), s ∈ {3, 5, 7}, heutiger Pfad bitgleich, solange Δt < 0,8·Δt_pos.
- **Modus:** nur „Interaktiv“; in „Genau“ dauerhaft aus (Gewinn 1,14×, Zeitfehler ∝ τ²).
- **Schalter:** `coupledConduction: "heun" | "rkl2"` in `FlowModeConfig` (`src/sim/modes.ts`), Standard `heun`, bis alle Tests grün sind.
- **Grenzen:** `dtMax` = min(`rkl2MaxDt(s, Δt_pos)`, Skalargrenze, Batch-Grenzen), dazu Δt ≤ 0,5/N_max.
- **Akzeptanzkriterium ändern** (Freigabe nötig): „Kanal mit Hindernis ≥ 1,7× simulierte Zeit je Sekunde in Interaktiv; alle CFL-gebundenen Szenen bitgleich und nicht langsamer“.
- **Nicht mit umsetzen:** CFL in „Interaktiv“ anheben. Das wäre der wirksame Hebel für alle Szenen, ist hier aber nicht untersucht (das Modell in 4.2 zeigt nur: CFL 0,5 stabil; zwischen 0,5 und 0,8 liegt für die Kombination mit 0,8·Δt_pos eine Grenze). Eigener Task mit eigener Messung an den Benchmarks.

## 7. Testorakel (für 6.2)

Alle Physiktests gegen f64 bzw. Literatur/Analytik, nie gegen die GPU-Ausgabe. Toleranzen aus dem Prototyp (4.3) mit Reserve.

Neu, f64 (`tests/unit/sim/ref/coupled-rkl2.test.ts`):

1. **Abschaltbar bitgleich:** Schalter `heun` → `stepCoupled` liefert bitgleich das heutige Ergebnis (Fixture vor dem Umbau aufnehmen).
2. **Fixpunkt:** Hohlraum mit Alu-Block (Aufbau 4.3), Anlauf mit dem heutigen Verfahren bis t = 40 s; ein b3-Schritt mit τ = 5·Δt_pos ändert das Feld um höchstens 1,05 × die Drift eines heutigen Schritts (K/s). Gegenprobe im Test: Lie-Splitting driftet > 100×.
3. **Zeitordnung:** eingefrorene Flüsse, Störung Block + 5 K, t_Ende = 0,6 s, Referenz Heun mit 0,05·Δt_pos: Fehler bei τ = 5,17/2,58/1,29 Δt_pos fällt je Halbierung um ≥ 3,0 (beobachtet 3,85 und 3,4); Fehler bei 5,17·Δt_pos < 10⁻³ K.
4. **Beschränktheit:** derselbe Lauf und ein Sprungprofil in gleichförmiger Strömung über einem Alu-Streifen: kein Wert außerhalb [min, max] von Anfangsfeld, Rand- und Einströmwerten um mehr als 10⁻⁹·ΔT.
5. **Energiebilanz geschlossene Box:** Σ C ΔT − verbuchte Zufuhr (`CoupledStepResult.supplied`) ≤ 10⁻¹² relativ zum Umsatz, je Schritt und über 200 Schritte; mit Einlass/Auslass ebenso (wie Task_14-Orakel 1).
6. **Grenzfälle:** ohne Strömung (F ≡ 0) gleich `stepRkl2` auf 10⁻¹³; ohne Leitung (k → 0 nicht darstellbar, deshalb: reine Luft, τ ≤ 0,8·Δt_pos) Abweichung zum heutigen Heun ≤ O(τ³)-Schranke.
7. **Lineare Stabilität:** max |G| ≤ 1 + 10⁻¹² für s = 2 … 30, CFL ≤ 0,5 (Formel 4.2) – als Rechen-Test der Koeffizienten.
8. **Schichtung:** stabil geschichtete ruhende Luft mit Alu-Block, schräge Schwerkraft (Task_32-Aufbau), 1500 Schritte mit der N-Grenze: |u| < 10⁻⁹·gβ·10 K.

Bestehende Benchmarks mit eingeschaltetem Schalter zusätzlich (Parametrisierung, bestehende Tests bleiben unverändert). Rayleigh-Bénard und Konjugation gibt es heute nur als GPU-Benchmark; für „f64 zuerst“ braucht es davon je eine kleine f64-Fassung mit Metallwand (neu, in `tests/unit/sim/ref/coupled-rkl2.test.ts`):

| Orakel | Sollwert | Toleranz | Ort |
|---|---|---|---|
| de Vahl Davis Ra 10⁴/10⁵/10⁶ (Hortmann 2,245/4,522/8,825) | Nu heiße Wand | heutige Toleranzen (Interaktiv 5 %); zusätzlich \|Nu_rkl2 − Nu_heun\| < 0,1 % | `src/validation/convection.ts`, `tests/browser/sim/gpu/convection-benchmarks.bench.test.ts` |
| Rayleigh-Bénard | Ra 1600 klingt ab, 1800 wächst | Vorzeichen der Wachstumsrate | `src/validation/convection.ts`, `tests/browser/sim/gpu/convection-benchmarks.bench.test.ts` |
| Konjugation (Wand zwischen zwei Fluidräumen) | Fluss links = Wand = rechts | 10⁻⁴ relativ; b3 gegen Heun 10⁻⁵ | `src/validation/convection.ts`, `tests/browser/sim/gpu/convection-benchmarks.bench.test.ts`, `tests/browser/validation/cases.test.ts` |
| Lock-Exchange (Task_59) | Fr = 0,574 (Härtel, Meiburg & Necker 2000) | heutige Toleranz | `src/validation/lock-exchange.ts`, `tests/browser/sim/gpu/lock-exchange.bench.test.ts` |
| Kanal mit Einlass (Task_63) | T_aus = T_ein + P/(ρc_p ΣF), Randposten West | heutige Toleranzen | `tests/unit/sim/ref/inflow-channel.test.ts` |
| Skalare (Task_60/61) | Masse, Schranken | heutige Toleranzen; Skalargrenze bindet nachweislich | `tests/unit/sim/ref/scalar-coupled.test.ts` |

In reinen Luftfällen (de Vahl Davis, Rayleigh-Bénard, Lock-Exchange) hebt der Schalter die Grenze höchstens um 1,4× an; aussagekräftig für das neue Verfahren sind die Fälle mit Metall (Konjugation mit Alu-Wand, Aufbau 4.3).

GPU:

9. **GPU ↔ f64:** Aufbau 4.3 und „Kanal mit Hindernis“ auf 256 × 64, 40 Teilschritte mit gleichem Δt und s: T und u innerhalb 10⁻⁴ der Spannen (wie Task_14-Orakel 9).
10. **Bilanz GPU:** geschlossene Box mit Alu-Block, relativer Bilanzfehler < 10⁻⁵ (wie `tests/browser/sim/gpu/balance.test.ts`).
11. **Bitgleichheit mit Schalter aus:** `batches-bitgleich.test.ts`, `profile-bitgleich.test.ts`, `dispatch-diet-bitgleich.test.ts`, `history.test.ts`/`history-frames.test.ts` unverändert grün; `pipelines-bitgleich.test.ts` um die neuen Rezepte ergänzen (`sync` = 0 nach dem Vorbau).
12. **Fortsetzung mit Schalter an:** Nachrechnen aus dem Verlauf bitgleich, auch wenn s zwischen Batches wechselt.
13. **Messung:** `tests/browser/ui/frame-loop.bench.test.ts` (Kanal 1024 × 256) vorher/nachher; `profile-matrix.bench.test.ts` für die Kosten je Teilschritt; „Heizkörper unter dem Fenster“ nicht langsamer (≤ 2 %).

Den Schalter decken heute schon ab (laufen mit `heun` weiter und sichern den alten Pfad): `tests/unit/sim/ref/convection.test.ts`, `convection-start.test.ts`, `gravity-convection.test.ts`, `humidity-buoyancy.test.ts`, `inflow-channel.test.ts`, `scalar-coupled.test.ts`, `tests/browser/sim/gpu/convection.test.ts`, `inflow.test.ts`, `scalar.test.ts`, `stosslueften.test.ts`, `convection-scenes.bench.test.ts`, `tests/browser/validation/cases.test.ts`.

## 8. Umsetzungsplan (für 6.2)

1. **f64, Leitungslösung mit Quelle:** `src/sim/ref/rkl2.ts` – `rkl2Core` um eine optionale konstante Zusatzquelle g (W/m je Zelle) erweitern (ohne g bitgleich); Bilanzrückruf unverändert. Tests 6, 7.
2. **f64, Kopplung:** `src/sim/ref/convection.ts` – `stepCoupled` mit Option `conduction: { kind: "rkl2"; s }`: Prädiktor Φ_D(Tⁿ, A(Tⁿ)), Korrektor Φ_D(Tⁿ, Trapezmittel); Buchung nach 4.2 (Advektion ½/½, Leitung β_k des Korrektors); `coupledTimeStep` mit N-Grenze (eigene Option). Tests 1–5, 8.
3. **f64-Benchmarks** mit Schalter (Tabelle in 7). Erst wenn grün, weiter.
4. **GPU, Wärmestufen:** `src/sim/gpu/heat-solver.ts` – `encodeCoupledStage` zu `encodeCoupledSolve(pass, which: "predictor" | "corrector", s)`: 2·s Uniform-Slots mit RKL2-Koeffizienten (τ weiter aus der Strömungsuhr), Prädiktor ohne Bilanzgewichte und in ein Hilfsfeld, Korrektor mit β_k und Zustandswechsel wie heute; `heat.wgsl` `MODE_ADV` liest g aus `dp2` in jeder Stufe und im γ̃-Term.
5. **GPU, Advektion:** `src/sim/gpu/convection.ts` + `convection.wgsl` `advect` – erste Auswertung schreibt A(Tⁿ), zweite schreibt ½[A(Tⁿ) + A(T⁽¹⁾)] in den Quellpuffer (Randbuchung ½/½ unverändert); `scalar.ts` unverändert (Skalare bleiben Heun mit demselben τ). Rezepte in die `…_PIPELINES`-Listen und `src/ui/pipeline-warmup.ts`. Tests 9–11.
6. **Laufzeit:** `src/sim/modes.ts` (Schalter), `src/ui/sim-runtime.ts` `applyFlowMode` (s-Wahl aus `flowClock.dt` mit Hysterese, `dtMax` nach 4.5, `pacer.reset()` bei Wechsel), Verlauf (`src/sim/gpu/history.ts`: s im Bild-Journal). Tests 12, 13.
7. **Doku:** `docs/architecture.md` (Abschnitt „Konvektion“, Zeitschritt; Messwerte vorher/nachher), diese Datei (Messwerte nachtragen), `docs/user-guide.md` falls sich Grenzen ändern.

## 9. Risiken und offene Punkte

- Monotonie von RKL2 mit Quellterm ist nur experimentell belegt (ein Aufbau, f64), nicht aus der Literatur; die Aussage von Meyer et al. ist nur über die Zusammenfassung bekannt.
- Das Stabilitätsmodell (4.2) nimmt kommutierende Operatoren an und kennt weder Limiter noch die Kopplung an den Impuls (Auftrieb).
- Die Auszählung der beiden leitungsgebundenen Szenen gilt für die heutigen Gitter (1024 × 256); auf gröberen Gittern der App (Gitterwahl des Nutzers) bindet die Leitung seltener (2.3: Bedingung U·h < 2,4·10⁻⁴ m²/s).
- „Haus in der Sonne“ und „Stoßlüften“ wurden ohne Strahlung/Sonne/Thermostat bzw. ohne Feuchte-Auftrieb gezählt.
- Strahlungsquelle in Δt_pos der GPU: nicht geprüft (4.5).
- f32: Der Prototyp ist f64. Auf der GPU ist der Fixpunkt nur bis auf Rundung der Stufensummen erhalten (wie heute); die Wirkung auf Nu ist erst mit Test 9 und den Benchmarks belegt.

## Quellen

- J. G. Verwer, B. P. Sommeijer, W. Hundsdorfer: RKC time-stepping for advection-diffusion-reaction problems, *J. Comput. Phys.* 201 (2004) 61–79; CWI-Bericht [MAS-E0405](https://ir.cwi.nl/pub/4034/04034D.pdf), abgerufen 2026-12-17 (Einleitung, Abschnitte 3.1–3.3, Gl. 3.7, 3.10).
- J. G. Verwer, B. P. Sommeijer: An implicit-explicit Runge-Kutta-Chebyshev scheme for diffusion-reaction equations, *SIAM J. Sci. Comput.* 25 (2004) 1824–1835; CWI-Bericht [MAS-R0305](https://ir.cwi.nl/pub/4152/) (nur Zusammenfassung).
- C. D. Meyer, D. S. Balsara, T. D. Aslam: *J. Comput. Phys.* 257 (2014) 594–626, [DOI 10.1016/j.jcp.2013.08.021](https://doi.org/10.1016/j.jcp.2013.08.021), [OSTI](https://www.osti.gov/scitech/biblio/22230848) (nur Zusammenfassung).
- B. Vaidya et al.: *MNRAS* 472 (2017), [arXiv:1702.05487](https://arxiv.org/html/1702.05487v2), abgerufen 2026-12-17 (Abschnitte 3, 3.1, 3.3, 4.1).
- Eigene Rechnungen und Messungen: Auszählung (2), Grenzverhältnisse (2.3), Fixpunkt, Ordnung, Bilanzgewichte und Stabilitätsmodell (4.2), Prototyp (4.3).
