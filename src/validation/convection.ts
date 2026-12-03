// Konvektions-Benchmarks (Task_14) als gemeinsame Läufe für Testsuite und Validierungsgalerie (Task_21):
// de Vahl Davis (mittlere Nu), Rayleigh-Bénard-Einsetzen, Konjugation. Dimensionslos über die Stoffwerte:
// L = 1, ΔT = 1, α = k/(ρc_p) = 1, ν = Pr, gβ = Ra·Pr. Aufarbeitung docs/research/Task_14-konvektion-kopplung.md.

import { GpuConvection } from "../sim/gpu/convection";
import { GpuFlowSolver } from "../sim/gpu/flow";
import { GpuHeatSolver } from "../sim/gpu/heat-solver";
import { type AccuracyMode, MODES } from "../sim/modes";
import { type FlowSideBc, uIndex, vIndex } from "../sim/ref/flow";
import { openFlowProblem } from "../sim/ref/flow-analysis";
import { createProblem, type Side } from "../sim/ref/problem";

export const PR = 0.71;
const T_REF = 300;

export interface RunControl {
  /** Fortschritt 0…1 (grob) */
  onProgress?: (f: number) => void;
  signal?: AbortSignal;
}

export class ValidationAborted extends Error {
  constructor() {
    super("abgebrochen");
    this.name = "ValidationAborted";
  }
}

const check = (c: RunControl) => {
  if (c.signal?.aborted) throw new ValidationAborted();
};

export interface ConvectionCase {
  nx: number;
  ny: number;
  w: number;
  h: number;
  ra: number;
  heatBc: Parameters<typeof createProblem>[0]["bc"];
  flowBc: Record<Side, FlowSideBc>;
  /** Festkörperspalte [i0, i1) mit Leitfähigkeit k (Konjugation) */
  solid?: { i0: number; i1: number; k: number };
  mode: AccuracyMode;
}

export function setupConvection(device: GPUDevice, c: ConvectionCase) {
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
  const destroy = () => {
    conv.destroy();
    fs.destroy();
    hs.destroy();
  };
  return { hs, fs, conv, dx, dy, destroy };
}

export type ConvectionSetup = ReturnType<typeof setupConvection>;

/** Läuft, bis die Randflüsse West/Ost stationär sind; mittlere Zufuhrrate West und Ost (W/m). */
export async function runSteadyFluxes(
  s: ConvectionSetup,
  block: number,
  maxBlocks: number,
  tol = 2e-4,
  ctl: RunControl = {},
) {
  let prev = await s.hs.readEnergy();
  let qw = Number.NaN;
  let qe = Number.NaN;
  let last = Number.NaN;
  for (let b = 0; b < maxBlocks; b++) {
    check(ctl);
    s.conv.step(block);
    const e = await s.hs.readEnergy();
    const dt = e.time - prev.time;
    qw = (e.supplied.west - prev.supplied.west) / dt;
    qe = (e.supplied.east - prev.supplied.east) / dt;
    prev = e;
    const change = Math.abs(qw - last) / Math.abs(qw);
    last = qw;
    // Fortschritt grob aus der Konvergenz (log der Änderung gegen die Toleranz)
    if (Number.isFinite(change) && change > 0)
      ctl.onProgress?.(Math.min(0.99, Math.max(b / maxBlocks, Math.log(1 / change) / Math.log(1 / tol))));
    if (b > 4 && change < tol && Math.abs(qw + qe) < 2 * tol * Math.abs(qw)) break;
  }
  return { qw, qe, time: prev.time };
}

/** Seitlich beheiztes Quadrat (de Vahl Davis): Nu = Zufuhr West (L = 1, k = 1, ΔT = 1). */
export const cavityCase = (ra: number, n: number, mode: AccuracyMode): ConvectionCase => ({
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

export async function deVahlDavis(
  device: GPUDevice,
  ra: number,
  n: number,
  mode: AccuracyMode,
  ctl: RunControl = {},
) {
  const s = setupConvection(device, cavityCase(ra, n, mode));
  try {
    const r = await runSteadyFluxes(s, n >= 256 ? 4000 : 2000, 400, 2e-4, ctl);
    return { nu: r.qw, east: -r.qe, time: r.time };
  } finally {
    s.destroy();
  }
}

/**
 * Rayleigh-Bénard zwischen starren Platten, eine Rolle zwischen Gleitwänden: Amplitude max|v| nach dem
 * Einschwingen (t = 1) und nach ≈ 3 Diffusionszeiten (t = 4); Verhältnis > 1 = wächst.
 */
export async function rayleighBenard(device: GPUDevice, ra: number, ctl: RunControl = {}) {
  const n = 32;
  const W = Math.PI / 3.117;
  const s = setupConvection(device, {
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
  try {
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
    const run = async (t: number) => {
      for (;;) {
        check(ctl);
        s.conv.step(500);
        const c = await s.fs.readClock();
        ctl.onProgress?.(Math.min(0.99, c.time / 4));
        if (c.time >= t) return;
      }
    };
    await run(1);
    const a1 = await amp();
    await run(4);
    const a2 = await amp();
    return { a1, a2, ratio: a2 / a1 };
  } finally {
    s.destroy();
  }
}

/** Konjugation: Wand (k = 2) zwischen zwei Fluidräumen; stationär Fluss West, Wand, Ost. */
export async function conjugateWall(device: GPUDevice, ctl: RunControl = {}) {
  const nx = 80;
  const ny = 40;
  const s = setupConvection(device, {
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
  try {
    const r = await runSteadyFluxes(s, 2000, 600, 2e-5, ctl);
    // Leitungsfluss durch die Mitte der Wand (keine Advektion im Festkörper): Σ k (T_i − T_{i+1}) / Δx · Δy
    const T = await s.hs.readTemperature();
    let qWall = 0;
    for (let j = 0; j < ny; j++)
      qWall += ((2 * ((T[j * nx + 39] as number) - (T[j * nx + 40] as number))) / s.dx) * s.dy;
    return { west: r.qw, wall: qWall, east: -r.qe, time: r.time };
  } finally {
    s.destroy();
  }
}
