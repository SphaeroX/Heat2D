# Task_58: Abbruchkriterium des f64-PCG bei großem konstantem Anteil in x

Stand 2026-12-11. Betrifft `src/sim/ref/pcg.ts` (Abbruch) und `src/sim/ref/implicit.ts` (implizite Schritte, „stationär lösen“) – also CPU-Modus, kopflose Läufe (`case.run`, Optimierer, Berichte, MCP). Druckprojektion (`flow.ts`) und GPU-Löser unverändert.

## 1. Befund (gemessen)

Bisheriges Kriterium (Task_04): normweiser Rückwärtsfehler η = ‖b − Mx‖₂ / (‖b‖₂ + ‖diag(M)⊙x‖₂) ≤ tol, geprüft nach der Galerkin-Korrektur entlang des Konstantvektors (Deflation).

Stationär in Zuwachsform ab dem Startfeld (Umgebungstemperatur), Modus „Interaktiv“ (tol 1e-5), MGPCG, gegen `solveSteady` mit tol 1e-12:

| Szene | n | Iterationen | η | ‖r‖/‖b‖ | max. Fehler | Feld |
|---|---|---|---|---|---|---|
| Kühlkörper A (Galerie) | 64 000 | **0** | 1,48·10⁻⁶ | 1,18 | 48,7 K (0,87·ΔT) | gleichförmig 306,214 K |
| Kühlkörper B / C | 64 000 | 0 / 0 | 1,49 / 1,39·10⁻⁶ | 1,18 | 46,9 / 41,1 K | gleichförmig |
| Leiterplatte mit Chip | 52 000 | **0** | 1,05·10⁻⁶ | 1,29 | 52,3 K (0,79·ΔT) | gleichförmig 314,329 K |
| Leiterplatte, „Genau“ (1e-6) | 52 000 | 16 | 2,2·10⁻⁸ | 0,11 | 0,059 K (8,8·10⁻⁴·ΔT) | knapp |

Mechanismus (Hypothese aus dem Task bestätigt): Die Deflation setzt x = γ·1 mit γ = Σb / Σ(Senke) ≈ 8 K. Für einen konstanten Vektor ist M·1 nur die Senke (Robin-Rand, h = 10 W/(m²K)), das Residuum bleibt ≈ b (‖r‖/‖b‖ ≈ 1,2). Der Nenner von η enthält aber ‖diag⊙x‖ ≈ 4·k·γ·√n (Aluminium, k = 237, quadratische Zellen) ≫ ‖b‖ → η ≈ 1,5·10⁻⁶ ≤ 1e-5 → Rückgabe mit 0 Iterationen. Derselbe Fehler trifft implizite Schritte (Leitungs-Zeitraffer im CPU-Modus): bei Interaktiv je Schritt bis 5 K (Kühlkörper) bzw. 19 K (Leiterplatte) gegen tol 1e-13; im 1D-Aluminiumstab 115 K.

Synthetisch (1D-Stab, n Zellen, Leitwert G, Endquelle Q, Robin A): nach der Deflation x = Q/A·1, η ≈ A/(√2·G·√n). Mit gleich großer Anhebung und Abfall (n·A/G = 1) ist η ≈ 1/(√2·n^{3/2}) – ab n ≈ 2000 unter 1e-5. Der Fehler ist dann der ganze Abfall entlang des Stabs.

## 2. Einordnung (Literatur)

