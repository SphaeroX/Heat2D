import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { powerTerms } from "../../../../src/sim/ref/energy";
import { solveSteady } from "../../../../src/sim/ref/implicit";
import { createProblem } from "../../../../src/sim/ref/problem";

// Orakel: Reihenschaltung der Widerstände (Aufarbeitung Task_04, Abschnitt 7.1).
// Das FV-Schema mit harmonischem Mittel reproduziert stationären 1D-Fluss exakt.

const L1 = 0.12; // m
const L2 = 0.08; // m
const K1 = 0.04; // W/(m·K) Dämmung
const K2 = 230; // W/(m·K) Aluminium
const N1 = 12;
const N2 = 8;
const DX = L1 / N1; // = L2 / N2 = 0.01 m
const NY = 3;
const DY = 0.02;

function layeredK(nAlong: number, along: (p: number) => number): Float64Array {
  const k = new Float64Array(nAlong * NY);
  for (let p = 0; p < k.length; p++) k[p] = along(p) < N1 ? K1 : K2;
  return k;
}

describe("1D-Zweischichtwand stationär", () => {
  it("Dirichlet beidseitig in x: Fluss = ΔT / ΣR (relativ < 1e-10)", () => {
    const nx = N1 + N2;
    const pr = createProblem({
      nx,
      ny: NY,
      dx: DX,
      dy: DY,
      k: layeredK(nx, (p) => p % nx),
      rhoCp: 1e6,
      bc: { west: { type: "dirichlet", T: 20 }, east: { type: "dirichlet", T: -5 } },
    });
    const c = buildCoefficients(pr);
    const { T } = solveSteady(c, { tol: 1e-14 });
    const qExact = (20 - -5) / (L1 / K1 + L2 / K2); // W/m²
    const p = powerTerms(c, T);
    const height = NY * DY;
    expect(Math.abs(p.west / height / qExact - 1)).toBeLessThan(1e-10);
    expect(Math.abs(-p.east / height / qExact - 1)).toBeLessThan(1e-10);
    expect(Math.abs(p.south)).toBe(0);
    expect(Math.abs(p.north)).toBe(0);
    // lineares Profil je Schicht: Zelle i = 0 liegt bei x = dx/2
    const t0 = 20 - (qExact * (DX / 2)) / K1;
    expect(Math.abs((T[0] ?? Number.NaN) - t0)).toBeLessThan(1e-9);
  });

  it("Robin beidseitig in y: Fluss = ΔT / (1/h_i + ΣR + 1/h_e)", () => {
    // gleiche Wand, aber senkrecht (prüft gy und Süd/Nord-Ränder); Breite NY Zellen in x
    const ny = N1 + N2;
    const nx = NY;
    const k = new Float64Array(nx * ny);
    for (let p = 0; p < k.length; p++) k[p] = Math.floor(p / nx) < N1 ? K1 : K2;
    const hi = 7.7; // W/(m²·K) ≈ 1/0,13
    const he = 25;
    const pr = createProblem({
      nx,
      ny,
      dx: DY,
      dy: DX,
      k,
      rhoCp: 1e6,
      bc: {
        south: { type: "robin", h: hi, Tinf: 20 },
        north: { type: "robin", h: he, Tinf: 0 },
      },
    });
    const c = buildCoefficients(pr);
    const { T } = solveSteady(c, { tol: 1e-14 });
    const qExact = 20 / (1 / hi + L1 / K1 + L2 / K2 + 1 / he);
    const p = powerTerms(c, T);
    const width = nx * DY;
    expect(Math.abs(p.south / width / qExact - 1)).toBeLessThan(1e-10);
    expect(Math.abs(-p.north / width / qExact - 1)).toBeLessThan(1e-10);
  });

  it("Neumann-Zufluss + Dirichlet: Temperatur am Zufluss-Rand nach ΣR", () => {
    const nx = N1 + N2;
    const qIn = 15; // W/m²
    const pr = createProblem({
      nx,
      ny: NY,
      dx: DX,
      dy: DY,
      k: layeredK(nx, (p) => p % nx),
      rhoCp: 1e6,
      bc: { west: { type: "neumann", qIn }, east: { type: "dirichlet", T: 0 } },
    });
    const c = buildCoefficients(pr);
    const { T } = solveSteady(c, { tol: 1e-14 });
    // Temperatur der ersten Zelle (x = dx/2): T = q·(L1 − dx/2)/k1 + q·L2/k2
    const tExact = (qIn * (L1 - DX / 2)) / K1 + (qIn * L2) / K2;
    expect(Math.abs((T[0] ?? Number.NaN) / tExact - 1)).toBeLessThan(1e-10);
  });

  it("feste Zellspalte als Körper: Fluss = ΔT / (dx/(2k_fix) + L/k)", () => {
    const nFix = 3;
    const nFree = 10;
    const nx = nFix + nFree;
    const kFix = 50;
    const kFree = 1.3;
    const k = new Float64Array(nx * NY);
    const fixed = new Uint8Array(nx * NY);
    for (let p = 0; p < k.length; p++) {
      const i = p % nx;
      k[p] = i < nFix ? kFix : kFree;
      fixed[p] = i < nFix ? 1 : 0;
    }
    const pr = createProblem({
      nx,
      ny: NY,
      dx: DX,
      dy: DY,
      k,
      rhoCp: 1e6,
      fixed,
      fixedT: 60,
      bc: { west: { type: "dirichlet", T: -100 }, east: { type: "dirichlet", T: 10 } },
    });
    const c = buildCoefficients(pr);
    const { T } = solveSteady(c, { tol: 1e-14 });
    const qExact = (60 - 10) / (DX / (2 * kFix) + (nFree * DX) / kFree);
    const p = powerTerms(c, T);
    const height = NY * DY;
    // Der West-Rand liegt an festen Zellen und ist wirkungslos; die Leistung kommt aus dem Körper.
    expect(p.west).toBe(0);
    expect(Math.abs(p.fixed / height / qExact - 1)).toBeLessThan(1e-10);
    expect(Math.abs(-p.east / height / qExact - 1)).toBeLessThan(1e-10);
    expect(T[0]).toBe(60);
  });
});
