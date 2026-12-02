import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FieldOverlay, type OverlayOptions } from "../../../src/render/overlay";
import renderCode from "../../../src/render/overlay.wgsl?raw";
import computeCode from "../../../src/render/overlay-compute.wgsl?raw";
import faceFlux from "../../../src/sim/gpu/face-flux.wgsl?raw";
import { GpuHeatSolver } from "../../../src/sim/gpu/heat-solver";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import { type ConductionProblem, createProblem } from "../../../src/sim/ref/problem";
import { compileSensors, evaluateSensorsCpu } from "../../../src/sim/sensors/program";
import { requireDevice } from "../helpers/gpu";
import { readPixels } from "../helpers/pixels";

// Task_10: Wärmestrompfeile (Kernel) gegen analytische Flüsse und die f64-Referenz, Feldstatistik
// (Min/Max) gegen die CPU, Lage der Isothermen gegen die analytische Lage im linearen Feld.

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

const OFF: OverlayOptions = { isotherms: null, arrows: null, stats: false };

/** lineares Feld T = a + b·x + c·y mit passenden Dirichlet-Rändern (stationär exakt). */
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
  return { problem, T };
}

function setup(problem: ConductionProblem, T: Float64Array, tRef = 293.15) {
  const solver = GpuHeatSolver.create(device, problem, { tRef });
  solver.setTemperature(T);
  const overlay = new FieldOverlay(device, "rgba8unorm");
  overlay.setSource(solver.sensorSource());
  return {
    solver,
    overlay,
    destroy() {
      overlay.destroy();
      solver.destroy();
    },
  };
}

/** Ansicht: Feld füllt das Ziel w × h (Gerätepixel, dpr 1). */
const fullView = (w: number, h: number) => ({ width: w, height: h, dpr: 1, field: { x: 0, y: 0, w, h } });

describe("Overlay-Shader", () => {
  it("kompilieren ohne Fehler (reservierte Wörter, FXC)", async () => {
    for (const code of [
      renderCode,
      `${faceFlux}
${computeCode}`,
    ]) {
      const info = await device.createShaderModule({ code }).getCompilationInfo();
      expect(info.messages.filter((m) => m.type === "error").map((m) => m.message)).toEqual([]);
    }
  });
});

