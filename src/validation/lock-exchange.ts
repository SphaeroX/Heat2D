// Lock-Exchange (Schwerestrom) als Validierungsfall für getrennte Luftmassen (Task_59). Kanal 30h × 2h, alle Ränder
// Haftwand und adiabat, kalter Hintergrund, warme Luftmasse (gleicher Materialschlüssel) über der linken Hälfte.
// Sollwert Fr = 0,574 (Härtel, Meiburg & Necker 2000); Aufbau: docs/research/Task_59-luftaustausch-feuchte.md, 7.6.

import type { SceneDocument } from "../core/scene/types";
import { flowProblemFromScene } from "../sim/flow-scene";
import { GpuConvection } from "../sim/gpu/convection";
import { GpuFlowSolver } from "../sim/gpu/flow";
import { GpuHeatSolver } from "../sim/gpu/heat-solver";
import { MODES } from "../sim/modes";
import { assembleProblem } from "../sim/raster/assemble";
import { rasterizeScene } from "../sim/raster/raster-cpu";
import { buildCoefficients } from "../sim/ref/coefficients";
import {
  COUPLED_DT_FACTOR,
  type ConvectionParams,
  type CoupledState,
  coupledTimeStep,
  GRAVITY,
  stepCoupled,
} from "../sim/ref/convection";
import { maxStableDt } from "../sim/ref/explicit";
import { buildFlowGeometry, createFlowState } from "../sim/ref/flow";
import { type RunControl, ValidationAborted } from "./convection";

const GR = 1.25e6;
const RHO = 1.2;
const MU = 1.8e-5;
const CP = 1005;
const H = 0.075;
const DT = 19;
const NU = MU / RHO;
const BETA = (GR * NU * NU) / (GRAVITY * H ** 3 * DT);

/** Kenngrößen des Falls (SI): halbe Kanalhöhe h, Auftriebsgeschwindigkeit u_b = √(g′h), Fluid „Luft, Pr = 1“. */
export const LOCK_EXCHANGE = {
  gr: GR,
  h: H,
  length: 30 * H,
  height: 2 * H,
  rho: RHO,
  mu: MU,
  nu: NU,
  cp: CP,
  k: MU * CP,
  beta: BETA,
  dT: DT,
  tCold: 275.15,
  ub: Math.sqrt(GRAVITY * BETA * DT * H),
  /** Messfenster und Laufzeit in Zeiteinheiten h/u_b */
  window: [5, 15] as const,
  tEnd: 16,
  cfl: 0.3,
} as const;

