import { hotSpotField } from "../initial";
import { DiffusionField } from "./diffusion-field";

export interface StepRateResult {
  n: number;
  steps: number;
  seconds: number;
  stepsPerSecond: number;
  /** Zell-Aktualisierungen pro Sekunde (n² · Schritte/s). */
  cellUpdatesPerSecond: number;
}

export interface StepRateOptions {
  /** Teilschritte je Übermittlung (entspricht „Teilschritte je Bild“). */
  stepsPerSubmit?: number;
  /** Mindestmessdauer in ms. */
  minDurationMs?: number;
  now?: () => number;
}

/**
 * Misst die Teilschrittrate des Platzhalter-Kernels für ein n×n-Feld: Wanduhrzeit über mehrere
 * Übermittlungen bis `queue.onSubmittedWorkDone()`; enthält damit Dispatch- und Übermittlungskosten.
 */
export async function measureStepRate(
  device: GPUDevice,
  n: number,
  opts: StepRateOptions = {},
): Promise<StepRateResult> {
  const per = opts.stepsPerSubmit ?? 100;
  const minMs = opts.minDurationMs ?? 1000;
  const now = opts.now ?? (() => performance.now());
  const field = DiffusionField.create(device, { nx: n, ny: n, alpha: 0.2 });
  try {
    field.upload(hotSpotField(n, n, { radiusCells: n / 16, deltaT: 50 }));
    field.step(per); // Aufwärmen (Pipeline-Kompilierung, Taktanhebung)
    await device.queue.onSubmittedWorkDone();
    let steps = 0;
    const t0 = now();
    let t1 = t0;
    while (t1 - t0 < minMs) {
      // mehrere Übermittlungen in der Warteschlange halten, dann synchronisieren
      for (let k = 0; k < 4; k++) {
        field.step(per);
        steps += per;
      }
      await device.queue.onSubmittedWorkDone();
      t1 = now();
    }
    const seconds = (t1 - t0) / 1000;
    const stepsPerSecond = steps / seconds;
    return { n, steps, seconds, stepsPerSecond, cellUpdatesPerSecond: stepsPerSecond * n * n };
  } finally {
    field.destroy();
  }
}
