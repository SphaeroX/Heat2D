# Task_05 – GPU-Wärmeleitung mit RKL2: Verfahren, f32-Strategie, Reduktion, Testorakel

> Wann lesen: bevor du den GPU-Leitungslöser (`src/sim/gpu/heat-solver.ts`, `heat.wgsl`, `reduce.wgsl`), die RKL2-Superzeitschritte (`src/sim/ref/rkl2.ts`) oder die Löserschnittstelle (`src/sim/solver.ts`) änderst, und bevor ein Folge-Task (Konvektion Task_14, Strahlung Task_16, CPU-Modus Task_12) einen Leitungsschritt aufruft. Das diskrete Raumschema ist unverändert das aus [`Task_04-referenzloeser-waermeleitung.md`](Task_04-referenzloeser-waermeleitung.md), Abschnitt 3 – hier geht es nur um Zeitintegration, Genauigkeit in f32, Reduktionen und die Toleranzen des GPU-Vergleichs.

Stand: 2026-12-02. Alle Größen in SI, integrale Größen pro Meter Tiefe.

## 1. Ausgangslage aus der vorhandenen Recherche

Übernommen (nur zitiert):

- RKL2 als „einfache, dauerhaft nützliche“ erste Umsetzung, kein Gleichungslöser, in Flussform konservativ; Hauptlöser später implizit mit Mehrgitter (Task_11): Bericht, Abschnitt „Wärme: implizit mit Mehrgitter, davor einfach und explizit“; `numerik_und_solver.md`, Abschnitt 2 (Zeilen „RKL super-time-stepping“, Tabelle der Zeitverfahren).
- Break-even-Abschätzung RKL2 ↔ Mehrgitter (RKL2 günstiger bis etwa 100–200 × Δt_expl): `numerik_und_solver.md`, Abschnitt 2, „[E] RKL2 vs multigrid break-even“.
- f32-Regeln: Differenzform `θ = T − T_ref`, paarweise (Pyramiden-)Reduktion, nur die 1×1-Spitze asynchron zurücklesen, Endbilanz in f64 auf der CPU; f16 nicht für erhaltene Zustände: `numerik_und_solver.md`, Abschnitt „float32 …“ (Zeilen 294–305); Bericht, Abschnitt „float32 reicht, wenn man die Fallen kennt“.
- Henning-Befund (Energy2D 2.9, einseitig beheizte Metallplatte 15 cm × 3 cm, Δt ≈ 1 ms, Stagnation bei ≈ 180 °C statt ≈ 250 °C nach ≈ 18 min): `energy2d_bestandsaufnahme.md`, Abschnitt „Third-party bug analysis: Mark Henning“.
- Leistungserwartung: eine Diffusionsstufe = ein 5-Punkt-Durchlauf; Messwerte des Platzhalter-Kernels (Dispatch ≈ 2 µs): `Roadmap/README.md`, Eintrag [Task_03] Teilschrittraten.

Was dort fehlte, ungeprüft oder widersprüchlich war und hier geklärt wird:

| Punkt | Status vorher | Ergebnis hier |
|---|---|---|
| Exakte RKL2-Formeln (Koeffizienten, Rekursion) | `numerik_und_solver.md`: „quoted from memory … not re-fetched“ | An Sekundärquelle mit vollständigem Formelanhang geprüft (Vaidya et al. 2017, Anhang A, inkl. Zahlenwerten für s = 3) und für s = 2 selbst nachgerechnet (Abschnitt 2). |
| Stabilitätsgrenze RKL2 | Task-Text: „Δt ≈ s²/2 · Δt_explizit“; Notizen-Tabelle: `(s²+s−2)/4` | **Task-Text widerspricht der Quelle.** `s²/2` ist RKL1 (`(s²+s)/2`). RKL2: `τ ≤ Δt_expl·(s²+s−2)/4 ≈ s²/4·Δt_expl`. Test und Stufenwahl folgen der Quelle (Abschnitt 2.3). |
| Welches `Δt_expl`? | Quelle: Vorwärts-Euler-Spektralgrenze `2/|λ|_max` | Die zellweise Positivitätsgrenze `Δt_pos = min Cap_p/D_p` aus Task_04 ist nach Gershgorin `≤ 2/|λ|_max` → sichere (und bei homogenem k scharfe) Wahl (2.3). |
| Monotonie bei variablem k, RKL1 nötig? | „offen bis Research“ | RKL2-Amplifikationsfaktor ist im ganzen Stabilitätsintervall **positiv** (2.4); Experiment Kupfer/Luft (k-Kontrast 1,5·10⁴) ohne jedes Über-/Unterschwingen. RKL1 wird nicht gebraucht. |
| Energiebilanz eines RKL2-Schritts | nicht definiert | Exakte Gewichte `β_k` je Stufe (2.5); Bilanz auf der GPU über Flussakkumulatoren. |
| Wirkung der Differenzform in f32 | Schätzung („gains ~2–3 bits only“) | Gemessen per f32-Emulation am Henning-Szenario (3.2): absolut 1,4 % zu kalt, Differenzform 0,22 %, mit RKL2-Schritten vernachlässigbar. |
| Toleranzen GPU ↔ f64 | „legt Task_05 fest“ | Abschnitt 5. |

