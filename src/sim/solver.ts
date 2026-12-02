// Gemeinsame Löserschnittstelle Wärmeleitung für GPU (WGSL, f32) und CPU (f64-Referenz).
// Schema: docs/research/Task_04-referenzloeser-waermeleitung.md, Zeitverfahren und Bilanz:
// docs/research/Task_05-gpu-waermeleitung-rkl2.md. Kein DOM.

import { StabilityError } from "./ref/explicit";
import type { ConductionProblem, Grid } from "./ref/problem";
import { rkl2Stages, type SuppliedEnergy } from "./ref/rkl2";

export type { SuppliedEnergy };

/** Gewünschtes Zeitverfahren; "auto" = explizit bis Δt_pos, darüber RKL2. */
export type TimeScheme = "auto" | "explicit" | "rkl2";

export interface StepPlan {
  /** Länge eines (Super-)Schritts, s */
  dt: number;
  scheme: "explicit" | "rkl2";
  /** Stufen (Operator-Auswertungen) je Schritt; explizit 1 */
  stages: number;
  /** zellweise Positivitätsgrenze min Cap_p/D_p, s */
  dtPos: number;
}

/** Relativer Spielraum gegen Rundung, wenn Δt genau aus Δt_pos berechnet wurde. */
const DT_SLACK = 1e-12;

/** Wählt Verfahren und Stufenzahl für einen Schritt der Länge dt (Aufarbeitung Task_05, 2.3). */
export function planTimeStep(dt: number, dtPos: number, scheme: TimeScheme = "auto"): StepPlan {
  if (!(dt > 0 && Number.isFinite(dt))) throw new RangeError(`Δt = ${dt} muss endlich und > 0 sein`);
  const explicitOk = dt <= dtPos * (1 + DT_SLACK);
  if (scheme === "explicit" && !explicitOk) throw new StabilityError(dt, dtPos);
  if (scheme === "explicit" || (scheme === "auto" && explicitOk)) {
    return { dt, scheme: "explicit", stages: 1, dtPos };
  }
  return { dt, scheme: "rkl2", stages: rkl2Stages(dt, dtPos), dtPos };
}

/** Energiebilanz seit dem letzten Setzen von Temperatur oder Problem (pro m Tiefe). */
export interface EnergyReport {
  /** simulierte Zeit, s */
  time: number;
  steps: number;
  /** gespeicherte Energie der freien Zellen Σ Cap_p (T_p − T_ref), J/m */
  stored: number;
  /** Änderung der gespeicherten Energie seit dem Zurücksetzen, J/m */
  storedChange: number;
  /** zugeführte Energie je Term seit dem Zurücksetzen, J/m */
  supplied: SuppliedEnergy;
  /** storedChange − supplied.total, J/m (ideal 0) */
  imbalance: number;
}

export interface HeatSolverOptions {
  /** Bezugstemperatur der Differenzform, K (Standard 293,15 K) */
  tRef?: number;
}

export const DEFAULT_T_REF = 293.15;

export interface HeatSolver {
  readonly backend: "cpu" | "gpu";
  readonly grid: Grid;
  /** Bezugstemperatur, K */
  readonly tRef: number;
  /** zellweise explizite Grenze des aktuellen Problems, s */
  readonly dtPos: number;
  readonly plan: StepPlan | null;
  /** simulierte Zeit seit dem letzten Setzen von Temperatur/Problem, s */
  readonly time: number;
  readonly stepCount: number;
  /**
   * Setzt Stoffwerte, Randbedingungen und feste Zellen. Bei gleichem Gitter bleibt das
   * Temperaturfeld erhalten (feste Zellen werden auf T_fix gesetzt), sonst gilt T = T_ref.
   * Setzt Zeit, Schrittzahl und Bilanz zurück; ein gesetzter Zeitschritt wird neu geplant.
   */
  setProblem(problem: ConductionProblem): void;
  /** Absolutes Temperaturfeld in K (Länge nx·ny); feste Zellen werden auf T_fix gesetzt. */
  setTemperature(T: ArrayLike<number>): void;
  setTimeStep(dt: number, scheme?: TimeScheme): StepPlan;
  /** Führt `count` Schritte der geplanten Länge aus (GPU: nur kodiert/übermittelt, kein Readback). */
  step(count?: number): void;
  /** Absolutes Temperaturfeld in K. */
  readTemperature(): Promise<Float64Array>;
  readEnergy(): Promise<EnergyReport>;
  destroy(): void;
}

export function emptySupplied(): SuppliedEnergy {
  return { west: 0, east: 0, south: 0, north: 0, source: 0, fixed: 0, total: 0 };
}
