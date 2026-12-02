import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { summarizeAdapter } from "../../../../src/sim/gpu/detect";
import { GpuFlowSolver } from "../../../../src/sim/gpu/flow";
import { MODES } from "../../../../src/sim/modes";
import { openFlowProblem } from "../../../../src/sim/ref/flow-analysis";
import { requireDevice } from "../../helpers/gpu";

// Durchsatz des GPU-Strömungslösers (Task_13): Teilschritte je Sekunde (Hohlraum mit bewegtem Deckel,
// singulärer Druck) je Modus. Gibt Adapter und Raten aus; Ergebnisse in docs/architecture.md
// („Messwerte Strömung“). Prüft nur Plausibilität. Software-Adapter: nur 128².

let device: GPUDevice;
let adapter: GPUAdapter;
beforeAll(async () => {
  ({ device, adapter } = await requireDevice());
});
afterAll(() => device?.destroy());

describe("Durchsatz GPU-Strömung", () => {
  it("misst 256², 512², 1024² in den Modi Interaktiv und Genau", async () => {
    const s = summarizeAdapter(adapter);
    console.log(
      `[flow-rate] Adapter: ${s.vendor} / ${s.architecture} ${s.description}${s.isFallback ? " (Software)" : ""}`,
    );
    const sizes = s.isFallback ? [128] : [256, 512, 1024];
    for (const n of sizes) {
      for (const mode of ["interactive", "accurate"] as const) {
        const cfg = MODES[mode].flow;
        const h = 1 / n;
        const gpu = GpuFlowSolver.create(
          device,
          openFlowProblem({ nx: n, ny: n, dx: h, dy: h }, 1, 1e-3, {
            west: { type: "wall" },
            east: { type: "wall" },
            south: { type: "wall" },
            north: { type: "wall", velocity: 1 },
          }),
        );
        gpu.setTimeControl({ cfl: cfg.cfl });
        gpu.setPressureSolver({ tol: cfg.pressureTol, iterations: cfg.pressureIterations });
        const batch = s.isFallback ? 5 : 50;
        gpu.step(batch);
        await gpu.readClock();
        const t0 = performance.now();
        let steps = 0;
        while (performance.now() - t0 < 1500) {
          gpu.step(batch);
          await gpu.readClock();
          steps += batch;
        }
        const sec = (performance.now() - t0) / 1000;
        const sps = steps / sec;
        const c = await gpu.readClock();
        const st = await gpu.readPressureStats();
        console.log(
          `[flow-rate] ${n}², ${mode}: ${sps.toFixed(0)} Teilschritte/s (${((1000 * sec) / steps).toFixed(2)} ms), ${((sps * n * n) / 1e6).toFixed(1)} M Zell-Schritte/s, Druck-CG ${(st.iterations / st.solves).toFixed(1)} It./Schritt (η_max ${st.worstEta.toExponential(1)}, verfehlt ${st.failed}/${st.solves}), Δt ${c.dt.toExponential(2)} s`,
        );
        expect(c.failed).toBe(false);
        expect(sps).toBeGreaterThan(0);
        gpu.destroy();
      }
    }
  }, 300_000);
});
