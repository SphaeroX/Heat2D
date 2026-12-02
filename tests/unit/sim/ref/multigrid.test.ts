import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { solveSteady, stepImplicit } from "../../../../src/sim/ref/implicit";
import {
  applyLevel,
  coarsenLevel,
  fineLevel,
  levelDiagonal,
  type MgLevel,
  MultigridPreconditioner,
  prolongAdd,
  restrictResidual,
} from "../../../../src/sim/ref/multigrid";
import { solvePcg } from "../../../../src/sim/ref/pcg";
import { createProblem } from "../../../../src/sim/ref/problem";
import { rng } from "./helpers/oracles";

// Mehrgitter-Vorkonditionierer (Aufarbeitung Task_11, Abschnitt 3). Orakel: Galerkin-Bedingung
// A_c = PᵀAP mit stückweise konstantem P (dicht nachgerechnet), Symmetrie/Definitheit des V-Zyklus,
// analytische Lösungen und der Jacobi-PCG-Referenzlöser aus Task_04.

function randomLevel(nx: number, ny: number, seed: number, inactiveShare = 0.15): MgLevel {
  const r = rng(seed);
  const n = nx * ny;
  const L: MgLevel = {
    nx,
    ny,
    cap: new Float64Array(n),
    s0: new Float64Array(n),
    wx: new Float64Array(n),
    wy: new Float64Array(n),
    active: new Uint8Array(n),
  };
  for (let p = 0; p < n; p++) L.active[p] = r() < inactiveShare ? 0 : 1;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (!L.active[p]) continue;
      L.cap[p] = r() * 3;
      L.s0[p] = r() < 0.3 ? r() : 0;
      // Flächengewichte über 4 Dekaden (Sprünge), nur zwischen aktiven Zellen
      if (i < nx - 1 && L.active[p + 1]) L.wx[p] = 10 ** (4 * r() - 2);
      if (j < ny - 1 && L.active[p + nx]) L.wy[p] = 10 ** (4 * r() - 2);
    }
  }
  return L;
}

/** P·xc: stückweise konstante Prolongation (dichtes Orakel, unabhängig von prolongAdd). */
function prolong(f: MgLevel, nxc: number, xc: Float64Array): Float64Array {
  const x = new Float64Array(f.nx * f.ny);
  for (let j = 0; j < f.ny; j++)
    for (let i = 0; i < f.nx; i++) {
      const p = j * f.nx + i;
      x[p] = f.active[p] ? (xc[Math.floor(j / 2) * nxc + Math.floor(i / 2)] as number) : 0;
    }
  return x;
}
/** Pᵀ·v */
function restrict(f: MgLevel, nxc: number, nyc: number, v: Float64Array): Float64Array {
  const out = new Float64Array(nxc * nyc);
  for (let j = 0; j < f.ny; j++)
    for (let i = 0; i < f.nx; i++) {
      const p = j * f.nx + i;
      const P = Math.floor(j / 2) * nxc + Math.floor(i / 2);
      if (f.active[p]) out[P] = (out[P] as number) + (v[p] as number);
    }
  return out;
}
function maxDiff(a: Float64Array, b: Float64Array): number {
  let d = 0;
  for (let p = 0; p < a.length; p++) d = Math.max(d, Math.abs((a[p] as number) - (b[p] as number)));
  return d;
}
function span(a: Float64Array): number {
  return Math.max(...a) - Math.min(...a);
}
const dot = (a: Float64Array, b: Float64Array) => a.reduce((s, v, i) => s + v * (b[i] as number), 0);
function randVec(n: number, seed: number): Float64Array {
  const r = rng(seed);
  return Float64Array.from({ length: n }, () => r() - 0.5);
}

