// Jacobi-vorkonditioniertes CG für symmetrisch positiv definite Systeme, matrixfrei.
// Abbruch ausschließlich über das Residuum (Aufarbeitung Abschnitt 5); sonst ConvergenceError.

export class ConvergenceError extends Error {
  constructor(
    readonly iterations: number,
    readonly relativeResidual: number,
    readonly tol: number,
  ) {
    super(
      `Gleichungslöser nicht konvergiert: Rückwärtsfehler ${relativeResidual.toExponential(3)} > ${tol} nach ${iterations} Iterationen`,
    );
    this.name = "ConvergenceError";
  }
}

export interface PcgOptions {
  /**
   * Toleranz für den normweisen Rückwärtsfehler η = ‖b − Mx‖₂ / (‖b‖₂ + ‖diag(M)⊙x‖₂), Standard 1e-10.
   * Anders als ‖r‖/‖b‖ hat η eine Rundungsuntergrenze nahe der Maschinengenauigkeit, auch wenn b durch
   * Auslöschung klein ist (große Δt, adiabate Box).
   */
  tol?: number;
  /** höchstens so viele Iterationen, Standard max(1000, 4·n) */
  maxIterations?: number;
  /**
   * Optionaler Deflationsvektor w: vor jeder Abbruchprüfung wird x um δ·w mit δ = wᵀr / wᵀMw korrigiert
   * (Galerkin-Korrektur in Richtung w, senkt den Fehler in der Energienorm). Danach gilt wᵀr = 0 bis auf
   * Rundung. Für w = 1 auf freien Zellen heißt das: Summe der Zeilenresiduen = 0 → exakte Energiebilanz.
   */
  deflation?: Float64Array;
  /**
   * Optionaler symmetrisch positiv definiter Vorkonditionierer z = B r (z. B. ein Mehrgitter-V-Zyklus,
   * Task_11). Ohne ihn gilt Jacobi (z = r / diag).
   */
  precondition?: (r: Float64Array, z: Float64Array) => void;
  /** Wird nach jeder Iteration mit (Iteration, ‖r‖₂ des rekursiven Residuums) aufgerufen (Messung). */
  onIteration?: (iteration: number, residualNorm: number) => void;
  /**
   * Optional (Task_58): Beträge der Flussanteile je Zeile, out_p = Σ_N G_pN·|v_p − v_N| + s_p·|v_p| für M in
   * Flussform (M v)_p = Σ_N G_pN (v_p − v_N) + s_p v_p (G, s ≥ 0). Damit gilt zusätzlich zu η ≤ tol der
   * strukturierte Rückwärtsfehler η_S = ‖b − Mx‖₂ / (‖b‖₂ + ‖out(x)‖₂) ≤ tol (relative Störung der Leitwerte
   * statt der Matrixeinträge). η_S ist unempfindlich gegen einen konstanten Anteil von x, den M fast
   * annulliert (Temperaturen in Kelvin, Metall); η allein ist dort schon bei O(ΔT) falscher Lösung klein.
   * Liegt η unter ROUNDING_FLOOR, entscheidet η allein (Rundungsuntergrenze wie bisher).
   */
  fluxMagnitude?: (v: Float64Array, out: Float64Array) => void;
}

/**
 * Unterhalb dieses Rückwärtsfehlers η gilt das Residuum als Rundung und η allein entscheidet (Task_58):
 * Rundungsschranke des Residuums b − Mx (≤ 5 Nachbarn) ≈ 2γ₆ + 2u ≈ 1,6·10⁻¹⁵, mit Reserve für die
 * Anhäufung über viele Zellen; Aufrufe mit tol ≤ 1e-13 verhalten sich unverändert.
 */
export const ROUNDING_FLOOR = 1e-13;

export interface PcgResult {
  iterations: number;
  /** erreichter Rückwärtsfehler η (siehe PcgOptions.tol) */
  relativeResidual: number;
}

function dot(a: Float64Array, b: Float64Array): number {
  let s = 0;
  for (let p = 0; p < a.length; p++) s += (a[p] ?? 0) * (b[p] ?? 0);
  return s;
}

/**
 * Löst M x = b. `apply(v, out)` berechnet out = M v; `diag` ist die Diagonale von M (> 0).
 * `x` enthält beim Aufruf den Startwert und danach die Lösung.
 */
