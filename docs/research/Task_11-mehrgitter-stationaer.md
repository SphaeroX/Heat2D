# Task_11 – Mehrgitter-vorkonditioniertes CG, implizite Schritte, „stationär lösen“ und ISO 10211

> Wann lesen: bevor du den impliziten/stationären Leitungslöser (`src/sim/ref/multigrid.ts`, `src/sim/gpu/multigrid.ts` + `multigrid.wgsl`, `GpuHeatSolver.solveSteady`/implizite Schritte), die Genauigkeitsmodi (`src/sim/modes.ts`) oder die ISO-10211-Szenen änderst, und bevor Task_13 den Mehrgitterlöser für den Druck wiederverwendet. Das diskrete Raumschema ist unverändert das aus [`Task_04-referenzloeser-waermeleitung.md`](Task_04-referenzloeser-waermeleitung.md), Abschnitt 3; Zeitverfahren explizit/RKL2 und f32-Regeln: [`Task_05-gpu-waermeleitung-rkl2.md`](Task_05-gpu-waermeleitung-rkl2.md).

Stand: 2026-12-02. Alle Größen in SI, integrale Größen pro Meter Tiefe.

## 1. Ausgangslage aus der vorhandenen Recherche

Übernommen (nur zitiert):

- Hauptlöser „Rückwärts-Euler oder BDF2 mit matrixfreiem geometrischem Mehrgitter als CG-Vorkonditionierer“, grobe Koeffizienten nur bei Geometrieänderung neu: Bericht, Abschnitte „Wärme: implizit mit Mehrgitter …“ und „Der Ablauf pro Bild …“; `numerik_und_solver.md`, Abschnitt 2 (Zeilen 58–90).
- MGPCG (McAdams, Sifakis & Teran 2010) „typically reduces the residual by one order of magnitude every 2 iterations“, unabhängig von der Auflösung: `numerik_und_solver.md`, Zeile 64; hier an der [Projektseite](https://pages.cs.wisc.edu/~sifakis/project_pages/mgpcg.html) geprüft (Zitat wörtlich dort). Die Projektseite nennt Glätter und Transferoperatoren nicht; der hier gewählte Aufbau (Abschnitt 3) ist eine eigene, begründete Wahl.
- Große Sprünge (Kupfer/Luft ≈ 1,5·10⁴): reines geometrisches MG mit gemittelten Grobkoeffizienten stockt, Abhilfe zuerst „MG in CG einbetten“: `numerik_und_solver.md`, Zeile 88 (Einschätzung, ungeprüft → hier gemessen, Abschnitt 8).
- Kleine Ebenen sind dispatch-gebunden; alle Bausteine sind Stencil-Durchläufe: Zeile 89; Dispatch-Kosten ≈ 2 µs: `Roadmap/README.md`, [Task_03] Teilschrittraten.
- Break-even RKL2 ↔ Mehrgitter ≈ 100–200·Δt_expl (Schätzung): Zeile 86 → hier gemessen (Abschnitt 8.4).
- „Stationär in ~1 FMG-Zyklus“: Zeile 90 (Schätzung) → Abschnitt 5.
- Drei Fallstricke impliziter Löser (Rückwärtsfehler statt ‖r‖/‖b‖, Zuwachsform, Grobkorrektur entlang des Konstantvektors): Aufarbeitung Task_04, Abschnitt 5. f32-Regeln (Differenzform, TwoSum mit `one`, paarweise Reduktion): Aufarbeitung Task_05, Abschnitt 3.
- ISO-10211-Sollwerte (28 Temperaturen Fall 1, Punkte A–I und 9,5 W/m Fall 2, Toleranz 0,1 K bzw. 0,1 W/m): Bericht, Benchmark-Tabelle; `physik_stand_der_technik.md`, Zeilen 19–24 (Sollwerte belegt; **Geometrie, Ränder und Materialien dort „nur aus dem Gedächtnis“** → Abschnitt 6).

Was fehlte, ungeprüft oder widersprüchlich war und hier geklärt wird:

| Punkt | Status vorher | Ergebnis hier |
|---|---|---|
| Vergröberung bei Sprüngen bis 10⁴ | „harmonisch“ (Task-Text), sonst offen | Galerkin-Grobgitter über 2×2-Aggregate: grobe Flächengewichte = **Summe** der feinen Flächenleitwerte über die grobe Fläche (exakte Reihen-/Parallelschaltung ist darin schon enthalten, weil die feinen Leitwerte harmonisch gebildet sind); dazu Überkorrektur 2 (Faktor ½ auf die groben Flächengewichte), Abschnitt 3.2. Gemessen robust bis Kontrast 1,5·10⁴. |
| Glätter, Zyklus | „z. B. Jacobi oder Red-Black-GS“ | symmetrisches Rot-Schwarz-Gauß-Seidel, **V(3,3)**, bis 1×1 vergröbert, als SPD-Vorkonditionierer von CG (3.3). |
| Abbruchmaß und f32-Grenze | Task-Plan: „relative Toleranz 1e-4…1e-5“ | **Abweichung:** In f32 taugt weder `‖r‖/‖b‖` noch der Rückwärtsfehler aus Task_04 (Abschnitt 3.4, gemessen). Abbruch über `η_E = √(rᵀz / r₀ᵀz₀)` (relativer Fehler in der Energienorm, `z = B r`); Modi `10⁻⁵` (Interaktiv) und `10⁻⁶` (Genau). |
| BE vs. BDF2 | „offen bis Research“ | **nur Rückwärts-Euler in v1** (4.3). |
| FMG für stationär | „Full Multigrid als Start“ (Task-Umfang) | MGPCG ab dem aktuellen Feld reicht (1024² in ≈ 0,1 s gemessen); FMG wird nicht gebaut (Abschnitt 5, Abweichung vom Task-Umfang). |
| ISO 10211 Fall 1/2: Geometrie, Ränder, Materialien | nur aus dem Gedächtnis | an drei unabhängigen Sekundärquellen geprüft und durch Nachrechnen mit dem f64-Löser bestätigt (Abschnitt 6). Norm selbst nicht eingesehen (kostenpflichtig). |

## 2. Gleichungssystem (unverändert aus Task_04, generisch geschrieben)

Rückwärts-Euler in Zuwachsform: `(C/Δt + L) δ = R(Tⁿ)`, `Tⁿ⁺¹ = Tⁿ + δ`; stationär `L δ = R(T⁰)` mit beliebigem Startfeld `T⁰` (Task_04, Abschnitt 5). `L` ist die Leitungsmatrix aus Abschnitt 3.6 dort. Für das Mehrgitter wird jede Zeile einer aktiven Zelle `p` so geschrieben:

```
(A x)_p = (σ·cap_p + s0_p + Σ_f w_f) x_p − Σ_f w_f x_N(f)          [W/(m·K) · K]
```

- `w_f ≥ 0` Gewicht der Fläche f zwischen zwei **aktiven** Zellen (Wärme: Flächenleitwert `G` aus Task_04 3.3),
- `s0_p ≥ 0` alles, was nur auf der Diagonale steht (Randleitwerte `A_b`, Leitwerte zu inaktiven Nachbarn = feste Zellen),
- `cap_p ≥ 0` Kapazitätsanteil (Wärme: `Cap_p` in J/(m·K)), `σ` ein Skalar (implizit `1/Δt`, stationär 0),
- inaktive Zellen (feste Temperatur) haben Identitätszeilen, rechte Seite 0, Lösung 0.

`A` ist symmetrisch, eine M-Matrix und positiv definit, sobald jede Zusammenhangskomponente aktiver Zellen eine Senke (`σ·cap + s0 > 0`) hat. Diese Form ist bewusst **nicht wärmespezifisch**: Für den Druck (Task_13) sind `w_f` die offenen Flächenanteile (×Δy/Δx), `cap = s0 = 0`, inaktiv = Festkörperzellen; das System ist dann singulär (reiner Neumann), siehe 3.5.

## 3. Mehrgitter-Vorkonditionierer (gewählter Ansatz)

### 3.1 Varianten

| Variante | Pro | Contra |
|---|---|---|
| Rediskretisierung (grobe k aus feinen k mitteln, harmonisch/arithmetisch) | klassisch, glatte Koeffizienten | braucht k je Zelle auf jeder Ebene; dünne Leiter/Isolatoren verschwinden auf groben Ebenen (Stocken, `numerik_und_solver.md` Z. 88); Ränder/feste Zellen je Ebene neu formulieren |
| Bilineare Prolongation + Galerkin `RAP` | genauer Transfer | grober Operator wird 9-Punkt; mehr Speicher und Dispatches, schwer mit Masken |
| **Aggregation 2×2, stückweise konstantes `P`, `R = Pᵀ`, Galerkin `PᵀAP`** (gewählt) | grober Operator bleibt **5-Punkt** in derselben Form wie Abschnitt 2 (gleicher Kernel auf allen Ebenen); exakt erhaltend (Summen); Sprünge, Ränder, feste Zellen und Δt automatisch richtig; generisch für Task_13 | stückweise konstantes `P` ist nur „Ordnung 0“ → V-Zyklus allein konvergiert mit wachsender Tiefe schlechter; behoben durch Überkorrektur (3.2) und CG |

### 3.2 Vergröberung (eigene Herleitung)

Aggregat `(I, J)` = feine Zellen `(2I…2I+1, 2J…2J+1)` (am Rand ungerader Größen auch 1 breit). `P` setzt den groben Wert in alle **aktiven** feinen Zellen des Aggregats. Für die Form aus Abschnitt 2 ergibt `PᵀAP` wieder diese Form mit

```
cap_c = Σ cap_p      s0_c = Σ s0_p      w_c(Fläche I|I+1) = Σ w_f über die 2 feinen Flächen dazwischen
aktiv_c = mindestens eine aktive feine Zelle
```

(Flächen innerhalb eines Aggregats heben sich in `PᵀAP` auf: Beitrag `w(x_p − x_q)` mit `x_p = x_q`.) Das ist eine reine Summation – Sprünge von 10⁴ sind unproblematisch, weil die feinen Leitwerte bereits die richtige Reihenschaltung (harmonisches Mittel bzw. Halbzellen-Laminat, Task_06) enthalten.

**Überkorrektur:** Für den homogenen Poisson-Operator ist `PᵀAP` auf der groben Ebene doppelt so steif wie die Rediskretisierung (2 feine Flächen gleicher Leitwerte statt einer mit `ℓ/Δ` unverändert). Die Grobkorrektur ist dann für glatte Fehler um den Faktor 2 zu klein. Abhilfe nach Braess (Überrelaxation der Grobkorrektur bei Aggregation, optimal ≈ 2 für Poisson; zitiert nach [arXiv:2403.02139](https://arxiv.org/pdf/2403.02139), Einleitung; Braess 1995 selbst nicht eingesehen): Die **Flächengewichte** jeder groben Ebene werden mit ½ multipliziert, `cap` und `s0` nicht. Für homogenes k ist das genau die Rediskretisierung; der Kapazitätsanteil bleibt exakt (er hat keine Gitterskalierung). Gemessen (f64, CG-Iterationen je Dekade des Residuums, Zufalls-rechte-Seite, Dirichlet/Robin-Ränder):

| Gitter | homogen, Galerkin | homogen, ½ | Kupfer/Luft 1,5·10⁴, Galerkin | Kupfer/Luft, ½ |
|---|---|---|---|---|
| 256² | 6,2 | 1,4 | 14,7 | 2,4 |
| 512² | 9,0 | 1,5 | 20,5 | 2,7 |
| 1024² | – | 1,7 | – | 3,2 (V(3,3): 2,3) |

Faktor 0,6/0,7 statt ½ war schlechter. Die schwache Zunahme mit der Tiefe bei hohem Kontrast ist die bekannte Grenze stückweise konstanter Aggregation; CG fängt sie ab. Physikalische rechte Seiten (Szenen) konvergieren schneller als Zufallsdaten (Abschnitt 8).

### 3.3 Glätter und Zyklus

- **Rot-Schwarz-Gauß-Seidel** in place (`x_p ← (b_p + Σ w x_N)/diag_p`, Farbe `(i + j) mod 2`): auf der GPU zwei Dispatches je Durchlauf, keine Ping-Pong-Puffer; stärker als gewichtetes Jacobi und parameterfrei.
- **V(3,3)**, Startwert 0 auf jeder Ebene, vorher rot→schwarz, nachher schwarz→rot. Damit ist der Vorkonditionierer `B` symmetrisch (adjungierte Glättung, `R = Pᵀ`) und positiv definit (Gauß-Seidel konvergiert für SPD) → zulässig für CG. V(2,2) verfehlte auf der GPU bei 1024² Kupfer/Luft knapp das Kriterium „1 Dekade je ≤ 3 Iterationen“ (3,6), V(3,3) erreicht 3,0 bei ≈ 20 % mehr Kosten je Iteration.
- Vergröbern bis **1 × 1**: die gröbste Ebene ist eine einzige Zelle, der Glätter löst sie exakt. Bei 1024² sind das 11 Ebenen; je V-Zyklus ≈ 11 · (12 Glättungs- + 1 Restriktions- + 1 Prolongations-Dispatch) ≈ 155 Dispatches (≈ 0,3 ms Grundkosten).
- Restriktion berechnet das Residuum der ≤ 4 feinen Zellen selbst (kein eigener Residuums-Durchlauf).

### 3.4 CG und Abbruch

Standard-PCG (Hestenes–Stiefel) mit dem V-Zyklus als `B`.

**Abbruchmaß (Entscheidung bei der Umsetzung, gemessen):** f64 (`src/sim/ref/`) behält den normweisen Rückwärtsfehler aus Task_04. Auf der GPU (f32) versagen beide naheliegenden Maße:

| Maß | Problem in f32 (gemessen) |
|---|---|
| `‖r‖/(‖b‖ + ‖diag⊙x‖)` (Task_04) | In Metallen ist `diag·x` riesig gegen `b` → das Maß wird nach wenigen Iterationen klein, obwohl das Feld noch falsch ist: ISO 10211 Fall 2 nach 3 Iterationen mit 0,17 K Fehler „konvergiert“, zwei Körper bei Δt = 1000 s 24 K daneben. |
| `‖r‖/‖b‖` | Untergrenze durch die f32-Darstellung von x selbst: Rundung `ε·|x|` je Zelle erzeugt in Kupfer/Aluminium Residuen `w·ε·|x|` (≈ ‖b‖ bei Kupfer/Luft mit Quelle) – nicht erreichbar. Außerdem zeigt ein kleines Residuum langsame Moden in Dämmstoffen nicht an: Beispielszene, `‖r‖/‖b‖ = 10⁻⁵` → Feldfehler noch 1,8 % der Spanne. |
| **`η_E = √(rᵀz / r₀ᵀz₀)`** (gewählt) | `z = B r ≈ A⁻¹r`, also `rᵀz ≈ ‖e‖²_A`: relativer Fehler in der Energienorm. Kostet nichts (rᵀz braucht CG ohnehin), gewichtet langsame Moden richtig. Beispielszene 256² gegen f64: η_E = 10⁻⁴ → 1,9 % der Spanne, 10⁻⁵ → 1,4·10⁻⁴, 10⁻⁶ → 1,5·10⁻⁵, 10⁻⁷ → 4,7·10⁻⁷. |

Ablauf: Abbruch, wenn das rekursive `η_E ≤ tol`. Dann wird das wahre Residuum `b − Ax` (Flussform, s. u.) und `z = B r` neu berechnet; konvergiert heißt `η_E,wahr ≤ max(10·tol, 4ε√(Σ diag_p x_p² / r₀ᵀz₀))` – der zweite Term ist die Energie der Rundung von x auf f32 (Schranke; gemessen ISO Fall 2: wahres η_E stagniert bei 1,2·10⁻⁵, rekursiv weiter fallend). Sonst Neustart mit dem wahren Residuum. Das wahre Residuum wird in **Flussform** `(σ cap + s0) x_p + Σ w (x_p − x_N)` gebildet (Task_04, Fallstrick 2: keine Auslöschung `diag·x − Σ w x_N`). Danach **Deflation** entlang `w = 1` auf aktiven Zellen: `x ← x + γ·1`, `γ = Σr / Σ(σ cap + s0)` (= `wᵀr / wᵀAw`, weil sich die Flächenanteile in `wᵀAw` aufheben) → `Σ r = 0` bis auf Rundung, die implizite Energiebilanz ist exakt (Task_04, Abschnitt 6). Höchstens `maxIterations` (Standard 200), sonst Fehler bzw. auf der GPU Status „nicht konvergiert“ (→ Ampel „unzuverlässig“, Abschnitt 7). Nie stille Rückgabe.

### 3.5 Singuläre Systeme

Stationär ohne jede Senke (adiabate Box ohne feste Zellen): `SingularProblemError` vor dem Lösen (Prüfung wie `isAnchored` in Task_04). Für Task_13 (Druck, reiner Neumann): eine Zusammenhangskomponente ohne Senke führt auf grobe Zeilen mit Diagonale 0; der Glätter setzt dort 0 (Pseudoinverse entlang der Konstanten), und die rechte Seite muss vorher auf `Σ b = 0` projiziert werden. Das ist vorbereitet (Diagonale 0 → 0), aber erst in Task_13 zu testen.

## 4. Implizite Zeitschritte und f32

### 4.1 Ablauf eines BE-Schritts auf der GPU

1. `b = R(θⁿ)` (Netto-Zufuhr wie im Stufenkernel, aus `hi`), feste Zellen 0.
2. MGPCG für `(Cap/Δt + L) δ = b` mit `δ⁰ = 0`; `σ = 1/Δt` als Uniform → die groben Ebenen hängen nicht von Δt ab (Neuaufbau nur bei Problemänderung).
3. Deflation (3.4).
4. `(hi, lo) ← TwoSum(hi, δ + lo)` (gleiches Muster wie Task_05, 3.1 Punkt 6, mit `one`-Uniform).
5. Bilanz: `Δt·Q_b(θⁿ⁺¹)` je Randfläche in `bnd.w`, `Δt·Σ G(θ_F − θ_N)` je fester Zelle in `m0` – genau `E(Tⁿ⁺¹) − E(Tⁿ) = Δt·P(Tⁿ⁺¹)` (Task_04, Abschnitt 6).

### 4.2 f32-Grenzen (gemessen, Abschnitt 8)

Alle Vektoren der Krylov-Iteration in f32, Skalarprodukte über eine paarweise Reduktion (Workgroup-Baum, dann eine Workgroup über die Teilsummen; Task_05, 3.3), die CG-Skalare (α, β, η_E) werden auf der GPU in einem 1-Thread-Kernel berechnet (kein Readback je Iteration); nach Konvergenz setzt derselbe Kernel α = 0, überzählige Iterationen eines Auftrags sind dann wirkungslos. Gelesen wird nur ein kleiner Statuspuffer je Auftrag. Das rekursive η_E fällt in f32 bis ≈ 10⁻⁸; das wahre stagniert an der Darstellungsgrenze (3.4). Die Modi verwenden `10⁻⁵` (Interaktiv) und `10⁻⁶` (Genau) – **Abweichung** vom Task-Plan (`10⁻⁴…10⁻⁵` relatives Residuum), weil das Maß ein anderes ist und erst `10⁻⁵` Feldfehler unter 10⁻³ der Spanne garantiert (Tabelle in 3.4).

### 4.3 BE vs. BDF2 (Entscheidung: nur BE)

| | Rückwärts-Euler | BDF2 |
|---|---|---|
| Stabilität | L-stabil, monoton (M-Matrix-Inverse ist nichtnegativ → diskretes Maximumprinzip, keine Überschwinger an Kupfer/Luft) | L-stabil, aber **nicht** positivitätserhaltend: Überschwinger bei Sprüngen möglich |
| Ordnung | 1 | 2 |
| Zustand | `Tⁿ` | `Tⁿ, Tⁿ⁻¹`, variable Schrittweiten-Formel, BE-Neustart nach jeder Szenenänderung (Bericht: „BDF2 needs variable-step formula + BE restart after edits“, `numerik_und_solver.md` Z. 79) |
| Bilanz | exakt, ein Term je Schritt | Gewichtete Mehrschritt-Bilanz |

BE reicht für den Zweck „große Schritte / Zeitraffer“: Endzustände sind exakt Δt-unabhängig (Test „zwei Körper“), Transienten mit Genauigkeitsanspruch rechnet RKL2 (Ordnung 2). BDF2 bleibt Option (Task_15, falls Zeitraffer-Transienten zu stark gedämpft wirken).

### 4.4 Wann implizit? (Zeitschrittwahl `planTimeStep`)

`TimeScheme` erhält `"implicit"`; `"auto"` bleibt explizit bis `Δt_pos`, RKL2 bis `IMPLICIT_FROM·Δt_pos`, darüber BE. `IMPLICIT_FROM` = 10⁵ aus der gemessenen Kostengleichheit (Abschnitt 8.4; die Schätzung „100–200·Δt_pos“ aus `numerik_und_solver.md` Z. 86 lag um drei Größenordnungen zu niedrig, weil sie Dispatch-Kosten und die CG-Hülle nicht enthielt). In der App bleibt der Teilschritt RKL2 (27 bzw. 4·Δt_pos); BE nutzen Zeitraffer (Task_15) und Tests.

Ein BE-Schritt in der Bildschleife kann nicht auf einen Readback warten: kodiert wird ein festes **Iterationsbudget** (`implicitIterations`, Standard 16), nach Konvergenz eingefroren. Reicht es nicht, steht das in der Löserstatistik (Status 2) und die Ampel zeigt „unzuverlässig“ – keine stille Rückgabe.

## 5. Stationär lösen (Entscheidung: MGPCG statt FMG)

`solveSteady`: `σ = 0`, `L δ = R(θ)` ab dem **aktuellen** Feld (Zuwachsform; Startwert des Lösers 0). FMG (Nested Iteration) wäre der kürzeste Weg auf Diskretisierungsgenauigkeit, braucht aber Rediskretisierung der rechten Seite und Interpolation höherer Ordnung auf jeder Ebene – mit den stückweise konstanten Aggregaten passt das nicht zusammen. Gemessen reicht MGPCG deutlich: Beispielszene 1024² in ≈ 0,04–0,1 s (Kriterium < 2 s), Abschnitt 8. Abweichung vom Task-Umfang, begründet durch die Messung.

Die App löst in Aufträgen zu je 4 Iterationen (zwischendurch Fortschritt = `log(η₀/η) / log(η₀/tol)`, Abbruch möglich); danach werden Zeit und Bilanz zurückgesetzt (der Sprung ins Gleichgewicht ist keine physikalische Zeitentwicklung), die Bilanzanzeige hält bis zur nächsten Diagnose den letzten Wert.

## 6. ISO 10211:2017 – Fälle 1 und 2 (geprüft)

Die Norm selbst ist kostenpflichtig und wurde nicht eingesehen. Geprüft an drei unabhängigen Sekundärquellen, die die Normfälle nachrechnen, und an eigener Nachrechnung:

- [QuickField, Test case A.1](https://quickfield.com/advanced/iso_10211_2007_case1.htm) und [A.2](https://quickfield.com/advanced/iso_10211_2007_case2.htm) (Ausgabe 2007, dort „A.1/A.2“ = 2017 „Case 1/2“, `physik_stand_der_technik.md` Z. 24) samt [Simulationsbericht A.2 (PDF)](https://quickfield.com/examples/iso_10211_2007_case2.pdf): Maße Fall 1, Materialwerte, Randbedingungen, Punktkoordinaten A–I, Ergebnisse.
- [WUFI: Two-dimensional test cases of ISO 10211](https://wufi.de/en/two-dimensional-test-cases-of-iso-10211/): Randbedingungen je Kante (Fall 1: oben 20 °C, links und unten 0 °C, rechts Symmetrie adiabat; Fall 2: AB 0 °C mit R_se 0,06, HI 20 °C mit R_si 0,11, links/rechts adiabat), Maßkette Fall 2 (AB = 500, CD = 15, EM = 40, IM = 1,5, AC = 6, CF = 5 mm …), Lage der Punkte (Ecken, Materialgrenzen, Dreistoffpunkte D und G).
- [SimScale: Thermal Bridge Case 2](https://www.simscale.com/docs/validation-cases/thermal-bridge-case-2/): Koordinaten aller Eckpunkte A–M in mm, Materialien mit k (und ρ, c_p), Ränder, Ergebnisse.
- Sollwerte: [Mecway-Verifikation gegen ISO 10211:2017](https://mecway.com/forum/uploads/FileUpload/89/46f1f1f17139f19500f69de853c29c.pdf) (Tabelle, im Bericht schon zitiert; hier erneut ausgelesen).

### 6.1 Fall 1 – halbe quadratische Stütze

- Gebiet 4 m × 8 m (QuickField: „Width w = 4 m, height h = 8 m“), eine Leitfähigkeit (λ = 1 W/(m·K), stationär ohne Einfluss).
- Ränder: oben (y = 8 m) 20 °C, links (x = 0) und unten (y = 0) 0 °C, rechts (x = 4 m) Symmetrieebene adiabat. Dirichlet ohne Übergangswiderstand („very large heat transfer coefficient“, WUFI).
- 28 Referenzpunkte auf dem 1-m-Raster `x = 1…4 m`, `y = 1…7 m`; die Spalte x = 4 m liegt auf der Symmetrieebene. Sollwerte (°C, Zeilen y = 7 … 1, Spalten x = 1 … 4), Toleranz ±0,1 K:

| y \ x | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| 7 | 9,7 | 13,4 | 14,7 | 15,1 |
| 6 | 5,3 | 8,6 | 10,3 | 10,8 |
| 5 | 3,2 | 5,6 | 7,0 | 7,5 |
| 4 | 2,0 | 3,6 | 4,7 | 5,0 |
| 3 | 1,3 | 2,3 | 3,0 | 3,2 |
| 2 | 0,7 | 1,4 | 1,8 | 1,9 |
| 1 | 0,3 | 0,6 | 0,8 | 0,9 |

- **Eigenes analytisches Orakel** (Separation, volle Stütze 8 m × 8 m mit oben 20 °C, sonst 0 °C; die Symmetrieebene x = 4 m ist dann automatisch adiabat):
  `T(x, y) = (4·20/π) Σ_{n ungerade} sin(nπx/8)·sinh(nπy/8) / (n·sinh(nπ))`.
  Probe: Mittelpunkt (4, 4) = 5,000 °C (Superposition: vier Seiten auf 20 °C ergeben 20 °C, je Seite ¼). Die Normwerte sind diese Lösung auf 0,1 K gerundet (QuickField erhält z. B. 9,65 / 13,37 / 14,73 / 15,09 in der obersten Zeile).

### 6.2 Fall 2 – Wärmebrücke mit vier Materialien

Halbes Modell (Symmetrie bei x = 0), Koordinaten in mm (SimScale, Tabelle 1; Maßkette und Materialreihenfolge stimmen mit WUFI und QuickField überein):

| Punkt | A | B | C | D | E | F | G | H | I | J | K | L | M |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| x | 0 | 500 | 0 | 15 | 500 | 0 | 15 | 0 | 500 | 1,5 | 15 | 1,5 | 500 |
| y | 47,5 | 47,5 | 41,5 | 41,5 | 41,5 | 36,5 | 36,5 | 0 | 0 | 35 | 35 | 1,5 | 1,5 |

| Material | λ W/(m·K) | Bereich |
|---|---|---|
| 1 Beton | 1,15 | Rechteck C–E–B–A (y 41,5…47,5, ganze Breite) |
| 2 Holz | 0,12 | Rechteck F–G–D–C (x 0…15, y 36,5…41,5) |
| 3 Dämmung | 0,029 | Rest: L–M–E–D–G–K–J (x 1,5…500 bzw. 15…500, y 1,5…41,5) |
| 4 Aluminium | 230 | Profil H–I–M–L–J–K–G–F: Bodenblech y 0…1,5 über die ganze Breite, Steg x 0…1,5 bis y 36,5, Flansch x 0…15, y 35…36,5 |

- Ränder: oben A–B Übergang an 0 °C mit `R_se = 0,06 m²K/W` (h = 16,667 W/(m²K)), unten H–I Übergang an 20 °C mit `R_si = 0,11 m²K/W` (h = 9,0909 W/(m²K)), links und rechts adiabat.
- Sollwerte (°C, ±0,1 K): A 7,1 · B 0,8 · C 7,9 · D 6,3 · E 0,8 · F 16,4 · G 16,3 · H 16,8 · I 18,3; Wärmestrom 9,5 W/m (±0,1 W/m) durch das halbe Modell.
- **Zuordnung der Bereiche:** Die Quellen geben die Materialien je Bereich nur in Abbildungen an; die Tabelle oben ist aus Maßkette, Punktkoordinaten und Materialliste rekonstruiert. Sie ist **eindeutig bestätigt** durch Nachrechnen: Der f64-Löser trifft mit dieser Belegung alle neun Temperaturen und den Wärmestrom innerhalb der Toleranz und stimmt mit den QuickField-/SimScale-Ergebnissen auf ≤ 0,01 K überein (Abschnitt 8.5). Gegenprobe: Holz und Dämmung vertauscht ergibt A = 3,9 °C (statt 7,1), C = 4,3 °C (statt 7,9) und 20,7 W/m (statt 9,5) – nachgerechnet, die Belegung ist also nicht beliebig. Die QuickField-Datei benennt die Blöcke abweichend („insulation“ 0,12, „air“ 0,029), die Werte sind dieselben.

### 6.3 Auswertung (Festlegung)

Alle Punkte liegen auf Zellflächen bzw. -ecken, wenn das Gitter die Maße auflöst (Fall 1: Δ = 1/m m; Fall 2: Δ = 0,5/m mm). Punktwerte aus Zellwerten:

- Punkt im Inneren auf einer Ecke: k-gewichtetes Mittel der (bis zu) vier anliegenden Zellen `Σ k_i T_i / Σ k_i` (exakt für die 1D-Schichtgrenze, Flussstetigkeit); am adiabaten Rand werden die Zellen gespiegelt.
- Punkt auf einer Robin-Oberfläche (A, B, H, I): Oberflächentemperatur der Randzelle aus dem Randtripel, `T_s = T_∞ + (T_P − T_∞)·(1/h)/(Δ/(2k_P) + 1/h)` (Task_04, 2.3).
- Wärmestrom: `Σ_Unterseite A_b (T_∞ − T_P)` (= Bilanz der Randfläche, W/m).

Diese Auswertung ist Teil der Testdefinition (`tests/…/iso10211`), nicht der App.

## 7. Modi und Ampel

| | Interaktiv | Genau |
|---|---|---|
| Ziel (Bericht) | ≈ 5 % bei Benchmarks, flüssig | ≈ 1 % bei Benchmarks |
| Zeitschritt je Teilschritt | τ = 27·Δt_pos (RKL2 s = 10, wie bisher) | τ = 4·Δt_pos (RKL2 s = 3–4, Zeitfehler ∝ τ² ≈ 45× kleiner) |
| Toleranz implizit/stationär (η_E, Energienorm) | 1·10⁻⁵ | 1·10⁻⁶ |
| Ampel „gut“ Bilanzfehler / τ/Δt_pos / kleinster Körper / Änderung je impliziertem Schritt | < 10⁻⁴ / ≤ 100 / ≥ 10 Zellen / ≤ 2 % (Task_09 + neu) | < 10⁻⁵ / ≤ 10 / ≥ 20 Zellen / ≤ 0,5 % |
| Ampel „prüfen“ bis | 10⁻² / 2500 / 2 Zellen / 20 % | 10⁻³ / 100 / 5 Zellen / 5 % |
| Auflösung | unverändert (Nutzerwahl) | unverändert; Ampel verlangt mehr Zellen je Körper |

Neue Ampelkriterien:

- **Löser:** ein impliziter Lösevorgang seit der letzten Problemänderung hat die Toleranz verfehlt (Status 2 nach dem festen Iterationsbudget je Schritt) → „unzuverlässig“. „Stationär lösen“ meldet Nicht-Konvergenz direkt (Fehler-Toast, Feld bleibt unverändert).
- **Zeitschritt implizit:** Für BE sagt τ/Δt_pos nichts über Stabilität. Bewertet wird stattdessen die relative Änderung je Schritt `max_p |δ_p| / ΔT_Feld` (ΔT_Feld = Spanne des Temperaturfeldes): gut ≤ 2 %, prüfen ≤ 20 %, sonst unzuverlässig (BE-Zeitfehler ∝ Änderung je Schritt). Gemessen wird `‖δ‖_∞` auf der GPU in derselben Diagnose.

## 8. Erreichte Werte

Stand 2026-12-02, RTX 4080 Laptop GPU (Dawn/D3D12, Headless-Shell), f64 in Node. Alle Kriterien in den Tests unter `tests/`.

### 8.1 ISO 10211 (Kriterium ±0,1 K, ±0,1 W/m)

| Fall | Pfad | Ergebnis |
|---|---|---|
| 1 (128 × 256) | f64-MGPCG, Szene → CPU-Rasterung | max. 0,048 K gegen die Norm (= Rundung der Normwerte), < 0,02 K gegen die analytische Reihe |
| 1 (128 × 256) | GPU, Szene → GPU-Rasterung, η_E ≤ 10⁻⁶ | max. 0,048 K gegen die Norm, 0,0002–0,0003 K gegen die analytische Reihe, 7–8 Iterationen |
| 2 (1000 × 95) | f64 und GPU (identisch auf 10⁻³ K) | A 7,062 · B 0,761 · C 7,895 · D 6,269 · E 0,828 · F 16,407 · G 16,333 · H 16,768 · I 18,334 °C; max. 0,039 K (A, B); Wärmestrom 9,4893 W/m (Q unten = Q oben); GPU 7–9 Iterationen. Vergleich: QuickField 7,06/0,76/7,90/6,27/0,83/16,41/16,33/16,77/18,33 °C und 9,4968 W/m, SimScale 9,4882 W/m |
| 2, doppelt fein (2000 × 190) | f64 | dieselben Werte auf ≤ 0,002 K, 9,4907 W/m (gitterkonvergiert) |

### 8.2 Konvergenz

| Prüfung | Kriterium | erreicht |
|---|---|---|
| f64 MGPCG, Rückwärtsfehler 10⁻⁸ ab 1 (8 Dekaden), 128²/256²/512², homogen und Kupfer/Luft 1,5·10⁴ | ≤ 3 Iterationen je Dekade | bestanden (`tests/unit/sim/ref/multigrid.test.ts`) |
| GPU MGPCG, η_E 10⁻⁵ ab 1, Kupfer/Luft + Quelle, Dirichlet/Robin | ≤ 3 Iterationen je Dekade bei 256²/512²/1024² | 14 / 14 / 15 Iterationen (2,8 / 2,8 / 3,0 je Dekade) |
| GPU Kupfer/Luft-Streifen, Dirichlet-Rand | ≤ 30 Iterationen | bestanden |
| V-Zyklus GPU ↔ f64 | < 10⁻⁴ relativ | 1,3·10⁻⁷ (σ = 0), 4,9·10⁻⁸ (σ = 3) |
| Vergröberung GPU ↔ f64, alle Ebenen | < 10⁻⁵ relativ | bestanden |

### 8.3 Implizit und stationär gegen f64

| Prüfung | Kriterium | erreicht |
|---|---|---|
| BE GPU (η_E ≤ 10⁻⁶) ↔ f64 (10⁻¹²), Δt = 5000·Δt_pos, 6 Schritte, alle Task_04-Szenarien | < 10⁻⁴·ΔT_max | ≤ 1,8·10⁻⁷·ΔT_max, 4–7 Iterationen je Schritt |
| BE-Energiebilanz (alle Randarten, feste Zellen, Quellen) | Rest < 10⁻⁵·Σ\|Terme\| | 1,2·10⁻⁷ |
| Zwei Körper, BE GPU, Δt = 1 / 10 / 100 / 1000 s | ±0,01 K um T_eq | 5,6·10⁻⁶ / 3,6·10⁻⁵ / 5,5·10⁻⁴ / 5,9·10⁻³ K |
| stationär GPU ↔ f64 (Bilanzszenario) | < 10⁻⁴·ΔT_max | 6,7·10⁻⁷·ΔT_max, 7 Iterationen; Σ Leistungen des Felds < 10⁻⁴·Σ\|Terme\| |
| Beispielszene 256², GPU-Feldfehler gegen f64 (max-Norm / Spanne) je η_E | – | 10⁻³: 9·10⁻², 10⁻⁴: 1,9·10⁻², 10⁻⁵: 1,4·10⁻⁴, 10⁻⁶: 1,5·10⁻⁵, 10⁻⁷: 4,7·10⁻⁷ |
| App: nach „stationär lösen“ (Interaktiv) ein BE-Schritt mit 10⁷·Δt_pos | Änderung < 10⁻³ der Spanne | 1,2·10⁻⁴ |

### 8.4 Zeiten

Stationär lösen, Beispielszene (Kupferstab in PVC, Heizkörper 70 °C, Robin ringsum), ab dem Anfangsfeld, inklusive Statusabfragen je 4 Iterationen (`tests/browser/sim/gpu/steady.bench.test.ts`):

| Gitter | η_E ≤ 10⁻⁵ (Interaktiv) | η_E ≤ 10⁻⁶ (Genau) |
|---|---|---|
| 512² | 12 Iterationen, 26 ms (erster Lauf mit Pipeline-Aufbau 260 ms) | 13 Iterationen, 26 ms |
| 1024² | 15 Iterationen, 49 ms | 24 Iterationen, 43 ms |
| 2048² | 12 Iterationen, 136 ms | 20 Iterationen, 183 ms |

**Akzeptanzkriterium 1024² < 2 s: erfüllt (≈ 0,05 s)**. In der App (E2E `tests/e2e/steady.spec.ts`, laufende Simulation, Feld nach ≈ 2 s Aufheizen, Modus Interaktiv): Knopf → Toast 374 ms, davon Lösen 289–329 ms (26 Iterationen einschließlich eines Neustarts nach der Prüfung des wahren Residuums; angezeigt wird das wahre η_E ≈ 5·10⁻⁵, das hier an der f32-Darstellungsgrenze liegt).

Rückwärts-Euler-Schritt (Budget 16 Iterationen, η_E ≤ 10⁻⁵) gegen eine RKL2-Stufe: 512² 12–14 ms je Schritt (6–7 Iterationen) gegen 9,5 µs je Stufe; 1024² 18,5–19,3 ms (9–13 Iterationen) gegen 26,6 µs. Gleich teuer wäre RKL2 mit s ≈ 700 (1024²) bzw. ≈ 1300 (512²) Stufen, also τ ≈ 1,2·10⁵ bzw. 4·10⁵·Δt_pos. Die Kosten des BE-Schritts sind von den Dispatches dominiert (≈ 180 je Iteration, 16 Iterationen Budget auch nach Konvergenz kodiert). Daher `IMPLICIT_FROM` = 10⁵ (RKL2 bis dahin billiger und genauer, Ordnung 2). Ein adaptives Budget würde BE etwa halbieren (offener Punkt für Task_15).

## 9. Gültigkeitsgrenzen, Annahmen, Fallstricke

- Lineare Probleme (konstante Stoffwerte, lineare Ränder). Strahlung (Task_16) braucht Picard/Newton außen herum.
- Aggregation 2×2 setzt gleichmäßige Gitter voraus; `dx ≠ dy` ist erlaubt (Gewichte enthalten das Verhältnis), starke Anisotropie (dx/dy ≫ 1) verschlechtert RB-GS (dann Linienglätter nötig – nicht umgesetzt).
- Überkorrektur ½ ist für homogene Bereiche hergeleitet, bei Sprüngen nur gemessen (Abschnitt 3.2/8).
- f32: η unter ≈ 10⁻⁶ nicht verlässlich erreichbar; Toleranzen darunter führen zu „nicht konvergiert“.
- Die ISO-Bereichsbelegung Fall 2 ist rekonstruiert und durch Nachrechnen bestätigt, nicht an der Normabbildung abgelesen.

## Quellen

- A. McAdams, E. Sifakis, J. Teran: A parallel multigrid Poisson solver for fluids simulation on large grids, SCA 2010, [Projektseite](https://pages.cs.wisc.edu/~sifakis/project_pages/mgpcg.html) (abgerufen 2026-12-02).
- W. L. Briggs, V. E. Henson, S. F. McCormick: *A Multigrid Tutorial*, 2. Aufl., SIAM 2000 (Glätter, V-Zyklus, Galerkin-Bedingung `A_c = RAP`, `R ∝ Pᵀ`) – Lehrbuch, Inhalt hier nur in der allgemeinen Form genutzt.
- Überkorrektur bei Aggregation (Braess 1995): zitiert nach [arXiv:2403.02139](https://arxiv.org/pdf/2403.02139) („α ≈ 2 … optimal for the Poisson equation“); Analyse stückweise konstanter Prolongation: [LBNL NLAA 2010](https://crd.lbl.gov/assets/pubs_presos/CDS/FTG/Papers/2010/NLAA10-analysis-of-aggregation-mg.pdf).
- ISO 10211:2017, Anhang C (nicht eingesehen) – über: [QuickField A.1](https://quickfield.com/advanced/iso_10211_2007_case1.htm), [QuickField A.2](https://quickfield.com/advanced/iso_10211_2007_case2.htm), [QuickField-Bericht A.2](https://quickfield.com/examples/iso_10211_2007_case2.pdf), [WUFI](https://wufi.de/en/two-dimensional-test-cases-of-iso-10211/), [SimScale](https://www.simscale.com/docs/validation-cases/thermal-bridge-case-2/), [Mecway](https://mecway.com/forum/uploads/FileUpload/89/46f1f1f17139f19500f69de853c29c.pdf) (alle abgerufen 2026-12-02).
- Recherchebericht und `research_notes/` (Stellen in Abschnitt 1); Aufarbeitungen Task_04 und Task_05.
- Eigene Herleitungen/Messungen: Operatorform (2), Galerkin-Vergröberung (3.2), Symmetrie des V-Zyklus (3.3), Deflation (3.4), analytische Lösung Fall 1 (6.1), Bereichsbelegung Fall 2 (6.2), Punktauswertung (6.3), Raten (8).
