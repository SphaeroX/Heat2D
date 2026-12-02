# Task_04 – f64-Referenzlöser Wärmeleitung: Schema, Löser, Testorakel

> Wann lesen: bevor du Wärmeleitung auf CPU oder GPU implementierst oder änderst (Task_05, Task_06, Task_11, Task_12). Dieses Dokument ist die **verbindliche Spezifikation des diskreten Schemas**. Eine zweite Implementierung, die sich an Abschnitt 3 hält, stellt dasselbe Gleichungssystem auf. Umsetzung: `src/sim/ref/` (Abschnitt 8).

Stand: 2026-12-02. Alle Größen in SI. „2D“ heißt: unendlich lang extrudiert, alle integralen Größen **pro Meter Tiefe** (Leistung in W/m, Energie in J/m, Leitwert in W/(m·K)) – siehe Bericht, Abschnitt „Leitung ist normiert prüfbar, und "2D" heißt "pro Meter Tiefe"“.

## 1. Ausgangslage aus der vorhandenen Recherche

Übernommen (nur zitiert, nicht neu recherchiert):

- Grundgleichung in Erhaltungsform, harmonisches Mittel / Reihenschaltung der Halbzellwiderstände an Flächen, Dirichlet/Neumann/Robin als Randbedingungen: `research_notes/…/physik_stand_der_technik.md`, Abschnitte 1 und 6 (dort als „Lehrbuch, ungeprüft“ markiert → hier geprüft bzw. selbst hergeleitet, Abschnitt 2).
- Zellzentrierte FV auf gleichmäßigem Gitter, Flussform garantiert diskrete Erhaltung; Rückwärts-Euler braucht einen auskonvergierten Gleichungslöser; Energy2Ds Fehlerbilder (Endtemperatur hängt von Δt ab) sind Signaturen eines nicht gelösten Systems: `numerik_und_solver.md`, Abschnitte 0, 1, 2; Bericht, Abschnitt „Fünf Relaxationsschritte …“.
- Verifikationsleiter (MMS, analytische Leitungsfälle, Erhaltung, GPU-gegen-Referenz): `numerik_und_solver.md`, Abschnitt 10; `physik_stand_der_technik.md`, Abschnitt 8 („Empfohlene Testmatrix“).
- Energy2D-Negativbeispiel zwei sich berührender Körper: Bericht, Benchmark-Tabelle, Zeile „Regression gegen Energy2D“.

Was dort fehlte, ungeprüft oder widersprüchlich war und hier geklärt wird:

| Punkt | Status vorher | Ergebnis hier |
|---|---|---|
| Harmonisches Mittel `k_f = 2 k_P k_E/(k_P + k_E)` | Lehrbuch, ungeprüft | Belegt (Abschnitt 2.2) und selbst hergeleitet; Test „Zweischichtwand“ prüft es exakt. |
| Randflüsse, Robin-Rand im zellzentrierten Schema | nicht ausformuliert | Eigene Herleitung über Reihenschaltung Halbzelle + Film (2.3); einheitliche Form für alle Randarten. |
| Explizite Stabilitätsgrenze `Δt ≤ ρc_p Δx²/(4k)` | im Task als Formel vorgegeben | **Unvollständig:** an Dirichlet-Rändern ist die Grenze strenger (bis `ρc_p Δx²/(6k)` in Ecken) und an Materialgrenzen anders. Ersetzt durch die zellweise Positivitätsbedingung (4.1). |
| Wahl des Gleichungslösers | „z. B. CG mit Jacobi“ | Jacobi-vorkonditioniertes CG, Abbruch nur über Residuum, sonst Fehler (5). |
| Körper fester Temperatur | offen (Dirichlet-Zellen vs. große Quelle) | Dirichlet-Zellen, Temperatur im Zellmittelpunkt (2.5). |
| Energiebilanz-Definition | nicht festgelegt | Abschnitt 6, exakt für beide Zeitverfahren. |
| Fourier-Mode, erfc, MMS als Orakel | Lehrbuch, ungeprüft | Herleitung inkl. exakter **diskreter** Eigenwerte (7.3). |
| Szenario „zwei Körper“ von Energy2D | nur Ergebnis bekannt | Der IFI-Artikel nennt weder Materialien noch Maße (nur „different heat capacities“, Endwert ~24 statt ~20 °C) → eigenes Szenario mit analytischem Gleichgewicht (7.5). |

## 2. Modell und Herleitung

### 2.1 Kontinuierliches Modell

```
ρc_p(x) ∂T/∂t = ∇·( k(x) ∇T ) + q(x)        in Ω = [0, L_x] × [0, L_y]
```

