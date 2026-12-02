# Task_13 – Inkompressible Strömung: Projektion auf versetztem Gitter mit Flächenanteilen

> Wann lesen: bevor du den Strömungslöser (`src/sim/ref/flow/`, `src/sim/gpu/flow.ts` + `flow.wgsl`), seine Randbedingungen, die Zeitschrittsteuerung oder die Strömungs-Benchmarks änderst, und bevor Task_14 Auftrieb und Temperaturtransport einhängt. Druck-Poisson und Mehrgitter: [`Task_11-mehrgitter-stationaer.md`](Task_11-mehrgitter-stationaer.md); Flächenanteile aus der Rasterung: [`Task_06-szenenmodell-rasterung.md`](Task_06-szenenmodell-rasterung.md), Abschnitte 4 und 7.

Stand: 2026-12-02. Alle Größen in SI; 2D-Schnitt, integrale Größen pro Meter Tiefe.

## 1. Ausgangslage aus der vorhandenen Recherche

Übernommen (nur zitiert, nicht neu recherchiert):

- Inkrementelle Druckprojektion auf dem MAC-Gitter mit auskonvergiertem MGPCG, flussbegrenzte konservative Advektion zweiter Ordnung, keine Wirbelverstärkung, keine FFT-Poisson-Löser: Bericht, Abschnitt „Strömung: inkrementelle Projektion und begrenzte, konservative Advektion“; `numerik_und_solver.md`, Abschnitt 3 (Takeaway, Schema-Tabelle, „Recommended step“).
- Zahlenmäßige Begründung, warum erste Ordnung verboten ist (numerische Diffusion ≈ 3–4 × ν_Luft bei 1 mm): ebd., Inferences (Schätzung der Rechercheure).
- Chorins nicht-inkrementelle Projektion ist in der Zeit erster Ordnung mit numerischer Grenzschicht O(√(ν Δt)); die inkrementelle Form (van Kan) ist zweiter Ordnung in der Geschwindigkeit und löst nur einen kleinen Druckzuwachs (wichtig für f32): `numerik_und_solver.md`, Abschnitt 3 (Lehrbuchwissen, Quelle hier ergänzt: Guermond, Minev & Shen 2006).
- Stabiles MacCormack (Selle et al. 2008) als Alternative für die Geschwindigkeit, CFL ≈ 3 in der Grafik: `numerik_und_solver.md`, Abschnitt 3, Cited Findings.
- Übliche CFL-Zahlen 0,5–0,9 für FV-Löser: ebd. Abschnitt 5 (Xu et al.).
- Ablauf pro Bild mit CFL-begrenzten Teilschritten und Obergrenze 8–16 je Bild („wird sie erreicht, sinkt die Simulationsgeschwindigkeit sichtbar, niemals stillschweigend die Genauigkeit“): Bericht, Abschnitt „Physikalischer und numerischer Kern“; `numerik_und_solver.md`, Abschnitt 5.
- f32-Regeln (Druck als Zuwachs, paarweise Reduktion, Energienorm-Abbruch): Aufarbeitung Task_05 Abschnitt 3, Task_11 Abschnitt 3.4.
- Durchsatz-Erwartung (Basilisk-Hohlraum: RTX-3050-Ti-Laptop ≈ 46 Schritte/s bei 1024², RTX 4090 ≈ 110–135): Bericht, „Was an Leistung realistisch ist“ (Messwerte fremder Software, Hochrechnung).
- Benchmark-Sollwerte Hohlraum Re = 1000 (Botella & Peyret |ψ|min = 0,1189366, ω = 2,067753, Zentrum (0,5308; 0,5652); Ghia 0,117929 ≈ 0,85 % daneben) – **belegt** über Erturk et al.: `physik_stand_der_technik.md`, Abschnitt 8.
- DFG 2D-2 (Re = 100): Geometrie, ρ = 1, ν = 10⁻³, parabolisches Profil U_max = 1,5, Definitionen von C_D, C_L, St; FEATFLOW-Feinstlösung C_D,max = 3,2200, C_L,max = 0,9859, St = 0,30188 – **belegt**: ebd.