describe("Vergröberung (Galerkin über 2×2-Aggregate)", () => {
  it.each([
    [8, 6],
    [7, 5],
    [9, 1],
  ])("grober Operator = PᵀAP auf aktiven Zeilen (%i×%i)", (nx, ny) => {
    const f = randomLevel(nx, ny, nx * 31 + ny);
    const c = coarsenLevel(f, 1);
    const sigma = 0.7;
    for (let t = 0; t < 4; t++) {
      const xc = randVec(c.nx * c.ny, 100 + t);
      const Ax = new Float64Array(nx * ny);
      applyLevel(f, sigma, prolong(f, c.nx, xc), Ax);
      // inaktive feine Zeilen sind Identität, P ist dort 0 → für PᵀAP auf 0 setzen
      for (let p = 0; p < Ax.length; p++) if (!f.active[p]) Ax[p] = 0;
      const ref = restrict(f, c.nx, c.ny, Ax);
      const out = new Float64Array(c.nx * c.ny);
      applyLevel(c, sigma, xc, out);
      for (let P = 0; P < out.length; P++) {
        if (!c.active[P]) continue;
        expect(Math.abs((out[P] as number) - (ref[P] as number))).toBeLessThan(
          1e-12 * (1 + Math.abs(ref[P] as number)),
        );
      }
    }
  });

  it("Überkorrektur skaliert nur die Flächengewichte", () => {
    const f = randomLevel(10, 8, 5);
    const g = coarsenLevel(f, 1);
    const h = coarsenLevel(f, 0.5);
    for (let P = 0; P < g.wx.length; P++) {
      expect(h.wx[P]).toBeCloseTo((g.wx[P] as number) * 0.5, 14);
      expect(h.wy[P]).toBeCloseTo((g.wy[P] as number) * 0.5, 14);
      expect(h.cap[P]).toBe(g.cap[P]);
      expect(h.s0[P]).toBe(g.s0[P]);
    }
  });

  it("Restriktion = Pᵀ(b − Ax), Prolongation = x + P·x_c", () => {
    const f = randomLevel(9, 7, 11);
    const c = coarsenLevel(f, 1);
    const b = randVec(63, 1);
    const x = randVec(63, 2);
    const Ax = new Float64Array(63);
    applyLevel(f, 0.3, x, Ax);
    const r = b.map((v, p) => (f.active[p] ? v - (Ax[p] as number) : 0));
    const ref = restrict(f, c.nx, c.ny, r);
    const bc = new Float64Array(c.nx * c.ny);
    restrictResidual(f, 0.3, b, x, c, bc);
    for (let P = 0; P < bc.length; P++) expect(bc[P]).toBeCloseTo(ref[P] as number, 12);
    const xc = randVec(c.nx * c.ny, 3);
    const y = Float64Array.from(x);
    prolongAdd(f, c, xc, y);
    const px = prolong(f, c.nx, xc);
    for (let p = 0; p < 63; p++) expect(y[p]).toBeCloseTo((x[p] as number) + (px[p] as number), 14);
  });
});

describe("V-Zyklus als Vorkonditionierer", () => {
  it.each([0, 2.5])("symmetrisch und positiv definit (σ = %f, ungerade Größe, inaktive Zellen)", (sigma) => {
    const f = randomLevel(19, 13, 77);
    // jede Komponente braucht eine Senke: Rand links als Senke
    for (let j = 0; j < 13; j++) if (f.active[j * 19]) f.s0[j * 19] = (f.s0[j * 19] as number) + 1;
    const mg = new MultigridPreconditioner(f, {}, sigma);
    const n = 19 * 13;
    for (let t = 0; t < 5; t++) {
      const u = randVec(n, 10 + t);
      const v = randVec(n, 20 + t);
      for (let p = 0; p < n; p++) if (!f.active[p]) u[p] = v[p] = 0;
      const Bu = new Float64Array(n);
      const Bv = new Float64Array(n);
      mg.apply(u, Bu);
      mg.apply(v, Bv);
      const a = dot(v, Bu);
      const b = dot(u, Bv);
      expect(Math.abs(a - b)).toBeLessThan(1e-12 * (Math.abs(a) + Math.abs(b)));
      expect(dot(u, Bu)).toBeGreaterThan(0);
    }
  });
});

/** Kupfer/Luft-Gebiet (Kontrast 1,5·10⁴) bzw. homogen; Dirichlet links, Robin rechts. */
function physicalProblem(n: number, copper: boolean) {
  const k = new Float64Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n;
      const y = (j + 0.5) / n;
      const cu = (x - 0.55) ** 2 + (y - 0.4) ** 2 < 0.05 || (x > 0.2 && x < 0.27 && y > 0.1);
      k[j * n + i] = copper ? (cu ? 401 : 0.026) : 1;
    }
  return buildCoefficients(
    createProblem({
      nx: n,
      ny: n,
      dx: 0.5 / n,
      dy: 0.5 / n,
      k,
      rhoCp: 1e6,
      q: (() => {
        const q = new Float64Array(n * n);
        q[Math.floor(n * 0.8) * n + Math.floor(n * 0.7)] = 1e3 * n * n;
        return q;
      })(),
      bc: {
        west: { type: "dirichlet", T: 300 },
        east: { type: "robin", h: 10, Tinf: 280 },
      },
    }),
  );
}

