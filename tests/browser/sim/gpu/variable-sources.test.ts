import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { brushSources, combineSources } from "../../../../src/sim/dynamics";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { GpuRadiation } from "../../../../src/sim/gpu/radiation";
import { createProblem } from "../../../../src/sim/ref/problem";
import { RefHeatSolver } from "../../../../src/sim/ref-solver";
import { requireDevice } from "../../helpers/gpu";
import { maxDiff } from "../../helpers/scenarios";

// Task_35: Thermistor, Zeitprofil und Wärmetropfer auf der GPU. Orakel ist der f64-Referenzlöser mit
// `combineSources` (selbst gegen die Einknoten-Lösung geprüft, tests/unit/sim/cpu/thermistor-cpu.test.ts).

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

const nx = 30;
const ny = 20;
const n = nx * ny;
const dx = 0.01;

function setup() {
  const pr = createProblem({ nx, ny, dx, dy: dx, k: 1, rhoCp: 1e6 });
  const T = Float64Array.from({ length: n }, (_, p) => 300 + (p % 13) * 0.5);
  const cells = Int32Array.from({ length: n }, (_, p) =>
    p % 5 === 0 ? 0 : p % 5 === 1 ? 1 : p % 5 === 2 ? 2 : -1,
  );
  const qV = Float64Array.from({ length: n }, (_, p) => (p % 5 < 3 ? 0.7 : 0));
  const u = Float64Array.of(0.3, 1, 1);
  // Quelle 0: PTC mit Profilfaktor, 1: NTC, 2: PTC mit Begrenzung (f* ≤ 0 bei hohen Zellen)
  const mod = {
    scale: Float64Array.of(0.6, 1, 1),
    alpha: Float64Array.of(-0.02, 0.03, -0.3),
    reference: Float64Array.of(301, 299, 302),
  };
  return { pr, T, cells, qV, u, mod };
}

describe("GpuRadiation: Thermistor und Wärmetropfer (Task_35)", () => {
  it("combine = f64-Zusammensetzung (A-Anteil bei α < 0, Begrenzung, Tropfer)", async () => {
    const { pr, T, cells, qV, u, mod } = setup();
    const heat = GpuHeatSolver.create(device, pr, { tRef: 300 });
    heat.setTemperature(T);
    const rad = new GpuRadiation(device, heat);
    rad.setHeaters(cells, qV, 3);
    rad.setControl(u);
    rad.setModulation(mod);
    const brush = brushSources(pr.grid, pr.fixed, { x: 0.15, y: 0.1, radius: 0.03, power: 12 });
    rad.setBrush(brush);
    const enc = device.createCommandEncoder();
    rad.encode(enc);
    device.queue.submit([enc.finish()]);
    const g = await rad.readSourcesForTest();
    const r = combineSources(n, { heaters: { cells, qV, u, ...mod }, brush, T });
    let clamped = 0;
    let withA = 0;
    for (let p = 0; p < n; p++) {
      expect(Math.abs((g.B[p] as number) - (r.B[p] as number))).toBeLessThan(1e-5);
      expect(Math.abs((g.A[p] as number) - (r.A[p] as number))).toBeLessThan(1e-7);
      if (cells[p] === 2 && (r.B[p] as number) === -0.7) clamped++;
      if ((r.A[p] as number) > 0) withA++;
    }
    expect(clamped).toBeGreaterThan(0);
    expect(withA).toBeGreaterThan(0);
    rad.setBrush(null);
    rad.setHeaters(null, null, 0);
    expect(heat.radiationActive).toBe(false);
    rad.destroy();
    heat.destroy();
  });

  it("Bilder mit Thermistor und Tropfer: Feld wie f64 (< 1e-3·ΔT), Tropfer als eigener Bilanzposten", async () => {
    const { pr, T, cells, qV, u, mod } = setup();
    const heat = GpuHeatSolver.create(device, pr, { tRef: 300 });
    const ref = new RefHeatSolver(pr, { tRef: 300 });
    heat.setTemperature(T);
    ref.setTemperature(T);
    const rad = new GpuRadiation(device, heat);
    rad.setHeaters(cells, qV, 3);
    rad.setControl(u);
    rad.setModulation(mod);
    const brush = brushSources(pr.grid, pr.fixed, { x: 0.15, y: 0.1, radius: 0.03, power: 12 });
    rad.setBrush(brush);
    heat.setBrushPower(12);
    ref.setBrushPower(12);
    const dt = heat.dtPos * 20;
    heat.setTimeStep(dt, "rkl2");
    ref.setTimeStep(dt, "rkl2");
    for (let f = 0; f < 10; f++) {
      const enc = device.createCommandEncoder();
      rad.encode(enc);
      device.queue.submit([enc.finish()]);
      heat.step(4);
      ref.setRadiationSources(combineSources(n, { heaters: { cells, qV, u, ...mod }, brush, T: ref.field }));
      ref.step(4);
    }
    const a = await heat.readTemperature();
    const b = ref.field;
    let span = 0;
    for (let p = 0; p < n; p++) span = Math.max(span, Math.abs((b[p] as number) - (T[p] as number)));
    expect(span).toBeGreaterThan(1e-3);
    expect(maxDiff(a, b)).toBeLessThan(1e-3 * Math.max(span, 1));
    const e = await heat.readEnergy();
    expect(e.supplied.brush).toBeCloseTo(12 * e.time, 6);
    expect(Math.abs(e.imbalance)).toBeLessThan(1e-5 * Math.abs(e.supplied.total) + 1e-6);
    rad.destroy();
    heat.destroy();
  });
});