Was fehlte, ungeprüft war oder sich widersprach, und hier geklärt wird:

| Punkt | Status vorher | Ergebnis hier |
|---|---|---|
| Offizielle DFG-Referenzintervalle 2D-2 | „aus dem Gedächtnis“ (3,22–3,24 usw.) | **am Originalbericht geprüft** (Schäfer & Turek 1996, Tabelle 4, Zeilen „lower/upper bound“): C_D,max ∈ [3,22; 3,24], C_L,max ∈ [0,99; 1,01], St ∈ [0,295; 0,305], ΔP ∈ [2,46; 2,50]. Dort auch die Warnung: „crude approximation of curved boundaries does not lead to satisfactory accuracy even on very fine meshes“ – die beiden versetzten kartesischen FD-Beiträge (15a/b) lagen bei C_D,max 3,08–3,25 und St 0,23–0,28. |
| Flächenanteile in Poisson und Advektion | „Ng, Min & Gibou 2009 bzw. Batty 2007“ (nur Namen) | Bibliografie geprüft (JCP 228 (2009) 8807–8829); Volltext nicht abrufbar (403/404). Die diskrete Form hier ist eine eigene Herleitung als Variationsprojektion (Abschnitt 3.3) – sie ist symmetrisch positiv semidefinit und passt ohne Änderung in `GpuMultigrid`. |
| MacCormack vs. FV-Schema für u | offen | **FV in Flussform, MUSCL mit van-Leer-Begrenzer, SSP-RK2 (Heun)** (Abschnitt 3.4). |
| Offener Rand mit Rückströmung | offen | konvektive Ausströmbedingung für u_n, Druck-Dirichlet am Rand, bei Rückströmung u_t = 0 und Gesamtdruck-Bedingung p_b = −½ρu_n² nach Dong et al. 2014 (Abschnitt 3.6). |
| Haftbedingung an schrägen/gekrümmten Wänden | offen | Geisterwerte mit Wandabstand aus den Flächen-/Volumenanteilen (Shortley-Weller-artig, Abschnitt 3.5), Abstand ≥ ¼ h begrenzt (Stabilität). |
| Toleranzen Hohlraum/DFG | Task: 1 % bzw. 2 %/3 % | übernommen; DFG gegen FEATFLOW-Feinstlösung (nicht gegen die Intervallmitte). |

## 2. Modell

Inkompressible Navier-Stokes-Gleichungen mit konstanter Dichte ρ (kg/m³) und dynamischer Viskosität μ (Pa·s), ν = μ/ρ (m²/s):

```
∂u/∂t + ∇·(u ⊗ u) = −∇p/ρ + ν ∇²u + f/ρ,      ∇·u = 0
```

Isotherm (Auftrieb f = ρβ(T−T_ref)g folgt in Task_14). Gültig für Ma ≪ 1 und laminare oder in 2D aufgelöste Strömung (Turbulenzmodelle sind Nicht-Ziel). Ein Fluid je Szene: ρ und μ des Hintergrund-Fluids (bzw. des ersten Fluid-Materials); verschiedene Fluide in einer Szene (Luft neben Wasser) werden nicht unterschieden – Grenze in Abschnitt 6.

## 3. Diskretisierung (gewählter Ansatz)

### 3.1 MAC-Gitter und Indizes

