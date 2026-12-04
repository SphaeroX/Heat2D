// Task_32, Schwerkraft beliebiger Richtung und radial im f64-Löser. Orakel (docs/research/Task_32-schwerkraft.md,
// 4): gedrehte Szene = gedrehte Lösung (Symmetrie), g = 0 → reine Leitung, hydrostatischer Ruhezustand
// (well-balanced), Standardrichtung bitgleich zum bisherigen Pfad.
import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import {
  addBuoyancy,
  addBuoyancyForces,
  type CoupledState,
  stepCoupled,
} from "../../../../src/sim/ref/convection";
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

const walls: Record<Side, FlowSideBc> = {
  west: { type: "wall" },
  east: { type: "wall" },
  south: { type: "wall" },
  north: { type: "wall" },
};
const G = 9.80665;

type Bc = Partial<Record<Side, { type: "dirichlet"; T: number }>>;

function cavity(n: number, L: number, bc: Bc) {
  const dx = L / n;
  const N = n * n;
  const pr = createProblem({
    nx: n,
    ny: n,
    dx,
    dy: dx,
    k: new Float64Array(N).fill(0.026),
    rhoCp: new Float64Array(N).fill(1200),
    bc,
  });
  const coef = buildCoefficients(pr);
  const flowPr = openFlowProblem({ nx: n, ny: n, dx, dy: dx }, 1.2, 1.8e-5, walls);
  const geo = buildFlowGeometry(flowPr);
  return { coef, flowPr, geo, dx };
}

