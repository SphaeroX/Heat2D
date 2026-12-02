// f64-Kopplung Strömung + Temperatur (Task_14) gegen Orakel: diskrete Erhaltung der Advektion, exakte
// Bilanz eines gekoppelten Schritts (geschlossen und mit Einlass/Auslass), Beschränktheit (TVD),
// Hydrostatik (stabil geschichtetes Fluid bleibt in Ruhe). Orakel: docs/research/Task_14-konvektion-kopplung.md, 4.
import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import {
  advectionRate,
  type CoupledState,
  emptyAdvectionPower,
  faceFluxes,
  stepCoupled,
} from "../../../../src/sim/ref/convection";
import { storedEnergy } from "../../../../src/sim/ref/energy";
import { maxStableDt } from "../../../../src/sim/ref/explicit";
import {
  buildFlowGeometry,
  createFlowState,
  type FlowSideBc,
  flowTimeStep,
  uIndex,
  vIndex,
} from "../../../../src/sim/ref/flow";
import { openFlowProblem } from "../../../../src/sim/ref/flow-analysis";
import { createProblem, type Side } from "../../../../src/sim/ref/problem";
import { rng } from "./helpers/oracles";

const walls: Record<Side, FlowSideBc> = {
  west: { type: "wall" },
  east: { type: "wall" },
  south: { type: "wall" },
  north: { type: "wall" },
};

/** Quellenfreies MAC-Feld aus einer Stromfunktion an den Ecken (ψ = 0 am Rand → kein Randdurchfluss). */
function streamField(nx: number, ny: number, dx: number, dy: number, seed = 1) {
  const r = rng(seed);
  const psi = new Float64Array((nx + 1) * (ny + 1));
  for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) psi[j * (nx + 1) + i] = r() - 0.5;
  const P = (i: number, j: number) => psi[j * (nx + 1) + i] as number;
  const u = new Float64Array((nx + 1) * ny);
  const v = new Float64Array(nx * (ny + 1));
  for (let j = 0; j < ny; j++)
    for (let i = 0; i <= nx; i++) u[uIndex(nx, i, j)] = (P(i, j + 1) - P(i, j)) / dy;
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i < nx; i++) v[vIndex(nx, i, j)] = -(P(i + 1, j) - P(i, j)) / dx;
  return { u, v };
}