- Druck `p` in Zellmitten, Index `j·nx + i` (j = 0 unten, wie Task_04).
- `u` auf den West-/Ostflächen: Knoten (i, j) bei x = i·Δx, y = (j+½)Δy, i = 0…nx, Index `j·(nx+1) + i`.
- `v` auf den Süd-/Nordflächen: Knoten (i, j) bei x = (i+½)Δx, y = j·Δy, j = 0…ny, Index `j·nx + i`.
- Offene Flächenanteile θ ∈ [0, 1]: innere und westliche/südliche Randflächen aus der Rasterung (`F.OPEN_W`, `F.OPEN_S`, Task_06), Ost-/Nordrand aus dem Fluidanteil der angrenzenden Zelle (1 − `F.SOLID`). Fallstrick Task_06 Abschnitt 7 (zellbündige Kanten): eine Fläche ist geschlossen, wenn eine der beiden Nachbarzellen keinen Fluidanteil hat.
- Geschwindigkeitsknoten mit θ = 0 sind Festkörper (Geschwindigkeit 0, ruhende Körper); Zellen ohne offene Fläche sind im Druckproblem inaktiv.

### 3.2 Zeitschritt (inkrementelle Projektion, Heun)

Mit `L(u) = −A(u) + ν D(u)` (Advektion A, Viskosität D, beide explizit) und dem Druck pⁿ des letzten Schritts:

```
u⁽¹⁾ = uⁿ + Δt (L(uⁿ) − G pⁿ/ρ)
u*   = uⁿ + Δt/2 (L(uⁿ) + L(u⁽¹⁾)) − Δt G pⁿ/ρ                      (SSP-RK2 / Heun)
A_θ φ = −Div_θ(u*)           φ = Δt·δp/ρ  (m²)
uⁿ⁺¹ = u* − G φ,             pⁿ⁺¹ = pⁿ + ρ φ/Δt
```

Randwerte werden nach jeder Stufe gesetzt. Inkrementell (van Kan; Guermond et al. 2006, Abschnitt 3): nur der Zuwachs δp wird gelöst – in f32 klein und mit relativer Toleranz gut definiert. Die Stufe u⁽¹⁾ enthält −Δt G pⁿ, damit sie bis auf O(Δt²) quellenfrei ist (sonst lokaler Fehler O(Δt²) → global erste Ordnung).

### 3.3 Projektion mit Flächenanteilen (eigene Herleitung, Variationsform)

Für jede Zelle P ist der Netto-Volumenstrom (m²/s je m Tiefe) über ihre offenen Flächen

```
Div_θ(u)_P = Σ_f θ_f A_f (u·n)_f       (A_f = Δy für x-Flächen, Δx für y-Flächen)
```

Die Korrektur auf einer offenen Fläche zwischen P und N ist `u_f ← u_f − (φ_N − φ_P)/h_f` (h_f = Abstand der Zellmitten). Fordert man `Div_θ(uⁿ⁺¹) = 0`, folgt

```
Σ_f w_f (φ_P − φ_N) = −Div_θ(u*)_P,       w_f = θ_f A_f / h_f   (θΔy/Δx bzw. θΔx/Δy)
```

Das ist genau die Form `(s0 + Σ w) x_p − Σ w x_N` des generischen Mehrgitters (Task_11, Abschnitt 2) mit cap = 0. Die Matrix ist symmetrisch positiv semidefinit; sie ist die Normalgleichung der Projektion im θ-gewichteten Skalarprodukt `⟨u, u⟩_θ = Σ θ_f A_f h_f u_f²`, d. h. die Projektion ist orthogonal in dieser Norm und **kann die kinetische Energie `E = ½ρ⟨u,u⟩_θ` nie erhöhen** (Testorakel 4.5). Geschlossene Flächen (θ = 0) haben w = 0 und Fluss 0 → kein Durchfluss durch Festkörper per Konstruktion (Testorakel 4.1). Gleiche Struktur wie Batty et al. 2007 und Ng et al. 2009 (Flächenanteile als Gewichte), dort Ordnung 2 für den Druck berichtet (nur Abstract geprüft).

Ränder: Wand, Gleitwand, Einlass → Normalgeschwindigkeit vorgegeben, w = 0 (Neumann). Auslass → Druck am Rand vorgegeben: Randfläche mit Abstand h/2, Beitrag `s0 += θ A/(h/2)`, rechte Seite `+ s0_b φ_b`, Korrektur `u_b ← u_b* − (φ_b − φ_P)/(h/2)·(±1)`.