describe("Auftrieb mit Richtung", () => {
  it("Standardrichtung (θ = 0) ist bitgleich zum bisherigen v-Pfad, u bleibt 0", () => {
    const { geo } = cavity(12, 0.02, {});
    const T = Float64Array.from({ length: 144 }, (_, p) => 290 + ((p * 7919) % 31));
    const v0 = new Float64Array(geo.nx * (geo.ny + 1));
    addBuoyancy(geo, T, 0.0327, 300, v0);
    const u1 = new Float64Array((geo.nx + 1) * geo.ny);
    const v1 = new Float64Array(v0.length);
    addBuoyancyForces(
      geo,
      T,
      { cf: 1200, gBeta: 0.0327, tb: 300, gravity: { kind: "uniform", x: 0, y: -1 } },
      u1,
      v1,
    );
    expect(v1).toEqual(v0);
    expect(u1.every((x) => x === 0)).toBe(true);
  });

  it("gedrehter Hohlraum (heiß unten, g nach +x) = gedrehte Standardlösung (Ra ≈ 10⁴, 32²)", () => {
    const n = 32;
    const gBeta = G / 300;
    // Ra = gβΔT L³/(να) ≈ 10⁴ mit Luft (ν = 1,5e-5, α = 2,17e-5), ΔT = 10 K
    const L = Math.cbrt((1e4 * 1.5e-5 * (0.026 / 1200)) / (gBeta * 10));
    const std = cavity(n, L, { west: { type: "dirichlet", T: 305 }, east: { type: "dirichlet", T: 295 } });
    const rot = cavity(n, L, { south: { type: "dirichlet", T: 305 }, north: { type: "dirichlet", T: 295 } });
    const s1: CoupledState = {
      flow: createFlowState(std.geo),
      T: new Float64Array(n * n).fill(300),
      time: 0,
      steps: 0,
    };
    const s2: CoupledState = {
      flow: createFlowState(rot.geo),
      T: new Float64Array(n * n).fill(300),
      time: 0,
      steps: 0,
    };
    const dt = 0.5 * maxStableDt(std.coef);
    for (let s = 0; s < 300; s++) {
      stepCoupled(std.coef, std.flowPr, std.geo, s1, dt, { cf: 1200, gBeta, tb: 300 }, { tol: 1e-13 });
      stepCoupled(
        rot.coef,
        rot.flowPr,
        rot.geo,
        s2,
        dt,
        { cf: 1200, gBeta, tb: 300, gravity: { kind: "uniform", x: 1, y: 0 } },
        { tol: 1e-13 },
      );
    }
    // Drehung um +90°: Punkt (x, y) → (L − y, x); Zelle (i, j) → (n−1−j, i); (u, v) → (−v, u)
    let dT = 0;
    let dU = 0;
    let umax = 0;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++)
        dT = Math.max(dT, Math.abs((s1.T[j * n + i] as number) - (s2.T[i * n + (n - 1 - j)] as number)));
    // u-Knoten der Standardlösung (Fläche i zwischen Zellen i−1, i in Zeile j) ↔ v-Knoten der gedrehten (Spalte n−1−j, Fläche i)
    for (let j = 0; j < n; j++)
      for (let i = 0; i <= n; i++) {
        const us = s1.flow.u[uIndex(n, i, j)] as number;
        const vr = s2.flow.v[vIndex(n, n - 1 - j, i)] as number;
        umax = Math.max(umax, Math.abs(us));
        dU = Math.max(dU, Math.abs(us - vr));
      }
    expect(umax).toBeGreaterThan(1e-4); // es strömt wirklich
    expect(dT).toBeLessThan(1e-9 * 10);
    expect(dU).toBeLessThan(1e-7 * umax);
  });

  it("g = 0: Strömung bleibt 0, Temperatur = reine Leitung", () => {
    const n = 16;
    const c = cavity(n, 0.02, { west: { type: "dirichlet", T: 320 } });
    const st: CoupledState = {
      flow: createFlowState(c.geo),
      T: new Float64Array(n * n).fill(300),
      time: 0,
      steps: 0,
    };
    const dt = 0.5 * maxStableDt(c.coef);
    for (let s = 0; s < 50; s++)
      stepCoupled(c.coef, c.flowPr, c.geo, st, dt, {
        cf: 1200,
        gBeta: 0,
        tb: 300,
        gravity: { kind: "uniform", x: 0.6, y: -0.8 },
      });
    expect(Math.max(...Array.from(st.flow.u, Math.abs), ...Array.from(st.flow.v, Math.abs))).toBe(0);
    // reine Leitung: gleiche Rechnung ohne Strömung; Zeile ist in y konstant
    for (let j = 1; j < n; j++)
      for (let i = 0; i < n; i++) expect(st.T[j * n + i]).toBeCloseTo(st.T[i] as number, 12);
    expect(st.T[0]).toBeGreaterThan(300);
  });

  const rest = (
    label: string,
    gravity: { kind: "uniform"; x: number; y: number } | { kind: "radial"; x: number; y: number },
    tAt: (x: number, y: number) => number,
  ) =>
    it(`hydrostatische Ruhe: ${label}`, () => {
      const n = 16;
      const c = cavity(n, 0.16, {});
      expect(c.dx).toBe(0.01);
      const T = new Float64Array(n * n);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) T[j * n + i] = tAt((i + 0.5) * c.dx, (j + 0.5) * c.dx);
      // Leitung aus: nur die Kraft-/Druckbalance prüfen (Temperatur bleibt so exakt linear)
      const coef = { ...c.coef, cap: new Float64Array(n * n).fill(1e30) };
      const st: CoupledState = { flow: createFlowState(c.geo), T, time: 0, steps: 0 };
      const gBeta = G / 300;
      // Der erste Schritt hinterlässt einen kleinen Rest (Stufe 1 ohne ausgeglichenen Druck, wie im Task_14-Test);
      // er klingt viskos ab. Schritt zusätzlich unter der Auftriebsfrequenz N = √(gβ|∇T|) = 1,4 1/s, sonst
      // schaukelt der explizite Auftrieb Rundungsreste der schrägen Schichtung auf.
      const dtN = 0.5 / Math.sqrt(gBeta * 60);
      for (let s = 0; s < 1500; s++) {
        const dt = Math.min(flowTimeStep(c.flowPr, c.geo, st.flow, 0.5), dtN);
        stepCoupled(coef, c.flowPr, c.geo, st, dt, { cf: 1200, gBeta, tb: 300, gravity }, { tol: 1e-13 });
      }
      const uRef = gBeta * 10;
      const umax = Math.max(...Array.from(st.flow.u, Math.abs), ...Array.from(st.flow.v, Math.abs));
      expect(umax).toBeLessThan(1e-9 * uRef);
    });

  for (const deg of [0, 30, 90, 137]) {
    const a = (deg * Math.PI) / 180;
    const d = { x: Math.sin(a), y: -Math.cos(a) };
    // stabil: wärmer „oben“ = gegen g; T = 300 − 60·(d·r)
    rest(`gleichförmig ${deg}°`, { kind: "uniform", ...d }, (x, y) => 300 - 60 * (d.x * x + d.y * y));
  }
  rest(
    "radial (T linear in r)",
    { kind: "radial", x: 0.08, y: 0.08 },
    (x, y) => 290 + 60 * Math.hypot(x - 0.08, y - 0.08),
  );
});
