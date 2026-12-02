// f64-Implementierung der Löserschnittstelle über den Referenzlöser aus Task_04 und RKL2.
// Orakel für den GPU-Löser und Grundlage des CPU-Modus (Task_12). Kein DOM.

import { buildCoefficients, type Coefficients } from "./ref/coefficients";
import { powerTerms, storedEnergy } from "./ref/energy";
import { maxStableDt } from "./ref/explicit";
import { isAnchored, SingularProblemError, solveSteady, stepImplicit } from "./ref/implicit";
import { ConvergenceError } from "./ref/pcg";
import type { ConductionProblem, Grid } from "./ref/problem";
import { stepRkl2Balanced } from "./ref/rkl2";
import {
  DEFAULT_LINEAR_TOL,
  DEFAULT_T_REF,
  type EnergyReport,
  emptySupplied,
  type HeatSolver,
  type HeatSolverOptions,
  planTimeStep,
  type SteadyOptions,
  type SteadyResult,
  type StepPlan,
  type SuppliedEnergy,
  steadyProgress,
  type TimeScheme,
} from "./solver";

export class RefHeatSolver implements HeatSolver {
  readonly backend = "cpu" as const;
  readonly tRef: number;
  private c: Coefficients;
  private T: Float64Array;
  private _dtPos: number;
  private _plan: StepPlan | null = null;
  private requested: { dt: number; scheme: TimeScheme } | null = null;
  private _time = 0;
  private _steps = 0;
  private e0 = 0;
  private sup: SuppliedEnergy = emptySupplied();
  private tol = DEFAULT_LINEAR_TOL;

  constructor(problem: ConductionProblem, opts: HeatSolverOptions = {}) {
    this.tRef = opts.tRef ?? DEFAULT_T_REF;
    this.c = buildCoefficients(problem);
    this._dtPos = maxStableDt(this.c);
    this.T = new Float64Array(problem.grid.nx * problem.grid.ny).fill(this.tRef);
    this.applyFixed();
    this.resetBalance();
  }

  get grid(): Grid {
    return this.c.grid;
  }
  get dtPos(): number {
    return this._dtPos;
  }
  get plan(): StepPlan | null {
    return this._plan;
  }
  get time(): number {
    return this._time;
  }
  get stepCount(): number {
    return this._steps;
  }
  /** Koeffizienten des aktuellen Problems (CPU-Modus: Sensoren, Pfeile; nicht verändern). */
  get coefficients(): Coefficients {
    return this.c;
  }
  /** Aktuelles Temperaturfeld in K ohne Kopie (CPU-Modus; nicht verändern). */
  get field(): Float64Array {
    return this.T;
  }

  private applyFixed(): void {
    const { fixed, fixedT } = this.c;
    for (let p = 0; p < this.T.length; p++) if (fixed[p] === 1) this.T[p] = fixedT[p] as number;
  }

  private resetBalance(): void {
    this._time = 0;
    this._steps = 0;
    this.sup = emptySupplied();
    this.e0 = storedEnergy(this.c, this.T, this.tRef);
  }

  /**
   * Linearisierte Strahlungsquellen je Zelle (Task_16): Q = A (Tb − T) + B in W/m; null = keine. Gilt bis
   * zum nächsten Aufruf bzw. `setProblem`. Implizite Schritte und „stationär lösen“ kennen den Term nicht.
   */
  setRadiationSources(rad: { A: Float64Array; Tb: Float64Array; B: Float64Array } | null): void {
    const n = this.T.length;
    if (rad && (rad.A.length !== n || rad.Tb.length !== n || rad.B.length !== n))
      throw new RangeError(`Strahlungsquellen: Länge ≠ ${n}`);
    if (rad) this.c.rad = rad;
    else delete this.c.rad;
  }

  setProblem(problem: ConductionProblem): void {
    const same = problem.grid.nx === this.c.grid.nx && problem.grid.ny === this.c.grid.ny;
    this.c = buildCoefficients(problem);
    this._dtPos = maxStableDt(this.c);
    if (!same) this.T = new Float64Array(problem.grid.nx * problem.grid.ny).fill(this.tRef);
    this.applyFixed();
    this.resetBalance();
    if (this.requested) this.setTimeStep(this.requested.dt, this.requested.scheme);
  }