**Singularität** (kein Auslass, z. B. Hohlraum): Lösung nur bis auf eine Konstante je zusammenhängendem Fluidgebiet bestimmt. Behandlung (Task_11, Hinweis Task_13): rechte Seite vor dem Lösen auf Σb = 0 projizieren (Mittelwert über aktive Zellen abziehen; je Teilgebiet ist Σb = 0 schon durch die Randflüsse 0 erfüllt, bis auf Rundung); keine Deflation (Senke 0); die grobe 1×1-Ebene mit Diagonale 0 setzt der Glätter auf 0 (Pseudoinverse); nach dem Lösen den Mittelwert von φ abziehen, damit p in f32 nicht driftet.

Abbruch: Energienorm `η = √(rᵀz/r₀ᵀz₀)` (Task_11) mit Toleranz je Modus (Interaktiv 1e-4, Genau 1e-5) – relativ zum Anfangsresiduum des **Zuwachses**; Wirkung gemessen über die Divergenz nach der Projektion (Abschnitt 5).

### 3.4 Advektion und Viskosität

Varianten (Bewertung aus `numerik_und_solver.md`, Tabelle Abschnitt 3, plus Eignung hier):

| Schema | für | gegen |
|---|---|---|
| Semi-Lagrange MacCormack/BFECC + Klemmen (Selle 2008) | CFL > 1 möglich, 2 Interpolationen | nicht konservativ; am Rand und an Klemmstellen erste Ordnung; anderes Schema als für T (Task_14) |
| **FV-Flussform MUSCL + Begrenzer + SSP-RK2** | konservativ, beschränkt, Ordnung 2 im Glatten, dasselbe Schema später für T; Randflüsse einfach | CFL ≤ ½ (Summe der Richtungen) |
| WENO5 / QUICK | höhere Ordnung | zu breit an dünnen Wänden / nicht beschränkt |

**Gewählt:** Impuls in Flussform auf den versetzten Kontrollvolumina. Für `u` (i, j): x-Flüsse an den Zellmitten mit transportierender Geschwindigkeit `U = ½(θu_L u_L + θu_R u_R)`, y-Flüsse an den Zellecken mit `V = ½(θv v_links + θv v_rechts)`; der transportierte Wert ist eine Aufwind-MUSCL-Rekonstruktion mit van-Leer-Begrenzer (harmonisches Mittel der Steigungen, van Leer 1974; Sweby 1984)

```
q_f = q_U + a·b/(a + b)  falls a·b > 0, sonst q_U,     a = q_U − q_UU, b = q_D − q_U
```

(q_U Aufwindknoten, q_UU dessen Aufwindnachbar, q_D Abwindknoten). Fehlt q_UU (Rand), gilt erste Ordnung (Steigung 0). Rate `A(u) = (F_e − F_w)/Δx + (G_n − G_s)/Δy`. `v` symmetrisch. Zeit: Heun (SSP-RK2, Gottlieb & Shu 1998), TVD für `Δt (|u|/Δx + |v|/Δy) ≤ C`, C ≤ ½ (Begrenzer mit ψ ≤ 2).

Viskosität: 5-Punkt-Laplace `ν D(u)` auf den Geschwindigkeitsknoten (zentral, Ordnung 2), Ränder über Geisterwerte (3.5). Explizit: `Δt ≤ C_ν h²/ν` mit C_ν = 0,2 (Heun ist für reelle Eigenwerte bis −2/Δt stabil; mit Geisterfaktor ≤ 3 an einem Nachbarn ist λ_max ≤ ν(4+3+4)/h² < 12ν/h²). Implizite Viskosität ist für Luft/Wasser bei mm-Zellen unnötig (Bericht: „Luft/Wasser … far inside the explicit limit“) und für zähe Fluide ein Folgepunkt (Abschnitt 6).