describe("MGPCG (f64)", () => {
  it.each([
    [128, false],
    [256, false],
    [512, false],
    [128, true],
    [256, true],
    [512, true],
  ])("stationär %i², Kupfer/Luft = %s: ≥ 1 Dekade Residuum je ≤ 3 Iterationen", (n, copper) => {
    const c = physicalProblem(n, copper);
    let its = 0;
    const res = solveSteady(c, { tol: 1e-8, multigrid: {}, onIteration: (i) => (its = i) });
    // Rückwärtsfehler 1e-8 aus η₀ = 1 (Startwert 0): 8 Dekaden
    expect(res.relativeResidual).toBeLessThanOrEqual(1e-8);
    expect(its / 8).toBeLessThanOrEqual(3);
  });

  it("Kupfer/Luft 1,5·10⁴ stockt nicht (Iterationsobergrenze 40 für 1e-10)", () => {
    const c = physicalProblem(256, true);
    expect(() => solveSteady(c, { tol: 1e-10, multigrid: {}, maxIterations: 40 })).not.toThrow();
  });

  it("stationär: gleiche Lösung wie Jacobi-PCG (Task_04)", () => {
    const c = physicalProblem(64, true);
    const a = solveSteady(c, { tol: 1e-13 }).T;
    const b = solveSteady(c, { tol: 1e-13, multigrid: {} }).T;
    expect(maxDiff(a, b) / span(a)).toBeLessThan(1e-9);
  });

  it.each([1, 100, 1e5])("Rückwärts-Euler Δt = %f s: gleiche Lösung wie Jacobi-PCG", (dt) => {
    const c = physicalProblem(64, true);
    const T0 = new Float64Array(64 * 64).fill(290);
    const a = stepImplicit(c, T0, dt, { tol: 1e-13 }).T;
    const b = stepImplicit(c, T0, dt, { tol: 1e-13, multigrid: {} }).T;
    expect(maxDiff(a, b) / span(a)).toBeLessThan(1e-9);
  });

  // Rückwärtsfehler 1e-13 gewichtet Zeilen mit der Diagonale: in der Dämmung (k 1e4-fach kleiner)
  // bleibt ein größerer Temperaturfehler zulässig → Kriterium 1e-8 statt Rundungsniveau
  it("Zweischichtwand stationär: Fluss exakt (Reihenschaltung, relativ < 1e-8)", () => {
    const nx = 40;
    const ny = 8;
    const L = 0.2;
    const dx = L / nx;
    const k = new Float64Array(nx * ny);
    for (let p = 0; p < k.length; p++) k[p] = p % nx < 15 ? 0.04 : 400;
    const c = buildCoefficients(
      createProblem({
        nx,
        ny,
        dx,
        dy: dx,
        k,
        rhoCp: 1e6,
        bc: { west: { type: "dirichlet", T: 300 }, east: { type: "dirichlet", T: 280 } },
      }),
    );
    const T = solveSteady(c, { tol: 1e-13, multigrid: {} }).T;
    const q = 20 / ((15 * dx) / 0.04 + (25 * dx) / 400);
    const A = c.sides.west.A;
    for (let j = 0; j < ny; j++) {
      const qNum = ((A[j] as number) * (300 - (T[j * nx] as number))) / dx;
      expect(Math.abs(qNum - q) / q).toBeLessThan(1e-8);
    }
  });

  it.each([1, 10, 100, 1000])("zwei Körper: Endtemperatur unabhängig von Δt = %f s (< 1e-8 K)", (dt) => {
    const NX = 20;
    const NY = 10;
    const k = new Float64Array(NX * NY);
    const rhoCp = new Float64Array(NX * NY);
    let T = new Float64Array(NX * NY);
    for (let p = 0; p < k.length; p++) {
      const first = p % NX < 7;
      k[p] = first ? 50 : 0.5;
      rhoCp[p] = first ? 3.6e6 : 1.5e6;
      T[p] = first ? 80 : 10;
    }
    const tEq = (3.6e6 * 70 * 80 + 1.5e6 * 130 * 10) / (3.6e6 * 70 + 1.5e6 * 130);
    const c = buildCoefficients(createProblem({ nx: NX, ny: NY, dx: 1e-4, dy: 1e-4, k, rhoCp }));
    const steps = Math.max(12, Math.ceil(200 / dt));
    for (let s = 0; s < steps; s++) T = stepImplicit(c, T, dt, { tol: 1e-13, multigrid: {} }).T;
    for (let p = 0; p < T.length; p++) expect(Math.abs((T[p] as number) - tEq)).toBeLessThan(1e-8);
  });

  it("Feinste Ebene aus den Koeffizienten: A = Systemmatrix aus Task_04 (Diagonale)", () => {
    const c = physicalProblem(16, true);
    const L = fineLevel(c);
    const d = levelDiagonal(L, 0);
    // Zeilensumme von A = Senke s0 (ohne Kapazität): Σ_q A_pq = s0_p
    const ones = new Float64Array(256).fill(1);
    for (let p = 0; p < 256; p++) if (!L.active[p]) ones[p] = 0;
    const out = new Float64Array(256);
    applyLevel(L, 0, ones, out);
    for (let p = 0; p < 256; p++) {
      if (!L.active[p]) continue;
      expect(out[p]).toBeCloseTo(L.s0[p] as number, 9);
      expect(d[p]).toBeGreaterThan(0);
    }
    // PCG mit Jacobi auf derselben Ebene konvergiert (Konsistenz von applyLevel/levelDiagonal)
    const b = randVec(256, 4);
    for (let p = 0; p < 256; p++) if (!L.active[p]) b[p] = 0;
    const x = new Float64Array(256);
    expect(() => solvePcg((v, o) => applyLevel(L, 0, v, o), d, b, x, { tol: 1e-10 })).not.toThrow();
  });
});