- **Normweiser Rückwärtsfehler** (Rigal/Gaches 1967; Higham, *Accuracy and Stability of Numerical Algorithms*, 2. Aufl. 2002, Kap. 7, Satz 7.1): η = ‖r‖/(‖E‖‖x‖ + ‖f‖) ist die kleinste relative Störung (ΔM, Δb), für die x exakt löst. Vorwärtsfehler ≲ κ(M)·η. Bei der Wärmeleitung ist κ groß (fast singulärer Konstantmode bei schwachem Robin-Rand, κ ∝ n² für glatte Moden), und die unstrukturierte Störung ΔM darf die Zeilensummen ändern, also gerade die Erhaltung, die den Konstantmode festlegt. Ein großer konstanter Anteil von x (Kelvin-Offset, im Zuwachs der mittlere Temperaturanstieg) bläht ‖diag⊙x‖ auf, ohne dass M ihn „sieht“.
- **Komponentenweiser Rückwärtsfehler** (Oettli/Prager 1964; Higham Kap. 7.2): ω = max_p |r_p| / (|E||x| + |f|)_p mit frei wählbaren Gewichten E, f. Wählt man die Gewichte nach der Struktur der Matrix (Störung der physikalischen Parameter statt der Einträge), entsteht ein **strukturierter Rückwärtsfehler** (Higham Kap. 7: Wahl der Gewichte E, f).
- **Fehler in der Energienorm** (Hestenes/Stiefel 1952; Strakoš/Tichý, ETNA 13, 2002; Arioli, Numer. Math. 97, 2004; Arioli/Noulard/Russo, Calcolo 38, 2001): Arioli empfiehlt für FE/FV-Systeme ‖e‖_A ≤ tol·‖x‖_A, geschätzt aus Σ α_j r_jᵀz_j (Hestenes-Stiefel, mit Verzögerung d). Die Energienorm ist offset-unempfindlich (xᵀMx zählt den Konstantmode nur über die Senke). So rechnet die GPU (Task_11, 3.4): η_E = √(rᵀz / r₀ᵀz₀) mit dem Mehrgitter-V-Zyklus als B ≈ M⁻¹.

## 3. Entscheidung: strukturierter Rückwärtsfehler als Zusatzbedingung

M hat Flussform: (Mx)_p = Σ_N G_pN (x_p − x_N) + s_p x_p mit Leitwerten G ≥ 0 und Senke s_p ≥ 0 (Kapazität/Δt, Rand-A, Tiefenverlust, Kopplung an feste Zellen, Thermistor-Anteil). Eine relative Störung aller Leitwerte, Senken und Quellen um höchstens η_S ändert das Residuum zeilenweise um höchstens η_S·(|b_p| + f_p(x)) mit

  f_p(x) = Σ_N G_pN·|x_p − x_N| + s_p·|x_p|   (Flussbeträge).

Normweise wie bisher: **η_S = ‖b − Mx‖₂ / (‖b‖₂ + ‖f(x)‖₂)**. Physikalisch: x ist die exakte Lösung für Stoffwerte/Randwerte, die im Mittel um η_S relativ gestört sind; das Leitungsproblem ist gegen solche Störungen gut konditioniert (Temperaturdifferenzen ändern sich relativ um O(η_S)). Ein konstanter Anteil von x zählt nur über die Senke, genau wie in M.

Abbruch: **η ≤ tol und (η_S ≤ tol oder η ≤ 1e-13)**.

- η ≤ tol bleibt notwendig → wo η_S ≤ tol ohnehin gilt, hält der Löser an derselben Stelle (bitgleich). Gemessen: ISO 10211 Fall 1 und 2, stationär und implizit, alle Modi unverändert; Kühlkörper „Genau“ unverändert.
- **Rundungsuntergrenze:** Das Residuum wird in Matrixform diag·x − Σ G x_N berechnet; seine Rundung ist ≈ ε·diag·|x| und damit an η gebunden, nicht an η_S. Liegt η unter `ROUNDING_FLOOR` = 1e-13 (Schranke der Residuumsrundung je Zeile 2γ₆ + 2u ≈ 1,6·10⁻¹⁵, gemessen bis 2·10⁻¹⁶, mit Reserve), entscheidet η allein wie bisher. Damit bleiben ausgelöschtes b (große Δt, adiabate Box) und alle Aufrufe mit tol ≤ 1e-13 unverändert. Test: `tests/unit/sim/ref/pcg-stopping.test.ts` (tol 1e-5 … 1e-13, Δt bis 1e9 s, Jacobi und Mehrgitter) und die bestehenden Erhaltungstests (tol 1e-14).
- Die Vorprüfung im Inner-Loop (alle 16 Iterationen, rekursives Residuum) verlangt dieselbe Zusatzbedingung, sonst gäbe es Neustarts ohne Fortschritt.
- `relativeResidual` meldet weiter η (Anzeige, Berichte unverändert); `ConvergenceError` meldet η_S, wenn nur dieses verfehlt wurde.
- Nur `implicit.ts` liefert `fluxMagnitude`; die Druckprojektion (`flow.ts`, tol 1e-12, keine Deflation) bleibt beim bisherigen Kriterium.

Verworfen:

- **Energienorm wie auf der GPU als alleiniges Kriterium:** gleiche Definition CPU/GPU wäre schön, ändert aber jedes Ergebnis (auch die richtigen) und braucht B ≈ M⁻¹ – mit Jacobi (Aufrufe ohne `multigrid`) unterschätzt rᵀD⁻¹r glatte Fehler, genau den Fall hier.
- **η gegen x − x̄ (Konstantmode vor der Normbildung abziehen):** behebt nur den globalen Mode; ein Metallkörper in Luft hat einen lokalen Fast-Nullmode (Körper als Ganzes gegen die Luft), der ‖diag⊙(x − x̄)‖ weiter aufbläht. Die Flussform erfasst beide.
- **‖r‖ ≤ tol·‖b‖ mit Rundungsausweg:** ändert viele implizite Schritte mit großem Δt (dort ist ‖diag⊙δ‖ ≫ ‖b‖ normal und harmlos) und hat bei ausgelöschtem b keine saubere Untergrenze.

## 4. Wirkung (gemessen, vorher → nachher, MGPCG, Mittel aus 5 Läufen, Entwicklungsrechner)

Stationär, Fehler relativ zur Temperaturspanne ΔT gegen tol 1e-12:

| Szene | Modus | Iterationen | Zeit | Fehler/ΔT |
|---|---|---|---|---|
| Kühlkörper A | Interaktiv | 0 → 11 | 8 → 80 ms | 0,87 → 1,4·10⁻⁷ |
| Kühlkörper B | Interaktiv | 0 → 13 | 7 → 91 ms | 0,87 → 6,3·10⁻⁸ |
| Kühlkörper C | Interaktiv | 0 → 15 | 6 → 109 ms | 0,86 → 8,5·10⁻⁸ |
| Kühlkörper A/B/C | Genau | 12/16/16 → gleich | gleich | gleich |
| Kühlkörper C | tol 1e-10 | 16 → 23 | 108 → 148 ms (1,37×) | 0 → 2,6·10⁻⁸ (Referenz verschoben) |
| Leiterplatte | Interaktiv | 0 → 32 | 5 → 168 ms | 0,79 → 2,1·10⁻⁶ |
| Leiterplatte | Genau | 16 → 46 | 85 → 239 ms | 8,8·10⁻⁴ → 1,5·10⁻⁹ |
| ISO 10211 Fall 1 | alle | 6/7/11 → gleich | gleich | gleich (bitgleich) |
| ISO 10211 Fall 2 | alle | 7/9/12 → gleich | gleich | gleich (bitgleich) |

Implizite Schritte (Δt = 0,1 … 1000 s ab Startfeld, je Schritt gegen tol 1e-13): Kühlkörper Interaktiv 5,3 K → 2·10⁻⁶ K (Iterationen 17 → 36), Leiterplatte Interaktiv 19 K → 7,6·10⁻⁶ K (47 → 151), bei tol 1e-10 (Standard) Leiterplatte 7,6·10⁻⁶ K → 8·10⁻¹² K (208 → 257); ISO 10211 unverändert.

Richtwert „≤ 1,5-fach bei Fällen, die schon richtig waren“: eingehalten (ISO unverändert, Kühlkörper „Genau“ unverändert, tol 1e-10 höchstens 1,37×). Langsamer werden nur Läufe, die vorher ungenau waren.

## 5. GPU

Der GPU-Löser bricht am relativen Fehler in der Energienorm ab (√(rᵀz/r₀ᵀz₀), Task_11) – nicht betroffen, dort stimmte der Wert (354,907 K). Unverändert.

## Quellen

- J. L. Rigal, J. Gaches: On the compatibility of a given solution with the data of a linear system. J. ACM 14 (1967) 543–548.
- W. Oettli, W. Prager: Compatibility of approximate solution of linear equations with given error bounds for coefficients and right-hand sides. Numer. Math. 6 (1964) 405–409.
- N. J. Higham: Accuracy and Stability of Numerical Algorithms, 2. Aufl., SIAM 2002, Kap. 7 (normweiser und komponentenweiser Rückwärtsfehler, Oettli–Prager).
- M. R. Hestenes, E. Stiefel: Methods of conjugate gradients for solving linear systems. J. Res. NBS 49 (1952) 409–436.
- Z. Strakoš, P. Tichý: On error estimation in the conjugate gradient method and why it works in finite precision computations. ETNA 13 (2002) 56–80.
- M. Arioli: A stopping criterion for the conjugate gradient algorithm in a finite element method framework. Numer. Math. 97 (2004) 1–24.
- M. Arioli, E. Noulard, A. Russo: Stopping criteria for iterative methods: applications to PDE's. Calcolo 38 (2001) 97–112.
