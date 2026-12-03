import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { GpuRadiation } from "../../../../src/sim/gpu/radiation";
import {
  buildRadiationModel,
  type RadiationModel,
  radiationSources,
} from "../../../../src/sim/radiation/model";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { createProblem } from "../../../../src/sim/ref/problem";
import { RefHeatSolver } from "../../../../src/sim/ref-solver";
import { MAT, scene, shape } from "../../../unit/sim/raster/helpers";
import { requireDevice } from "../../helpers/gpu";
import { maxDiff } from "../../helpers/scenarios";

// Task_16: Strahlung auf der GPU. Orakel ist der f64-Referenzlöser (selbst gegen Crossed-String, Netzwerk-
// formel und die konzentrierte Lösung geprüft), nie die GPU-Ausgabe.

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

describe("GpuHeatSolver: linearisierte Strahlungsquellen", () => {
  it("gleiches Feld wie f64 (< 1e-4·ΔT) mit RKL2 und explizit, Bilanzterm „radiation“, Bilanz < 1e-5", async () => {
    const nx = 40;
    const ny = 24;
    const n = nx * ny;
    const pr = createProblem({ nx, ny, dx: 0.005, dy: 0.005, k: 1.5, rhoCp: 1.8e6 });
    const T0 = Float64Array.from({ length: n }, (_, p) => 300 + 20 * Math.sin(p * 0.37));
    const A = Float64Array.from({ length: n }, (_, p) => (p % 4 === 0 ? 0.02 : 0));
    const Tb = Float64Array.from(T0);
    const B = Float64Array.from({ length: n }, (_, p) => (p % 4 === 0 ? -2 + (p % 9) * 0.3 : 0));
    for (const scheme of ["explicit", "rkl2"] as const) {
      const gpu = GpuHeatSolver.create(device, pr, { tRef: 300 });
      const ref = new RefHeatSolver(pr, { tRef: 300 });
      gpu.setTemperature(T0);
      ref.setTemperature(T0);
      gpu.setRadiationSources({ A, Tb, B });
      ref.setRadiationSources({ A, Tb, B });
      const dt = scheme === "explicit" ? gpu.dtPos * 0.9 : gpu.dtPos * 20;
      gpu.setTimeStep(dt, scheme);
      ref.setTimeStep(dt, scheme);
      gpu.step(30);
      ref.step(30);
      const a = await gpu.readTemperature();
      const b = await ref.readTemperature();
      let span = 0;
      for (let p = 0; p < n; p++) span = Math.max(span, Math.abs((b[p] as number) - (T0[p] as number)));
      expect(span).toBeGreaterThan(0.01);
      expect(maxDiff(a, b)).toBeLessThan(1e-4 * 40);
      const eg = await gpu.readEnergy();
      const er = await ref.readEnergy();
      expect(Math.abs((eg.supplied.radiation ?? 0) / (er.supplied.radiation ?? 1) - 1)).toBeLessThan(1e-4);
      expect(Math.abs(eg.imbalance)).toBeLessThan(1e-5 * Math.abs(eg.supplied.radiation ?? 0));
      // abschalten: weitere Schritte ohne Strahlungszufuhr
      gpu.setRadiationSources(null);
      gpu.step(5);
      const e2 = await gpu.readEnergy();
      expect(e2.supplied.radiation).toBeCloseTo(eg.supplied.radiation ?? 0, 6);
      gpu.destroy();
    }
  });
});

