import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { summarizeAdapter } from "../../../../src/sim/gpu/detect";
import { measureStepRate } from "../../../../src/sim/gpu/step-rate";
import { requireDevice } from "../../helpers/gpu";

// Durchsatzmessung des GPU-Leitungslösers (Task_05, Zwei-Materialien-Testszene). Gibt Adapter und
// Raten aus; Ergebnisse stehen in docs/architecture.md ("Messwerte") und Roadmap/README.md.
// Prüft nur Plausibilität, keine Sollwerte. Software-Adapter: nur 512² (2048² dauert dort zu lange).

let device: GPUDevice;
let adapter: GPUAdapter;
beforeAll(async () => {
  ({ device, adapter } = await requireDevice());
});
afterAll(() => device?.destroy());

describe("Durchsatz GPU-Leitungslöser", () => {
  it("misst 512², 1024², 2048² explizit und RKL2 (s = 10)", async () => {
    const s = summarizeAdapter(adapter);
    console.log(
      `[step-rate] Adapter: ${s.vendor} / ${s.architecture} ${s.description}${s.isFallback ? " (Software)" : ""}`,
    );
    const sizes = s.isFallback ? [512] : [512, 1024, 2048];
    for (const n of sizes) {
      for (const stages of [undefined, 10]) {
        const per = stages ? 100 : 1000;
        const r = await measureStepRate(device, n, {
          stages,
          stepsPerSubmit: s.isFallback ? per / 100 : per,
          minDurationMs: 1500,
        });
        console.log(
          `[step-rate] ${n}², ${r.scheme}${stages ? ` s=${r.stages}` : ""}: ${Math.round(r.stepsPerSecond)} Schritte/s, ${Math.round(r.sweepsPerSecond)} Durchläufe/s, ${(r.cellUpdatesPerSecond / 1e9).toFixed(2)} GZellen/s, ${r.simSecondsPerSecond.toFixed(2)} s simuliert/s`,
        );
        expect(r.stepsPerSecond).toBeGreaterThan(0);
        expect(r.sweepsPerSecond).toBeCloseTo(r.stepsPerSecond * r.stages, 6);
      }
    }
  }, 300_000);
});