/** Szene: Hintergrund kalt, Luftmasse warm über der linken Hälfte (Haftwände, adiabat). */
export function lockExchangeScene(nx: number, ny: number): SceneDocument {
  const c = LOCK_EXCHANGE;
  return {
    name: "Lock-Exchange",
    domain: { width: c.length, height: c.height },
    grid: { nx, ny },
    initialTemperature: c.tCold,
    background: { material: "air-pr1" },
    boundary: {
      west: { type: "adiabatic" },
      east: { type: "adiabatic" },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: {
      "air-pr1": {
        name: "Luft (Pr = 1)",
        k: c.k,
        rho: c.rho,
        cp: c.cp,
        phase: "fluid",
        mu: c.mu,
        beta: c.beta,
      },
    },
    shapes: [
      {
        id: "warm",
        name: "Warme Luft",
        geometry: { kind: "rect", width: c.length / 2, height: c.height },
        transform: { x: c.length / 4, y: c.height / 2, rotation: 0 },
        material: "air-pr1",
        role: { kind: "none" },
        initialTemperature: c.tCold + c.dT,
      },
    ],
    flow: {
      boundary: {
        west: { type: "wall" },
        east: { type: "wall" },
        south: { type: "wall" },
        north: { type: "wall" },
      },
    },
  };
}

/** Steigung der Ausgleichsgeraden x(t) über die Stichproben mit t im Fenster [t0, t1]. */
export function fitFrontSpeed(samples: readonly { t: number; x: number }[], t0: number, t1: number): number {
  let n = 0;
  let st = 0;
  let sx = 0;
  let stt = 0;
  let stx = 0;
  for (const { t, x } of samples) {
    if (t < t0 || t > t1) continue;
    n++;
    st += t;
    sx += x;
    stt += t * t;
    stx += t * x;
  }
  if (n < 2) throw new Error("fitFrontSpeed: zu wenige Stichproben im Fenster");
  return (n * stx - st * sx) / (n * stt - st * st);
}

/** Lage der warmen Front (m): rechte Kante der äußersten Spalte mit T > T_kalt + ΔT/2. */
export function warmFront(T: Float64Array, nx: number, ny: number, dx: number, tMid: number): number {
  for (let i = nx - 1; i >= 0; i--)
    for (let j = 0; j < ny; j++) if ((T[j * nx + i] as number) > tMid) return (i + 1) * dx;
  return 0;
}

export interface LockExchangeResult {
  /** Froude-Zahl der warmen Front u_f/u_b */
  fr: number;
  tMin: number;
  tMax: number;
  /** |E − E₀| / (Σ C·ΔT) */
  energyRel: number;
  /** größte Geschwindigkeit am Ende, m/s */
  maxSpeed: number;
  steps: number;
  samples: { t: number; x: number }[];
  /** mittlerer Volumenstrom Q⁺ durch die Mittellinie für t* ∈ [2, 4], bezogen auf √(g′H³) mit H = 2h (NaN: GPU) */
  qStar: number;
  /** größtes |Q_netto|/Q⁺ durch die Mittellinie in diesem Zeitraum (NaN: GPU) */
  netRel: number;
}

/** Lauf mit dem f64-Referenzlöser über den Szenenpfad (Rasterung → Leitungs- und Strömungsproblem). */
export function runLockExchangeRef(nx: number, ny: number): LockExchangeResult {
  const c = LOCK_EXCHANGE;
  const doc = lockExchangeScene(nx, ny);
  const fields = rasterizeScene(doc);
  const asm = assembleProblem(doc, fields);
  const coef = buildCoefficients(asm.problem);
  const flowPr = flowProblemFromScene(doc, fields);
  if (!flowPr) throw new Error("Lock-Exchange: keine Strömung");
  const geo = buildFlowGeometry(flowPr);
  const st: CoupledState = { flow: createFlowState(geo), T: Float64Array.from(asm.T0), time: 0, steps: 0 };
  const params: ConvectionParams = { cf: c.rho * c.cp, gBeta: GRAVITY * c.beta, tb: c.tCold };
  const n = nx * ny;
  const energy = (T: Float64Array) => {
    let e = 0;
    for (let p = 0; p < n; p++) e += (coef.cap[p] as number) * (T[p] as number);
    return e;
  };
  let capSum = 0;
  for (let p = 0; p < n; p++) capSum += coef.cap[p] as number;
  const e0 = energy(st.T);
  const dtCond = COUPLED_DT_FACTOR * maxStableDt(coef);
  const dx = c.length / nx;
  const tUnit = c.h / c.ub;
  const tMid = c.tCold + c.dT / 2;
  const x0 = c.length / 2;
  const samples: { t: number; x: number }[] = [];
  let tMin = Infinity;
  let tMax = -Infinity;
  const dy = c.height / ny;
  const iMid = nx / 2;
  let qSum = 0;
  let qN = 0;
  let netRel = 0;
  while (st.time < c.tEnd * tUnit) {
    const dt = coupledTimeStep(flowPr, geo, st, params, c.cfl, dtCond);
    stepCoupled(coef, flowPr, geo, st, dt, params);
    for (const t of st.T) {
      if (t < tMin) tMin = t;
      if (t > tMax) tMax = t;
    }
    samples.push({ t: st.time / tUnit, x: (warmFront(st.T, nx, ny, dx, tMid) - x0) / c.h });
    const ts = st.time / tUnit;
    if (ts >= 2 && ts <= 4) {
      let qp = 0;
      let qn = 0;
      for (let j = 0; j < ny; j++) {
        const u = st.flow.u[j * (nx + 1) + iMid] as number;
        qp += Math.max(u, 0) * dy;
        qn += u * dy;
      }
      qSum += qp;
      qN++;
      netRel = Math.max(netRel, Math.abs(qn) / qp);
    }
  }
  const gRed = GRAVITY * c.beta * c.dT;
  let maxSpeed = 0;
  for (const u of st.flow.u) maxSpeed = Math.max(maxSpeed, Math.abs(u));
  for (const v of st.flow.v) maxSpeed = Math.max(maxSpeed, Math.abs(v));
  return {
    fr: fitFrontSpeed(samples, c.window[0], c.window[1]),
    tMin,
    tMax,
    energyRel: Math.abs(energy(st.T) - e0) / (capSum * c.dT),
    maxSpeed,
    steps: st.steps,
    samples,
    qStar: qSum / qN / Math.sqrt(gRed * c.height ** 3),
    netRel,
  };
}

/**
 * Lauf auf der GPU (Validierungsgalerie, Browser-Test): gleiche Szene über den Szenenpfad, CFL 0,3, Druck wie im
 * Modus „Genau“; Frontlage alle `sampleSteps` Teilschritte aus dem zurückgelesenen Temperaturfeld.
 */
export async function runLockExchangeGpu(
  device: GPUDevice,
  nx: number,
  ny: number,
  ctl: RunControl = {},
  sampleSteps = 8,
): Promise<LockExchangeResult> {
  const c = LOCK_EXCHANGE;
  const doc = lockExchangeScene(nx, ny);
  const fields = rasterizeScene(doc);
  const a = assembleProblem(doc, fields);
  const fp = flowProblemFromScene(doc, fields);
  if (!fp) throw new Error("Lock-Exchange: keine Strömung");
  const hs = GpuHeatSolver.create(device, a.problem, { tRef: a.tRef });
  hs.setTemperature(a.T0);
  const fs = GpuFlowSolver.create(device, fp);
  const m = MODES.accurate.flow;
  fs.setTimeControl({ cfl: c.cfl, dtMax: COUPLED_DT_FACTOR * hs.dtPos });
  fs.setPressureSolver({ tol: m.pressureTol, iterations: m.pressureIterations });
  const conv = GpuConvection.create(device, hs, fs, {
    cf: c.rho * c.cp,
    gBeta: GRAVITY * c.beta,
    tb: c.tCold,
  });
  const tUnit = c.h / c.ub;
  const dx = c.length / nx;
  const tMid = c.tCold + c.dT / 2;
  const samples: { t: number; x: number }[] = [];
  let tMin = Infinity;
  let tMax = -Infinity;
  let steps = 0;
  try {
    for (;;) {
      if (ctl.signal?.aborted) throw new ValidationAborted();
      conv.step(sampleSteps);
      steps += sampleSteps;
      const clock = await fs.readClock();
      if (clock.failed) throw new Error("Lock-Exchange: NaN-Sperre");
      const T = Float64Array.from(await hs.readTemperature());
      for (const t of T) {
        if (t < tMin) tMin = t;
        if (t > tMax) tMax = t;
      }
      samples.push({ t: clock.time / tUnit, x: (warmFront(T, nx, ny, dx, tMid) - c.length / 2) / c.h });
      ctl.onProgress?.(Math.min(0.99, clock.time / (c.tEnd * tUnit)));
      if (clock.time >= c.tEnd * tUnit) break;
    }
    const st = await fs.readState();
    let maxSpeed = 0;
    for (const u of st.u) maxSpeed = Math.max(maxSpeed, Math.abs(u));
    for (const v of st.v) maxSpeed = Math.max(maxSpeed, Math.abs(v));
    return {
      fr: fitFrontSpeed(samples, c.window[0], c.window[1]),
      tMin,
      tMax,
      energyRel: Number.NaN,
      maxSpeed,
      steps,
      samples,
      qStar: Number.NaN,
      netRel: Number.NaN,
    };
  } finally {
    conv.destroy();
    fs.destroy();
    hs.destroy();
  }
}
