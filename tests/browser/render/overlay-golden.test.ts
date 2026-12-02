import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { FieldRenderer } from "../../../src/render/field-renderer";
import { FieldOverlay } from "../../../src/render/overlay";
import { ARROW_TARGET_PX, arrowLength } from "../../../src/render/scale";
import { GpuHeatSolver } from "../../../src/sim/gpu/heat-solver";
import { createProblem } from "../../../src/sim/ref/problem";
import { requireDevice } from "../helpers/gpu";
import { compareRgba, decodePng, encodePng, readRgba } from "../helpers/pixels";

// Task_10: Referenzszene (Feld + Isothermen + Pfeile) gegen ein gespeichertes Golden-Image mit
// tolerantem Pixelvergleich; Pfeillänge im Bild gegen die Formel `arrowLength` (scale.ts).
// Neues Golden-Image: Datei löschen und den Test einmal laufen lassen (legt sie an und meldet das).
// Bei Abweichung schreibt der Test `…actual.png` daneben (nicht einchecken).

const GOLDEN = "tests/browser/render/__golden__/overlay-reference.png";
const ACTUAL = "tests/browser/render/__golden__/overlay-reference.actual.png";

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

function target(w: number, h: number) {
  return device.createTexture({
    size: [w, h],
    format: "rgba8unorm",
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
}

describe("Golden-Image Feld + Isothermen + Wärmestrompfeile", () => {
  it("Referenzszene stimmt mit dem Golden-Image überein (≤ 1 % Pixel mit Abweichung > 40/255)", async () => {
    // heißer Fleck in einem Temperaturgefälle, 96 × 64 Zellen à 1 mm, 4 px je Zelle
    const nx = 96;
    const ny = 64;
    const dx = 1e-3;
    const problem = createProblem({ nx, ny, dx, dy: dx, k: 10, rhoCp: 1e6 });
    const T = Float64Array.from({ length: nx * ny }, (_, p) => {
      const x = ((p % nx) + 0.5) * dx;
      const y = (Math.floor(p / nx) + 0.5) * dx;
      return 300 + 40 * Math.exp(-((x - 0.035) ** 2 + (y - 0.03) ** 2) / 0.015 ** 2) + 150 * x;
    });
    const W = nx * 4;
    const H = ny * 4;
    const solver = GpuHeatSolver.create(device, problem, { tRef: 293.15 });
    solver.setTemperature(T);
    const field = FieldRenderer.create(device, "rgba8unorm");
    field.setField(solver);
    field.setRange(295 - 293.15, 355 - 293.15);
    const overlay = new FieldOverlay(device, "rgba8unorm");
    overlay.setSource(solver.sensorSource());
    overlay.setView({ width: W, height: H, dpr: 1, field: { x: 0, y: 0, w: W, h: H } });
    overlay.setOptions({
      isotherms: { stepK: 5, offsetK: 273.15 },
      arrows: { mode: "log", qRef: 2e4 },
      stats: false,
    });
    const tex = target(W, H);
    const enc = device.createCommandEncoder();
    field.encode(enc, tex.createView());
    overlay.encode(enc, tex.createView(), { load: true });
    device.queue.submit([enc.finish()]);
    const rgba = await readRgba(device, tex, W, H);
    tex.destroy();
    overlay.destroy();
    field.destroy();
    solver.destroy();

    let golden: string | null = null;
    try {
      golden = await commands.readFile(GOLDEN, "base64");
    } catch {
      golden = null;
    }
    const png = await encodePng(rgba, W, H);
    if (!golden) {
      await commands.writeFile(GOLDEN, png, "base64");
      console.warn(`Golden-Image fehlte und wurde angelegt: ${GOLDEN}`);
      return;
    }
    const ref = await decodePng(golden);
    expect([ref.w, ref.h]).toEqual([W, H]);
    const cmp = compareRgba(rgba, ref.rgba, 40);
    console.log(
      `Golden-Image: ${(cmp.badFraction * 100).toFixed(3)} % Pixel > 40/255, größte Abweichung ${cmp.maxDiff}`,
    );
    if (cmp.badFraction > 0.01) await commands.writeFile(ACTUAL, png, "base64");
    expect(cmp.badFraction).toBeLessThanOrEqual(0.01);
  });

  it("Pfeillänge im Bild = arrowLength (linear, halbe Referenz → halbe Länge, ±1,5 px)", async () => {
    // lineares Feld in x: q = −k·b in −x-Richtung, überall gleich
    const nx = 64;
    const ny = 16;
    const dx = 0.01;
    const kk = 2;
    const b = 60;
    const lin = (x: number) => 280 + b * x;
    const problem = createProblem({
      nx,
      ny,
      dx,
      dy: dx,
      k: kk,
      rhoCp: 1e6,
      bc: { west: { type: "dirichlet", T: lin(0) }, east: { type: "dirichlet", T: lin(nx * dx) } },
    });
    const T = Float64Array.from({ length: nx * ny }, (_, p) => lin(((p % nx) + 0.5) * dx));
    const W = 640;
    const H = 160;
    const solver = GpuHeatSolver.create(device, problem, { tRef: 293.15 });
    solver.setTemperature(T);
    const overlay = new FieldOverlay(device, "rgba8unorm");
    overlay.setSource(solver.sensorSource());
    overlay.setView({ width: W, height: H, dpr: 1, field: { x: 0, y: 0, w: W, h: H } });
    const q = kk * b;
    overlay.setOptions({ isotherms: null, arrows: { mode: "linear", qRef: 2 * q }, stats: false });
    const lMax = overlay.arrowMaxCssPx;
    expect(lMax).toBeCloseTo(Math.min(0.9 * 2 * 10, 2 * ARROW_TARGET_PX), 9);
    const tex = target(W, H);
    const enc = device.createCommandEncoder();
    overlay.encode(enc, tex.createView());
    device.queue.submit([enc.finish()]);
    const rgba = await readRgba(device, tex, W, H);
    tex.destroy();
    overlay.destroy();
    solver.destroy();
    // Zeile durch die Pfeilmitten (Zellkoordinate y = 1 → Pixel 160 − 10 = 150)
    const row = 150;
    const runs: number[] = [];
    let run = 0;
    for (let x = 0; x < W; x++) {
      const r = rgba[(row * W + x) * 4] as number;
      if (r > 20) run++;
      else if (run > 0) {
        runs.push(run);
        run = 0;
      }
    }
    const expected = arrowLength(q, 2 * q, "linear", lMax);
    expect(runs.length).toBe(32);
    for (const r of runs) expect(Math.abs(r - expected)).toBeLessThanOrEqual(1.5);
  });
});
