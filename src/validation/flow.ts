// Strömungs-Benchmarks (Task_13) als gemeinsame Läufe für Testsuite und Validierungsgalerie (Task_21):
// deckelgetriebener Hohlraum (|ψ|min, Wirbelzentrum) und DFG 2D-2 (St, C_D,max, C_L,max), Modus „Genau“.
// Aufarbeitung docs/research/Task_13-stroemung-projektion.md, Abschnitt 4.

import { GpuFlowSolver } from "../sim/gpu/flow";
import { MODES } from "../sim/modes";
import { rasterizeScene } from "../sim/raster/raster-cpu";
import {
  boxMomentum,
  boxSurfaceForce,
  flowProblemFromFields,
  openFlowProblem,
  streamExtremum,
  streamFunction,
  upCrossings,
} from "../sim/ref/flow-analysis";
import { type RunControl, ValidationAborted } from "./convection";

const cfg = MODES.accurate.flow;

export class FlowDiverged extends Error {
  constructor() {
    super("Strömung divergiert (NaN)");
    this.name = "FlowDiverged";
  }
}

/** Deckelgetriebener Hohlraum n², Reynolds-Zahl Re, bis zur Zeit tEnd. */
export async function liddrivenCavity(
  device: GPUDevice,
  n: number,
  Re: number,
  tEnd: number,
  ctl: RunControl = {},
) {
  const h = 1 / n;
  const pr = openFlowProblem({ nx: n, ny: n, dx: h, dy: h }, 1, 1 / Re, {
    west: { type: "wall" },
    east: { type: "wall" },
    south: { type: "wall" },
    north: { type: "wall", velocity: 1 },
  });
  const gpu = GpuFlowSolver.create(device, pr);
  try {
    gpu.setTimeControl({ cfl: cfg.cfl });
    gpu.setPressureSolver({ tol: cfg.pressureTol, iterations: cfg.pressureIterations });
    const t0 = performance.now();
    let c = await gpu.readClock();
    while (c.time < tEnd) {
      if (ctl.signal?.aborted) throw new ValidationAborted();
      gpu.step(1000);
      c = await gpu.readClock();
      if (c.failed) throw new FlowDiverged();
      ctl.onProgress?.(Math.min(0.99, c.time / tEnd));
    }
    const st = await gpu.readState();
    const e = streamExtremum(gpu.geometry, streamFunction(gpu.geometry, st.u), "min");
    const stats = await gpu.readPressureStats();
    return {
      psi: -e.value,
      x: e.x,
      y: e.y,
      time: c.time,
      steps: c.steps,
      msPerStep: (performance.now() - t0) / c.steps,
      pressureEta: stats.worstEta,
      pressureFailed: stats.failed,
    };
  } finally {
    gpu.destroy();
  }
}

/** DFG 2D-2 (Re = 100): Kanal 2,2 × 0,41 m, Zylinder D = 0,1 m, 880 × 164 Zellen (D/h = 40). */
export async function dfgCylinder(device: GPUDevice, ctl: RunControl = {}) {
  const h = 0.41 / 164;
  const nx = 880;
  const ny = 164;
  const fields = rasterizeScene({
    name: "DFG 2D-2",
    domain: { width: nx * h, height: ny * h },
    grid: { nx, ny },
    initialTemperature: 293.15,
    background: { material: "f" },
    boundary: {
      west: { type: "adiabatic" },
      east: { type: "adiabatic" },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: {
      f: { name: "Fluid", k: 1, rho: 1, cp: 1, phase: "fluid" },
      s: { name: "Zylinder", k: 1, rho: 1, cp: 1, phase: "solid" },
    },
    shapes: [
      {
        id: "c",
        name: "Zylinder",
        geometry: { kind: "ellipse", width: 0.1, height: 0.1 },
        transform: { x: 0.2, y: 0.2, rotation: 0 },
        material: "s",
        role: { kind: "none" },
      },
    ],
  });
  const pr = flowProblemFromFields(fields, 1, 1e-3, {
    west: { type: "inlet", velocity: 1, profile: "parabolic" },
    east: { type: "outlet" },
    south: { type: "wall" },
    north: { type: "wall" },
  });
  const gpu = GpuFlowSolver.create(device, pr);
  try {
    gpu.setTimeControl({ cfl: cfg.cfl });
    gpu.setPressureSolver({ tol: cfg.pressureTol, iterations: cfg.pressureIterations });
    // Kontrollvolumen [0,1; 0,3]² (Aufarbeitung 5.2); Zeilen r0…r1 werden zurückgelesen
    const box = { i0: 40, i1: 120, j0: 40, j1: 120 };
    const r0 = box.j0 - 1;
    const r1 = box.j1 + 1;
    const lbox = { ...box, j0: box.j0 - r0, j1: box.j1 - r0 };
    const lgeo = { ...gpu.geometry, ny: r1 - r0 };
    const ts: number[] = [];
    const M: [number, number][] = [];
    const S: [number, number][] = [];
    const t0 = performance.now();
    let steps = 0;
    for (;;) {
      if (ctl.signal?.aborted) throw new ValidationAborted();
      gpu.step(10);
      const c = await gpu.readClock();
      if (c.failed) throw new FlowDiverged();
      const st = await gpu.readRows(r0, r1);
      ts.push(c.time);
      M.push(boxMomentum(pr, lgeo, st.u, st.v, lbox));
      S.push(boxSurfaceForce(pr, lgeo, st.u, st.v, st.p, lbox));
      steps = c.steps;
      ctl.onProgress?.(Math.min(0.99, c.time / 10));
      if (c.time > 10) break;
    }
    const cd: number[] = [];
    const cl: number[] = [];
    const tt: number[] = [];
    for (let k = 1; k + 1 < ts.length; k++) {
      const dtt = (ts[k + 1] as number) - (ts[k - 1] as number);
      const m1 = M[k + 1] as [number, number];
      const m0 = M[k - 1] as [number, number];
      const s = S[k] as [number, number];
      // C = 2F/(ρ U_mean² D) mit ρ = U_mean = 1, D = 0,1
      cd.push((2 * (-(m1[0] - m0[0]) / dtt + s[0])) / 0.1);
      cl.push((2 * (-(m1[1] - m0[1]) / dtt + s[1])) / 0.1);
      tt.push(ts[k] as number);
    }
    const up = upCrossings(tt, cl).filter((t) => t > 6);
    if (up.length < 5) throw new Error(`DFG 2D-2: zu wenige Perioden (${up.length})`);
    const per = up.slice(-5);
    const T = ((per[per.length - 1] as number) - (per[0] as number)) / (per.length - 1);
    const window = (a: number, b: number) =>
      tt.map((t, i) => [t, i] as const).filter(([t]) => t >= a && t < b);
    const maxIn = (arr: number[], a: number, b: number) =>
      Math.max(...window(a, b).map(([, i]) => arr[i] as number));
    const p0 = per[0] as number;
    return {
      st: 0.1 / T,
      cdMax: maxIn(cd, p0, Number.POSITIVE_INFINITY),
      clMax: maxIn(cl, p0, Number.POSITIVE_INFINITY),
      // eingeschwungen: C_D,max der beiden letzten Perioden
      cdA: maxIn(cd, per[2] as number, per[3] as number),
      cdB: maxIn(cd, per[3] as number, per[4] as number),
      steps,
      msPerStep: (performance.now() - t0) / steps,
    };
  } finally {
    gpu.destroy();
  }
}
