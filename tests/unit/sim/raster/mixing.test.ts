import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { F, fieldValues } from "../../../../src/sim/raster/fields";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { powerTerms } from "../../../../src/sim/ref/energy";
import { solveSteady } from "../../../../src/sim/ref/implicit";
import { MAT, rng, scene, shape } from "./helpers";

// Mischungsregel für Teilzellen (Aufarbeitung Task_06, Abschnitt 3). Orakel: exakte Reihen- und
// Parallelschaltung geschichteter Wände (Incropera Kap. 3.1), Wiener-Schranken, analytische Kapazität.

const K1 = MAT.pvc.k;
const K2 = MAT.steel.k;

function wall(doc: SceneDocument) {
  const { problem } = assembleProblem(doc, rasterizeScene(doc));
  const c = buildCoefficients(problem);
  const { T } = solveSteady(c, { tol: 1e-14 });
  return powerTerms(c, T);
}

describe("Teilzellen-Mischung der Stoffwerte", () => {
  it("Grenzfläche quer zum Fluss an beliebiger Stelle: Fluss = ΔT/(x_I/k₁ + (L−x_I)/k₂) (rel. < 1e-9)", () => {
    for (const xI of [0.0437, 0.05, 0.0513, 0.0681]) {
      const L = 0.1;
      const H = 0.04;
      const doc = scene({
        domain: { width: L, height: H },
        grid: { nx: 10, ny: 4 },
        background: { material: "pvc" },
        boundary: {
          west: { type: "dirichlet", T: 400 },
          east: { type: "dirichlet", T: 300 },
          south: { type: "adiabatic" },
          north: { type: "adiabatic" },
        },
        shapes: [
          shape({ kind: "rect", width: 0.2, height: 1 }, { x: xI + 0.1, y: H / 2 }, { material: "steel" }),
        ],
      });
      const p = wall(doc);
      const qExact = 100 / (xI / K1 + (L - xI) / K2);
      expect(Math.abs(p.west / H / qExact - 1)).toBeLessThan(1e-9);
    }
  });

  it("Grenzfläche längs zum Fluss an beliebiger Stelle: Fluss = ΔT/L·(k₁h₁ + k₂h₂) (rel. < 1e-9)", () => {
    for (const yI of [0.0137, 0.02, 0.0291]) {
      const L = 0.1;
      const H = 0.04;
      const doc = scene({
        domain: { width: L, height: H },
        grid: { nx: 10, ny: 4 },
        background: { material: "pvc" },
        boundary: {
          west: { type: "dirichlet", T: 400 },
          east: { type: "dirichlet", T: 300 },
          south: { type: "adiabatic" },
          north: { type: "adiabatic" },
        },
        // Stahl unterhalb y_I, über die ganze Breite (ragt über alle Ränder hinaus)
        shapes: [
          shape({ kind: "rect", width: 1, height: 1 }, { x: L / 2, y: yI - 0.5 }, { material: "steel" }),
        ],
      });
      const p = wall(doc);
      const exact = (100 / L) * (K2 * yI + K1 * (H - yI));
      expect(Math.abs(p.west / exact - 1)).toBeLessThan(1e-9);
      expect(Math.abs(-p.east / exact - 1)).toBeLessThan(1e-9);
    }
  });

  it("aneinanderstoßende Körper ohne Kontaktfuge: Stahl|Kupfer-Kette quer zum Fluss exakt", () => {
    const L = 0.1;
    const H = 0.02;
    const x1 = 0.0371;
    const x2 = 0.0712;
    const doc = scene({
      domain: { width: L, height: H },
      grid: { nx: 10, ny: 2 },
      background: { material: "air" },
      boundary: {
        west: { type: "dirichlet", T: 350 },
        east: { type: "dirichlet", T: 300 },
        south: { type: "adiabatic" },
        north: { type: "adiabatic" },
      },
      shapes: [
        shape(
          { kind: "rect", width: x1 + 1, height: 1 },
          { x: (x1 - 1) / 2, y: H / 2 },
          { material: "steel" },
        ),
        shape(
          { kind: "rect", width: x2 - x1, height: 1 },
          { x: (x1 + x2) / 2, y: H / 2 },
          { material: "copper" },
        ),
        shape({ kind: "rect", width: 1, height: 1 }, { x: x2 + 0.5, y: H / 2 }, { material: "pvc" }),
      ],
    });
    const p = wall(doc);
    const qExact = 50 / (x1 / MAT.steel.k + (x2 - x1) / MAT.copper.k + (L - x2) / MAT.pvc.k);
    expect(Math.abs(p.west / H / qExact - 1)).toBeLessThan(1e-9);
  });

  it("Halbzellen-Leitfähigkeiten liegen zwischen den Wiener-Schranken (min k … max k der Materialien)", () => {
    const r = rng(9);
    const shapes = [];
    const mats = ["copper", "pvc", "steel"] as const;
    for (let t = 0; t < 12; t++) {
      shapes.push(
        shape(
          { kind: t % 2 ? "ellipse" : "rect", width: 0.05 + 0.3 * r(), height: 0.05 + 0.3 * r() },
          { x: r(), y: r(), rotation: 6 * r() },
          { material: mats[t % 3] },
        ),
      );
    }
    const f = rasterizeScene(scene({ shapes, grid: { nx: 48, ny: 48 } }));
    const kmin = MAT.air.k;
    const kmax = MAT.copper.k;
    for (const idx of [F.K_W, F.K_E, F.K_S, F.K_N]) {
      for (const v of fieldValues(f, idx)) {
        expect(v).toBeGreaterThanOrEqual(kmin * (1 - 1e-12));
        expect(v).toBeLessThanOrEqual(kmax * (1 + 1e-12));
      }
    }
  });

  it("Wärmekapazität volumengewichtet: Σ ρc_p·V = Σ ρc_p,m·A_m und Anfangsenergie Σ ρc_p·T₀·V exakt", () => {
    // zellbündige Rechtecke mit eigener Anfangstemperatur → Orakel exakt
    const h = 1 / 40;
    const a = shape(
      { kind: "rect", width: 8 * h, height: 6 * h },
      { x: 10 * h, y: 10 * h },
      { material: "copper", initialTemperature: 350 },
    );
    const b = shape(
      { kind: "rect", width: 5 * h, height: 12 * h },
      { x: 30 * h, y: 20 * h },
      { material: "pvc" },
    );
    const doc = scene({ shapes: [a, b], grid: { nx: 40, ny: 40 } });
    const { problem, T0 } = assembleProblem(doc, rasterizeScene(doc));
    const V = h * h;
    let cap = 0;
    let energy = 0;
    for (let p = 0; p < problem.rhoCp.length; p++) {
      cap += (problem.rhoCp[p] as number) * V;
      energy += (problem.rhoCp[p] as number) * V * (T0[p] as number);
    }
    const rc = (m: { rho: number; cp: number }) => m.rho * m.cp;
    const Aa = 48 * h * h;
    const Ab = 60 * h * h;
    const Abg = 1 - Aa - Ab;
    const capExact = rc(MAT.copper) * Aa + rc(MAT.pvc) * Ab + rc(MAT.air) * Abg;
    const eExact = rc(MAT.copper) * Aa * 350 + (rc(MAT.pvc) * Ab + rc(MAT.air) * Abg) * 293.15;
    expect(Math.abs(cap / capExact - 1)).toBeLessThan(1e-12);
    expect(Math.abs(energy / eExact - 1)).toBeLessThan(1e-12);
  });
});