describe("Advektion in Flussform", () => {
  it("hebt innere Flüsse exakt auf (Σ A_p = 0 bei quellenfreiem Feld ohne Randdurchfluss)", () => {
    const nx = 24;
    const ny = 18;
    const geo = buildFlowGeometry(openFlowProblem({ nx, ny, dx: 0.1, dy: 0.08 }, 1.2, 1.8e-5, walls));
    const { u, v } = streamField(nx, ny, 0.1, 0.08, 3);
    const { fu, fv } = faceFluxes(geo, u, v);
    const r = rng(9);
    const T = Float64Array.from({ length: nx * ny }, () => 280 + 40 * r());
    const pw = emptyAdvectionPower();
    const a = advectionRate(nx, ny, new Uint8Array(nx * ny), T, fu, fv, 1200, 293, undefined, pw);
    let sum = 0;
    let mag = 0;
    for (const x of a) {
      sum += x;
      mag += Math.abs(x);
    }
    expect(Math.abs(sum)).toBeLessThan(1e-12 * mag);
    expect(pw.west + pw.east + pw.south + pw.north).toBe(0);
  });

  it("erzeugt in gleichförmiger Strömung keine neuen Extrema (TVD, Sprungprofil)", () => {
    const nx = 64;
    const ny = 4;
    const dx = 0.01;
    const geo = buildFlowGeometry(
      openFlowProblem({ nx, ny, dx, dy: dx }, 1, 1e-3, {
        west: { type: "inlet", velocity: 1 },
        east: { type: "outlet" },
        south: { type: "slip" },
        north: { type: "slip" },
      }),
    );
    const u = new Float64Array((nx + 1) * ny).fill(1);
    const v = new Float64Array(nx * (ny + 1));
    const { fu, fv } = faceFluxes(geo, u, v);
    let T = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) T[j * nx + i] = i >= 10 && i < 20 ? 1 : 0;
    const cap = dx * dx; // C_f = 1
    const dt = 0.4 * dx; // CFL 0,4
    const fixed = new Uint8Array(nx * ny);
    for (let s = 0; s < 40; s++) {
      const a0 = advectionRate(nx, ny, fixed, T, fu, fv, 1, 0);
      const T1 = T.map((t, p) => t + (dt * (a0[p] as number)) / cap);
      const a1 = advectionRate(nx, ny, fixed, T1, fu, fv, 1, 0);
      T = T.map((t, p) => t + (0.5 * dt * ((a0[p] as number) + (a1[p] as number))) / cap);
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (const t of T) {
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
    expect(lo).toBeGreaterThan(-1e-12);
    expect(hi).toBeLessThan(1 + 1e-12);
    // Puls ist nach 40·0,4 = 16 Zellen gewandert: Schwerpunkt bei ≈ 15 + 16 = 31
    let m = 0;
    let s1 = 0;
    for (let i = 0; i < nx; i++) {
      m += T[i] as number;
      s1 += (T[i] as number) * i;
    }
    expect(s1 / m).toBeCloseTo(30.5, 0);
  });
});

/** Kasten mit Hindernis (feste und freie Zellen), Luft-ähnliche Stoffwerte. */
function coupledBox(nx: number, ny: number, bc: Record<Side, FlowSideBc>, heated = true) {
  const dx = 0.01;
  const n = nx * ny;
  const fixed = new Uint8Array(n);
  const fixedT = new Float64Array(n);
  const k = new Float64Array(n).fill(0.026);
  const rhoCp = new Float64Array(n).fill(1200);
  const q = new Float64Array(n);
  // fester heißer Block und eine Wärmequelle
  for (let j = 3; j < 6; j++)
    for (let i = 4; i < 7; i++) {
      fixed[j * nx + i] = heated ? 1 : 0;
      fixedT[j * nx + i] = 330;
    }
  q[(ny - 4) * nx + nx - 5] = 2e4;
  const pr = createProblem({
    nx,
    ny,
    dx,
    dy: dx,
    k,
    rhoCp,
    q,
    fixed,
    fixedT,
    bc: { west: { type: "robin", h: 10, Tinf: 290 } },
  });
  const coef = buildCoefficients(pr);
  const flowPr = openFlowProblem({ nx, ny, dx, dy: dx }, 1.2, 1.8e-5, bc);
  // Zellen des festen Blocks sind für die Strömung Festkörper
  for (let j = 3; j < 6; j++)
    for (let i = 4; i < 7; i++) {
      if (!heated) continue;
      flowPr.fluid[j * nx + i] = 0;
      flowPr.thetaU[uIndex(nx, i, j)] = 0;
      flowPr.thetaU[uIndex(nx, i + 1, j)] = 0;
      flowPr.thetaV[vIndex(nx, i, j)] = 0;
      flowPr.thetaV[vIndex(nx, i, j + 1)] = 0;
    }
  const geo = buildFlowGeometry(flowPr);
  const T = new Float64Array(n).fill(293);
  for (let p = 0; p < n; p++) if (fixed[p] === 1) T[p] = 330;
  const st: CoupledState = { flow: createFlowState(geo), T, time: 0, steps: 0 };
  return { coef, flowPr, geo, st };
}

describe("Gekoppelter Schritt (Heun über Leitung + Advektion)", () => {
  it("schließt die Energiebilanz exakt in der geschlossenen Box mit Auftrieb", () => {
    const { coef, flowPr, geo, st } = coupledBox(20, 16, walls);
    const params = { cf: 1200, gBeta: 9.80665 / 293, tb: 293 };
    const dtPos = maxStableDt(coef);
    let worst = 0;
    for (let s = 0; s < 60; s++) {
      const dt = Math.min(flowTimeStep(flowPr, geo, st.flow, 0.5), 0.8 * dtPos);
      const e0 = storedEnergy(coef, st.T);
      const r = stepCoupled(coef, flowPr, geo, st, dt, params);
      const dE = storedEnergy(coef, st.T) - e0;
      worst = Math.max(worst, Math.abs(dE - r.supplied) / (Math.abs(r.supplied) + Math.abs(dE) + 1e-300));
    }
    expect(worst).toBeLessThan(1e-10);
    // Auftrieb hat das Fluid in Bewegung gesetzt
    expect(Math.max(...st.flow.v.map(Math.abs))).toBeGreaterThan(1e-4);
  });

  it("schließt die Bilanz mit Einlass und Auslass (Enthalpie über die Ränder)", () => {
    const { coef, flowPr, geo, st } = coupledBox(24, 12, {
      west: { type: "inlet", velocity: 0.05 },
      east: { type: "outlet" },
      south: { type: "wall" },
      north: { type: "wall" },
    });
    const params = { cf: 1200, gBeta: 9.80665 / 293, tb: 285 };
    const dtPos = maxStableDt(coef);
    let worst = 0;
    let adv = 0;
    for (let s = 0; s < 80; s++) {
      const dt = Math.min(flowTimeStep(flowPr, geo, st.flow, 0.5), 0.8 * dtPos);
      const e0 = storedEnergy(coef, st.T);
      const r = stepCoupled(coef, flowPr, geo, st, dt, params);
      const dE = storedEnergy(coef, st.T) - e0;
      worst = Math.max(worst, Math.abs(dE - r.supplied) / (Math.abs(r.supplied) + Math.abs(dE) + 1e-300));
      adv += r.boundary.east;
    }
    expect(worst).toBeLessThan(1e-10);
    // warme Luft verlässt das Gebiet über den Auslass (negative Zufuhr Ost)
    expect(adv).toBeLessThan(0);
  });

  it("lässt ein stabil geschichtetes Fluid in Ruhe (Auftrieb wird vom Druck aufgenommen)", () => {
    const nx = 16;
    const ny = 16;
    const dx = 0.01;
    const n = nx * ny;
    const pr = createProblem({
      nx,
      ny,
      dx,
      dy: dx,
      k: new Float64Array(n).fill(0.026),
      rhoCp: new Float64Array(n).fill(1200),
      bc: {
        south: { type: "dirichlet", T: 290 },
        north: { type: "dirichlet", T: 310 },
      },
    });
    const coef = buildCoefficients(pr);
    const flowPr = openFlowProblem({ nx, ny, dx, dy: dx }, 1.2, 1.8e-5, walls);
    const geo = buildFlowGeometry(flowPr);
    // lineares Profil = stationäre Leitungslösung zwischen 290 K und 310 K
    const T = new Float64Array(n);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) T[j * nx + i] = 290 + (20 * (j + 0.5)) / ny;
    const st: CoupledState = { flow: createFlowState(geo), T, time: 0, steps: 0 };
    const gBeta = 9.80665 / 300;
    const dtPos = maxStableDt(coef);
    // Der erste Schritt erzeugt einen kleinen Rest (Stufe 1 ohne ausgeglichenen Druck); er muss abklingen.
    for (let s = 0; s < 400; s++) {
      const dt = Math.min(flowTimeStep(flowPr, geo, st.flow, 0.5), 0.8 * dtPos);
      stepCoupled(coef, flowPr, geo, st, dt, { cf: 1200, gBeta, tb: 300 });
    }
    const uRef = gBeta * 10; // m/s, die ein unbalancierter Auftrieb (ΔT = 10 K) in 1 s erzeugte
    const umax = Math.max(...Array.from(st.flow.u, Math.abs), ...Array.from(st.flow.v, Math.abs));
    expect(umax).toBeLessThan(1e-9 * uRef);
  });
});
