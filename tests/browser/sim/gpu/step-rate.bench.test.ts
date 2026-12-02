import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { summarizeAdapter } from "../../../../src/sim/gpu/detect";
import { measureStepRate } from "../../../../src/sim/gpu/step-rate";
import { requireDevice } from "../../helpers/gpu";

// Messung der Teilschrittrate (Task_03). Gibt Adapter und Raten aus; Ergebnisse stehen in
// docs/architecture.md ("Messwerte") und Roadmap/README.md. Prüft nur Plausibilität, keine Sollwerte.

let device: GPUDevice;
let adapter: GPUAdapter;
beforeAll(async () => {
  ({ device, adapter } = await requireDevice());
});
afterAll(() => device?.destroy());

describe("Teilschrittrate des Platzhalter-Kernels", () => {
  it("misst 256², 512², 1024²", async () => {
    const s = summarizeAdapter(adapter);
    console.log(
      `[step-rate] Adapter: ${s.vendor} / ${s.architecture} ${s.description}${s.isFallback ? " (Software)" : ""}`,
    );
    for (const n of [256, 512, 1024]) {
      for (const per of [100, 1000]) {
        const r = await measureStepRate(device, n, { stepsPerSubmit: per, minDurationMs: 1500 });
        console.log(
          `[step-rate] ${n}², ${per} Teilschritte/Übermittlung: ${Math.round(r.stepsPerSecond)} Schritte/s, ${(r.cellUpdatesPerSecond / 1e9).toFixed(2)} GZellen/s (${r.steps} Schritte in ${r.seconds.toFixed(2)} s)`,
        );
        expect(r.stepsPerSecond).toBeGreaterThan(0);
        expect(r.steps).toBeGreaterThanOrEqual(4 * per);
      }
    }
  }, 180_000);
});
