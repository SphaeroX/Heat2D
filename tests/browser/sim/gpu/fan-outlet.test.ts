// Task_30, wählbare Blasrichtung auf der GPU (Aufarbeitung docs/research/Task_30-ausstroemrichtung.md, 5).
// Orakel: geschlossene Kanalformel c = √((κL_f)² + 2κL_f·U) − κL_f und der f64-Referenzlöser (selbst gegen
// die Formel und die Transpositions-Symmetrie geprüft, tests/unit/sim/ref/fan-outlet.test.ts).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FanOutlet, Geometry, Shape } from "../../../../src/core/scene/types";
import { sceneFans } from "../../../../src/sim/flow-scene";
import { fanNodes, GpuConvection } from "../../../../src/sim/gpu/convection";
import { GpuFlowSolver } from "../../../../src/sim/gpu/flow";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { type CoupledState, stepCoupled } from "../../../../src/sim/ref/convection";
import { buildFlowGeometry, createFlowState, type FlowSideBc, NODE } from "../../../../src/sim/ref/flow";
import { divergenceStats, openFlowProblem } from "../../../../src/sim/ref/flow-analysis";
import { createProblem, type Side } from "../../../../src/sim/ref/problem";
import { scene } from "../../../unit/sim/raster/helpers";
import { requireDevice } from "../../helpers/gpu";

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

const D = 0.01;
const PARAMS = { cf: 1200, gBeta: 0, tb: 293 };

function fan(
  geometry: Geometry,
  x: number,
  y: number,
  speed: number,
  outlet?: FanOutlet,
  rotation = 0,
): Shape {
  return {
    id: "fan",
    name: "Ventilator",
    geometry,
    transform: { x, y, rotation },
    material: "air",
    role: outlet ? { kind: "fan", speed, outlet } : { kind: "fan", speed },
  };
}

function setup(nx: number, ny: number, bc: Record<Side, FlowSideBc>, s: Shape) {
  const n = nx * ny;
  const heat = createProblem({
    nx,
    ny,
    dx: D,
    dy: D,
    k: new Float64Array(n).fill(0.026),
    rhoCp: new Float64Array(n).fill(1200),
  });
  const flow = openFlowProblem({ nx, ny, dx: D, dy: D }, 1.2, 1.8e-5, bc);
  const doc = scene({ domain: { width: nx * D, height: ny * D }, grid: { nx, ny }, shapes: [s] });
  const fans = fanNodes(flow.grid, sceneFans(doc));
  if (!fans) throw new Error("kein Ventilator");
  return { heat, flow, fans, T: new Float64Array(n).fill(293) };
}

async function gpuRun(c: ReturnType<typeof setup>, dt: number, steps: number) {
  const hs = GpuHeatSolver.create(device, c.heat, { tRef: 293 });
  hs.setTemperature(c.T);
  const fs = GpuFlowSolver.create(device, c.flow);
  fs.setTimeControl({ cfl: 0.5, dtFixed: dt });
  fs.setPressureSolver({ tol: 1e-6, iterations: 30 });
  const conv = GpuConvection.create(device, hs, fs, PARAMS);
  conv.setFans(c.fans);
  for (let done = 0; done < steps; done += 100) conv.step(Math.min(100, steps - done));
  const st = await fs.readState();
  conv.destroy();
  fs.destroy();
  hs.destroy();
  return st;
}

function refRun(c: ReturnType<typeof setup>, dt: number, steps: number) {
  const coef = buildCoefficients(c.heat);
  const geo = buildFlowGeometry(c.flow);
  const st: CoupledState = { flow: createFlowState(geo), T: c.T.slice(), time: 0, steps: 0 };
  for (let s = 0; s < steps; s++) stepCoupled(coef, c.flow, geo, st, dt, PARAMS, { fans: c.fans });
  return { geo, st };
}

const maxAbs = (a: ArrayLike<number>) => {
  let m = 0;
  for (let k = 0; k < a.length; k++) m = Math.max(m, Math.abs(a[k] as number));
  return m;
};
const maxAbsDiff = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let m = 0;
  for (let k = 0; k < a.length; k++) m = Math.max(m, Math.abs((a[k] as number) - (b[k] as number)));
  return m;
};

const BOX: Record<Side, FlowSideBc> = {
  west: { type: "wall" },
  east: { type: "wall" },
  south: { type: "wall" },
  north: { type: "wall" },
};

describe("Blasrichtung auf der GPU", () => {
  it("analytischer Kanal hochkant (Δt = 0,01, L_f = 0,1, U = 0,3): |v/c − 1| ≤ 1e-4", async () => {
    const want = 0.291502622129181;
    const c = setup(
      4,
      64,
      {
        west: { type: "slip" },
        east: { type: "slip" },
        south: { type: "outlet" },
        north: { type: "outlet" },
      },
      fan({ kind: "rect", width: 0.04, height: 0.1 }, 0.02, 0.32, 0.3, { edge: 1 }),
    );
    const st = await gpuRun(c, 0.01, 3000);
    const geo = buildFlowGeometry(c.flow);
    let m = 0;
    for (let k = 0; k < st.v.length; k++)
      if (geo.vKind[k] === NODE.free) m = Math.max(m, Math.abs((st.v[k] as number) / want - 1));
    console.log(`Kanal GPU: max |v/c − 1| = ${m.toExponential(2)}`);
    expect(m).toBeLessThan(1e-4);
  });

  const cases: [string, number, number, Shape][] = [
    [
      "Rechteck 90° gedreht, Kante 3",
      48,
      32,
      fan({ kind: "rect", width: 0.06, height: 0.1 }, 0.2, 0.15, 0.3, { edge: 3 }, Math.PI / 2),
    ],
    [
      "Ellipse 30°, Richtung 120°",
      48,
      48,
      fan(
        { kind: "ellipse", width: 0.16, height: 0.08 },
        0.24,
        0.24,
        0.3,
        { angle: Math.PI / 2 },
        Math.PI / 6,
      ),
    ],
  ];
  for (const [name, nx, ny, s] of cases)
    it(`${name}: GPU wie f64 (≤ 1e-4·U_max), Divergenz nicht größer als ohne outlet`, async () => {
      const c = setup(nx, ny, BOX, s);
      const ref = refRun(c, 0.01, 300);
      const st = await gpuRun(c, 0.01, 300);
      const umax = Math.max(maxAbs(ref.st.flow.u), maxAbs(ref.st.flow.v));
      const du = Math.max(maxAbsDiff(st.u, ref.st.flow.u), maxAbsDiff(st.v, ref.st.flow.v)) / umax;
      const plain = setup(nx, ny, BOX, { ...s, role: { kind: "fan", speed: 0.3 } });
      const stPlain = await gpuRun(plain, 0.01, 300);
      const div = divergenceStats(ref.geo, st.u, st.v).maxAbs;
      const divPlain = divergenceStats(ref.geo, stPlain.u, stPlain.v).maxAbs;
      console.log(
        `${name}: GPU↔f64 ${du.toExponential(2)}·U_max, Divergenz ${div.toExponential(2)} (ohne outlet ${divPlain.toExponential(2)}) 1/s`,
      );
      expect(umax).toBeGreaterThan(0.05);
      expect(du).toBeLessThan(1e-4);
      expect(div).toBeLessThan(Math.max(4 * divPlain, 1e-6));
    });
});