## 2. RKL2 (Runge-Kutta-Legendre zweiter Ordnung)

### 2.1 Semidiskretes System

Aus Abschnitt 3.5 der Task_04-Aufarbeitung: `dT_p/dt = M(T)_p = R_p(T)/Cap_p` für freie Zellen, `M(T)_p = 0` für feste Zellen. `M` ist affin (`L·T + f`, Quellen und Randtripel in `f`), `−L` ist ähnlich zu einer symmetrisch positiv semidefiniten Matrix (`C^{-1/2} L C^{-1/2}` symmetrisch) → alle Eigenwerte `λ` von `L` reell und `≤ 0`.

### 2.2 Verfahren (Meyer, Balsara & Aslam 2014; Formeln nach Vaidya et al. 2017, Anhang A)

Ein Superschritt der Länge `τ` mit `s ≥ 2` Stufen:

```
Y_0 = Tⁿ
Y_1 = Y_0 + μ̃_1 τ M(Y_0)
Y_j = μ_j Y_{j−1} + ν_j Y_{j−2} + (1 − μ_j − ν_j) Y_0 + μ̃_j τ M(Y_{j−1}) + γ̃_j τ M(Y_0),   j = 2 … s
Tⁿ⁺¹ = Y_s
```

Koeffizienten (`b_j`, `a_j = 1 − b_j` aus den Ableitungen der Legendre-Polynome `P_j` bei 1):

```
b_0 = b_1 = b_2 = 1/3,   b_j = (j² + j − 2) / (2 j (j + 1))  (j ≥ 2)
w_1 = 4 / (s² + s − 2)
μ̃_1 = b_1 w_1
μ_j = (2j − 1)/j · b_j / b_{j−1}       ν_j = −(j − 1)/j · b_j / b_{j−2}
μ̃_j = μ_j w_1                          γ̃_j = −a_{j−1} μ̃_j
```

Probe aus der Quelle (s = 3): `μ₂ = 3/2, μ₃ = 25/12, μ̃₁ = 2/15, μ̃₂ = 3/5, μ̃₃ = 5/6, ν₂ = −1/2, ν₃ = −5/6, γ̃₂ = −2/5, γ̃₃ = −5/9` (Test-Orakel). Eigene Probe s = 2: `w₁ = 1`, Stabilitätspolynom `a₂ + b₂ P₂(1 + z) = 2/3 + (3(1+z)² − 1)/6 = 1 + z + z²/2` – die Taylorreihe von `e^z` bis Ordnung 2, wie es für ein Verfahren zweiter Ordnung sein muss.

Stabilitätspolynom (für eine Eigenmode `M Y = λ Y`, `z = τλ`):

```
R_s(z) = a_s + b_s · P_s(1 + w_1 z)
```

Für lineares `M` ist RKL2 zweiter Ordnung in der Zeit (`R_s(z) = 1 + z + z²/2 + O(z³)`). Eine affine Quelle (`f` konstant im Schritt) ändert daran nichts, weil die Stufen für allgemeines `M(Y)` formuliert sind.

### 2.3 Stabilitätsgrenze und Stufenwahl (Abweichung vom Task-Text)

`|P_s(x)| ≤ 1` für `x ∈ [−1, 1]` ⇒ `|R_s| ≤ a_s + b_s = 1`, solange `1 + w_1 z ≥ −1`, d. h. `τ|λ|_max ≤ 2/w_1 = (s² + s − 2)/2`. Mit der Vorwärts-Euler-Grenze `Δt_FE = 2/|λ|_max` (Vaidya et al., Gl. für „Δt_h = Δt_p (s² + s − 2)/4 for RKL-2“):

```
τ ≤ Δt_FE · (s² + s − 2) / 4
```

Welches `Δt_FE` auf unserem Gitter? Gershgorin auf `C⁻¹L` (Zeile p: Mittelpunkt `−D_p/Cap_p`, Radius `ΣG/Cap_p ≤ D_p/Cap_p`) gibt `|λ|_max ≤ max_p 2D_p/Cap_p`, also `Δt_FE ≥ min_p Cap_p/D_p = Δt_pos` (Task_04, `maxStableDt`). Damit ist

