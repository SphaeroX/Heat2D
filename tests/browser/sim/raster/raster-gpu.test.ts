import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { libraryMaterial } from "../../../../src/core/materials/library";
import { applyCommand } from "../../../../src/core/scene/commands";
import exampleText from "../../../../src/core/scene/examples/kupferstab.json?raw";
import { parseScene } from "../../../../src/core/scene/serialize";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { CpuRasterBackend, SceneCompiler, sceneGrid } from "../../../../src/sim/raster/compiler";
import {
  allocateFields,
  F,
  FIELD_COUNT,
  fullRegion,
  type RasterFields,
} from "../../../../src/sim/raster/fields";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { GpuRasterizer } from "../../../../src/sim/raster/raster-gpu";
import { compileShapes } from "../../../../src/sim/raster/shapes";
import { randomCommand, rng, sampleScene } from "../../../unit/core/scene/fixtures";
import { MAT, scene, shape } from "../../../unit/sim/raster/helpers";
import { requireDevice } from "../../helpers/gpu";

// GPU-Rasterung (f32) gegen analytische Flächen und gegen die f64-CPU-Referenz (die selbst gegen
// analytische Orakel geprüft ist, tests/unit/sim/raster). Toleranzen: f32-Rundung der Koordinaten und
// Summen (relativ ~1e-6); Begründung in docs/research/Task_06-szenenmodell-rasterung.md, Abschnitt 6.

let device: GPUDevice;
let gpu: GpuRasterizer;
beforeAll(async () => {
  ({ device } = await requireDevice());
  gpu = new GpuRasterizer(device);
});
afterAll(() => {
  gpu?.destroy();
  device?.destroy();
});

async function rasterGpu(doc: SceneDocument, r = gpu): Promise<RasterFields> {
  const grid = sceneGrid(doc);
  const out = allocateFields(grid);
  await r.rasterize(compileShapes(doc), grid, fullRegion(grid), out);
  return out;
}

/**
 * Abweichung GPU ↔ f64 je Feld, normiert auf die zulässige Toleranz (Ergebnis < 1 = bestanden).
 * Quelle der Abweichung: f32-Koordinaten (≈ 1e-7 der Gebietsgröße) verschieben Kanten um Bruchteile einer
 * Teilzelle → Volumenanteile weichen um δφ ≲ 1e-5 ab (gemessen ≈ 6e-6).
 * - Kapazitäts-/Energiefelder (ρc_p, ρc_p·T₀, Σφ·T_fix): relativ zur Feldskala ≤ 1e-4.
 * - Anteile (fest, Quelle, Festphase): absolut ≤ 1e-4. Offene Flächenanteile: ≤ 1e-3, weil eine streifende
 *   Kante (n·e klein) die Verschiebung auf der Fläche um 1/|n·e| verstärkt.
 * - Halbzellen-k: Ein Splitter mit Anteilfehler δφ ändert die arithmetische Mischung um ≈ δφ·k_max und die
 *   harmonische um Δ(1/k) ≈ δφ/k_min (Kontrast bis 10⁴). Bestanden, wenn |Δk| ≤ 1e-4·k + 1e-5·k_max oder
 *   |Δ(1/k)| ≤ 1e-4/k + 1e-5/k_min.
 */
function compare(g: RasterFields, c: RasterFields) {
  const n = c.grid.nx * c.grid.ny;
  const scale = new Float64Array(FIELD_COUNT).fill(1e-300);
  let kmin = Number.POSITIVE_INFINITY;
  let kmax = 0;
  for (let p = 0; p < n; p++) {
    for (let f = 0; f < FIELD_COUNT; f++) {
      const v = c.data[p * FIELD_COUNT + f] as number;
      scale[f] = Math.max(scale[f] as number, Math.abs(v));
      if (f >= F.K_W && f <= F.K_N) {
        kmin = Math.min(kmin, v);
        kmax = Math.max(kmax, v);
      }
    }
  }
  const worst = new Float64Array(FIELD_COUNT);
  let heatIdMismatch = 0;
  for (let p = 0; p < n; p++) {
    for (let f = 0; f < FIELD_COUNT; f++) {
      const a = g.data[p * FIELD_COUNT + f] as number;
      const b = c.data[p * FIELD_COUNT + f] as number;
      let e: number;
      if (f === F.HEAT_ID) {
        if (a !== b && (c.data[p * FIELD_COUNT + F.HEAT] as number) > 1e-5) heatIdMismatch++;
        continue;
      }
      if (f >= F.K_W && f <= F.K_N) {
        const arith = Math.abs(a - b) / (1e-4 * b + 1e-5 * kmax);
        const harm = Math.abs(1 / a - 1 / b) / (1e-4 / b + 1e-5 / kmin);
        e = Math.min(arith, harm);
      } else if (f === F.RHOCP || f === F.RC_T0 || f === F.FIXED_TW)
        e = Math.abs(a - b) / (1e-4 * (scale[f] as number));
      else if (f === F.OPEN_W || f === F.OPEN_S) e = Math.abs(a - b) / 1e-3;
      else e = Math.abs(a - b) / 1e-4;
      worst[f] = Math.max(worst[f] as number, e);
    }
  }
  return { worst: Math.max(...worst), heatIdMismatch, perField: Array.from(worst) };
}