### 3.5 Haftbedingung (Geisterwerte)

Ein Nachbarknoten außerhalb des Fluids (θ = 0 oder jenseits des Gebiets) wird im Laplace-Stern durch den Geisterwert ersetzt, der die lineare Verbindung durch den Wandwert u_w (0, bzw. Deckelgeschwindigkeit) fortsetzt:

```
u_g = u_w − (u_P − u_w)(h − d)/d,      d = Abstand Knoten–Wand, ¼h ≤ d ≤ h
```

- Gebietsrand: d = h/2 (Wand liegt auf der Zellfläche) → `u_g = 2u_w − u_P` (klassisch, Ordnung 2). Gleitwand: `u_g = u_P` (Schubspannung 0).
- Festkörper, Nachbar in Normalenrichtung der Fläche (u-Knoten in x): Wand in der dazwischenliegenden Zelle, d = (Fluidanteil der Zelle)·h.
- Festkörper, Nachbar quer (u-Knoten in y): Wand auf der eigenen Fläche, d = (θ_P − ½)·h, für θ_P = 1 d = h/2.
- Begrenzung d ≥ h/4 (Faktor ≤ 3, sonst Kleinzellen-Steifigkeit). Bei schrägen Kanten ist d der Abstand entlang der Gitterlinie, nicht normal zur Wand – Näherung, die die Wandlage aber bis auf O(h²) statt O(h) trifft (Treppenstufen) (eigene Herleitung nach Gibou et al. 2002, dort für Dirichlet-Poisson).

Advektion an Festkörpern: Knoten mit θ = 0 tragen den Wert 0; transportierende Geschwindigkeiten durch geschlossene Flächen sind 0.

### 3.6 Randbedingungen je Gebietsseite

| Art | Normalkomponente | Tangentialkomponente (Geister) | Druck |
|---|---|---|---|
| Haftwand | 0 | `2u_w − u_P` (u_w = 0) | Neumann |
| bewegte Wand (Hohlraum) | 0 | `2u_w − u_P`, u_w = Wandgeschwindigkeit | Neumann |
| Gleitwand | 0 | `u_P` | Neumann |
| Einlass | vorgegeben (gleichförmig oder parabolisch, Zellmittel) | `−u_P` (u_t = 0) | Neumann |
| Auslass | konvektiv: `u_b* = u_bⁿ − Δt·max(u_bⁿ,0)(u_bⁿ − u_innen)/h` (nach außen positiv), dann Projektion | Ausströmen: `u_P` (Gradient 0); Rückströmung: `−u_P` (u_t = 0) | Dirichlet p_b = 0, bei Rückströmung p_b = −½ρ u_n² |

Rückströmung: Ein Auslass, durch den Wirbel zurückfallen, speist sonst kinetische Energie ein und kann instabil werden (Dong, Karniadakis & Chryssostomidis 2014: energie-stabile Bedingung `−p n + ν ∂u/∂n − ½|u|² S₀(n·u) u = 0`). Die hier gewählte Vereinfachung (Normalkomponente der Bedingung bei ∂u/∂n ≈ 0, tangential u_t = 0) macht den Energiefluss `(½ρ|u|² + p)(u·n)` über einströmende Randflächen null. Einlassprofil: Zellmittel des Profils, damit der Volumenstrom exakt ist.

### 3.7 Zeitschrittsteuerung und Erkennung von Instabilität

`Δt = min(C / max_Zellen(|u|/Δx + |v|/Δy), C_ν h²/ν, Δt_max)`; C = ½ (Interaktiv) bzw. 0,3 (Genau). Auf der GPU entsteht Δt **auf der GPU** aus einer Max-Reduktion je Teilschritt (kein Readback); die Uhr läuft dort kompensiert mit (TwoSum mit `one`, Task_05). Teilschritte je Bild sind nach oben begrenzt (16) und folgen dem Frame-Budget – wird die Grenze erreicht, läuft die Simulation langsamer, nie mit größerem Δt. Dieselbe Reduktion erkennt NaN/Inf **über das ganze Feld** (Energy2D prüfte eine Zelle): ein nicht endlicher Wert setzt eine Sperre, alle folgenden Teilschritte sind wirkungslos (Δt = 0) und die Laufzeit meldet den Abbruch.

