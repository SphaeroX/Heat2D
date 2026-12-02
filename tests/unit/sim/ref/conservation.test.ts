import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { energyBalance, storedEnergy } from "../../../../src/sim/ref/energy";
import { maxStableDt, stepExplicit } from "../../../../src/sim/ref/explicit";
import { stepImplicit } from "../../../../src/sim/ref/implicit";
import { createProblem } from "../../../../src/sim/ref/problem";
import { rng } from "./helpers/oracles";

// Orakel: Erhaltungssätze (Aufarbeitung Abschnitt 6 und 7.4).

function randomField(n: number, r: () => number, lo: number, hi: number): Float64Array {
  const f = new Float64Array(n);
  for (let p = 0; p < n; p++) f[p] = lo + (hi - lo) * r();
  return f;
}

/** Heterogene Box: k über vier Größenordnungen (Dämmstoff bis Kupfer). */
function heterogeneous(nx: number, ny: number, seed: number) {
  const r = rng(seed);
  const n = nx * ny;
  const k = new Float64Array(n);
  for (let p = 0; p < n; p++) k[p] = 10 ** (-1.5 + 4 * r());
  return { k, rhoCp: randomField(n, r, 1e5, 4e6), T: randomField(n, r, -10, 10) };
}

function scale(c: ReturnType<typeof buildCoefficients>, T: Float64Array): number {
  let s = 0;
  for (let p = 0; p < T.length; p++) s += (c.cap[p] ?? 0) * Math.abs(T[p] ?? 0);
  return s;
}

describe("Energieerhaltung", () => {
  it("adiabate Box explizit: Gesamtenergie relativ konstant < 1e-12", () => {
    const nx = 24;
    const ny = 16;
    const h = heterogeneous(nx, ny, 1);
    const c = buildCoefficients(createProblem({ nx, ny, dx: 0.01, dy: 0.01, k: h.k, rhoCp: h.rhoCp }));
    const e0 = storedEnergy(c, h.T);
    const sc = scale(c, h.T);
    const dt = maxStableDt(c);
    let T = Float64Array.from(h.T);
    let next = new Float64Array(T.length);
    for (let s = 0; s < 2000; s++) {
      stepExplicit(c, T, dt, next);
      [T, next] = [next, T];
    }
    expect(Math.abs(storedEnergy(c, T) - e0) / sc).toBeLessThan(1e-12);
  });

  it("adiabate Box implizit (große Δt): Gesamtenergie relativ konstant < 1e-12", () => {
    const nx = 24;
    const ny = 16;
    const h = heterogeneous(nx, ny, 2);
    const c = buildCoefficients(createProblem({ nx, ny, dx: 0.01, dy: 0.01, k: h.k, rhoCp: h.rhoCp }));
    const e0 = storedEnergy(c, h.T);
    const sc = scale(c, h.T);
    let T = Float64Array.from(h.T);
    for (const dt of [0.1, 10, 1000, 1e5, 1e7]) T = stepImplicit(c, T, dt, { tol: 1e-14 }).T;
    expect(Math.abs(storedEnergy(c, T) - e0) / sc).toBeLessThan(1e-12);
  });

  it("Box mit Quelle: Energiezuwachs = eingespeiste Leistung · Zeit", () => {
    const nx = 16;
    const ny = 12;
    const h = heterogeneous(nx, ny, 3);
    const r = rng(4);
    const q = randomField(nx * ny, r, 0, 5e4); // W/m³
    const dx = 0.005;
    const dy = 0.004;
    const c = buildCoefficients(createProblem({ nx, ny, dx, dy, k: h.k, rhoCp: h.rhoCp, q }));
    let power = 0; // W/m
    for (let p = 0; p < q.length; p++) power += (q[p] ?? 0) * dx * dy;
    const dt = maxStableDt(c);
    const steps = 500;
    let T = Float64Array.from(h.T);
    let next = new Float64Array(T.length);
    const e0 = storedEnergy(c, T);
    for (let s = 0; s < steps; s++) {
      stepExplicit(c, T, dt, next);
      [T, next] = [next, T];
    }
    const injected = power * dt * steps;
    expect(Math.abs((storedEnergy(c, T) - e0) / injected - 1)).toBeLessThan(1e-12);

    let Ti = Float64Array.from(h.T);
    for (let s = 0; s < 5; s++) Ti = stepImplicit(c, Ti, 100 * dt, { tol: 1e-14 }).T;
    expect(Math.abs((storedEnergy(c, Ti) - e0) / (power * 500 * dt) - 1)).toBeLessThan(1e-12);
  });

  it("Bilanz mit allen Randarten, festen Zellen und Quellen ist geschlossen", () => {
    const nx = 20;
    const ny = 14;
    const h = heterogeneous(nx, ny, 5);
    const r = rng(6);
    const n = nx * ny;
    const fixed = new Uint8Array(n);
    const fixedT = new Float64Array(n);
    for (let j = 5; j < 9; j++) {
      for (let i = 6; i < 10; i++) {
        fixed[j * nx + i] = 1;
        fixedT[j * nx + i] = 35;
      }
    }
    // feste Zelle am Rand: ihre Randfläche muss wirkungslos sein
    fixed[0] = 1;
    fixedT[0] = -20;
    const pr = createProblem({
      nx,
      ny,
      dx: 0.01,
      dy: 0.012,
      k: h.k,
      rhoCp: h.rhoCp,
      q: randomField(n, r, -1e4, 3e4),
      fixed,
      fixedT,
      bc: {
        west: { type: "dirichlet", T: randomField(ny, r, -5, 5) },
        east: { type: "robin", h: 8, Tinf: 12 },
        south: { type: "neumann", qIn: randomField(nx, r, -50, 200) },
        north: { type: "robin", h: randomField(nx, r, 1, 100), Tinf: -3 },
      },
    });
    const c = buildCoefficients(pr);

    // explizit
    let T = Float64Array.from(h.T);
    const dt = maxStableDt(c);
    let next = new Float64Array(n);
    let sumImb = 0;
    let sumAbs = 0;
    for (let s = 0; s < 300; s++) {
      stepExplicit(c, T, dt, next);
      const b = energyBalance(c, T, next, dt, "explicit");
      sumImb += b.imbalance;
      sumAbs += Math.abs(b.west) + Math.abs(b.east) + Math.abs(b.south) + Math.abs(b.north);
      sumAbs += Math.abs(b.source) + Math.abs(b.fixed);
      [T, next] = [next, T];
    }
    expect(Math.abs(sumImb) / sumAbs).toBeLessThan(1e-12);
    // feste Zellen bleiben fest
    expect(T[0]).toBe(-20);
    expect(T[6 * nx + 7]).toBe(35);

    // implizit
    let imbI = 0;
    let absI = 0;
    let Ti = Float64Array.from(h.T);
    for (const dtI of [1, 30, 900]) {
      const { T: t1 } = stepImplicit(c, Ti, dtI, { tol: 1e-13 });
      const b = energyBalance(c, Ti, t1, dtI, "implicit");
      imbI += b.imbalance;
      absI += Math.abs(b.west) + Math.abs(b.east) + Math.abs(b.south) + Math.abs(b.north);
      absI += Math.abs(b.source) + Math.abs(b.fixed);
      Ti = t1;
    }
    expect(Math.abs(imbI) / absI).toBeLessThan(1e-9);
  });
});
