import { afterAll, beforeAll, describe, expect, it } from "vitest";
import exampleScene from "../../../../src/core/scene/examples/kupferstab.json?raw";
import { parseScene } from "../../../../src/core/scene/serialize";
import { summarizeAdapter } from "../../../../src/sim/gpu/detect";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { measureStepRate } from "../../../../src/sim/gpu/step-rate";
import { CpuRasterBackend, SceneCompiler } from "../../../../src/sim/raster/compiler";
import { requireDevice } from "../../helpers/gpu";

// Task_11: Messung „stationär lösen“ (Beispielszene Kupferstab, Kupfer/PVC/Aluminium/Edelstahl, fester
// Heizkörper, Robin ringsum) bei 512²–2048² und Kosten eines impliziten Schritts gegen RKL2 (für
// IMPLICIT_FROM). Akzeptanzkriterium: 1024² in < 2 s. Ergebnisse: Aufarbeitung Task_11, Abschnitt 8.

let device: GPUDevice;
let adapter: GPUAdapter;
beforeAll(async () => {
  ({ device, adapter } = await requireDevice());
});
afterAll(() => device?.destroy());

async function compiled(n: number) {
  const doc = parseScene(exampleScene);
  return new SceneCompiler(new CpuRasterBackend()).compile({ ...doc, grid: { nx: n, ny: n } });
}

describe("Stationär lösen und implizite Schritte (Messung)", () => {
  it("stationär 512²/1024²/2048² (Toleranz 1e-5 und 1e-6 = Interaktiv/Genau); 1024² < 2 s", async () => {
    const s = summarizeAdapter(adapter);
    console.log(`[steady] Adapter: ${s.vendor} / ${s.architecture}${s.isFallback ? " (Software)" : ""}`);
    const sizes = s.isFallback ? [256, 512] : [512, 1024, 2048];
    for (const n of sizes) {
      const c = await compiled(n);
      const gpu = GpuHeatSolver.create(device, c.problem, { tRef: c.tRef });
      for (const tol of [1e-5, 1e-6]) {
        gpu.setTemperature(c.T0);
        await device.queue.onSubmittedWorkDone();
        const r = await gpu.solveSteady({ tol });
        console.log(
          `[steady] ${n}², tol ${tol}: ${r.iterations} Iterationen, η ${r.eta.toExponential(2)}, ${r.ms.toFixed(0)} ms`,
        );
        expect(r.converged).toBe(true);
        if (n === 1024 && !s.isFallback) expect(r.ms).toBeLessThan(2000);
      }
      gpu.destroy();
    }
  }, 600_000);

  it("Kosten eines impliziten Schritts gegen eine RKL2-Stufe (Kostengleichheit)", async () => {
    const s = summarizeAdapter(adapter);
    const sizes = s.isFallback ? [256] : [512, 1024];
    for (const n of sizes) {
      const stage = await measureStepRate(device, n, {
        stepsPerSubmit: s.isFallback ? 10 : 200,
        minDurationMs: 800,
      });
      const tStage = 1 / stage.sweepsPerSecond;
      const c = await compiled(n);
      const gpu = GpuHeatSolver.create(device, c.problem, { tRef: c.tRef });
      gpu.setTemperature(c.T0);
      gpu.setLinearTolerance(1e-5);
      const out: string[] = [];
      for (const f of [300, 3000, 30000]) {
        gpu.setTimeStep(gpu.dtPos * f, "implicit");
        gpu.step(2);
        await device.queue.onSubmittedWorkDone();
        const steps = s.isFallback ? 2 : 10;
        const t0 = performance.now();
        gpu.step(steps);
        await device.queue.onSubmittedWorkDone();
        const tStep = (performance.now() - t0) / 1000 / steps;
        await gpu.readEnergy();
        const st = gpu.latestSolverStats();
        // RKL2 mit gleichen Kosten: s = tStep/tStage Stufen → τ = Δt_pos·(s² + s − 2)/4
        const sEq = tStep / tStage;
        out.push(
          `τ = ${f}·Δt_pos: ${(tStep * 1000).toFixed(2)} ms/Schritt (${(st.iterations / Math.max(1, st.solves)).toFixed(1)} It.), RKL2 gleich teuer bei s ≈ ${sEq.toFixed(0)} → τ ≈ ${((sEq * sEq + sEq - 2) / 4).toFixed(0)}·Δt_pos`,
        );
      }
      console.log(`[implizit] ${n}², RKL2-Stufe ${(tStage * 1e6).toFixed(1)} µs:\n  ${out.join("\n  ")}`);
      gpu.destroy();
    }
  }, 600_000);
});
