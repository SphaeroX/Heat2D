import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Sensor } from "../../../../src/core/scene/types";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { GpuSensorProbe, SENSOR_RING } from "../../../../src/sim/gpu/sensor-probe";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { solveSteady } from "../../../../src/sim/ref/implicit";
import { type ConductionProblem, createProblem } from "../../../../src/sim/ref/problem";
import { compileSensors, evaluateSensorsCpu } from "../../../../src/sim/sensors/program";
import { requireDevice } from "../../helpers/gpu";

// Task_09: GPU-Sensorauswertung (f32) gegen analytische Orakel und die f64-Referenz.

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

const th = (x: number, y: number): Sensor => ({ id: "T", name: "", kind: "thermometer", x, y });
const fl = (x: number, y: number, length: number, angle: number): Sensor => ({
  id: "Q",
  name: "",
  kind: "heatFlux",
  x,
  y,
  length,
  angle,
});
const ar = (x: number, y: number, width: number, height: number): Sensor => ({
  id: "M",
  name: "",
  kind: "areaMean",
  x,
  y,
  width,
  height,
});

async function gpuEval(problem: ConductionProblem, T: Float64Array, sensors: Sensor[], tRef = 293.15) {
  const solver = GpuHeatSolver.create(device, problem, { tRef });
  solver.setTemperature(T);
  const probe = new GpuSensorProbe(device);
  probe.setProgram(compileSensors(sensors, problem.grid));
  const enc = device.createCommandEncoder();
  const ticket = probe.encode(enc, solver.sensorSource());
  device.queue.submit([enc.finish()]);
  if (!ticket) throw new Error("kein Auftrag");
  const out = await probe.collect(ticket);
  probe.destroy();
  solver.destroy();
  if (!out) throw new Error("kein Ergebnis");
  return out;
}

function linearCase(nx: number, ny: number, W: number, H: number, a: number, b: number, c: number, k = 2) {
  const dx = W / nx;
  const dy = H / ny;
  const lin = (x: number, y: number) => a + b * x + c * y;
  const face = (n: number, f: (s: number) => number) => Float64Array.from({ length: n }, (_, s) => f(s));
  const problem = createProblem({
    nx,
    ny,
    dx,
    dy,
    k,
    rhoCp: 1e6,
    bc: {
      west: { type: "dirichlet", T: face(ny, (s) => lin(0, (s + 0.5) * dy)) },
      east: { type: "dirichlet", T: face(ny, (s) => lin(W, (s + 0.5) * dy)) },
      south: { type: "dirichlet", T: face(nx, (s) => lin((s + 0.5) * dx, 0)) },
      north: { type: "dirichlet", T: face(nx, (s) => lin((s + 0.5) * dx, H)) },
    },
  });
  const T = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) T[j * nx + i] = lin((i + 0.5) * dx, (j + 0.5) * dy);
  return { problem, T, lin, dx, dy };
}

describe("GPU-Sensoren gegen analytische Orakel", () => {
  it("Thermometer im linearen Feld: exakt interpoliert (f32: < 1e-6 · ΔT)", async () => {
    // Feld 280…340 K um T_ref = 293,15 K
    const { problem, T, lin, dx, dy } = linearCase(64, 48, 0.64, 0.48, 280, 60, 25);
    const sensors: Sensor[] = [];
    for (let k = 0; k < 50; k++) {
      sensors.push(
        th(dx / 2 + ((k * 0.6180339) % 1) * (0.64 - dx), dy / 2 + ((k * 0.4142135) % 1) * (0.48 - dy)),
      );
    }
    const out = await gpuEval(problem, T, sensors);
    let worst = 0;
    sensors.forEach((s, k) => {
      worst = Math.max(worst, Math.abs((out[k] as number) - lin(s.x, s.y)));
    });
    console.log(`Thermometer GPU: max. Abweichung ${worst.toExponential(2)} K`);
    expect(worst).toBeLessThan(1e-6 * 50);
  });

  it("Wärmestrom durch eine stationäre Zweischichtwand: < 0,5 % (erreicht ≤ 3e-5)", async () => {
    const nx = 120;
    const ny = 8;
    const L = 0.15;
    const H = 0.08;
    const dx = L / nx;
    const k = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) k[j * nx + i] = (i + 0.5) * dx < 0.1 ? 0.8 : 0.04;
    const problem = createProblem({
      nx,
      ny,
      dx,
      dy: H / ny,
      k,
      rhoCp: 1e6,
      bc: { west: { type: "dirichlet", T: 310 }, east: { type: "dirichlet", T: 270 } },
    });
    const { T } = solveSteady(buildCoefficients(problem), { tol: 1e-14 });
    const q = 40 / (0.1 / 0.8 + 0.05 / 0.04);
    const sensors = [
      fl(0.02, H / 2, H / 2, 0),
      fl(0.1, H / 2, H, 0),
      fl(0.13, 0.03, 0.02, 0),
      fl(0, H / 2, H, 0),
      fl(L, H / 2, H, 0),
    ];
    const expected = [(q * H) / 2, q * H, q * 0.02, q * H, q * H];
    const out = await gpuEval(problem, T, sensors, 290);
    expected.forEach((e, i) => {
      const rel = Math.abs((out[i] as number) / e - 1);
      console.log(`Wärmestrom ${i}: rel. Abweichung ${rel.toExponential(2)}`);
      expect(rel).toBeLessThan(5e-3);
      expect(rel).toBeLessThan(1e-4); // tatsächliche f32-Genauigkeit (Regressionsschutz)
    });
  });

  it("schräge Linien und Bereichsmittel: GPU = f64-Referenz (rel. < 1e-5) und Orakel", async () => {
    const kk = 3.5;
    const { problem, T, lin } = linearCase(80, 60, 0.4, 0.3, 300, 200, -150, kk);
    const sensors = [
      fl(0.2, 0.15, 0.1, 0.3),
      fl(0.2, 0.15, 0.1, 2.5),
      fl(0.31, 0.07, 0.05, -0.7),
      ar(0.2, 0.15, 0.1, 0.05),
      ar(0.0731, 0.0517, 0.0533, 0.0291),
      ar(0.5, 0.5, 0.01, 0.01), // außerhalb → NaN
      fl(1, 1, 0.1, 0), // außerhalb → NaN
    ];
    const out = await gpuEval(problem, T, sensors);
    const ref = evaluateSensorsCpu(compileSensors(sensors, problem.grid), buildCoefficients(problem), T);
    for (let i = 0; i < 5; i++) {
      expect(Math.abs((out[i] as number) - (ref[i] as number)), `Sensor ${i}`).toBeLessThan(
        1e-5 * Math.abs(ref[i] as number),
      );
    }
    const qn = (a: number) => (-kk * 200 * Math.cos(a) + kk * 150 * Math.sin(a)) * 0.1;
    expect(Math.abs((out[0] as number) / qn(0.3) - 1)).toBeLessThan(1e-5);
    expect(Math.abs((out[3] as number) - lin(0.2, 0.15))).toBeLessThan(1e-4);
    expect(out[5]).toBeNaN();
    expect(out[6]).toBeNaN();
  });

  it("Ring: höchstens SENSOR_RING offene Aufträge, danach null; nach dem Lesen wieder frei", async () => {
    const { problem, T } = linearCase(16, 16, 0.1, 0.1, 300, 10, 10);
    const solver = GpuHeatSolver.create(device, problem);
    solver.setTemperature(T);
    const probe = new GpuSensorProbe(device);
    probe.setProgram(compileSensors([th(0.05, 0.05)], problem.grid));
    const enc = device.createCommandEncoder();
    const tickets = Array.from({ length: SENSOR_RING + 1 }, () => probe.encode(enc, solver.sensorSource()));
    device.queue.submit([enc.finish()]);
    expect(tickets.slice(0, SENSOR_RING).every((t) => t !== null)).toBe(true);
    expect(tickets[SENSOR_RING]).toBeNull();
    const vals = await Promise.all(tickets.slice(0, SENSOR_RING).map((t) => probe.collect(t as never)));
    expect(vals.every((v) => v !== null && Math.abs((v[0] as number) - (300 + 0.5 + 0.5)) < 1e-4)).toBe(true);
    const enc2 = device.createCommandEncoder();
    expect(probe.encode(enc2, solver.sensorSource())).not.toBeNull();
    device.queue.submit([enc2.finish()]);
    probe.destroy();
    solver.destroy();
  });
});