## 4. Testorakel

1. **Projektion:** nach der Projektion `max_P |Div_θ(u)_P| / (Σ|θ A u|)_P < 10⁻¹⁰` (f64) bzw. Toleranz aus η (f32); Fluss durch jede Fläche mit θ = 0 exakt 0 – für zufälliges u* und einen gerasterten Kreis.
2. **Poiseuille:** Kanal mit parabolischem Einlass, Haftwänden und Auslass – stationäre Lösung `u = 4U_max y(H−y)/H²`, `dp/dx = −8μU_max/H²` wird vom zentralen Laplace exakt wiedergegeben (Parabel) → Abweichung nur Rundung/Löser (< 10⁻⁶ relativ).
3. **Taylor-Green-Wirbel** auf [0, π]² mit Gleitwänden (exakte Lösung des NS-Problems mit diesen Rändern): `u = sin x cos y e^{−2νt}`, `v = −cos x sin y e^{−2νt}`, `p = ¼ρ(cos 2x + cos 2y) e^{−4νt}` (Taylor & Green 1937). Ordnung in der L2-Norm aus 3 Gittern bei fester CFL ≥ 1,8 (Projektkonvention, Task_04; Ziel ≈ 2).
4. **Hohlraum Re = 1000:** Einheitsquadrat, Deckel u = 1, ν = 10⁻³; stationär; |ψ|min gegen Botella & Peyret 0,1189366 innerhalb 1 % (Genau). ψ an den Zellecken durch Aufsummieren von u·Δy von der unteren Wand (für eine diskret quellenfreie MAC-Geschwindigkeit wegunabhängig).
5. **Energie:** geschlossene Box ohne Antrieb (Taylor-Green bzw. Zufallsfeld, Haftwände): `E = ½ρ⟨u,u⟩_θ` nimmt in jedem Schritt ab.
6. **DFG 2D-2:** St gegen 0,30188 innerhalb 2 %, C_D,max gegen 3,2200 innerhalb 3 % (Genau). Kräfte über die Impulsbilanz eines Kontrollvolumens um den Zylinder (Abschnitt 5.2).
7. **GPU ↔ f64:** gleiche Szene, gleiche Δt: Geschwindigkeit nach N Schritten `< 10⁻⁴·U_max`.
8. **Robustheit:** hohe Einlassgeschwindigkeit → Teilschritte steigen, keine NaN.

## 5. Auswertung

### 5.1 Stromfunktion

`ψ(x_i, y_0) = 0`, `ψ(x_i, y_{j+1}) = ψ(x_i, y_j) + u(i, j)·Δy`. Extremum = Minimum über die Eckpunkte (Abtastfehler bei 256²: ½·ω·(h/2)²/|ψ| ≈ 4·10⁻⁵, vernachlässigbar).

### 5.2 Kräfte (Kontrollvolumen, eigene Diskretisierung)

Für ein Rechteck B (Zellflächen als Rand) um den Körper gilt für die Kraft auf den Körper

```
F = −d/dt ∫_B ρu dV − ∮_∂B ρ u (u·n) dS + ∮_∂B (−p n + μ(∇u + ∇uᵀ)·n) dS
```

Diskret auf dem MAC-Gitter mit Trapezregel über die Knoten, zentralen Differenzen für die Ableitungen und Mittelung von p auf die Ränder; d/dt als zentrale Differenz der Abtastungen. Vorteil: nur Fluidgrößen, unabhängig von der Darstellung der Wand. `C_D = 2F_x/(ρ U_mean² D)`, `C_L = 2F_y/(ρU_mean² D)`, `St = D f/U_mean` mit f aus den Nulldurchgängen von C_L (linear interpoliert).