```
τ ≤ Δt_pos · (s² + s − 2)/4          (gewählt; sicher, bei homogenem k bis auf O(1/n²) scharf)
s  = max(2, ⌈(−1 + √(9 + 16 τ/Δt_pos)) / 2⌉)
```

Die Inversion ist die positive Wurzel von `s² + s − 2 − 4τ/Δt_pos = 0` (eigene Rechnung). Für große s gilt `τ ≈ s²/4 · Δt_pos` – **nicht** `s²/2` wie im Task-Text (das ist RKL1, `(s²+s)/2`). Kosten: `s` Operator-Auswertungen statt `τ/Δt_pos` Vorwärts-Euler-Schritten, d. h. Faktor ≈ `s/4` gespart (s = 10: 27 × Δt_pos mit 10 Durchläufen). Jenseits der Grenze ist `1 + w_1 z < −1`, dort wächst `|P_s|` über 1: für gerades s ist dann sofort `R_s > 1` (die Grenze ist scharf), für ungerades s startet `R_s` bei `2/(s(s+1))` und wird erst weiter außen kleiner als −1 (kleine Reserve, die nicht genutzt wird). Test über das Legendre-Polynom.

Ist `τ ≤ Δt_pos`, wird **explizit** (Euler vorwärts, eine Stufe) gerechnet: das ist exakt der Referenzschritt `stepExplicit` aus Task_04 und das Orakel ist direkt anwendbar.

### 2.4 Monotonie, Dämpfung, RKL1