- `T` Temperatur in K (beliebiger Nullpunkt; das Schema ist linear, Differenzform T − T_ref ändert nichts außer den Randwerten T_b und T_fix).
- `k` Wärmeleitfähigkeit W/(m·K), `ρc_p` volumetrische Wärmekapazität J/(m³·K), `q` volumetrische Quelle W/m³.
- Randarten am Gebietsrand (Normale `n` nach außen):
  - Dirichlet: `T = T_w`
  - Neumann: `−k ∂T/∂n = −q''_in`, d. h. **`q''_in` (W/m²) ist der in das Gebiet eintretende Wärmestrom** (positiv = Heizen)
  - adiabat: Neumann mit `q''_in = 0`
  - Robin (Übergang): `−k ∂T/∂n = h (T − T_∞)`, `h` in W/(m²·K)
- Körper fester Temperatur: Teilgebiet, in dem `T = T_fix` gehalten wird (Thermostat-Körper, `physik_stand_der_technik.md`, Abschnitt 6, „Dirichlet … auch als Körper mit fester Temperatur im Inneren“).

### 2.2 Flächenleitwert zwischen zwei Zellen (harmonisches Mittel)

Stationärer 1D-Fluss durch die Halbzelle von P (Breite Δ/2, Leitfähigkeit k_P) und die Halbzelle von E (Δ/2, k_E) in Reihe, Temperatur an der Fläche T_f eliminiert:

```
q'' = k_P (T_P − T_f)/(Δ/2) = k_E (T_f − T_E)/(Δ/2)
⇒ q'' = (T_P − T_E) / ( Δ/(2k_P) + Δ/(2k_E) ) = (2 k_P k_E / (k_P + k_E)) · (T_P − T_E)/Δ
```

