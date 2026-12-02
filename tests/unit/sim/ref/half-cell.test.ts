import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { powerTerms } from "../../../../src/sim/ref/energy";
import { solveSteady } from "../../../../src/sim/ref/implicit";
import { createProblem } from "../../../../src/sim/ref/problem";
import { rng } from "./helpers/oracles";

// Erweiterung des Task_04-Schemas um Halbzellen-Leitfähigkeiten (Task_06, Teilzellen-Mischung):
// Jede Zelle darf je Richtung (W/O/S/N) eine eigene effektive Leitfähigkeit ihrer Halbzelle tragen.
// Orakel: Reihenschaltung der Halbzellwiderstände (Aufarbeitung Task_06, Abschnitt 3).

describe("Halbzellen-Leitfähigkeiten kHalf", () => {
  it("kHalf = k in allen Richtungen ergibt bitgleich dieselben Koeffizienten wie ohne kHalf", () => {
    const r = rng(7);
    const nx = 7;
    const ny = 5;
    const n = nx * ny;
    const k = Float64Array.from({ length: n }, () => 10 ** (4 * r() - 2));
    const base = {
      nx,
      ny,
      dx: 0.01,
      dy: 0.02,
      k,
      rhoCp: 1e6,
      bc: {
        west: { type: "dirichlet", T: 300 },
        east: { type: "robin", h: 8, Tinf: 280 },
        south: { type: "neumann", qIn: 5 },
      },
    } as const;
    const a = buildCoefficients(createProblem(base));
    const b = buildCoefficients(createProblem({ ...base, kHalf: { west: k, east: k, south: k, north: k } }));
    expect(b.gx).toEqual(a.gx);
    expect(b.gy).toEqual(a.gy);
    expect(b.sides).toEqual(a.sides);
  });

  it("Grenzfläche mitten in einer Zelle: stationärer Fluss = ΔT / Σ L_i/k_i (relativ < 1e-10)", () => {
    // 1D in x, 10 Zellen à 1 cm; Material 1 bis x = 4,5 cm (Mitte von Zelle 4), dann Material 2.
    const nx = 10;
    const ny = 2;
    const dx = 0.01;
    const k1 = 0.2;
    const k2 = 50;
    const k = new Float64Array(nx * ny);
    const kw = new Float64Array(nx * ny);
    const ke = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const p = j * nx + i;
        k[p] = i < 4 ? k1 : k2;
        kw[p] = i <= 4 ? k1 : k2; // westliche Halbzelle von Zelle 4 ist Material 1
        ke[p] = i < 4 ? k1 : k2; // östliche Halbzelle von Zelle 4 ist Material 2
      }
    }
    const pr = createProblem({
      nx,
      ny,
      dx,
      dy: dx,
      k,
      rhoCp: 1e6,
      kHalf: { west: kw, east: ke, south: k, north: k },
      bc: { west: { type: "dirichlet", T: 100 }, east: { type: "dirichlet", T: 0 } },
    });
    const c = buildCoefficients(pr);
    const { T } = solveSteady(c, { tol: 1e-14 });
    const qExact = 100 / (0.045 / k1 + 0.055 / k2);
    const p = powerTerms(c, T);
    expect(Math.abs(p.west / (ny * dx) / qExact - 1)).toBeLessThan(1e-10);
  });

  it("Randflächen nutzen die Halbzelle der jeweiligen Seite", () => {
    const pr = createProblem({
      nx: 1,
      ny: 1,
      dx: 0.1,
      dy: 0.1,
      k: 1,
      rhoCp: 1,
      kHalf: {
        west: new Float64Array([2]),
        east: new Float64Array([3]),
        south: new Float64Array([4]),
        north: new Float64Array([5]),
      },
      bc: {
        west: { type: "dirichlet", T: 1 },
        east: { type: "dirichlet", T: 1 },
        south: { type: "dirichlet", T: 1 },
        north: { type: "dirichlet", T: 1 },
      },
    });
    const c = buildCoefficients(pr);
    // A = 2 k ℓ / Δ mit ℓ = Δ
    expect(c.sides.west.A[0]).toBeCloseTo(4, 14);
    expect(c.sides.east.A[0]).toBeCloseTo(6, 14);
    expect(c.sides.south.A[0]).toBeCloseTo(8, 14);
    expect(c.sides.north.A[0]).toBeCloseTo(10, 14);
  });

  it("lehnt ungültige kHalf ab (Länge, Wert ≤ 0)", () => {
    const one = new Float64Array([1]);
    const base = { nx: 1, ny: 1, dx: 1, dy: 1, k: 1, rhoCp: 1 };
    expect(() =>
      createProblem({ ...base, kHalf: { west: new Float64Array(2), east: one, south: one, north: one } }),
    ).toThrow(/kHalf\.west/);
    expect(() =>
      createProblem({ ...base, kHalf: { west: one, east: new Float64Array([0]), south: one, north: one } }),
    ).toThrow(/kHalf\.east/);
  });
});