- Für ungerades s ist `min P_s = P_s(−1) = −1`, für gerades s ist `min P_s > −1`. Also `R_s(z) ≥ a_s − b_s = 1 − 2b_s = 2/(s(s+1)) > 0` im gesamten Stabilitätsintervall: Jede Eigenmode klingt **ohne Vorzeichenwechsel** ab (kein zeitliches Oszillieren wie bei Crank-Nicolson oder RKC ohne Dämpfung). Das ist die „convex monotonicity preserving property“, die Meyer et al. RKL zuschreiben ([OSTI-Abstract](https://www.osti.gov/scitech/biblio/22230848)); Vaidya et al. zitieren zusätzlich, dass die Lösung „positive for all sub-steps“ bleibt.
- Räumliches Maximumprinzip (keine neuen Extrema) ist für das Gesamtschema nicht allgemein bewiesen. **Experiment** (f64, 64², Kupferstreifen `k = 401, ρc_p = 3,45·10⁶` in Luft `k = 0,026, ρc_p = 1200`, Sprung 1/0 quer über die Materialgrenze, adiabat, 50 Superschritte an der Stabilitätsgrenze, s = 2, 3, 5, 10, 20, 40, d. h. τ bis 410 Δt_pos): Minimum exakt 0, Maximum exakt 1 – kein Über- oder Unterschwingen. Das ist das Orakel des Monotonie-Tests.
- RKL1 (erster Ordnung, `(s²+s)/2`) wäre stärker dämpfend, wird aber nicht gebraucht: RKL2 ist bei Kupfer/Luft monoton und genauer. Entscheidung: **nur RKL2**; RKL1 bleibt Option, falls Task_14 (Konvektion, Operator-Splitting) Probleme zeigt.
- Dämpfung der steifsten Moden ist schwach (`R_s → 2/(s(s+1))` am Rand, in der Mitte des Intervalls bis ~`a_s`). Für Rauschen oder Sprünge in den Anfangsdaten ist das unkritisch, weil `R_s ≥ 0`.

### 2.5 Energiebilanz eines Superschritts (eigene Herleitung)

Summiert man `Cap_p (Y_j − Y_0)_p` über freie Zellen, heben sich die inneren Flüsse paarweise auf, und `Σ_p Cap_p M(Y)_p = P(Y)` ist genau die Leistungssumme aus Task_04, Abschnitt 6. Mit `e_j = E(Y_j) − E(Y_0)`:

```
e_0 = 0,  e_1 = μ̃_1 τ P(Y_0)
e_j = μ_j e_{j−1} + ν_j e_{j−2} + μ̃_j τ P(Y_{j−1}) + γ̃_j τ P(Y_0)
⇒ E(Tⁿ⁺¹) − E(Tⁿ) = τ · Σ_{k=0}^{s−1} β_k P(Y_k)
```

Die Gewichte `β_k` folgen aus derselben Rekursion mit Einheitsvektoren (`β ∈ ℝ^s`; Implementierung `rkl2Coefficients(s).beta`). Probe: `Σ_k β_k = 1` (für konstantes P ist ΔE = τP), für s = 1 (explizit) `β = [1]`. Das gilt **je Term** (jede Randseite, Quelle, feste Zellen), weil P linear aus den Termen zusammengesetzt ist. Auf der GPU addiert jede Stufe `β_{j−1} τ ·` (Randleistung der Fläche) in einen Akkumulator je Randfläche und `β_{j−1} τ ·` (Wärmestrom aus der festen Zelle) in einen Akkumulator je fester Zelle (4.2). Die Quelle ist zeitlich konstant: `τ Σβ_k · Σ q V = τ Σ q V` wird in f64 auf der CPU addiert.

## 3. f32-Strategie

### 3.1 Festlegungen

1. **Differenzform:** GPU-Zustand `θ = T − T_ref` (f32), `T_ref` frei wählbar (Standard 293,15 K; sinnvoll ist eine typische Szenentemperatur); `Tb` und `fixedT` werden in f64 verschoben und dann gerundet, `B` und `q·V` bleiben (Task_04, Abschnitt 8).
2. **Zuwachsform innerhalb des Superschritts:** Die Stufenpuffer speichern `d_j = Y_j − Y_0` statt `Y_j`. Die Rekursion lautet dann `d_j = μ_j d_{j−1} + ν_j d_{j−2} + μ̃_j τ M(Y_0 + d_{j−1}) + γ̃_j τ M(Y_0)` (die Terme mit `Y_0` heben sich exakt weg, weil `μ_j + ν_j + (1 − μ_j − ν_j) = 1`). Grund: `μ_j ≈ 2, ν_j ≈ −1` – in der Form mit vollen Werten würden je Stufe Rundungsfehler der Größe `ulp(θ)` verstärkt; die Zuwächse sind klein gegen θ. Gleiche Lehre wie die Zuwachsform des impliziten Lösers (Task_04, Abschnitt 5). `Tⁿ⁺¹ = Y_0 + d_s` wird nur einmal gerundet. Flüsse werden als `G·((θ0_N − θ0_P) + (d_N − d_P))` gebildet.
3. **Feste Zellen** werden in jeder Stufe hart auf `Y_0` (= `fixedT − T_ref`) gesetzt (`d = 0`), nicht über die Koeffizientensumme – die ist in f32 nicht exakt 1.
4. **Wenige große Schritte** statt vieler kleiner (RKL2) sind die eigentliche Gegenmaßnahme gegen Stagnation (3.2).
5. **f16** nur für Anzeige/Vorkonditionierer, nie für den Zustand (`shader-f16` fehlt im Hardware-Testmodus ohnehin).
6. **Kompensierter Zustand (Knuth-TwoSum, „hi + lo“) – Entscheidung erst bei der Umsetzung (Abweichung von der ersten Planung, die ohne Kompensation auskommen wollte):** Der Test „adiabate Box, 10⁵ explizite Schritte“ verfehlte ohne Kompensation die Vorgabe deutlich (relative Energieänderung 7·10⁻⁵ statt < 10⁻⁶; Abweichung zur f64-Referenz nach 10⁴ Schritten 2,9·10⁻⁴ K). Ursache ist dieselbe wie bei Henning: Zuwächse unter ½ ulp(θ) gehen beim Addieren verloren, und zwar systematisch. Lösung: ein zusätzlicher Puffer `lo` je Zelle; die letzte Stufe rechnet `(s, e) = TwoSum(hi, d + lo)`, schreibt `hi ← s`, `lo ← e` (in place, nur die eigene Zelle liest `lo`). Flüsse werden weiter nur aus `hi` gebildet; Auslesen und Energie verwenden `hi + lo`. Ergebnis: Energieänderung 7,5·10⁻¹¹ nach 10⁴ Schritten, Abweichung zur Referenz 2·10⁻⁷ K. **Fallstrick:** FXC (Dawn/D3D12) vereinfacht `(a + b) − a` zu `b`, der Fehlerterm war dann immer 0 (gemessen: `lo` blieb überall 0). Abhilfe: `s = (a + b)·one` mit `one = 1` aus dem Uniform-Buffer, den der Compiler nicht kennt. Kosten: 8 B je Zelle und Schritt (nur in der letzten Stufe).

### 3.2 Henning-Szenario: f32-Emulation (eigene Messung)

Aluminiumplatte 150 mm × 30 mm (`k = 237, ρc_p = 2,42·10⁶`), 75 × 15 Zellen (dx = 2 mm), West Neumann `q'' = 10⁵ W/m²`, übrige Seiten Robin `h = 10 W/(m²·K)`, `T_∞ = T_anf = 20 °C`, explizit Δt = 1 ms (`Δt_pos = 10,2 ms`), 1,08·10⁶ Schritte = 18 min. Emuliert mit `Math.fround` nach jeder Operation (sequentielle Summation W, E, S, N), Vergleich mit f64-Referenz `stepExplicit`:

| Variante | mittlere Endtemperatur | Abweichung vom f64-Anstieg (254,0 K) |
|---|---|---|
| f64 Referenz | 274,01 °C | – |
| f32 Differenzform (θ = T − 293,15 K) | 273,45 °C | −0,22 % |
| f32 absolut (T in K, wie Energy2D) | 270,43 °C | −1,4 % |

Die Rundung ist hier **systematisch** (alle Zellen erhalten jeden Schritt fast denselben Zuwachs ≈ 2·10⁻⁴ K bei `ulp ≈ 1,5…3·10⁻⁵ K`), nicht zufällig – deshalb wächst der Fehler linear mit der Schrittzahl. Die Differenzform halbiert bis viertelt ihn; ein RKL2-Superschritt mit τ = 27·Δt_pos reduziert die Zahl der Rundungen um den Faktor ≈ 280. Testorakel (6.4): GPU explizit mit Δt = 1 ms gegen f64, Abweichung des Anstiegs < 0,5 %.

### 3.3 Summation

- Gespeicherte Energie `E = Σ_{frei} Cap_p θ_p` und alle Bilanzterme werden auf der GPU paarweise reduziert (4.3); naiv sequentiell verlöre f32 bei 10⁶ Summanden bis zu 6 Stellen, paarweise wächst der Fehler nur mit `log₂ n · ε` (`numerik_und_solver.md`, Zeile 305; Higham, *Accuracy and Stability of Numerical Algorithms*, 2. Aufl. 2002, Abschn. 4.2: Schranke `⌈log₂ n⌉ ε Σ|x_i|` für paarweise Summation).
- Die Flussakkumulatoren je Randfläche werden bei jedem Auslesen auf 0 gesetzt; die CPU summiert die Teilergebnisse in f64. So bleibt die Zahl der f32-Additionen je Akkumulator auf die Superschritte eines Bildes begrenzt.

## 4. GPU-Umsetzung (gewählter Ansatz)

### 4.1 Puffer

| Puffer | Inhalt | Zugriff im Stufenkernel |
|---|---|---|
| `cell: array<vec4f>` (n) | `(1/Cap_p, q_p·V, gx-Ost, gy-Nord)`; feste Zelle: `1/Cap = 0`; letzte Spalte/Zeile: Leitwert 0 | read |
| `bnd: array<vec4f>` (2ny + 2nx) | je Randfläche `(A, Tb − T_ref, B, Akkumulator)`, Reihenfolge West, Ost, Süd, Nord | read_write (nur `.w` geschrieben) |
| `T[2]` | Zustand θ, Ping-Pong | read (Y_0) / write (letzte Stufe) |
| `d[3]` | Stufenzuwächse, rotierend | read (d_{j−1}, d_{j−2}) / write (d_j) |
| `m0` | freie Zellen: `M(Y_0)`; feste Zellen: Akkumulator „Wärmestrom aus fester Zelle“ (dort wird `M(Y_0)` nie gebraucht) | read_write |
| `lo` | Kompensationsterm des Zustands (θ = hi + lo, 3.1 Punkt 6) | read_write (in place) |

Genau 8 Storage-Buffer je Shader-Stufe (`cell`, `bnd`, `T`-Quelle, `d_{j−1}`, `d_{j−2}`, `m0`, Ziel, `lo`) – das WebGPU-Mindestlimit `maxStorageBuffersPerShaderStage = 8`, daher läuft der Kernel auf jedem Adapter ohne erhöhte Limits. Die Leitwerte West/Süd liest die Zelle aus dem `cell`-Eintrag des Nachbarn – gleiche Werte und Indizes wie `gx`/`gy` aus `buildCoefficients`.

### 4.2 Kernel und Ablauf

- Ein Kernel `stage` für alle Stufen; Stufenkoeffizienten `(μ, ν, μ̃τ, γ̃τ, β τ)` und Modus-Bits (erste Stufe: `Y = Y_0`, schreibt `m0`; letzte Stufe: schreibt `θ⁽ⁿ⁺¹⁾ = Y_0 + d_s` in den anderen Zustandspuffer) aus einem Uniform-Buffer mit dynamischem Offset (256 B je Stufe). Explizit = eine Stufe mit `μ̃τ = Δt`, Modus erste + letzte.
- Ein Dispatch je Stufe, alle Stufen aller Superschritte eines Bildes in **einem** Compute-Pass (keine Barrieren nötig, Dispatches eines Passes sind geordnet). 12 vorgefertigte Bind-Gruppen (2 Zustandsrichtungen × 3 Rotationslagen × {Zwischenstufe, letzte Stufe}).
- Bilanzakkumulation in derselben Stufe: Randzellen addieren `β τ Q_b` in `bnd[f].w`; feste Zellen addieren `β τ Σ_{freie Nachbarn} G (θ_F − θ_N)` in `m0[F]`.

### 4.3 Reduktion und Auslesen

- Pyramide: Workgroup 256, jeder Thread addiert zwei Elemente (`a[i] + a[i + 256]`), dann Baum im Workgroup-Speicher (8 Stufen) → ein Teilergebnis je Workgroup; wiederholen bis 1 Wert. Für `E` bildet die erste Ebene `(hi_p + lo_p)/cell.x` (= `Cap_p θ_p`, feste Zellen 0), für die festen Zellen `m0` nur dort, wo `cell.x = 0`. 1024² → 3 Ebenen.
- Ergebnisse (E, vier Randseiten, feste Zellen) landen in einem 32-B-Diagnosepuffer, der in einen **Ring aus Staging-Buffern** (3 Stück) kopiert und mit `mapAsync` gelesen wird; danach nullt ein kleiner Kernel (`clear_acc`) die Akkumulatoren – im selben Compute-Pass, also nach der Reduktion. Ist kein Staging-Buffer frei, werden Reduktion und Nullen übersprungen (die Akkumulatoren laufen weiter, nichts geht verloren). Kein Readback pro Teilschritt.
- CPU: Zuwächse in f64 aufsummieren, Quelle `t · Σ qV` in f64, Bilanz `ΔE − Σ Terme` wie `energyBalance`.

### 4.4 Löserschnittstelle

`src/sim/solver.ts` definiert `HeatSolver` (Problem setzen, Temperatur setzen, Zeitschritt planen, `step(count)`, Temperatur und Energiebericht asynchron lesen) und `planTimeStep(τ, Δt_pos)`. Implementierungen: `RefHeatSolver` (f64, `src/sim/ref-solver.ts`, nutzt `stepExplicit` und `stepRkl2`) und `GpuHeatSolver` (`src/sim/gpu/heat-solver.ts`). Die CPU-Implementierung ist Orakel und Grundlage des CPU-Modus (Task_12).

## 5. Toleranzen für den Vergleich GPU ↔ f64 (Festlegung)

Fehlermodell: je Stufe und Zelle ein paar Rundungen der Größe `ε·max|θ|` (`ε = 2⁻²⁴ ≈ 6·10⁻⁸`); zufällig über n Stufen → `~ε √n · max|θ|`, systematisch → `~ε n`. Festgelegt (Maximumnorm über alle Zellen, `ΔT_max` = größte Temperaturdifferenz der Szene):

| Vergleich | Toleranz | Begründung |
|---|---|---|
| explizit, ≤ 2000 Schritte | `1e-4 · ΔT_max` (Task-Vorgabe) | erwartet ≈ 1e-6 |
| RKL2, ≤ 200 Superschritte, s ≤ 40 | `1e-4 · ΔT_max` | gleiche Größenordnung; f64-RKL2 (`stepRkl2`) ist das Orakel |
| Energieerhaltung adiabat, 1e5 explizite Schritte | `abs(ΔE) / Σ Cap·abs(θ⁰) < 1e-6` (Task-Vorgabe; f64 auf der CPU aus dem Feld) | zufällige Rundung `ε √(Schritte/n)` ≈ 1,5·10⁻⁷ bei 128² |
| GPU-Bilanz (Reduktion + Akkumulatoren) | `abs(ΔE − Σ Terme) < 1e-5 · Σ abs(Terme)` | f32-Pyramide `log₂ n · ε` plus Akkumulatoren |
| Reduktion 1024² Zufallswerte | relativ `1e-6` gegen f64-Summe (Task-Vorgabe) | Schranke `20 ε ≈ 1,2·10⁻⁶ Σ abs(x)`, typisch ≪ |
| Henning-Szenario | Anstieg relativ `< 0,5 %` (Task-Vorgabe) | Emulation: 0,22 % |
| Monotonie Kupfer/Luft | kein Wert außerhalb `[min θ⁰, max θ⁰]` um mehr als `1e-6 · ΔT_max` | f64 exakt, f32 Rundung |

## 6. Testorakel

Alle unabhängig von der GPU-Ausgabe:

1. **Koeffizienten s = 3** gegen die Zahlenwerte der Quelle (2.2); `Σβ = 1`; s = 1 ist Euler.
2. **Stabilitätspolynom:** Fourier-Eigenmode (Task_04, 7.3, exakter diskreter Eigenwert `λ_h`) → ein RKL2-Schritt multipliziert mit `R_s(−τλ_h) = a_s + b_s P_s(1 − w_1 τ λ_h)`; `P_s` im Test unabhängig per Bonnet-Rekursion `(j+1)P_{j+1} = (2j+1)xP_j − jP_{j−1}` (relativ < 1e-12, f64).
3. **Ordnung 2 in der Zeit:** dieselbe Mode, feste Stufenzahl, τ halbiert → Fehler gegen `exp(−λ_h t)` mit Ordnung ≈ 2.
4. **Stabilität an der Grenze** `τ = Δt_pos (s²+s−2)/4`: Schachbrett-/Zufallsdaten, heterogene k, Dirichlet- und Robin-Ränder, 500 Superschritte ohne Wachstum (‖θ‖_∞ nicht größer als am Anfang); Legendre-Argument verlässt jenseits der Grenze `[−1, 1]`, für gerades s ist dort sofort `R_s > 1` (Legendre-Orakel).
5. **Monotonie** Kupfer/Luft (2.4).
6. **Bilanz:** f64-RKL2 mit allen Randarten, festen Zellen, Quellen: `ΔE = τ Σβ_k P(Y_k)` exakt (relativ < 1e-12); adiabate Box erhält E (< 1e-12).
7. **GPU gegen f64** für die Task_04-Szenarien (Zweischichtwand mit Dirichlet/Robin/Neumann, Fourier-Mode, erf-Sprung, MMS-Quelle, feste Zellen, zwei Körper) explizit und RKL2, Toleranzen nach Abschnitt 5.
8. **Henning-Szenario** (3.2) explizit auf der GPU gegen f64.
9. **Reduktion** gegen f64-Summe; **GPU-Bilanz** gegen die eigene f64-Bilanz des Feldes (`energyBalance`-Terme aus der Referenz).

## 7. Gültigkeitsgrenzen und Fallstricke

- RKL2 setzt ein im Superschritt konstantes `M` voraus (zeitlich konstante Randwerte und Quellen je Schritt); zeitabhängige Ränder (Task_17) werden zum Schrittanfang eingesetzt (Ordnung 1 in dieser Abhängigkeit) oder per Stufe nachgeführt.
- Sehr große s (> ~100) sind stabil, aber die Genauigkeit für schnelle Transienten sinkt (`R_s` approximiert `e^z` nur für kleine |z|). Die App begrenzt s; „sehr große Schritte“ sind Aufgabe des impliziten Mehrgitterlösers (Task_11). Kostengrenze: ab etwa 100–200 × Δt_pos ist Mehrgitter günstiger (`numerik_und_solver.md`).
- Nichtlineare Terme (Strahlungsrand εσT⁴, Task_16) sind in RKL2 zulässig (Stufen für allgemeines `M(Y)`), dann aber Stabilitätsgrenze aus der linearisierten Steifigkeit.
- Die Positivitätsgrenze ist eine Schranke für die Spektralgrenze; bei Materialgrenzen ist sie konservativ, nie zu groß.
- Dispatch-Kosten (~2 µs) dominieren bei kleinen Gittern; s Stufen = s Dispatches.

## 8. Erreichte Werte (Stand 2026-12-02, RTX 4080 Laptop, Dawn/D3D12)

Maximale Abweichung GPU (f32) gegen `RefHeatSolver` (f64) relativ zu `ΔT_max`; explizit 400 Schritte bei Δt_pos, RKL2 je 60 Superschritte an der Stabilitätsgrenze (Kriterium überall < 1e-4):

| Szenario | explizit | RKL2 s = 3 | s = 10 | s = 40 |
|---|---|---|---|---|
| Zweischichtwand Dirichlet (x) | 1,2·10⁻⁸ | 1,2·10⁻⁸ | 1,2·10⁻⁸ | 1,7·10⁻⁸ |
| Zweischichtwand Robin (y) + Neumann | 1,1·10⁻⁸ | 4,6·10⁻⁹ | 1,4·10⁻⁸ | 5,4·10⁻⁷ |
| Fourier-Mode | 4,1·10⁻⁸ | 2,4·10⁻⁸ | 5,4·10⁻⁹ | 4·10⁻¹⁴ |
| erf-Sprung | 3,3·10⁻⁸ | 1,6·10⁻⁸ | 2,5·10⁻⁸ | 1,4·10⁻⁷ |
| MMS (variables k, Quelle, gemischt) | 1,2·10⁻⁸ | 1,0·10⁻⁸ | 8,9·10⁻⁹ | 1,2·10⁻⁸ |
| feste Zellspalte | 2,4·10⁻⁸ | 1,8·10⁻⁸ | 2,5·10⁻⁸ | 2,6·10⁻⁸ |
| zwei Körper | 2,3·10⁻⁸ | 3,7·10⁻⁸ | 3,1·10⁻⁸ | 2,0·10⁻⁷ |

Weitere Kriterien:

| Prüfung | Kriterium | erreicht |
|---|---|---|
| adiabate Box 128², 10⁵ explizite Schritte | < 1e-6 | 2,1·10⁻¹⁰ (ohne Kompensation 7·10⁻⁵) |
| Henning-Szenario, 1,08·10⁶ Schritte | Anstieg < 0,5 % | 5,7·10⁻⁸ (Mittel 274,013 °C wie f64; ohne Kompensation laut Emulation 0,22 %) |
| Kupfer/Luft, s = 2/5/13/40 | keine Extrema außerhalb ± 1e-6·ΔT | keine (exakt innerhalb) |
| GPU-Bilanz explizit / RKL2 (τ = 45 Δt_pos, s = 13) | Terme und Rest < 1e-5·Σ abs(Terme) | Terme 3,8·10⁻⁸ / 7,7·10⁻⁸, Rest 5,7·10⁻⁸ / 2,9·10⁻⁸ |
| Reduktion 1024² | < 1e-6 relativ | bestanden |
| f64-RKL2 (Unit-Tests) | Legendre-Faktor < 1e-12, Ordnung > 1,8, Bilanz < 1e-12 | bestanden |

Alle GPU-Tests bestehen auch mit SwiftShader (`HEAT2D_WEBGPU=swiftshader`). SwiftShader ist mit dem echten Löser allerdings langsam (512²: ≈ 75 Durchläufe/s, gegenüber ≈ 1 070/s des Platzhalter-Kernels aus Task_03); die Ursache (Verzweigungen, `read_write`-Bindings, dynamische Uniform-Offsets) ist nicht untersucht – offener Punkt für den CPU-/Software-Pfad (Task_12).

## Quellen

- C. D. Meyer, D. S. Balsara, T. D. Aslam: A stabilized Runge–Kutta–Legendre method for explicit super-time-stepping of parabolic and mixed equations, *J. Comput. Phys.* 257 (2014) 594–626, [DOI 10.1016/j.jcp.2013.08.021](https://doi.org/10.1016/j.jcp.2013.08.021), [OSTI-Abstract](https://www.osti.gov/scitech/biblio/22230848) (Volltext nicht frei; Formeln über die folgende Quelle geprüft).
- B. Vaidya, D. Prasad, A. Mignone, P. Sharma, L. Rickler: Scalable explicit implementation of anisotropic diffusion with Runge-Kutta-Legendre super-time-stepping, *MNRAS* 472 (2017), [arXiv:1702.05487](https://arxiv.org/html/1702.05487v2) – Abschnitt 3.3 (Stabilität, `w_1`, `b_s`, `Δt_h = Δt_p (s²+s−2)/4`), Anhang A (vollständige Rekursion, Zahlenwerte s = 3), abgerufen 2026-12-02.
- M. Henning: energy2d V2.9 issues (2016), [PDF im PR #5](https://github.com/Institute-for-Future-Intelligence/multiphysics/blob/361222857104ffc8afbd2cf6333c25f502062fdc/energy2d/energy2d_V2-9_Issues.pdf) – über `energy2d_bestandsaufnahme.md` zitiert (Szenario-Eckdaten; Material und Heizleistung nennt die Zusammenfassung nicht → eigene Werte, 3.2).
- N. J. Higham: *Accuracy and Stability of Numerical Algorithms*, 2. Aufl., SIAM 2002, Abschn. 4.2 (paarweise Summation).
- [WebGPU-Spezifikation, Limits](https://www.w3.org/TR/webgpu/#limits) – `maxStorageBuffersPerShaderStage` Standard 8, `minUniformBufferOffsetAlignment` 256.
- Recherchebericht und `research_notes/` (Stellen in Abschnitt 1).
- Eigene Herleitungen/Messungen: Gershgorin-Schranke (2.3), Stufenformel, Positivität von `R_s` (2.4), Bilanzgewichte `β` (2.5), Zuwachsform der Stufen (3.1), f32-Emulation (3.2).