describe("GPU-Rasterung", () => {
  it("stimmt mit der f64-Referenz überein (Beispielszene 128², Probeszene, zufällige Szene)", async () => {
    const example = applyCommand(parseScene(exampleText), {
      type: "updateScene",
      changes: { grid: { nx: 128, ny: 128 } },
    }).doc;
    const r = rng(5);
    const shapes: Shape[] = [];
    for (let t = 0; t < 15; t++) {
      shapes.push(
        shape(
          {
            kind: (["rect", "ellipse", "polygon"] as const)[t % 3] as "rect",
            width: 0.05 + 0.3 * r(),
            height: 0.05 + 0.3 * r(),
            ...(t % 3 === 2
              ? {
                  kind: "polygon",
                  points: [
                    [-0.1, -0.05],
                    [0.1, -0.08],
                    [0.02, 0.0],
                    [0.05, 0.12],
                  ],
                }
              : {}),
          } as Shape["geometry"],
          { x: r(), y: r(), rotation: 6 * r() },
          {
            material: (["copper", "pvc", "steel", "air"] as const)[t % 4],
            role:
              t % 5 === 0
                ? { kind: "heater", power: 10 }
                : t % 5 === 1
                  ? { kind: "fixed", temperature: 320 }
                  : { kind: "none" },
            ...(t % 4 === 0 ? { initialTemperature: 300 } : {}),
          },
        ),
      );
    }
    const random = scene({ shapes, grid: { nx: 96, ny: 80 }, domain: { width: 1, height: 0.8 } });
    for (const doc of [example, sampleScene(), random]) {
      const res = compare(await rasterGpu(doc), rasterizeScene(doc));
      // Messwerte (Anteil an der Toleranz je Feld) mit --silent=false
      console.log(`GPU↔f64 ${doc.name}: ${res.perField.map((v) => v.toFixed(3)).join(" ")}`);
      expect(res.worst, JSON.stringify(res.perField)).toBeLessThan(1);
      expect(res.heatIdMismatch).toBe(0);
    }
  });

  it("Flächentreue auf der GPU: Rechteck/Ellipse (≥ 10 Zellen, zufällige Lage) < 0,5 % der analytischen Fläche", async () => {
    const r = rng(8);
    for (let t = 0; t < 10; t++) {
      const w = (10 + 15 * r()) / 64;
      const h = (10 + 15 * r()) / 64;
      const ell = t % 2 === 1;
      const s = shape(
        { kind: ell ? "ellipse" : "rect", width: w, height: h },
        { x: 0.4 + 0.2 * r(), y: 0.4 + 0.2 * r(), rotation: 6 * r() },
      );
      const f = await rasterGpu(scene({ shapes: [s], grid: { nx: 64, ny: 64 } }));
      let A = 0;
      for (let p = 0; p < 64 * 64; p++) A += (f.data[p * FIELD_COUNT + F.SOLID] as number) / (64 * 64);
      const exact = ell ? (Math.PI * w * h) / 4 : w * h;
      expect(Math.abs(A / exact - 1)).toBeLessThan(5e-3);
    }
  });

  it("Zeilenbänder: kleines Band liefert bitgleich dasselbe wie ein Band", async () => {
    const doc = sampleScene();
    const small = new GpuRasterizer(device, { maxBandBytes: 3 * 40 * FIELD_COUNT * 4 });
    const a = await rasterGpu(doc, small);
    const b = await rasterGpu(doc);
    small.destroy();
    expect(a.data).toEqual(b.data);
  });

  it("inkrementelle GPU-Rasterung nach Kommandos = vollständige GPU-Rasterung (bitgleich)", async () => {
    const r = rng(31);
    const counter = { n: 0 };
    const compiler = new SceneCompiler(gpu);
    let doc = sampleScene();
    await compiler.compile(doc);
    for (let i = 0; i < 15; i++) {
      doc = applyCommand(doc, randomCommand(r, doc, counter)).doc;
      await compiler.compile(doc);
      const grid = sceneGrid(doc);
      const full = allocateFields(grid);
      await gpu.rasterize(compileShapes(doc, compiler.heaterSlots), grid, fullRegion(grid), full);
      expect(compiler.fields?.data).toEqual(full.data);
    }
  });

  it("Beispielszene aus JSON: GPU-Rasterung → Löser; Quelle speist P·t ein, Heizkörper hält 70 °C", async () => {
    const doc = parseScene(exampleText);
    const compiled = await new SceneCompiler(gpu).compile(doc);
    const cpu = assembleProblem(doc, rasterizeScene(doc));
    // Problem aus GPU-Feldern ≈ Problem aus CPU-Feldern
    let maxRc = 0;
    for (let p = 0; p < cpu.problem.rhoCp.length; p++) {
      maxRc = Math.max(
        maxRc,
        Math.abs((compiled.problem.rhoCp[p] as number) / (cpu.problem.rhoCp[p] as number) - 1),
      );
    }
    expect(maxRc).toBeLessThan(1e-5);
    expect(compiled.problem.fixed).toEqual(cpu.problem.fixed);
    const P = compiled.heaters.reduce((s, h) => s + h.injected, 0);
    expect(Math.abs(P / 15 - 1)).toBeLessThan(1e-12);
    const solver = GpuHeatSolver.create(device, compiled.problem, { tRef: compiled.tRef });
    solver.setTemperature(compiled.T0);
    const plan = solver.setTimeStep(solver.dtPos, "explicit");
    solver.step(500);
    const e = await solver.readEnergy();
    expect(Math.abs(e.supplied.source / (15 * 500 * plan.dt) - 1)).toBeLessThan(1e-5);
    const T = await solver.readTemperature();
    for (let p = 0; p < T.length; p++) {
      if (compiled.problem.fixed[p] === 1) expect(Math.abs((T[p] as number) - 343.15)).toBeLessThan(1e-4);
    }
    solver.destroy();
    // Materialien der Beispielszene stammen seit Task_08 aus der Bibliothek (vorher Testmaterial 401 W/(m·K))
    expect(doc.materials.copper?.k).toBe(libraryMaterial("copper")?.k);
    expect(MAT.copper.k).toBe(401);
  });
});

void CpuRasterBackend;
