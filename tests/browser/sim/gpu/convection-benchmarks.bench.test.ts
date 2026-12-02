// Konvektions-Benchmarks (Task_14) auf der GPU gegen veröffentlichte Werte bzw. Stabilitätstheorie:
// - de Vahl Davis / Hortmann: mittlere Nusselt-Zahl im seitlich beheizten Quadrat (Pr = 0,71)
// - Rayleigh-Bénard zwischen starren Platten: Ra = 1600 klingt ab, Ra = 1800 wächst (Ra_c = 1707,76)
// - Konjugation: Wand zwischen zwei Fluidräumen, stationär gleicher Fluss links, in der Wand und rechts
// Dimensionslos über die Stoffwerte: L = 1, ΔT = 1, α = k/(ρc_p) = 1, ν = Pr, gβ = Ra·Pr.
// Aufarbeitung docs/research/Task_14-konvektion-kopplung.md, Abschnitt 4 (Orakel 6–8).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GpuConvection } from "../../../../src/sim/gpu/convection";
import { GpuFlowSolver } from "../../../../src/sim/gpu/flow";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { MODES } from "../../../../src/sim/modes";
import { type FlowSideBc, uIndex, vIndex } from "../../../../src/sim/ref/flow";
import { openFlowProblem } from "../../../../src/sim/ref/flow-analysis";
import { createProblem, type Side } from "../../../../src/sim/ref/problem";
import { requireDevice } from "../../helpers/gpu";

let device: GPUDevice;
let software = false;
beforeAll(async () => {
  const r = await requireDevice();
  device = r.device;
  software = r.adapter.info?.isFallbackAdapter === true || /swiftshader/i.test(r.adapter.info?.vendor ?? "");
});
afterAll(() => device?.destroy());

const PR = 0.71;
const T_REF = 300;

interface Case {
  nx: number;
  ny: number;
  w: number;
  h: number;
  ra: number;
  heatBc: Parameters<typeof createProblem>[0]["bc"];
  flowBc: Record<Side, FlowSideBc>;
  /** Festkörperspalte [i0, i1) mit Leitfähigkeit kSolid (Konjugation) */
  solid?: { i0: number; i1: number; k: number };
  mode: "interactive" | "accurate";
}

function setup(c: Case) {
  const { nx, ny } = c;
  const n = nx * ny;
  const dx = c.w / nx;
  const dy = c.h / ny;
  const k = new Float64Array(n).fill(1);
  const rhoCp = new Float64Array(n).fill(1);
  const flow = openFlowProblem({ nx, ny, dx, dy }, 1, PR, c.flowBc);
  if (c.solid) {
    for (let j = 0; j < ny; j++)
      for (let i = c.solid.i0; i < c.solid.i1; i++) {
        k[j * nx + i] = c.solid.k;
        flow.fluid[j * nx + i] = 0;
        flow.thetaU[uIndex(nx, i, j)] = 0;
        flow.thetaU[uIndex(nx, i + 1, j)] = 0;
        flow.thetaV[vIndex(nx, i, j)] = 0;
        flow.thetaV[vIndex(nx, i, j + 1)] = 0;
      }
  }
  const heat = createProblem({ nx, ny, dx, dy, k, rhoCp, bc: c.heatBc });
  const hs = GpuHeatSolver.create(device, heat, { tRef: T_REF });
  const fs = GpuFlowSolver.create(device, flow);
  const m = MODES[c.mode].flow;
  fs.setTimeControl({ cfl: m.cfl, dtMax: 0.8 * hs.dtPos });
  fs.setPressureSolver({ tol: m.pressureTol, iterations: m.pressureIterations });
  const conv = GpuConvection.create(device, hs, fs, { cf: 1, gBeta: c.ra * PR, tb: T_REF + 0.5 });
  return { hs, fs, conv, dx, dy };
}

/** Läuft bis die Randflüsse West/Ost stationär sind; liefert die mittlere Zufuhrrate West und Ost (W/m). */
async function runSteady(s: ReturnType<typeof setup>, block: number, maxBlocks: number, tol = 2e-4) {
  let prev = await s.hs.readEnergy();
  let qw = Number.NaN;
  let qe = Number.NaN;
  let last = Number.NaN;
  for (let b = 0; b < maxBlocks; b++) {
    s.conv.step(block);
    const e = await s.hs.readEnergy();
    const dt = e.time - prev.time;
    qw = (e.supplied.west - prev.supplied.west) / dt;
    qe = (e.supplied.east - prev.supplied.east) / dt;
    prev = e;
    const change = Math.abs(qw - last) / Math.abs(qw);
    last = qw;
    if (b > 4 && change < tol && Math.abs(qw + qe) < 2 * tol * Math.abs(qw)) break;
  }
  return { qw, qe, time: prev.time };
}

const HORTMANN: Record<number, number> = { 1e4: 2.245, 1e5: 4.522, 1e6: 8.825 };

const cavity = (ra: number, n: number, mode: Case["mode"]): Case => ({
  nx: n,
  ny: n,
  w: 1,
  h: 1,
  ra,
  heatBc: { west: { type: "dirichlet", T: T_REF + 1 }, east: { type: "dirichlet", T: T_REF } },
  flowBc: {
    west: { type: "wall" },
    east: { type: "wall" },
    south: { type: "wall" },
    north: { type: "wall" },
  },
  mode,
});