## 6. Gültigkeitsgrenzen, Annahmen, Fallstricke

- Ein Fluid je Szene; ruhende Körper (keine bewegten Hindernisse); Viskosität explizit (für sehr zähe Fluide, z. B. Motoröl bei mm-Zellen, wird Δt viskos begrenzt und klein – implizite Viskosität über das Mehrgitter ist ein Folgepunkt).
- Haftbedingung an schrägen Wänden über Abstände entlang der Gitterlinien (3.5) – keine Schnittzellen-Impulsbilanz; Kräfte daher über das Kontrollvolumen.
- Projektion stimmt bis zur Löser-Toleranz; Restdivergenz ist in f32 durch η begrenzt, nicht durch 10⁻¹⁰.
- Konvektiver Auslass reflektiert Wirbel schwach; der Auslass sollte ≥ 5 Körperdurchmesser hinter Hindernissen liegen.
- Advektion mit Begrenzer ist an Extrema lokal erster Ordnung (TVD) – Ordnungstests in L2, nicht L∞.

## 7. Erreichte Werte (Stand 2026-12-02, RTX 4080 Laptop, Dawn/D3D12)

| Orakel | Kriterium | erreicht |
|---|---|---|
| Projektion f64 (Kanal mit Kreis, Zufallsfeld) | relative Divergenz < 10⁻¹⁰ | ✓ (Fluss durch θ = 0 exakt 0) |
| Projektion f32 (GPU, η 10⁻⁷) | < 10⁻⁴ | 1,7·10⁻⁷ |
| GPU ↔ f64, Kanal mit Zylinder und schrägem Keil, 40 Schritte | < 10⁻⁴·U_max | 3,9·10⁻⁷ (u), 2,1·10⁻⁷ (v) |
| Poiseuille (diskrete Parabel, Druckgefälle) | < 10⁻⁶ relativ | ✓; kontinuierlich −12μU/H² bis 1,4 % bei H/h = 12 (O(h²)) |
| Taylor-Green, Gleitwände, ν = 0,01, T = 1, CFL ¼ | Ordnung > 1,8 (L2) | ✓ (16/32/64) |
| Energie geschlossene Box | nimmt je Schritt ab | ✓ (f64 150 Schritte mit gedrehtem Hindernis, GPU 40 Teilschritte) |
| Hohlraum Re = 1000, 256², Genau | |ψ|min innerhalb 1 % von 0,1189366 | 0,118263 (−0,57 %) bei t = 41, Zentrum (0,5313; 0,5664) vs. (0,5308; 0,5652) |
| Hohlraum Re = 100, 64² (f64, Plausibilität) | Ghia 0,1034 | 0,10324 (−0,15 %) |
| DFG 2D-2, 880 × 164 (D/h = 40), Genau | St 2 %, C_D,max 3 % | St 0,30375 (+0,62 %), C_D,max 3,1532 (−2,08 %); C_L,max 0,912 (−7,5 %, kein Kriterium; offizielles Intervall verfehlt) |

Druck: 3 (η 10⁻⁴) bzw. 4 (η 10⁻⁵) CG-Iterationen je Teilschritt bei 256²–1024², keine Toleranzverfehlung; V(2,2) statt V(3,3) (Task_11) spart bei gleicher Iterationszahl ≈ 30 % Dispatches. Durchsatz: `docs/architecture.md`, „Messwerte Strömung“.

Einordnung: C_D,max liegt mit D/h = 40 und Treppen-freier, aber nur gitterlinienweiser Wandbehandlung unter dem offiziellen Intervall [3,22; 3,24] (Schäfer & Turek: kartesische versetzte FD-Beiträge lagen bei 3,08–3,25), C_L,max deutlich darunter – Lift reagiert empfindlicher auf die Wandlage. Feinere Gitter (D/h = 80: 1760 × 328) oder eine Schnittzellen-Impulsbilanz sind der Weg dorthin (Folgepunkt, nicht Kriterium dieses Tasks).

