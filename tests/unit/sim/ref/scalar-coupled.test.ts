// Task_60: Skalar in der gekoppelten f64-Rechnung (Aufarbeitung Task_59, 7.4): geschlossener Kasten mit
// Naturkonvektion – Menge Σ ε_eff·V·w konstant auf 10⁻¹², keine neuen Extrema, w ≡ 0 bleibt exakt 0; dasselbe
// mit einer schrägen Wand (angeschnittene Zellen, Regel ε_eff = max(ε, θ)). Δt beachtet die Diffusionsgrenze.
import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { flowProblemFromScene } from "../../../../src/sim/flow-scene";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import {
  COUPLED_DT_FACTOR,
  type CoupledState,
  coupledTimeStep,
  GRAVITY,
  stepCoupled,
} from "../../../../src/sim/ref/convection";
import { maxStableDt } from "../../../../src/sim/ref/explicit";
import { buildFlowGeometry, createFlowState } from "../../../../src/sim/ref/flow";
import { scalarDtLimit, scalarGeometry, scalarMass } from "../../../../src/sim/ref/scalar";

function cavity(slanted: boolean): SceneDocument {
  return {
    name: "Kasten",
    domain: { width: 0.1, height: 0.1 },
    grid: { nx: 32, ny: 32 },
    initialTemperature: 293.15,
    background: { material: "air" },
    boundary: {
      west: { type: "dirichlet", T: 303.15 },
      east: { type: "dirichlet", T: 283.15 },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: {
      air: { name: "Luft", k: 0.0259, rho: 1.2, cp: 1006, phase: "fluid", mu: 1.81e-5, beta: 1 / 293.15 },
      wall: { name: "Wand", k: 1, rho: 1000, cp: 1000, phase: "solid" },
    },
    shapes: slanted
      ? [
          {
            id: "w",
            name: "schräg",
            geometry: { kind: "rect", width: 0.05, height: 0.012 },
            transform: { x: 0.05, y: 0.04, rotation: 0.43 },
            material: "wall",
            role: { kind: "none" },
          },
        ]
      : [],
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

function run(doc: SceneDocument, w0: (x: number, y: number) => number, steps: number, D = 2.42e-5) {
  const fields = rasterizeScene(doc);
  const asm = assembleProblem(doc, fields);
  const coef = buildCoefficients(asm.problem);
  const pr = flowProblemFromScene(doc, fields);
  if (!pr) throw new Error("keine Strömung");
  const geo = buildFlowGeometry(pr);
  const sg = scalarGeometry(pr, geo);
  const { nx, ny } = coef.grid;
  const w = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++)
      w[j * nx + i] = sg.eps[j * nx + i] === 0 ? 0 : w0((i + 0.5) / nx, (j + 0.5) / ny);
  const st: CoupledState = {
    flow: createFlowState(geo),
    T: Float64Array.from(asm.T0),
    time: 0,
    steps: 0,
    scalars: [{ w, D, win: 0 }],
  };
  const params = { cf: 1.2 * 1006, gBeta: GRAVITY / 293.15, tb: 293.15 };
  const m0 = scalarMass(sg, w);
  let lo = 0;
  let hi = 0;
  const dtc = COUPLED_DT_FACTOR * maxStableDt(coef);
  let dtMin = Infinity;
  for (let s = 0; s < steps; s++) {
    const dt = coupledTimeStep(pr, geo, st, params, 0.5, dtc);
    dtMin = Math.min(dtMin, dt);
    stepCoupled(coef, pr, geo, st, dt, params);
    const ws = st.scalars?.[0]?.w as Float64Array;
    for (let p = 0; p < ws.length; p++) {
      if (sg.eps[p] === 0) continue;
      lo = Math.min(lo, ws[p] as number);
      hi = Math.max(hi, ws[p] as number);
    }
  }
  let vmax = 0;
  for (const v of st.flow.v) vmax = Math.max(vmax, Math.abs(v));
  const w1 = st.scalars?.[0]?.w as Float64Array;
  return { m0, m1: scalarMass(sg, w1), lo, hi, vmax, w: w1, sg, dtMin, h: coef.grid.dx };
}

describe("Skalar in der gekoppelten Rechnung (7.4)", () => {
  for (const slanted of [false, true]) {
    it(`${slanted ? "schräge Wand" : "Kasten"}: Menge auf 10⁻¹², keine neuen Extrema, Strömung läuft`, () => {
      const r = run(cavity(slanted), (x) => (x < 0.5 ? 1 : 0), 300);
      expect(r.vmax).toBeGreaterThan(1e-3);
      expect(Math.abs(r.m1 - r.m0) / r.m0).toBeLessThan(1e-12);
      expect(r.lo).toBeGreaterThanOrEqual(-1e-12);
      expect(r.hi).toBeLessThanOrEqual(1 + 1e-12);
      if (slanted) {
        // angeschnittene Zellen vorhanden, ε_eff ≥ ε
        expect(r.sg.eps.some((e) => e > 0 && e < 1)).toBe(true);
      }
      // Markierung hat sich bewegt (nicht nur Diffusion an der Mittellinie)
      expect(r.w.some((c, p) => r.sg.eps[p] !== 0 && c > 0.05 && c < 0.95)).toBe(true);
    });
  }

  it("w ≡ 0 bleibt exakt 0 (Differenzform), auch mit schräger Wand", () => {
    const r = run(cavity(true), () => 0, 100);
    expect(r.w.every((c) => c === 0)).toBe(true);
  });

  it("großes D: Δt der Kopplung hält die Diffusionsgrenze des Skalars", () => {
    const D = 5e-3;
    const r = run(cavity(false), (x) => (x < 0.5 ? 1 : 0), 20, D);
    expect(r.dtMin).toBeLessThanOrEqual(scalarDtLimit(D, r.h, r.h) * (1 + 1e-12));
    expect(r.lo).toBeGreaterThanOrEqual(-1e-12);
    expect(r.hi).toBeLessThanOrEqual(1 + 1e-12);
  });
});
