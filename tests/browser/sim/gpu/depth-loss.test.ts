import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { createProblem } from "../../../../src/sim/ref/problem";
import { RefHeatSolver } from "../../../../src/sim/ref-solver";
import { requireDevice } from "../../helpers/gpu";
import { maxDiff } from "../../helpers/scenarios";

// Wärmeverlust in die Tiefe (Task_36) auf der GPU. Orakel: f64-Referenzlöser (selbst gegen Rippe/cosh und
// exponentielle Abkühlung geprüft, tests/unit/sim/ref/depth-loss.test.ts); Kriterium wie Task_05/11.

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

const nx = 40;
const ny = 24;
const n = nx * ny;

function problem(depth = true) {
  return createProblem({
    nx,
    ny,
    dx: 0.0025,
    dy: 0.0025,
    k: Float64Array.from({ length: n }, (_, p) => (p % nx < 20 ? 200 : 15)),
    rhoCp: Float64Array.from({ length: n }, (_, p) => (p % nx < 20 ? 2.4e6 : 3.9e6)),
    q: Float64Array.from({ length: n }, (_, p) => (p === 12 * nx + 30 ? 4e6 : 0)),
    bc: { west: { type: "dirichlet", T: 360 }, north: { type: "robin", h: 8, Tinf: 290 } },
    ...(depth ? { depthLoss: { hv: (2 * 15) / 0.003, Tinf: 285 } } : {}),
  });
}

const T0 = Float64Array.from({ length: n }, (_, p) => 300 + (p % 7));
const DT_MAX = 75;

describe("Tiefenverlust auf der GPU gegen f64", () => {
  it.each(["rkl2", "implicit"] as const)("%s: Feld < 1e-4·ΔT, Bilanzposten depth wie f64", async (scheme) => {
    const pr = problem();
    const gpu = GpuHeatSolver.create(device, pr, { tRef: 300 });
    const ref = new RefHeatSolver(pr, { tRef: 300 });
    gpu.setLinearTolerance(1e-6);
    gpu.implicitIterations = 40;
    ref.setLinearTolerance(1e-12);
    const dt = scheme === "rkl2" ? ref.dtPos * 27 : ref.dtPos * 3000;
    for (const s of [gpu, ref]) {
      s.setTemperature(T0);
      expect(s.setTimeStep(dt, scheme).scheme).toBe(scheme);
      s.step(scheme === "rkl2" ? 40 : 6);
    }
    expect(gpu.dtPos).toBeCloseTo(ref.dtPos, 12);
    const err = maxDiff(await gpu.readTemperature(), await ref.readTemperature());
    expect(err).toBeLessThan(1e-4 * DT_MAX);
    const eg = await gpu.readEnergy();
    const er = await ref.readEnergy();
    expect(er.supplied.depth).toBeLessThan(0);
    expect(Math.abs((eg.supplied.depth as number) / (er.supplied.depth as number) - 1)).toBeLessThan(1e-3);
    expect(Math.abs(eg.imbalance)).toBeLessThan(1e-4 * Math.abs(eg.supplied.depth as number));
    gpu.destroy();
  });

  it("stationär lösen mit Tiefenverlust = f64", async () => {
    const pr = problem();
    const gpu = GpuHeatSolver.create(device, pr, { tRef: 300 });
    const ref = new RefHeatSolver(pr, { tRef: 300 });
    const r = await gpu.solveSteady({ tol: 1e-6 });
    expect(r.converged).toBe(true);
    await ref.solveSteady({ tol: 1e-12 });
    expect(maxDiff(await gpu.readTemperature(), await ref.readTemperature())).toBeLessThan(1e-4 * DT_MAX);
    gpu.destroy();
  });

  it("Abschalten über setProblem: wieder bitgleich zum Problem ohne Tiefenverlust", async () => {
    const gpu = GpuHeatSolver.create(device, problem(), { tRef: 300 });
    gpu.setProblem(problem(false));
    const plain = GpuHeatSolver.create(device, problem(false), { tRef: 300 });
    for (const s of [gpu, plain]) {
      s.setTemperature(T0);
      s.setTimeStep(s.dtPos * 27, "rkl2");
      s.step(20);
    }
    const a = await gpu.readTemperature();
    const b = await plain.readTemperature();
    expect(maxDiff(a, b)).toBe(0);
    expect((await gpu.readEnergy()).supplied.depth).toBeUndefined();
    gpu.destroy();
    plain.destroy();
  });
});
