import { rkl2MaxDt } from "../ref/rkl2";
import { twoMaterialScene } from "../scenes";
import type { StepPlan } from "../solver";
import { GpuHeatSolver } from "./heat-solver";

export interface StepRateResult {
  n: number;
  scheme: StepPlan["scheme"];
  stages: number;
  /** (Super-)Schritte je Sekunde Wanduhr */
  stepsPerSecond: number;
  /** Stufen-Durchläufe (Dispatches) je Sekunde */
  sweepsPerSecond: number;
  /** Zell-Aktualisierungen je Sekunde (n² · Durchläufe/s) */
  cellUpdatesPerSecond: number;
  /** simulierte Zeit je Sekunde Wanduhr (Testszene) */
  simSecondsPerSecond: number;
  steps: number;
  seconds: number;
}

export interface StepRateOptions {
  /** RKL2-Stufenzahl; fehlt sie, wird explizit bei Δt_pos gerechnet. */
  stages?: number;
  /** Schritte je Übermittlung (entspricht „Schritte je Bild“). */
  stepsPerSubmit?: number;
  /** Mindestmessdauer in ms. */
  minDurationMs?: number;
  now?: () => number;
}

/**
 * Misst den Durchsatz des GPU-Leitungslösers an der Zwei-Materialien-Testszene (n × n): Wanduhr über
 * mehrere Übermittlungen bis `queue.onSubmittedWorkDone()`, inklusive Dispatch- und Übermittlungskosten.
 */
export async function measureStepRate(
  device: GPUDevice,
  n: number,
  opts: StepRateOptions = {},
): Promise<StepRateResult> {
  const per = opts.stepsPerSubmit ?? 100;
  const minMs = opts.minDurationMs ?? 1000;
  const now = opts.now ?? (() => performance.now());
  const scene = twoMaterialScene(n);
  const solver = GpuHeatSolver.create(device, scene.problem, { tRef: scene.tRef });
  try {
    solver.setTemperature(scene.T0);
    const plan =
      opts.stages === undefined
        ? solver.setTimeStep(solver.dtPos, "explicit")
        : solver.setTimeStep(rkl2MaxDt(opts.stages, solver.dtPos), "rkl2");
    solver.step(per); // Aufwärmen (Pipeline-Kompilierung, Taktanhebung)
    await device.queue.onSubmittedWorkDone();
    let steps = 0;
    const t0 = now();
    let t1 = t0;
    while (t1 - t0 < minMs) {
      for (let k = 0; k < 4; k++) {
        solver.step(per);
        steps += per;
      }
      await device.queue.onSubmittedWorkDone();
      t1 = now();
    }
    const seconds = (t1 - t0) / 1000;
    const stepsPerSecond = steps / seconds;
    const sweepsPerSecond = stepsPerSecond * plan.stages;
    return {
      n,
      scheme: plan.scheme,
      stages: plan.stages,
      stepsPerSecond,
      sweepsPerSecond,
      cellUpdatesPerSecond: sweepsPerSecond * n * n,
      simSecondsPerSecond: stepsPerSecond * plan.dt,
      steps,
      seconds,
    };
  } finally {
    solver.destroy();
  }
}
