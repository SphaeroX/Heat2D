// Task_39: Partikelkraft in der GPU-Strömung (dritte Komponente des Ventilatorpuffers). Orakel: der f64-
// Referenzlöser mit derselben Kraft (stepCoupled, particleForce), der Gesamtimpuls der Kraft (Σ f·m·Δt = J,
// tests/unit/sim/particles/coupling.test.ts) und die Lage der Wirkung (Strömung in Kraftrichtung am Ort).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GpuConvection } from "../../../../src/sim/gpu/convection";
import { GpuFlowSolver } from "../../../../src/sim/gpu/flow";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { ParticleCoupling } from "../../../../src/sim/particles/coupling";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { type CoupledState, stepCoupled } from "../../../../src/sim/ref/convection";
import { buildFlowGeometry, createFlowState, type FlowSideBc } from "../../../../src/sim/ref/flow";
import { openFlowProblem } from "../../../../src/sim/ref/flow-analysis";
import { createProblem, type Side } from "../../../../src/sim/ref/problem";
import { requireDevice } from "../../helpers/gpu";

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

const D = 0.01;
const PARAMS = { cf: 1200, gBeta: 0, tb: 293 };
const BOX: Record<Side, FlowSideBc> = {
  west: { type: "wall" },
  east: { type: "wall" },
  south: { type: "wall" },
  north: { type: "wall" },
};

describe("Partikelkraft auf der GPU", () => {
  it("GPU wie f64 (≤ 1e-4·U_max), Strömung in Kraftrichtung am Ort", async () => {
    const nx = 32;
    const ny = 24;
    const n = nx * ny;
    const heat = createProblem({
      nx,
      ny,
      dx: D,
      dy: D,
      k: new Float64Array(n).fill(0.026),
      rhoCp: new Float64Array(n).fill(1200),
    });
    const flow = openFlowProblem({ nx, ny, dx: D, dy: D }, 1.2, 1.8e-5, BOX);
    const c = new ParticleCoupling({ nx, ny, dx: D, dy: D });
    // Impuls eines Partikels (4 mm) nach +x, Mitte des Gebiets
    c.momentum(0.163, 0.117, 2e-7, 0, 4e-3);
    const dt = 0.01;
    const f = c.force(1.2, 0.2);
    if (!f) throw new Error("keine Kraft");
    const steps = 20;
    // f64
    const coef = buildCoefficients(heat);
    const geo = buildFlowGeometry(flow);
    const st: CoupledState = {
      flow: createFlowState(geo),
      T: new Float64Array(n).fill(293),
      time: 0,
      steps: 0,
    };
    for (let s = 0; s < steps; s++) stepCoupled(coef, flow, geo, st, dt, PARAMS, { particleForce: f });
    // GPU
    const hs = GpuHeatSolver.create(device, heat, { tRef: 293 });
    hs.setTemperature(new Float64Array(n).fill(293));
    const fs = GpuFlowSolver.create(device, flow);
    fs.setTimeControl({ cfl: 0.5, dtFixed: dt });
    fs.setPressureSolver({ tol: 1e-6, iterations: 30 });
    const conv = GpuConvection.create(device, hs, fs, PARAMS);
    conv.setParticleForce(f);
    conv.step(steps);
    const g = await fs.readState();
    conv.destroy();
    fs.destroy();
    hs.destroy();
    let umax = 0;
    let du = 0;
    for (let k = 0; k < g.u.length; k++) {
      umax = Math.max(umax, Math.abs(st.flow.u[k] as number));
      du = Math.max(du, Math.abs((g.u[k] as number) - (st.flow.u[k] as number)));
    }
    for (let k = 0; k < g.v.length; k++)
      du = Math.max(du, Math.abs((g.v[k] as number) - (st.flow.v[k] as number)));
    console.log(
      `Partikelkraft GPU↔f64: ${(du / umax).toExponential(2)}·U_max, U_max ${umax.toExponential(2)} m/s`,
    );
    expect(umax).toBeGreaterThan(0);
    expect(du / umax).toBeLessThan(1e-4);
    // am Ort (u-Knoten i = 16, j = 11) strömt es nach +x
    expect(st.flow.u[11 * (nx + 1) + 16] as number).toBeGreaterThan(0);
  });
});