describe("de Vahl Davis – mittlere Nusselt-Zahl an der heißen Wand", () => {
  const cases: [number, number, Case["mode"], number][] = [
    [1e4, 64, "accurate", 0.01],
    [1e5, 128, "accurate", 0.01],
    [1e6, 256, "accurate", 0.01],
    [1e4, 32, "interactive", 0.05],
    [1e5, 64, "interactive", 0.05],
    [1e6, 128, "interactive", 0.05],
  ];
  for (const [ra, n, mode, tol] of cases) {
    it(`Ra = ${ra.toExponential(0)}, ${n}², ${mode}: Nu innerhalb ${tol * 100} % von Hortmann`, async (ctx) => {
      if (software && n > 64) ctx.skip();
      const s = setup(cavity(ra, n, mode));
      const t0 = performance.now();
      const r = await runSteady(s, n >= 256 ? 4000 : 2000, 400);
      const ms = performance.now() - t0;
      const nu = r.qw; // L = H = 1, k = 1, ΔT = 1
      const ref = HORTMANN[ra] as number;
      console.log(
        `de Vahl Davis Ra ${ra.toExponential(0)} ${n}² ${mode}: Nu ${nu.toFixed(4)} (Hortmann ${ref}, ${(((nu - ref) / ref) * 100).toFixed(2)} %), Ost ${(-r.qe).toFixed(4)}, t ${r.time.toFixed(4)}, ${(ms / 1000).toFixed(1)} s`,
      );
      expect(Math.abs(nu - ref) / ref).toBeLessThan(tol);
      s.conv.destroy();
      s.fs.destroy();
      s.hs.destroy();
    }, 1_200_000);
  }
});

describe("Rayleigh-Bénard – Einsetzen der Konvektion (Ra_c = 1707,76)", () => {
  const W = Math.PI / 3.117; // halbe kritische Wellenlänge: eine Rolle zwischen Gleitwänden
  for (const [ra, grows] of [
    [1600, false],
    [1800, true],
  ] as const) {
    it(`Ra = ${ra} ${grows ? "wächst" : "klingt ab"}`, async () => {
      const n = 32;
      const s = setup({
        nx: n,
        ny: n,
        w: W,
        h: 1,
        ra,
        heatBc: { south: { type: "dirichlet", T: T_REF + 1 }, north: { type: "dirichlet", T: T_REF } },
        flowBc: {
          west: { type: "slip" },
          east: { type: "slip" },
          south: { type: "wall" },
          north: { type: "wall" },
        },
        mode: "accurate",
      });
      // Leitungsprofil + kleine Störung in der Form der Rolle
      const T = new Float64Array(n * n);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) / n) * W;
          const y = (j + 0.5) / n;
          T[j * n + i] = T_REF + 1 - y + 1e-3 * Math.cos((Math.PI * x) / W) * Math.sin(Math.PI * y);
        }
      s.hs.setTemperature(T);
      const amp = async () => {
        const st = await s.fs.readState();
        let m = 0;
        for (const x of st.v) m = Math.max(m, Math.abs(x));
        return m;
      };
      // Einschwingen in die Eigenform, dann Verlauf über ≈ 3 Diffusionszeiten
      const run = async (t: number) => {
        for (;;) {
          s.conv.step(500);
          const c = await s.fs.readClock();
          if (c.time >= t) return;
        }
      };
      await run(1);
      const a1 = await amp();
      await run(4);
      const a2 = await amp();
      console.log(
        `Rayleigh-Bénard Ra ${ra}: |v| ${a1.toExponential(3)} → ${a2.toExponential(3)} (×${(a2 / a1).toFixed(3)})`,
      );
      if (grows) expect(a2).toBeGreaterThan(a1 * 1.05);
      else expect(a2).toBeLessThan(a1 * 0.95);
      s.conv.destroy();
      s.fs.destroy();
      s.hs.destroy();
    }, 600_000);
  }
});

describe("Konjugation – Wand zwischen zwei Fluidräumen", () => {
  it("stationär: Fluss links = Fluss in der Wand = Fluss rechts (< 1e-4)", async () => {
    const nx = 80;
    const ny = 40;
    const s = setup({
      nx,
      ny,
      w: 2,
      h: 1,
      ra: 2e4,
      heatBc: { west: { type: "dirichlet", T: T_REF + 1 }, east: { type: "dirichlet", T: T_REF } },
      flowBc: {
        west: { type: "wall" },
        east: { type: "wall" },
        south: { type: "wall" },
        north: { type: "wall" },
      },
      solid: { i0: 36, i1: 44, k: 2 },
      mode: "accurate",
    });
    const r = await runSteady(s, 2000, 600, 2e-5);
    // Leitungsfluss durch die Mitte der Wand (keine Advektion im Festkörper): Σ k (T_i − T_{i+1}) / Δx · Δy
    const T = await s.hs.readTemperature();
    let qWall = 0;
    for (let j = 0; j < ny; j++)
      qWall += ((2 * ((T[j * nx + 39] as number) - (T[j * nx + 40] as number))) / s.dx) * s.dy;
    console.log(
      `Konjugation: West ${r.qw.toFixed(5)}, Wand ${qWall.toFixed(5)}, Ost ${(-r.qe).toFixed(5)}, t ${r.time.toFixed(3)}`,
    );
    expect(Math.abs(qWall - r.qw) / r.qw).toBeLessThan(1e-4);
    expect(Math.abs(-r.qe - r.qw) / r.qw).toBeLessThan(1e-4);
    s.conv.destroy();
    s.fs.destroy();
    s.hs.destroy();
  }, 1_200_000);
});