describe("Wärmestrom-Kernel", () => {
  it("lineares Feld: alle Pfeile gleich lang und in Richtung −k∇T (f32: rel. < 1e-4)", async () => {
    const kk = 2;
    const { problem, T } = linearCase(64, 48, 0.64, 0.48, 280, 60, 25, kk);
    const s = setup(problem, T);
    s.overlay.setView(fullView(640, 480)); // 10 px je Zelle → Abstand 2 Zellen (28/10 → 2^1)
    s.overlay.setOptions({ ...OFF, arrows: { mode: "linear", qRef: 200 } });
    expect(s.overlay.arrowSpacing).toBe(2);
    const enc = device.createCommandEncoder();
    s.overlay.encode(enc, null);
    device.queue.submit([enc.finish()]);
    const arrows = await s.overlay.readArrowsForTest();
    s.destroy();
    expect(arrows.length / 4).toBe(32 * 24);
    const qx = -kk * 60;
    const qy = -kk * 25;
    let worst = 0;
    for (let k = 0; k < arrows.length; k += 4) {
      worst = Math.max(
        worst,
        Math.abs((arrows[k + 2] as number) - qx) / 130,
        Math.abs((arrows[k + 3] as number) - qy) / 130,
      );
    }
    console.log(`Pfeile im linearen Feld: max. rel. Abweichung ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-4);
    // Lage: Mitten der 2×2-Blöcke in Zellkoordinaten
    expect([arrows[0], arrows[1]]).toEqual([1, 1]);
  });

  it("gekrümmtes Feld mit Materialgrenze: Pfeile = f64-Referenz der Flächenflüsse (rel. < 1e-5)", async () => {
    const nx = 40;
    const ny = 30;
    const dx = 0.01;
    const k = Float64Array.from({ length: nx * ny }, (_, p) => (p % nx < 17 ? 15 : 0.6));
    const problem = createProblem({
      nx,
      ny,
      dx,
      dy: dx,
      k,
      rhoCp: 1e6,
      bc: { west: { type: "robin", h: 25, Tinf: 330 }, north: { type: "dirichlet", T: 280 } },
    });
    const T = Float64Array.from({ length: nx * ny }, (_, p) => {
      const x = ((p % nx) + 0.5) * dx;
      const y = (Math.floor(p / nx) + 0.5) * dx;
      return 300 + 20 * Math.sin(7 * x) * Math.cos(5 * y) + 30 * x * y;
    });
    const s = setup(problem, T);
    s.overlay.setView(fullView(400, 300)); // 10 px je Zelle → Abstand 2
    s.overlay.setOptions({ ...OFF, arrows: { mode: "log", qRef: 1000 } });
    const enc = device.createCommandEncoder();
    s.overlay.encode(enc, null);
    device.queue.submit([enc.finish()]);
    const arrows = await s.overlay.readArrowsForTest();
    s.destroy();
    // Orakel: Wärmestromsensoren der f64-Referenz mit einer Stützstelle (Länge ≤ Δx/2) am Pfeilort
    const L = dx / 4;
    const sensors = [];
    for (let k = 0; k < arrows.length; k += 4) {
      const x = (arrows[k] as number) * dx;
      const y = (arrows[k + 1] as number) * dx;
      sensors.push(
        { kind: "heatFlux" as const, x, y, length: L, angle: 0 },
        { kind: "heatFlux" as const, x, y, length: L, angle: Math.PI / 2 },
      );
    }
    const ref = evaluateSensorsCpu(compileSensors(sensors, problem.grid), buildCoefficients(problem), T);
    let qmax = 0;
    for (let k = 0; k < ref.length; k++) qmax = Math.max(qmax, Math.abs((ref[k] as number) / L));
    let worst = 0;
    for (let a = 0; a < arrows.length / 4; a++) {
      worst = Math.max(
        worst,
        Math.abs((arrows[a * 4 + 2] as number) - (ref[2 * a] as number) / L) / qmax,
        Math.abs((arrows[a * 4 + 3] as number) - (ref[2 * a + 1] as number) / L) / qmax,
      );
    }
    console.log(`Pfeile gegen f64: max. Abweichung ${worst.toExponential(2)} · q_max`);
    expect(worst).toBeLessThan(1e-5);
  });

  it("nur sichtbare Pfeile: Ausschnitt des Felds bei starkem Zoom", async () => {
    const { problem, T } = linearCase(64, 48, 0.64, 0.48, 280, 60, 25);
    const s = setup(problem, T);
    // Feld 6400 × 4800 px, Ziel 300 × 200 px: sichtbar sind die Zellen 10…13 × 33…35 (100 px je Zelle)
    s.overlay.setView({ width: 300, height: 200, dpr: 1, field: { x: -1000, y: -1200, w: 6400, h: 4800 } });
    s.overlay.setOptions({ ...OFF, arrows: { mode: "linear", qRef: 200 } });
    expect(s.overlay.arrowSpacing).toBe(1);
    const enc = device.createCommandEncoder();
    s.overlay.encode(enc, null);
    device.queue.submit([enc.finish()]);
    const arrows = await s.overlay.readArrowsForTest();
    s.destroy();
    expect(arrows.length / 4).toBeLessThanOrEqual(6 * 5);
    for (let k = 0; k < arrows.length; k += 4) {
      const sx = (arrows[k] as number) * 100 - 1000;
      const sy = 4800 - (arrows[k + 1] as number) * 100 - 1200;
      expect(sx).toBeGreaterThan(-100);
      expect(sx).toBeLessThan(400);
      expect(sy).toBeGreaterThan(-100);
      expect(sy).toBeLessThan(300);
    }
  });
});

describe("Feldstatistik", () => {
  it("Min/Max des Felds und größter Pfeilbetrag = CPU", async () => {
    const nx = 50;
    const ny = 40;
    const T = Float64Array.from({ length: nx * ny }, (_, p) => 290 + 70 * Math.abs(Math.sin(p * 0.37)));
    T[123] = 271.5;
    T[1777] = 377.25;
    const problem = createProblem({ nx, ny, dx: 0.01, dy: 0.01, k: 1, rhoCp: 1e6 });
    const s = setup(problem, T, 300);
    s.overlay.setView(fullView(500, 400));
    s.overlay.setOptions({ isotherms: null, arrows: { mode: "linear", qRef: 1 }, stats: true });
    const enc = device.createCommandEncoder();
    const ticket = s.overlay.encode(enc, null);
    device.queue.submit([enc.finish()]);
    expect(ticket).not.toBeNull();
    const st = await s.overlay.collect(ticket as never);
    const arrows = await s.overlay.readArrowsForTest();
    s.destroy();
    expect(st).not.toBeNull();
    expect(Math.abs((st?.minK ?? 0) - 271.5)).toBeLessThan(1e-4);
    expect(Math.abs((st?.maxK ?? 0) - 377.25)).toBeLessThan(1e-4);
    let qmax = 0;
    for (let k = 0; k < arrows.length; k += 4)
      qmax = Math.max(qmax, Math.hypot(arrows[k + 2] ?? 0, arrows[k + 3] ?? 0));
    expect(qmax).toBeGreaterThan(0);
    expect(Math.abs((st?.qMax ?? 0) / qmax - 1)).toBeLessThan(1e-6);
  });
});

describe("Isothermen-Shader", () => {
  it("lineares Feld: Linien an den analytischen Stellen (< ¼ px), gleichmäßig 1 px Kern", async () => {
    // T = 280 + 60·x (K), Feld 0,64 m auf 640 px → Isothermen alle 5 K bei x = (5n − 280 + …)/60
    const { problem, T } = linearCase(64, 16, 0.64, 0.16, 280, 60, 0);
    const s = setup(problem, T);
    const W = 640;
    const H = 160;
    s.overlay.setView(fullView(W, H));
    s.overlay.setOptions({ ...OFF, isotherms: { stepK: 5, offsetK: 0 } });
    const tex = device.createTexture({
      size: [W, H],
      format: "rgba8unorm",
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const enc = device.createCommandEncoder();
    s.overlay.encode(enc, tex.createView());
    device.queue.submit([enc.finish()]);
    const px = await readPixels(device, tex, W, H);
    tex.destroy();
    s.destroy();
    const row = 80;
    // Kernanteil = Rotkanal (der Halo ist schwarz); zusammenhängende Gruppen → gewichtete Mitte
    const groups: { x: number; r: number }[][] = [];
    for (let x = 0; x < W; x++) {
      const r = px(x, row)[0] as number;
      if (r <= 20) continue;
      const g = groups[groups.length - 1];
      const last = g?.[g.length - 1];
      if (g && last && x - last.x <= 1) g.push({ x, r });
      else groups.push([{ x, r }]);
    }
    const centers = groups.map(
      (g) => g.reduce((s, p) => s + (p.x + 0.5) * p.r, 0) / g.reduce((s, p) => s + p.r, 0),
    );
    const expected = [285, 290, 295, 300, 305, 310, 315].map((L) => (((L - 280) / 60) * W) / 0.64);
    console.log(`Isothermen: Mitten ${centers.map((c) => c.toFixed(2)).join(", ")}`);
    expect(centers.length).toBe(expected.length);
    centers.forEach((c, i) => {
      expect(Math.abs(c - (expected[i] as number))).toBeLessThan(0.25);
    });
    // gleichmäßige Linienstärke: Kern-Integral ≈ 1 px · Deckkraft 0,85 je Linie, höchstens 3 Pixel breit
    for (const g of groups) {
      expect(g.length).toBeLessThanOrEqual(3);
      const integral = g.reduce((s, p) => s + p.r, 0) / 255;
      expect(Math.abs(integral - 0.85)).toBeLessThan(0.1);
    }
    // zwischen den Linien transparent
    expect(px(Math.round(((expected[0] as number) + (expected[1] as number)) / 2), row)[3]).toBe(0);
  });
});