  setTemperature(T: ArrayLike<number>): void {
    if (T.length !== this.T.length) throw new RangeError(`Feldlänge ${T.length}, erwartet ${this.T.length}`);
    this.T = Float64Array.from(T);
    this.applyFixed();
    this.resetBalance();
  }

  setTimeStep(dt: number, scheme: TimeScheme = "auto"): StepPlan {
    const plan = planTimeStep(dt, this._dtPos, scheme);
    this._plan = plan;
    this.requested = { dt, scheme };
    return plan;
  }

  get linearTolerance(): number {
    return this.tol;
  }

  setLinearTolerance(tol: number): void {
    if (!(tol > 0 && tol < 1)) throw new RangeError(`Toleranz ${tol} muss in (0, 1) liegen`);
    this.tol = tol;
  }

  step(count = 1): void {
    const plan = this._plan;
    if (!plan) throw new Error("Kein Zeitschritt gesetzt (setTimeStep aufrufen)");
    if (plan.scheme === "implicit") {
      for (let n = 0; n < count; n++) {
        this.T = stepImplicit(this.c, this.T, plan.dt, { tol: this.tol, multigrid: {} }).T;
        // Rückwärts-Euler: E(Tⁿ⁺¹) − E(Tⁿ) = Δt·P(Tⁿ⁺¹) (Task_04, Abschnitt 6)
        const p = powerTerms(this.c, this.T);
        const s = this.sup;
        s.west += plan.dt * p.west;
        s.east += plan.dt * p.east;
        s.south += plan.dt * p.south;
        s.north += plan.dt * p.north;
        s.source += plan.dt * p.source;
        s.fixed += plan.dt * p.fixed;
        s.radiation = (s.radiation ?? 0) + plan.dt * p.radiation;
        s.total += plan.dt * p.total;
        this._time += plan.dt;
        this._steps++;
      }
      return;
    }
    for (let n = 0; n < count; n++) {
      const r = stepRkl2Balanced(this.c, this.T, plan.dt, plan.stages);
      this.T = r.T;
      for (const key of Object.keys(this.sup) as (keyof SuppliedEnergy)[])
        this.sup[key] = (this.sup[key] ?? 0) + (r.supplied[key] ?? 0);
      this._time += plan.dt;
      this._steps++;
    }
  }

  async solveSteady(opts: SteadyOptions = {}): Promise<SteadyResult> {
    const t0 = performance.now();
    if (!isAnchored(this.c)) throw new SingularProblemError();
    const tol = opts.tol ?? this.tol;
    const ms = () => performance.now() - t0;
    if (opts.signal?.aborted) return { converged: false, cancelled: true, iterations: 0, eta: 1, ms: ms() };
    let r0: number | undefined;
    try {
      const r = solveSteady(this.c, {
        tol,
        multigrid: {},
        initial: this.T,
        maxIterations: opts.maxIterations ?? 200,
        // Fortschritt je Iteration aus der Abnahme des rekursiven Residuums (Start = 1)
        onIteration: (_it, rn) => {
          if (!opts.onProgress) return;
          r0 ??= rn;
          const eta = r0 > 0 ? rn / r0 : 0;
          opts.onProgress(Math.min(0.99, steadyProgress(eta, tol)), eta);
        },
      });
      this.T = r.T;
      this.applyFixed();
      this.resetBalance();
      opts.onProgress?.(steadyProgress(r.relativeResidual, tol), r.relativeResidual);
      return {
        converged: true,
        cancelled: false,
        iterations: r.iterations,
        eta: r.relativeResidual,
        ms: ms(),
      };
    } catch (e) {
      if (e instanceof ConvergenceError) {
        return {
          converged: false,
          cancelled: false,
          iterations: e.iterations,
          eta: e.relativeResidual,
          ms: ms(),
        };
      }
      throw e;
    }
  }

  async readTemperature(): Promise<Float64Array> {
    return Float64Array.from(this.T);
  }

  async readEnergy(): Promise<EnergyReport> {
    const stored = storedEnergy(this.c, this.T, this.tRef);
    const storedChange = stored - this.e0;
    return {
      time: this._time,
      steps: this._steps,
      stored,
      storedChange,
      supplied: { ...this.sup },
      imbalance: storedChange - this.sup.total,
    };
  }

  destroy(): void {
    // nichts freizugeben
  }
}