describe("GpuRadiation: Radiosität und Zellquellen je Bild", () => {
  function testScene() {
    const doc = {
      ...scene({
        domain: { width: 0.2, height: 0.1 },
        grid: { nx: 80, ny: 40 },
        initialTemperature: 300,
        shapes: [
          shape(
            { kind: "rect", width: 0.04, height: 0.06 },
            { x: 0.05, y: 0.05 },
            {
              material: "steel",
              role: { kind: "fixed", temperature: 520 },
            },
          ),
          shape({ kind: "ellipse", width: 0.05, height: 0.03 }, { x: 0.14, y: 0.05, rotation: 0.4 }),
        ],
      }),
      materials: {
        ...MAT,
        steel: { ...MAT.steel, emissivity: 0.7 },
        copper: { ...MAT.copper, emissivity: 0.3 },
      },
      radiation: {
        boundary: {
          west: { type: "environment" as const, temperature: 280 },
          east: { type: "environment" as const },
          south: { type: "reflective" as const },
          north: { type: "reflective" as const },
        },
      },
    } as SceneDocument;
    const model = buildRadiationModel(doc, { patchCells: 2, rays: 256 }) as RadiationModel;
    const a = assembleProblem(doc, rasterizeScene(doc));
    return { doc, model, problem: a.problem, T0: a.T0 };
  }

  it("Zellquellen = f64 (A < 1e-4, B < 1e-3 relativ zum Größtwert) bei auskonvergierter Radiosität", async () => {
    const { model, problem, T0 } = testScene();
    const heat = GpuHeatSolver.create(device, problem, { tRef: 300 });
    heat.setTemperature(T0);
    const rad = new GpuRadiation(device, heat);
    rad.setModel(model, 600);
    const enc = device.createCommandEncoder();
    rad.encode(enc);
    device.queue.submit([enc.finish()]);
    const g = await rad.readSourcesForTest();
    const r = radiationSources(model, T0);
    let amax = 0;
    let bmax = 0;
    for (let p = 0; p < T0.length; p++) {
      amax = Math.max(amax, Math.abs(r.A[p] as number));
      bmax = Math.max(bmax, Math.abs(r.B[p] as number));
    }
    expect(bmax).toBeGreaterThan(1);
    for (let p = 0; p < T0.length; p++) {
      expect(Math.abs((g.A[p] as number) - (r.A[p] as number))).toBeLessThan(1e-4 * amax);
      expect(Math.abs((g.B[p] as number) - (r.B[p] as number))).toBeLessThan(1e-3 * bmax);
      if ((r.A[p] as number) > 0)
        expect(Math.abs((g.Tb[p] as number) - (T0[p] as number))).toBeLessThan(1e-3);
    }
    rad.destroy();
    heat.destroy();
  });

  it("Bilder mit Strahlung + Leitung: Feld wie f64 (< 2e-3·ΔT), Bilanz < 1e-5", async () => {
    const { model, problem, T0 } = testScene();
    const heat = GpuHeatSolver.create(device, problem, { tRef: 300 });
    const ref = new RefHeatSolver(problem, { tRef: 300 });
    heat.setTemperature(T0);
    ref.setTemperature(T0);
    const rad = new GpuRadiation(device, heat);
    rad.setModel(model, 200);
    const dt = heat.dtPos * 20;
    heat.setTimeStep(dt, "rkl2");
    ref.setTimeStep(dt, "rkl2");
    let J: Float64Array | undefined;
    for (let f = 0; f < 10; f++) {
      const enc = device.createCommandEncoder();
      rad.encode(enc);
      device.queue.submit([enc.finish()]);
      heat.step(4);
      const r = radiationSources(model, ref.field, J ? { J0: J, sweeps: 200 } : { sweeps: 200 });
      J = r.J;
      ref.setRadiationSources({ A: r.A, Tb: r.Tlin, B: r.B });
      ref.step(4);
    }
    const a = await heat.readTemperature();
    const b = ref.field;
    let span = 0;
    for (let p = 0; p < b.length; p++) span = Math.max(span, Math.abs((b[p] as number) - (T0[p] as number)));
    expect(span).toBeGreaterThan(1e-3);
    expect(maxDiff(a, b)).toBeLessThan(2e-3 * Math.max(span, 1));
    const e = await heat.readEnergy();
    expect(Math.abs(e.supplied.radiation ?? 0)).toBeGreaterThan(0);
    expect(Math.abs(e.imbalance)).toBeLessThan(1e-5 * Math.abs(e.supplied.total) + 1e-6);
    rad.destroy();
    heat.destroy();
  });
});

describe("GpuRadiation: Sonne und Regelkorrektur (Task_17)", () => {
  it("combine = f64-Zusammensetzung (Strahlung + G·S + (u − 1)·q·V)", async () => {
    const { combineSources } = await import("../../../../src/sim/dynamics");
    const nx = 30;
    const ny = 20;
    const n = nx * ny;
    const pr = createProblem({ nx, ny, dx: 0.01, dy: 0.01, k: 1, rhoCp: 1e6 });
    const heat = GpuHeatSolver.create(device, pr, { tRef: 300 });
    const T = Float64Array.from({ length: n }, (_, p) => 300 + (p % 13) * 0.5);
    heat.setTemperature(T);
    const rad = new GpuRadiation(device, heat);
    const S = Float64Array.from({ length: n }, (_, p) => (p % 7 === 0 ? 0.004 : 0));
    const cells = Int32Array.from({ length: n }, (_, p) => (p % 5 === 0 ? 0 : p % 5 === 1 ? 1 : -1));
    const qV = Float64Array.from({ length: n }, (_, p) => (p % 5 < 2 ? 0.7 : 0));
    const u = Float64Array.of(0.3, 1);
    rad.setSun(S);
    rad.setSunScale(650);
    rad.setHeaters(cells, qV, 2);
    rad.setControl(u);
    const enc = device.createCommandEncoder();
    rad.encode(enc);
    device.queue.submit([enc.finish()]);
    const g = await rad.readSourcesForTest();
    const r = combineSources(n, { sun: { S, irradiance: 650 }, heaters: { cells, qV, u }, T });
    for (let p = 0; p < n; p++) {
      expect(Math.abs((g.B[p] as number) - (r.B[p] as number))).toBeLessThan(1e-5);
      expect(g.A[p]).toBe(0);
    }
    expect(heat.radiationActive).toBe(true);
    rad.setSun(null);
    rad.setHeaters(null, null, 0);
    expect(heat.radiationActive).toBe(false);
    rad.destroy();
    heat.destroy();
  });
});