## Quellen

- Recherchebericht `reports/Energy2D Nachfolger Recherche und Plan.md` und `research_notes/…/numerik_und_solver.md` (Abschnitte 3, 5, 8), `physik_stand_der_technik.md` (Abschnitt 8) – wie in Abschnitt 1 zitiert.
- M. Schäfer, S. Turek: *Benchmark Computations of Laminar Flow Around a Cylinder*, in: Flow Simulation with High-Performance Computers II, Notes on Numerical Fluid Mechanics 52, Vieweg 1996 – geprüft am Vorabdruck [dfg_benchmark_results.pdf](https://www2.karlin.mff.cuni.cz/~hron/NMMO403/dfg_benchmark_results.pdf), Tabelle 4 (Intervalle 2D-2), Abschnitt 2 (Definitionen), Schlussfolgerung 5.
- FEATFLOW: [DFG benchmark 2D-2](https://wwwold.mathematik.tu-dortmund.de/~featflow/en/benchmarks/cfdbenchmarking/flow/dfg_benchmark2_re100.html) (Feinstlösung, über die Recherchenotizen).
- E. Erturk, T. C. Corke, C. Gökçöl: Numerical solutions of 2-D steady incompressible driven cavity flow at high Reynolds numbers, [arXiv:cs/0411047](https://arxiv.org/abs/cs/0411047) (zitiert Botella & Peyret 1998).
- Y. T. Ng, C. Min, F. Gibou: An efficient fluid–solid coupling algorithm for single-phase flows, J. Comput. Phys. 228 (2009) 8807–8829, doi:10.1016/j.jcp.2009.08.032 (Bibliografie und Abstract geprüft).
- C. Batty, F. Bertails, R. Bridson: A fast variational framework for accurate solid-fluid coupling, ACM Trans. Graph. 26(3) 2007 (Fachwissen, nicht neu geprüft).
- J.-L. Guermond, P. Minev, J. Shen: An overview of projection methods for incompressible flows, Comput. Methods Appl. Mech. Engrg. 195 (2006) 6011–6045 (Fachwissen).
- A. Selle, R. Fedkiw, B. Kim, Y. Liu, J. Rossignac: An unconditionally stable MacCormack method, J. Sci. Comput. 35 (2008) 350–371 (über die Recherchenotizen).
- B. van Leer: Towards the ultimate conservative difference scheme II, J. Comput. Phys. 14 (1974) 361–370; P. K. Sweby: High resolution schemes using flux limiters, SIAM J. Numer. Anal. 21 (1984) 995–1011 (Fachwissen).
- S. Gottlieb, C.-W. Shu: Total variation diminishing Runge-Kutta schemes, Math. Comp. 67 (1998) 73–85 (Fachwissen).
- S. Dong, G. E. Karniadakis, C. Chryssostomidis: A robust and accurate outflow boundary condition for incompressible flow simulations on severely-truncated unbounded domains, J. Comput. Phys. 261 (2014) 83–105 (Fachwissen).
- F. Gibou, R. Fedkiw, L.-T. Cheng, M. Kang: A second-order-accurate symmetric discretization of the Poisson equation on irregular domains, J. Comput. Phys. 176 (2002) 205–227 (Fachwissen).
- G. I. Taylor, A. E. Green: Mechanism of the production of small eddies from large ones, Proc. R. Soc. Lond. A 158 (1937) 499–521 (exakte Lösung, Lehrbuch).
- Eigene Herleitungen: Variationsprojektion mit Flächenanteilen (3.3), Geisterwerte mit Gitterlinien-Abstand (3.5), Rückströmungs-Vereinfachung (3.6), Kontrollvolumen-Kräfte (5.2).