export function solvePcg(
  apply: (v: Float64Array, out: Float64Array) => void,
  diag: Float64Array,
  b: Float64Array,
  x: Float64Array,
  opts: PcgOptions = {},
): PcgResult {
  const n = b.length;
  const tol = opts.tol ?? 1e-10;
  const maxIt = opts.maxIterations ?? Math.max(1000, 4 * n);
  const bNorm = Math.sqrt(dot(b, b));
  if (bNorm === 0) {
    x.fill(0);
    return { iterations: 0, relativeResidual: 0 };
  }
  const r = new Float64Array(n);
  const z = new Float64Array(n);
  const pDir = new Float64Array(n);
  const q = new Float64Array(n);

  /** Nenner von η: ‖b‖₂ + ‖diag(M)⊙x‖₂ */
  const scale = (): number => {
    let s = 0;
    for (let i = 0; i < n; i++) s += ((diag[i] ?? 0) * (x[i] ?? 0)) ** 2;
    return bNorm + Math.sqrt(s);
  };
  const trueResidual = (): number => {
    apply(x, q);
    for (let i = 0; i < n; i++) r[i] = (b[i] ?? 0) - (q[i] ?? 0);
    return Math.sqrt(dot(r, r)) / scale();
  };

  const precond =
    opts.precondition ??
    ((rv: Float64Array, zv: Float64Array) => {
      for (let i = 0; i < n; i++) zv[i] = (rv[i] ?? 0) / (diag[i] ?? 1);
    });
  const w = opts.deflation;
  const mw = new Float64Array(n);
  let wMw = 0;
  if (w) {
    apply(w, mw);
    wMw = dot(w, mw);
  }
  /** Galerkin-Korrektur entlang w und neues wahres Residuum. */
  const checkpoint = (): number => {
    let rel = trueResidual();
    if (w && wMw > 0) {
      const delta = dot(w, r) / wMw;
      for (let i = 0; i < n; i++) x[i] = (x[i] ?? 0) + delta * (w[i] ?? 0);
      rel = trueResidual();
    }
    return rel;
  };

  // strukturierter Rückwärtsfehler (Task_58, siehe PcgOptions.fluxMagnitude)
  const flux = opts.fluxMagnitude;
  const fs = flux ? new Float64Array(n) : null;
  /** zuletzt geprüftes η_S (für ConvergenceError) */
  let etaS = 0;
  /** Zusatzbedingung zu η ≤ tol: η_S ≤ tol oder η an der Rundungsuntergrenze */
  const structuredOk = (rNorm: number, eta: number): boolean => {
    if (!flux || !fs || eta <= ROUNDING_FLOOR) return true;
    flux(x, fs);
    etaS = rNorm / (bNorm + Math.sqrt(dot(fs, fs)));
    return etaS <= tol;
  };
  const accepted = (eta: number): boolean => eta <= tol && structuredOk(Math.sqrt(dot(r, r)), eta);

  let rel = checkpoint();
  if (accepted(rel)) return { iterations: 0, relativeResidual: rel };
  let it = 0;
  // äußere Schleife: Neustart mit dem wahren Residuum, falls das rekursive Residuum zu optimistisch war
  while (it < maxIt) {
    precond(r, z);
    pDir.set(z);
    let rz = dot(r, z);
    while (it < maxIt) {
      apply(pDir, q);
      const alpha = rz / dot(pDir, q);
      for (let i = 0; i < n; i++) {
        x[i] = (x[i] ?? 0) + alpha * (pDir[i] ?? 0);
        r[i] = (r[i] ?? 0) - alpha * (q[i] ?? 0);
      }
      it++;
      opts.onIteration?.(it, Math.sqrt(dot(r, r)));
      // ‖b‖ ≤ Nenner von η und η_S: billige Vorprüfung, die genaue Prüfung folgt mit dem wahren Residuum
      const rn = Math.sqrt(dot(r, r));
      if (rn <= tol * bNorm) break;
      if (it % 16 === 0) {
        const eta = rn / scale();
        if (eta <= tol && structuredOk(rn, eta)) break;
      }
      precond(r, z);
      const rzNew = dot(r, z);
      const beta = rzNew / rz;
      rz = rzNew;
      for (let i = 0; i < n; i++) pDir[i] = (z[i] ?? 0) + beta * (pDir[i] ?? 0);
    }
    rel = checkpoint();
    if (accepted(rel)) return { iterations: it, relativeResidual: rel };
  }
  // η ≤ tol, aber η_S nicht: den verfehlten strukturierten Wert melden
  throw new ConvergenceError(it, rel <= tol ? etaS : rel, tol);
}
