import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { GpuSensorProbe } from "../../../../src/sim/gpu/sensor-probe";
import { buildRadiationModel, radiationSources } from "../../../../src/sim/radiation/model";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { uIndex } from "../../../../src/sim/ref/flow";
import { createProblem } from "../../../../src/sim/ref/problem";
import {
  compileSensors,
  evaluateSensorsCpu,
  type SensorSpec,
  sensorParts,
} from "../../../../src/sim/sensors/program";
import { MAT, scene, shape } from "../../../unit/sim/raster/helpers";
import { requireDevice } from "../../helpers/gpu";

// Task_37: Anteile der Wärmestromsensoren (Enthalpiestrom, Strahlung) auf der GPU (f32) gegen die f64-Referenz
// (selbst gegen Poiseuille und die Zellbilanz geprüft, tests/unit/sim/sensors/flux-parts.test.ts).

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

const storage = (data: Float32Array) => {
  const b = device.createBuffer({
    size: Math.max(16, data.byteLength),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const m = new Float32Array(data.length);
  m.set(data);
  device.queue.writeBuffer(b, 0, m);
  return b;
};

describe("Wärmestromsensor-Anteile auf der GPU", () => {
  it("Enthalpiestrom im Kanal mit ungleichförmigem T = f64 (< 1e-4 relativ), Summe = Leitung + Enthalpie", async () => {
    const nx = 24;
    const ny = 12;
    const H = 0.03;
    const dx = 0.2 / nx;
    const dy = H / ny;
    const fu = new Float64Array((nx + 1) * ny);
    for (let j = 0; j < ny; j++) {
      const y = (j + 0.5) * dy;
      for (let i = 0; i <= nx; i++) fu[uIndex(nx, i, j)] = ((6 * 0.04 * y * (H - y)) / (H * H)) * dy;
    }
    const fv = new Float64Array(nx * (ny + 1));
    const problem = createProblem({
      nx,
      ny,
      dx,
      dy,
      k: 0.6,
      rhoCp: 4.2e6,
      bc: { west: { type: "dirichlet", T: 330 } },
    });
    const T = Float64Array.from({ length: nx * ny }, (_, p) => 300 + 12 * Math.sin(0.5 * (p % nx)) + (p % 5));
    const sensors: SensorSpec[] = [
      { kind: "heatFlux", x: 0.1, y: H / 2, length: H, angle: 0 },
      { kind: "heatFlux", x: 0.07, y: 0.012, length: 0.02, angle: 0.4 },
    ];
    const prog = compileSensors(sensors, problem.grid);
    const tRef = 300;
    const ref = evaluateSensorsCpu(prog, buildCoefficients(problem), T, undefined, {
      advection: { fu, fv, cf: 1200, tin: 310, tRef },
    });
    const solver = GpuHeatSolver.create(device, problem, { tRef });
    solver.setTemperature(T);
    const probe = new GpuSensorProbe(device);
    probe.setProgram(prog);
    const fl = storage(Float32Array.from([...fu, ...fv]));
    const enc = device.createCommandEncoder();
    const ticket = probe.encode(enc, { ...solver.sensorSource(), advection: { fl, cf: 1200, tin: 310 } });
    device.queue.submit([enc.finish()]);
    const out = ticket ? await probe.collect(ticket) : null;
    if (!out) throw new Error("kein Ergebnis");
    const g = sensorParts(out);
    const r = sensorParts(ref);
    if (!g || !r) throw new Error("Anteile fehlen");
    for (let k = 0; k < 2; k++) {
      const scale = Math.abs(r.advection[k] as number) + Math.abs(r.conduction[k] as number);
      expect(Math.abs((g.advection[k] as number) - (r.advection[k] as number))).toBeLessThan(1e-4 * scale);
      expect(Math.abs((out[k] as number) - (ref[k] as number))).toBeLessThan(1e-4 * scale);
      expect(g.radiation[k]).toBe(0);
    }
    probe.destroy();
    solver.destroy();
    fl.destroy();
  });

  it("Strahlungsanteil = f64 (< 1e-4 relativ)", async () => {
    const doc = {
      ...scene({
        grid: { nx: 32, ny: 32 },
        shapes: [
          shape({ kind: "rect", width: 0.1, height: 0.2 }, { x: 0.25, y: 0.5 }),
          shape({ kind: "rect", width: 0.1, height: 0.2 }, { x: 0.75, y: 0.5 }, { material: "steel" }),
        ],
      }),
      materials: {
        ...MAT,
        copper: { ...MAT.copper, emissivity: 0.9 },
        steel: { ...MAT.steel, emissivity: 0.6 },
      },
      radiation: {
        boundary: {
          west: { type: "reflective" as const },
          east: { type: "environment" as const, temperature: 280 },
          south: { type: "reflective" as const },
          north: { type: "reflective" as const },
        },
      },
    } as Parameters<typeof buildRadiationModel>[0];
    const model = buildRadiationModel(doc, { patchCells: 2, rays: 32 });
    if (!model) throw new Error("kein Modell");
    const n = 32 * 32;
    const T = Float64Array.from({ length: n }, (_, p) => (p % 32 < 16 ? 500 : 300));
    const J = radiationSources(model, T).J;
    const problem = createProblem({ nx: 32, ny: 32, dx: 1 / 32, dy: 1 / 32, k: 0.026, rhoCp: 1200 });
    const prog = compileSensors(
      [
        { kind: "heatFlux", x: 0.5, y: 0.5, length: 1, angle: 0 },
        { kind: "heatFlux", x: 0.25, y: 0.75, length: 0.3, angle: Math.PI / 2 },
      ],
      problem.grid,
      model,
    );
    const ref = sensorParts(
      evaluateSensorsCpu(prog, buildCoefficients(problem), T, undefined, { radiosity: J }),
    );
    const solver = GpuHeatSolver.create(device, problem, { tRef: 400 });
    solver.setTemperature(T);
    const probe = new GpuSensorProbe(device);
    probe.setProgram(prog);
    const jb = storage(Float32Array.from(J));
    const enc = device.createCommandEncoder();
    const ticket = probe.encode(enc, { ...solver.sensorSource(), radiosity: jb });
    device.queue.submit([enc.finish()]);
    const out = ticket ? await probe.collect(ticket) : null;
    const g = out ? sensorParts(out) : undefined;
    if (!g || !ref) throw new Error("Anteile fehlen");
    expect(Math.abs(ref.radiation[0] as number)).toBeGreaterThan(1);
    for (let k = 0; k < 2; k++)
      expect(Math.abs((g.radiation[k] as number) - (ref.radiation[k] as number))).toBeLessThan(
        1e-4 * Math.abs(ref.radiation[0] as number),
      );
    expect(g.advection[0]).toBe(0);
    probe.destroy();
    solver.destroy();
    jb.destroy();
  });
});