Das ist Patankars Reihenschaltung (S. V. Patankar, *Numerical Heat Transfer and Fluid Flow*, 1980, Abschn. 4.2-3); dieselbe Herleitung mit Formel `k_e = k_E k_P δ_e /(k_P δ_e+ + k_E δ_e−)` und dem Hinweis, dass lineare Interpolation von k einen Fluss in eine isolierende Zelle zulässt, steht in der Vorlesung [BYU CBE 541, Finite volume methods-2](https://ignite.byu.edu/cbe541/lectures/fv2); zur Herkunft bei Patankar auch [arXiv:2004.14235](https://arxiv.org/pdf/2004.14235). Die Formel ist für eine Materialgrenze genau auf der Zellfläche **exakt** (stationär, 1D) – daraus folgt der Test „Zweischichtwand“ mit Fehler auf Rundungsniveau.

### 2.3 Randflächen: eine einheitliche Form für alle Randarten

Am Rand liegt zwischen Zellmittelpunkt und Randfläche nur eine Halbzelle (Widerstand `Δ/(2k_P)` je m² Fläche). Mit der Flächenlänge `ℓ` (Δy für West/Ost, Δx für Süd/Nord) und der Zellweite normal zum Rand `Δ` (Δx bzw. Δy) lässt sich **jede** Randart als in die Zelle eintretende Leistung schreiben:

```
Q_b = A_b · (T_b − T_P) + B_b          [W/m]
```

| Randart | A_b [W/(m·K)] | T_b [K] | B_b [W/m] | Herleitung |
|---|---|---|---|---|
| Dirichlet `T_w` | `2 k_P ℓ / Δ` | `T_w` | 0 | Halbzelle allein (Wandtemperatur an der Fläche) |
| Robin `h, T_∞` | `ℓ / (Δ/(2k_P) + 1/h)` | `T_∞` | 0 | Reihenschaltung Halbzelle + Filmwiderstand `1/h` |
| Neumann `q''_in` | 0 | 0 | `q''_in · ℓ` | vorgegebener Fluss |
| adiabat | 0 | 0 | 0 | – |

Eigenschaften: Robin geht für `h → ∞` stetig in Dirichlet über, für `h → 0` in adiabat. Die Dirichlet-Form ist gleichwertig mit einer Geisterzelle `T_g = 2T_w − T_P` und Leitwert `k_P ℓ/Δ`; daraus folgt, dass eine Sinus-Mode exakt diskrete Eigenfunktion ist (7.3). Die Robin-Form ist die Bauphysik-Form `R_s = 1/h` in Reihe (ISO 10211 Fall 2 rechnet so, `physik_stand_der_technik.md`, Abschnitt 6).

### 2.4 Volumetrische Quelle

`q_P` wird als Zellwert (Punktwert am Zellmittelpunkt oder Zellmittel) mit dem Zellvolumen `V = Δx·Δy` [m², pro m Tiefe] multipliziert: Leistung `q_P V` [W/m]. Für MMS genügt der Punktwert (Fehler O(h²), Abschnitt 7.6).

### 2.5 Körper fester Temperatur → Dirichlet-Zellen (Entscheidung)

Varianten:

1. **Dirichlet-Zellen** (gewählt): Zelle P mit Maske `fixed_P = 1` hat `T_P = T_fix,P`; ihre Gleichung entfällt. Die Nachbarn koppeln über den normalen harmonischen Flächenleitwert mit dem `k` der festen Zelle, d. h. der Temperaturwert gilt **im Zellmittelpunkt** und die Halbzelle des Körpers wirkt als Widerstand `Δ/(2k_fix)` (bei Metallkörpern vernachlässigbar, physikalisch konsistent).
2. Große Quelle mit Relaxation `q = β (T_fix − T)`: macht das System steif (β → ∞), Genauigkeit hängt von β ab, Energiebilanz enthält einen künstlichen Term. Verworfen.

Konsequenzen: feste Zellen tragen nicht zur gespeicherten Energie bei; der Wärmestrom aus festen Zellen in freie Zellen ist ein eigener Bilanzterm („Thermostatleistung“, Abschnitt 6). Randflächen fester Zellen sind wirkungslos (die Zelle wird gehalten). Im impliziten/stationären System wandert die Kopplung `G·T_fix` auf die rechte Seite; das System bleibt symmetrisch positiv definit.

## 3. Verbindliches diskretes Schema

### 3.1 Gitter und Indizes

- `nx × ny` Zellen, Zellweiten `dx`, `dy` (gleichmäßig; `dx ≠ dy` erlaubt). Gebiet `[0, nx·dx] × [0, ny·dy]`.
- Zelle `(i, j)`, `0 ≤ i < nx`, `0 ≤ j < ny`, **Index `p = j·nx + i`**, `j = 0` ist die **untere** Zeile (y nach oben) – identisch zum GPU-Layout aus Task_03 (`docs/architecture.md`, „GPU-Datenlayout“). Zellmittelpunkt `x_i = (i + ½)·dx`, `y_j = (j + ½)·dy`.
- Zellvolumen `V = dx·dy` (gleich für alle Zellen), Wärmekapazität der Zelle `Cap_p = ρc_p[p]·V` [J/(m·K)].

### 3.2 Zellfelder (Eingabe)

| Feld | Typ | Einheit | Bedingung |
|---|---|---|---|
| `k[p]` | Float64Array(nx·ny) | W/(m·K) | endlich, > 0 |
| `rhoCp[p]` | Float64Array(nx·ny) | J/(m³·K) | endlich, > 0 |
| `q[p]` | Float64Array(nx·ny) | W/m³ | endlich |
| `fixed[p]` | Uint8Array(nx·ny) | – | 0 = frei, 1 = feste Temperatur |
| `fixedT[p]` | Float64Array(nx·ny) | K | nur gelesen, wo `fixed[p] = 1` |

### 3.3 Flächenleitwerte (abgeleitet)

Innere x-Flächen (zwischen `(i,j)` und `(i+1,j)`), Array `gx` der Länge `(nx−1)·ny`, **Index `j·(nx−1) + i`**:

```
gx[j·(nx−1)+i] = (2·kP·kE / (kP + kE)) · (dy / dx)        kP = k[j·nx+i], kE = k[j·nx+i+1]
```

Innere y-Flächen (zwischen `(i,j)` und `(i,j+1)`), Array `gy` der Länge `nx·(ny−1)`, **Index `j·nx + i`**:

```
gy[j·nx+i] = (2·kS·kN / (kS + kN)) · (dx / dy)        kS = k[j·nx+i], kN = k[(j+1)·nx+i]
```

**Erweiterung Task_06 (Halbzellen):** Trägt das Problem `kHalf` (effektive Leitfähigkeit je Halbzelle und Richtung aus der Teilzellen-Mischung), stehen in diesen Formeln statt `kP`/`kE` die einander zugewandten Halbzellen `kHalf.east[P]`, `kHalf.west[E]` (x) bzw. `kHalf.north[S]`, `kHalf.south[N]` (y); Randtripel (3.4) nutzen `kHalf[Seite]` der Randzelle. Ohne `kHalf` gilt das Schema unverändert. Herleitung und Orakel: `docs/research/Task_06-szenenmodell-rasterung.md`, Abschnitt 3.

Auswertungsreihenfolge in f64 (für bitgleiche CPU-Implementierungen): erst `2·kP·kE` als `(2*kP)*kE`, dann Division durch `(kP+kE)`, dann Multiplikation mit dem Quotienten `dy/dx` (einmal vorab berechnet).

### 3.4 Randkoeffizienten (abgeleitet)

Vier Seiten, je ein Array-Tripel `A`, `Tb`, `B`:

| Seite | Lage | Länge | Index entlang der Seite | Zelle | `ℓ` | `Δ` |
|---|---|---|---|---|---|---|
| west | x = 0 | ny | j | `j·nx` | dy | dx |
| east | x = nx·dx | ny | j | `j·nx + nx−1` | dy | dx |
| south | y = 0 | nx | i | `i` | dx | dy |
| north | y = ny·dy | nx | i | `(ny−1)·nx + i` | dx | dy |

Werte nach Tabelle 2.3 mit `k_P = k[Zelle]`; Auswertung `A = (2*kP)*ℓ/Δ` (Dirichlet) bzw. `A = ℓ/(Δ/(2*kP) + 1/h)` (Robin). Randparameter (`T_w`, `h`, `T_∞`, `q''_in`) sind je Seite eine Zahl oder ein Array der Seitenlänge (flächenweise, z. B. für abschnittsweise Ränder oder MMS).

### 3.5 Netto-Wärmezufuhr einer Zelle

Für jede Zelle `p` (frei oder fest):

```
R_p(T) = q[p]·V
       + Σ über die vier Seiten in der Reihenfolge W, E, S, N:
           innere Fläche:  G_f · (T_Nachbar − T_p)
           Randfläche:     A_b · (T_b − T_p) + B_b
```

`R_p` in W/m. Der Fluss einer inneren Fläche geht mit gleichem Betrag und umgekehrtem Vorzeichen in beide Zellen ein → diskrete Erhaltung.

### 3.6 Zeitverfahren

Freie Zellen (`fixed = 0`); feste Zellen behalten immer `T = fixedT`:

- **Explizit (Euler vorwärts):** `T_p^{n+1} = T_p^n + (Δt / Cap_p) · R_p(T^n)`.
- **Implizit (Rückwärts-Euler):** `Cap_p (T_p^{n+1} − T_p^n)/Δt = R_p(T^{n+1})`.
- **Stationär:** `0 = R_p(T)`.

Lineares System für die freien Zellen (implizit mit `c_p = Cap_p/Δt`, stationär mit `c_p = 0`):

```
(c_p + D_p) T_p − Σ_{freie Nachbarn N} G_pN T_N  =  c_p T_p^n + q[p]·V + Σ_{Randflächen} (A_b T_b + B_b) + Σ_{feste Nachbarn F} G_pF T_fix,F
D_p = Σ_{alle inneren Flächen von p} G + Σ_{Randflächen von p} A_b
```

Die Matrix ist symmetrisch, diagonaldominant und für `c_p > 0` positiv definit. Stationär ist sie genau dann regulär, wenn jede Zusammenhangskomponente freier Zellen mindestens eine „Verankerung“ hat (`A_b > 0` oder ein fester Nachbar); sonst ist die Lösung nur bis auf eine Konstante bestimmt (reine Neumann-Box) → Fehler `SingularProblemError` statt stiller Rückgabe.

## 4. Zeitschrittgrenzen

### 4.1 Explizit: zellweise Positivitätsbedingung (Abweichung vom Task-Text)

`T_p^{n+1} = (1 − Δt·D_p/Cap_p)·T_p^n + Δt/Cap_p·(Σ G T_N + Σ A_b T_b + …)`. Alle Gewichte sind nicht negativ (diskretes Maximumprinzip, keine Überschwinger, Stabilität in der Maximumnorm), genau wenn

```
Δt ≤ Δt_max = min über freie Zellen p von  Cap_p / D_p
```

Für homogenes `k`, quadratische Zellen und adiabate Ränder ist `D_p = 4k·(dx/dx)` im Inneren → `Δt_max = ρc_p Δx²/(4k)` (die Formel im Task). An einem **Dirichlet-Rand** ist `D_p = 3k + 2k = 5k`, in einer Dirichlet-Ecke `6k` → `Δt_max = ρc_p Δx²/(6k)`. An Materialgrenzen kann `D_p` bis knapp `8 k_P` (harmonisches Mittel < 2·min) wachsen. Die Formel `min(ρc_p Δx²/(4k))` reicht also nicht; der Löser verwendet `Cap_p/D_p` und wirft `StabilityError` bei `Δt > Δt_max·(1 + 1e-12)`. Die von-Neumann-Grenze für homogene periodische Gitter ist identisch (`4αΔt/Δx² ≤ 1` in 2D); die Positivitätsbedingung ist das, was Energy2D-artige Überschwinger an Materialgrenzen ausschließt.

### 4.2 Implizit

Rückwärts-Euler ist unbedingt stabil und L-stabil (`numerik_und_solver.md`, Abschnitt 2, Tabelle). Für die Genauigkeit gilt Ordnung 1 in der Zeit; der Endzustand ist bei auskonvergiertem Gleichungslöser von Δt unabhängig (Test 7.5).

## 5. Gleichungslöser (Entscheidung)

Varianten (Konvergenzraten: `numerik_und_solver.md`, Abschnitt 2, „Solver convergence on an N×N grid“):

| Verfahren | Pro | Contra |
|---|---|---|
| Jacobi / Gauss-Seidel | trivial | O(N²) Sweeps je Dekade; Energy2Ds Fehlerquelle bei fester Sweepzahl |
| SOR | O(N) | optimales ω hängt von k-Kontrast ab |
| **CG mit Jacobi-Vorkonditionierer** (gewählt) | symmetrisch-pos.-def. System ✓, O(N) Iterationen, keine Parameter, Diagonalskalierung fängt k-Kontraste ab, ~60 Zeilen | für 2048² langsam (Referenz braucht das nicht) |
| Mehrgitter / MGPCG | O(1) Iterationen | Task_11 |

Festlegungen (drei davon erst bei der Umsetzung als nötig erkannt, siehe „Fallstricke“ unten):

- **Zuwachsform:** gelöst wird `M δ = R(T⁰)` mit `M = diag(c) + L` (Matrix aus 3.6), danach `T = T⁰ + δ`; feste Zellen haben Identitätszeilen mit rechter Seite 0. Implizit ist `T⁰ = Tⁿ`, stationär der Startwert (Standard 0). Startwert des Lösers `δ = 0`.
- **Abbruch nur über das Residuum**, gemessen als normweiser Rückwärtsfehler `η = ‖b − Mδ‖₂ / (‖b‖₂ + ‖diag(M)⊙δ‖₂) ≤ tol`, Standard `tol = 1e-10` (einstellbar). Erreicht das rekursive Residuum die Toleranz, wird das **wahre Residuum** neu berechnet; liegt es darüber, wird mit dem wahren Residuum neu gestartet.
- **Deflation entlang des Konstantvektors:** vor jeder Abbruchprüfung wird `δ ← δ + γ·w` mit `w = 1` auf freien Zellen und `γ = wᵀr / wᵀMw` korrigiert (Galerkin-Korrektur mit einer globalen Grobzelle; senkt den Fehler in der Energienorm). Danach ist `Σ_p r_p = 0` bis auf Rundung → die implizite Energiebilanz (Abschnitt 6) ist exakt, nicht nur toleranzgenau.
- Höchstens `maxIterations` (Standard `max(1000, 4·n)`); danach `ConvergenceError` mit Iterationszahl und erreichtem η. **Nie stille Rückgabe nach fester Iterationszahl** (Akzeptanzkriterium, Bericht „Fünf Relaxationsschritte …“).
- `‖b‖₂ = 0` → `δ = 0` (Feld ist bereits Lösung).
- Singularität (stationär): Da `k > 0` überall gilt, grenzt jede Zusammenhangskomponente freier Zellen an eine feste Zelle, sobald es eine gibt. Singulär ist das stationäre Problem daher genau dann, wenn es keine feste Zelle und keinen Rand mit `A_b > 0` an einer freien Zelle gibt → `SingularProblemError`.

Fallstricke aus der Umsetzung (gemessen, Task_04):

1. `‖r‖/‖b‖` als Abbruchmaß hat bei großem Δt in adiabaten Gebieten eine Rundungsuntergrenze weit über 1e-13 (`b = c·Tⁿ` ist klein gegen `D·T`); CG stagnierte bei 1e-9…1e-11. Der Rückwärtsfehler η hat eine Untergrenze nahe der Maschinengenauigkeit.
2. In **absoluter Form** (`M T = b`) verrauscht die Auslöschung `D_p T_p − Σ G T_N` (≈ 2500 gegen ≈ 0 nahe dem Gleichgewicht) die Summe der Residuen: im Zwei-Körper-Test driftete die mittlere Temperatur um ≈ 5·10⁻⁹ K **je Schritt**, auch bei 0 Iterationen. Die Zuwachsform beseitigt das (Drift < 10⁻¹² K).
3. Ohne Deflation ist die implizite Bilanz nur toleranzgenau (Fehler `Δt·Σr`); der fast-singuläre Konstantmode (große Δt, adiabat) ist genau die Energie.
4. Für Task_05/11: Dieselben drei Punkte gelten in f32 verschärft – GPU-Löser in Zuwachsform rechnen, Konvergenz an einem skalierten Residuum messen, globale Energie über eine Grobkorrektur bzw. die Mehrgitter-Grobstufe schließen.

## 6. Energiebilanz (Definition)

Gespeicherte Energie (pro m Tiefe), nur freie Zellen:

```
E(T) = Σ_{p frei} Cap_p · (T_p − T_ref)        [J/m]
```

Leistungsterme bei Temperaturfeld `T` (alle W/m, positiv = ins System der freien Zellen):

- `P_rand,s = Σ_{Randflächen der Seite s an freien Zellen} (A_b (T_b − T_p) + B_b)` für s ∈ {W, E, S, N}
- `P_quelle = Σ_{p frei} q[p]·V`
- `P_fest = Σ_{innere Flächen zwischen fester Zelle F und freier Zelle p} G (T_F − T_p)`

Summiert man `R_p` über alle freien Zellen, heben sich die Flüsse zwischen freien Zellen paarweise auf; übrig bleiben genau diese Terme. Damit gilt **exakt (bis auf Rundung bzw. Gleichungslöser-Residuum)**:

- explizit: `E(T^{n+1}) − E(T^n) = Δt · P(T^n)`
- implizit: `E(T^{n+1}) − E(T^n) = Δt · P(T^{n+1}) + Δt · Σ_p r_p`; die Deflation aus Abschnitt 5 macht `Σ_p r_p = 0` bis auf Rundung, die Bilanz ist also auch implizit exakt.

Die Bilanzfunktion liefert `ΔE`, `Δt·P` je Term und die Restabweichung `imbalance = ΔE − Δt·ΣP`. Sie ist das Muster für die GPU-Reduktion in Task_05 (dort f32-Summen paarweise, Endbilanz in f64).

## 7. Testorakel

Alle Orakel sind analytisch oder aus der Herleitung oben gewonnen, nie aus Ausgaben des Lösers.

### 7.1 1D-Zweischichtwand (stationär)

Schicht 1 (`L₁`, `k₁`) und Schicht 2 (`L₂`, `k₂`), Grenze genau auf einer Zellfläche, Ränder oben/unten adiabat. Exakter Fluss je m² (Reihenschaltung, Incropera Kap. 3.1; folgt aus 2.2/2.3):

- Dirichlet beidseitig: `q'' = (T_links − T_rechts) / (L₁/k₁ + L₂/k₂)`
- Robin beidseitig: `q'' = (T_∞,i − T_∞,e) / (1/h_i + L₁/k₁ + L₂/k₂ + 1/h_e)`

Das FV-Schema reproduziert stationären 1D-Fluss exakt (lineares Profil je Schicht, exakte Reihenschaltung) → **relativer Fehler < 1e-10** (Rundung + Löser-Toleranz). Variante in y-Richtung prüft `gy`; Variante mit fester Zellspalte prüft 2.5: `q'' = ΔT/(dx/(2k_fix) + L/k)`.

### 7.2 Halbunendlicher Körper mit Temperatursprung

`T(x,t) = T_s + (T_i − T_s)·erf(x / (2√(αt)))`, `α = k/(ρc_p)` (Carslaw & Jaeger, *Conduction of Heat in Solids*, 1959, Kap. 2; `physik_stand_der_technik.md`, Abschnitt 8). Um die Singularität bei t = 0 zu umgehen, startet der Test mit der exakten Lösung bei `t₀ > 0` und vergleicht bei `t₁`; Gebiet so lang, dass `erfc(L/(2√(αt₁))) < 1e-9`. Explizit mit `Δt ∝ Δx²` → Gesamtfehler O(Δx²). **Beobachtete Ordnung in der Maximumnorm ≥ 1,8** bei Verdopplung von nx. `erf` im Test unabhängig per Taylorreihe/Kettenbruch (geprüft an Tabellenwerten: erf(0,5) = 0,5204998778130465, erf(1) = 0,8427007929497149, erf(2) = 0,9953222650189527, erfc(3) = 2,209049699858544·10⁻⁵).

### 7.3 Fourier-Mode: diskreter und kontinuierlicher Eigenwert

Dirichlet 0 auf allen Seiten, `T⁰ = sin(πx/L_x)·sin(πy/L_y)` an den Zellmittelpunkten. Mit der Geisterzellen-Deutung aus 2.3 (`T_g = −T_P`, Sinus ungerade um die Randfläche) ist das **exakte Eigenfunktion des diskreten Operators**:

```
λ_h = (4α/dx²)·sin²(π dx/(2L_x)) + (4α/dy²)·sin²(π dy/(2L_y))        (homogenes k, ρc_p)
explizit: T^{n+1} = (1 − Δt λ_h)·T^n          implizit: T^{n+1} = T^n / (1 + Δt λ_h)
```

Kontinuierlich: `λ = απ²(1/L_x² + 1/L_y²)`, `λ_h = λ·(1 + O(dx²))`. Tests: (a) ein Schritt explizit/implizit gegen den Faktor (relativ < 1e-10), (b) gemessene Abklingrate gegen `λ` mit Ordnung 2 bei Gitterverfeinerung. Adiabate Variante: `cos(πx/L_x)` (gerade um die Fläche, `T_g = T_P`) mit `λ_h = (4α/dx²) sin²(π dx/(2L_x))` – prüft den Neumann-Rand.

### 7.4 Erhaltung

- Adiabate Box, heterogene zufällige `k`, `ρc_p`, Anfangsfeld in Differenzform: `|E(T^n) − E(T⁰)| / Σ Cap|T⁰| < 1e-12` nach vielen Schritten (explizit; implizit mit `tol = 1e-13`).
- Box mit Quelle: `ΔE = n·Δt·Σ q V` relativ < 1e-12.
- Allgemeine Bilanz (alle Randarten, feste Zellen, Quellen): `|imbalance|` relativ zu `Σ|Terme|` < 1e-12 explizit, < 1e-9 implizit.

### 7.5 Regression gegen Energy2D: zwei sich berührende Körper

Adiabate Box, zwei Körper verschiedener Wärmekapazität und Leitfähigkeit, Anfangstemperaturen T₁, T₂. Analytisches Gleichgewicht aus Energieerhaltung:

```
T_eq = (C₁ V₁ T₁ + C₂ V₂ T₂) / (C₁ V₁ + C₂ V₂)
```

Rückwärts-Euler mit Δt ∈ {0,01; 0,1; 1; 10; 100; 1000} s bis zum Gleichgewicht → **jede Zelle `|T − T_eq| < 1e-8 K`** für alle Δt. Energy2D landet hier mit Δt > 0,1 s etwa 4 K daneben ([IFI-Artikel](https://intofuture.org/energy2d-unconditionally.html); Materialien und Maße nennt der Artikel nicht, daher eigenes Szenario: 2 mm × 1 mm, Stahl-ähnlich `k = 50, ρc_p = 3,6·10⁶` neben Kunststoff-ähnlich `k = 0,5, ρc_p = 1,5·10⁶`).

### 7.6 Hergestellte Lösungen (MMS) mit variablem k

Methode nach Roache ([„Code Verification by the Method of Manufactured Solutions“, J. Fluids Eng., DOI 10.1115/1.1436090](https://doi.org/10.1115/1.1436090)): glattes `T_e`, glattes `k > 0` wählen, `q = −∇·(k∇T_e) = −(k_x T_x + k_y T_y + k (T_xx + T_yy))` analytisch einsetzen, stationär lösen, Fehler an Zellmittelpunkten.

- MMS-1: `[0,1]²`, Dirichlet 0, `T_e = sin(πx)sin(πy)`, `k = 2 + sin(πx)·cos(πy)·…` (glatt, > 0).
- MMS-2: gemischte Ränder mit flächenweisen Randdaten aus `T_e`: Dirichlet (W, S), Robin (E: `T_∞ = T_e + k ∂T_e/∂x / h`), Neumann (N: `q''_in = k ∂T_e/∂y`).

Erwartung: beobachtete Ordnung 2 (≥ 1,8) in Max- und L2-Norm auf 16² … 128². Die Randzellen haben lokal einen Abschneidefehler O(1) (Dirichlet) bzw. O(h) (Neumann/Robin), die globale Konvergenz bleibt aber zweiter Ordnung (Superkonvergenz zellzentrierter Schemata; der Test belegt es empirisch).

### 7.7 Erreichte Werte (Stand 2026-12-02, `npm run test:unit`)

| Orakel | Kriterium im Test | erreicht |
|---|---|---|
| Zweischichtwand Dirichlet (x) | Fluss relativ < 1e-10 | 2,2·10⁻¹⁶ (39 CG-Iterationen) |
| Zweischichtwand Robin (y), Neumann, feste Zellspalte | relativ < 1e-10 | bestanden |
| erf-Lösung, nx = 50/100/200/400 | Ordnung 1,8…2,3 | Max-Fehler 1,19·10⁻² / 2,95·10⁻³ / 7,34·10⁻⁴ / 1,84·10⁻⁴ K → Ordnung 2,01 / 2,00 / 2,00 |
| Fourier-Mode, ein Schritt explizit/implizit | relativ < 1e-12 / 1e-10 | bestanden (sin und cos) |
| Fourier-Mode, Abklingrate gegen απ²(…) | Ordnung > 1,9 | bestanden |
| Adiabate Box explizit, 2000 Schritte, k über 4 Dekaden | < 1e-12 | 7,8·10⁻¹⁷ |
| Adiabate Box implizit, Δt bis 10⁷ s | < 1e-12 | 1,4·10⁻¹³ |
| Bilanz alle Randarten + feste Zellen + Quellen | < 1e-12 explizit / < 1e-9 implizit | 3,5·10⁻¹⁶ / 9,1·10⁻¹⁶ |
| Zwei Körper, Δt = 0,01 … 1000 s | `|T − T_eq|` < 1e-8 K | 4·10⁻¹³ … 3,2·10⁻⁹ K (größter Wert bei Δt = 1000 s) |
| MMS-1 (Dirichlet), 16² → 128² | Ordnung > 1,8 | Max-Fehler 4,9·10⁻³ → 9,3·10⁻⁵, Ordnung 1,84 / 1,92 / 1,96 |
| MMS-2 (Dirichlet/Robin/Neumann) | Ordnung > 1,8 | Max-Fehler 5,2·10⁻³ → 8,5·10⁻⁵, Ordnung 1,97 / 1,98 / 1,99 |

## 8. Umsetzung und Schnittstelle (für Task_05/12)

Modul `src/sim/ref/` (kein DOM, keine GPU, läuft in Node und Worker):

| Datei | Inhalt |
|---|---|
| `problem.ts` | Typen `Grid`, `BoundaryCondition`, `ConductionProblem`; `createProblem()` (Zahl oder Array je Feld), `validateProblem()` |
| `coefficients.ts` | `buildCoefficients(problem)` → `Coefficients` (`gx`, `gy`, `cap`, Randtripel je Seite) nach 3.3/3.4 |
| `operator.ts` | `netHeatInflow(c, T, out)` = `R_p` nach 3.5 |
| `explicit.ts` | `maxStableDt(c)`, `stepExplicit(c, T, dt)`; `StabilityError` |
| `pcg.ts` | `solvePcg()` Jacobi-PCG, `ConvergenceError` |
| `implicit.ts` | `stepImplicit(c, T, dt, opts)`, `solveSteady(c, T, opts)`; `SingularProblemError` |
| `energy.ts` | `storedEnergy`, `powerTerms`, `energyBalance` nach Abschnitt 6 |

Für die GPU (Task_05): `gx`, `gy`, `cap`, `fixed`, `fixedT` und die Randtripel sind flache Arrays im selben Index-Schema und lassen sich 1:1 als f32-Storage-Buffer hochladen; in Differenzform werden `T`, `T_b` und `fixedT` um `T_ref` verschoben (`B_b` bleibt).

## 9. Gültigkeitsgrenzen, Annahmen, Fallstricke

- Konstante Stoffwerte je Zelle (keine Temperaturabhängigkeit), lineare Randbedingungen; Strahlungsrand `εσ(T⁴ − T_sur⁴)` gehört nicht dazu (Task_16).
- Teilzellen-Anteile (Task_06) ändern nur `ρc_p` je Zelle und die Flächenleitwerte über Halbzellen-Leitfähigkeiten `kHalf` (3.3); das Schema bleibt.
- Randparameter zeitlich konstant je Schritt (zeitabhängige Ränder: Wert zum jeweiligen Zeitpunkt einsetzen – explizit `t^n`, implizit `t^{n+1}`).
- Dirichlet am Gebietsrand gilt an der **Fläche**, feste Zellen im **Zellmittelpunkt** – bewusster Unterschied (Abschnitt 2.5); bei feinem Gitter/hohem k_fix verschwindet er.
- Explizites Verfahren: Grenze aus 4.1, nicht `ρc_pΔx²/(4k)`.
- Rückwärts-Euler ist nur erster Ordnung in der Zeit: Transienten mit großem Δt sind gedämpft, aber nie instabil; Endzustände sind Δt-unabhängig.
- Keine bitgleiche Übereinstimmung CPU-f64 ↔ GPU-f32 erreichbar; „bitgenau dasselbe Gleichungssystem“ heißt: gleiche Koeffizienten-Formeln, Indizes und Rand-Tripel; Toleranzen für den Vergleich legt Task_05 fest.

## Quellen

- Recherchebericht `reports/Energy2D Nachfolger Recherche und Plan.md` und `research_notes/Energy2D Nachfolger Recherche und Plan/` (physik_stand_der_technik.md Abschn. 1, 6, 8; numerik_und_solver.md Abschn. 0–2, 10).
- S. V. Patankar: *Numerical Heat Transfer and Fluid Flow*, Hemisphere 1980, Kap. 4 (Reihenschaltung, Randbehandlung). Text: [archive.org](https://ia902208.us.archive.org/13/items/CFD-original/Numerical%20Heat%20Transfer%20and%20Fluid%20Flow%20-%20Patankar_text.pdf).
- [BYU CBE 541, Finite volume methods-2](https://ignite.byu.edu/cbe541/lectures/fv2) – harmonischer Flächenwert, Warnung vor linearer Interpolation (abgerufen 2026-12-02).
- [arXiv:2004.14235](https://arxiv.org/pdf/2004.14235) – Patankar-Herleitung der Grenzflächenleitfähigkeit über Reihenwiderstände, mit Kontaktwiderstand.
- [Numerical treatment of diffusion coefficients at interfaces (NCKU)](https://researchoutput.ncku.edu.tw/en/publications/numerical-treatment-of-diffusion-coefficients-at-interfaces/) – harmonisch besser als arithmetisch.
- P. J. Roache: Code Verification by the Method of Manufactured Solutions, J. Fluids Eng., [DOI 10.1115/1.1436090](https://doi.org/10.1115/1.1436090).
- H. S. Carslaw, J. C. Jaeger: *Conduction of Heat in Solids*, 2. Aufl. 1959 (erf-Lösung, Fourier-Reihen).
- [IFI: Unconditionally Stable Solvers are not Unconditionally Accurate](https://intofuture.org/energy2d-unconditionally.html) – Energy2D-Negativbeispiel (abgerufen 2026-12-02; keine Szenariodaten im Text).
- Eigene Herleitungen: Randtripel (2.3), Positivitätsgrenze (4.1), diskrete Eigenwerte (7.3), Bilanz (6).
