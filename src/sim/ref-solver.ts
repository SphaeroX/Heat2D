// f64-Implementierung der Löserschnittstelle über den Referenzlöser aus Task_04 und RKL2.
// Orakel für den GPU-Löser und Grundlage des CPU-Modus (Task_12). Kein DOM.

import { buildCoefficients, type Coefficients } from "./ref/coefficients";
import { storedEnergy } from "./ref/energy";
import { maxStableDt } from "./ref/explicit";
import type { ConductionProblem, Grid } from "./ref/problem";
import { stepRkl2Balanced } from "./ref/rkl2";
import {
  DEFAULT_T_REF,
  type EnergyReport,
  emptySupplied,
  type HeatSolver,
  type HeatSolverOptions,
  planTimeStep,
  type StepPlan,
  type SuppliedEnergy,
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

  step(count = 1): void {
    const plan = this._plan;
    if (!plan) throw new Error("Kein Zeitschritt gesetzt (setTimeStep aufrufen)");
    for (let n = 0; n < count; n++) {
      const r = stepRkl2Balanced(this.c, this.T, plan.dt, plan.stages);
      this.T = r.T;
      for (const key of Object.keys(this.sup) as (keyof SuppliedEnergy)[]) this.sup[key] += r.supplied[key];
      this._time += plan.dt;
      this._steps++;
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