describe("GPU-Anemometer (Task_15)", () => {
  it("stimmt mit der f64-Referenz überein (Betrag und Richtung), ohne Strömung 0", async () => {
    const nx = 24;
    const ny = 16;
    const problem = createProblem({
      nx,
      ny,
      dx: 0.01,
      dy: 0.01,
      k: new Float64Array(nx * ny).fill(1),
      rhoCp: new Float64Array(nx * ny).fill(1),
    });
    // glattes Wirbelfeld auf dem MAC-Gitter
    const u = Float32Array.from({ length: (nx + 1) * ny }, (_, k) => {
      const i = k % (nx + 1);
      const j = Math.floor(k / (nx + 1));
      return 0.3 * Math.sin((Math.PI * i) / nx) * Math.cos((Math.PI * (j + 0.5)) / ny);
    });
    const v = Float32Array.from({ length: nx * (ny + 1) }, (_, k) => {
      const i = k % nx;
      const j = Math.floor(k / nx);
      return -0.2 * Math.cos((Math.PI * (i + 0.5)) / nx) * Math.sin((Math.PI * j) / ny);
    });
    const mk = (d: Float32Array) => {
      const b = device.createBuffer({
        size: d.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      device.queue.writeBuffer(b, 0, d);
      return b;
    };
    const ub = mk(u);
    const vb = mk(v);
    const sensors: Sensor[] = [
      { id: "U1", name: "", kind: "anemometer", x: 0.05, y: 0.04 },
      { id: "U2", name: "", kind: "anemometer", x: 0.173, y: 0.121 },
      { id: "U3", name: "", kind: "anemometer", x: 0.002, y: 0.159 },
    ];
    const solver = GpuHeatSolver.create(device, problem, { tRef: 293.15 });
    const probe = new GpuSensorProbe(device);
    const prog = compileSensors(sensors, problem.grid);
    probe.setProgram(prog);
    const run = async (withFlow: boolean) => {
      const enc = device.createCommandEncoder();
      const src = solver.sensorSource();
      const ticket = probe.encode(enc, withFlow ? { ...src, u: ub, v: vb } : src);
      device.queue.submit([enc.finish()]);
      if (!ticket) throw new Error("kein Auftrag");
      const out = await probe.collect(ticket);
      if (!out) throw new Error("kein Ergebnis");
      return out;
    };
    const g = await run(true);
    const ref = evaluateSensorsCpu(prog, buildCoefficients(problem), new Float64Array(nx * ny), {
      u: Float64Array.from(u),
      v: Float64Array.from(v),
    });
    for (let k = 0; k < sensors.length; k++) {
      expect(Math.abs((g[k] as number) - (ref[k] as number))).toBeLessThan(1e-6);
      expect(Math.abs((g.aux?.[k] as number) - (ref.aux?.[k] as number))).toBeLessThan(1e-5);
    }
    const z = await run(false);
    expect([...z].slice(0, 3)).toEqual([0, 0, 0]);
    probe.destroy();
    solver.destroy();
    ub.destroy();
    vb.destroy();
  });
});
