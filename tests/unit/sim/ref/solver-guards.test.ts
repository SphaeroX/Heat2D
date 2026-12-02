import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { maxStableDt, StabilityError, stepExplicit } from "../../../../src/sim/ref/explicit";
import { SingularProblemError, solveSteady, stepImplicit } from "../../../../src/sim/ref/implicit";
import { ConvergenceError } from "../../../../src/sim/ref/pcg";
import { createProblem } from "../../../../src/sim/ref/problem";

// Akzeptanzkriterien: Stabilitätsprüfung explizit (Aufarbeitung 4.1), Abbruch nur bei Toleranz (5),
// singuläre stationäre Probleme werden gemeldet (3.6), ungültige Stoffwerte abgewiesen.

const K = 2;
const RHO_CP = 1e6;
const D = 0.01;

describe("Stabilitätsgrenze explizit", () => {
  it("homogen, adiabat: Δt_max = ρc_p Δx²/(4k)", () => {
    const c = buildCoefficients(createProblem({ nx: 8, ny: 6, dx: D, dy: D, k: K, rhoCp: RHO_CP }));
    expect(maxStableDt(c) / ((RHO_CP * D * D) / (4 * K)) - 1).toBeCloseTo(0, 14);
  });

  it("Dirichlet rundum: Ecke begrenzt auf ρc_p Δx²/(6k)", () => {
    const bc = { type: "dirichlet", T: 0 } as const;
    const c = buildCoefficients(
      createProblem({
        nx: 8,
        ny: 6,
        dx: D,
        dy: D,
        k: K,
        rhoCp: RHO_CP,
        bc: { west: bc, east: bc, south: bc, north: bc },
      }),
    );
    expect(maxStableDt(c) / ((RHO_CP * D * D) / (6 * K)) - 1).toBeCloseTo(0, 14);
  });

  it("Δt über der Grenze wird abgewiesen, an der Grenze nicht", () => {
    const c = buildCoefficients(createProblem({ nx: 4, ny: 4, dx: D, dy: D, k: K, rhoCp: RHO_CP }));
    const T = new Float64Array(16);
    const dt = maxStableDt(c);
    expect(() => stepExplicit(c, T, dt)).not.toThrow();
    expect(() => stepExplicit(c, T, dt * 1.001)).toThrow(StabilityError);
    expect(() => stepExplicit(c, T, -1)).toThrow();
  });

  it("an der Grenze bleibt das Maximumprinzip erhalten (kein Überschwingen bei Kupfer/Dämmstoff)", () => {
    const nx = 10;
    const k = new Float64Array(nx * 3).map((_, p) => (p % nx < 5 ? 400 : 0.03));
    const rhoCp = new Float64Array(nx * 3).map((_, p) => (p % nx < 5 ? 3.4e6 : 3e4));
    const c = buildCoefficients(createProblem({ nx, ny: 3, dx: D, dy: D, k, rhoCp }));
    let T = new Float64Array(nx * 3).map((_, p) => (p % nx === 4 ? 100 : 0));
    const dt = maxStableDt(c);
    for (let s = 0; s < 200; s++) {
      T = stepExplicit(c, T, dt);
      for (const v of T) {
        expect(v).toBeGreaterThanOrEqual(-1e-12);
        expect(v).toBeLessThanOrEqual(100 + 1e-12);
      }
    }
  });
});

describe("Gleichungslöser bricht nur bei erreichter Toleranz ab", () => {
  const bc = { type: "dirichlet", T: 0 } as const;
  const pr = createProblem({
    nx: 40,
    ny: 40,
    dx: D,
    dy: D,
    k: K,
    rhoCp: RHO_CP,
    q: 1e4,
    bc: { west: bc, east: bc, south: bc, north: bc },
  });
  const c = buildCoefficients(pr);

  it("zu wenige erlaubte Iterationen → ConvergenceError statt stiller Rückgabe", () => {
    expect(() => solveSteady(c, { tol: 1e-12, maxIterations: 5 })).toThrow(ConvergenceError);
    expect(() => stepImplicit(c, new Float64Array(1600), 1e6, { tol: 1e-12, maxIterations: 3 })).toThrow(
      ConvergenceError,
    );
  });

  it("meldet erreichtes Residuum ≤ Toleranz", () => {
    const r = solveSteady(c, { tol: 1e-11 });
    expect(r.relativeResidual).toBeLessThanOrEqual(1e-11);
    expect(r.iterations).toBeGreaterThan(0);
  });

  it("reine Neumann-Box stationär → SingularProblemError", () => {
    const c2 = buildCoefficients(createProblem({ nx: 6, ny: 6, dx: D, dy: D, k: K, rhoCp: RHO_CP, q: 1 }));
    expect(() => solveSteady(c2)).toThrow(SingularProblemError);
  });

  it("Verankerung: feste Zelle verankert, reiner Neumann-Zufluss nicht (→ SingularProblemError)", () => {
    const fixed = new Uint8Array(36);
    fixed[0] = 1; // feste Zelle unten links …
    const c4 = buildCoefficients(
      createProblem({
        nx: 6,
        ny: 6,
        dx: D,
        dy: D,
        k: K,
        rhoCp: RHO_CP,
        fixed,
        fixedT: 5,
        bc: { west: { type: "robin", h: 10, Tinf: 0 } },
      }),
    );
    // … verankert das Gebiet trotzdem (Kopplung über ihre inneren Flächen): regulär
    expect(() => solveSteady(c4, { tol: 1e-12 })).not.toThrow();
    const c5 = buildCoefficients(
      createProblem({
        nx: 6,
        ny: 6,
        dx: D,
        dy: D,
        k: K,
        rhoCp: RHO_CP,
        bc: { west: { type: "neumann", qIn: 3 } },
      }),
    );
    expect(() => solveSteady(c5)).toThrow(SingularProblemError);
  });

  it("adiabate Box mit fester Spalte: stationär überall T_fix", () => {
    // Spalte 2 ist fest; beide Seiten sind über sie verankert.
    const fixed = new Uint8Array(36).map((_, p) => (p % 6 === 2 ? 1 : 0));
    const c3 = buildCoefficients(
      createProblem({ nx: 6, ny: 6, dx: D, dy: D, k: K, rhoCp: RHO_CP, fixed, fixedT: 5, q: 0 }),
    );
    const { T } = solveSteady(c3, { tol: 1e-13 });
    for (const v of T) expect(Math.abs(v - 5)).toBeLessThan(1e-9);
  });
});

describe("Eingaben werden geprüft", () => {
  it("k ≤ 0, ρc_p ≤ 0, NaN und falsche Feldlängen werden abgewiesen", () => {
    const base = { nx: 3, ny: 2, dx: D, dy: D, k: K, rhoCp: RHO_CP };
    expect(() => createProblem({ ...base, k: 0 })).toThrow();
    expect(() => createProblem({ ...base, rhoCp: -1 })).toThrow();
    expect(() => createProblem({ ...base, q: Number.NaN })).toThrow();
    expect(() => createProblem({ ...base, k: new Float64Array(5) })).toThrow();
    expect(() => createProblem({ ...base, dx: 0 })).toThrow();
    expect(() => createProblem({ ...base, bc: { west: { type: "robin", h: -1, Tinf: 0 } } })).toThrow();
    expect(() =>
      createProblem({ ...base, bc: { south: { type: "dirichlet", T: new Float64Array(2) } } }),
    ).toThrow();
  });
});
