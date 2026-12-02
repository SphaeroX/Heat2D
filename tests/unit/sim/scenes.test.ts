import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import { maxStableDt } from "../../../src/sim/ref/explicit";
import { MATERIALS, TWO_MATERIAL_SCENE, twoMaterialScene } from "../../../src/sim/scenes";

describe("Testszene mit zwei Materialien (Kupferstab in PVC, Heizkörper 70 °C)", () => {
  it("Gitter, Stoffwerte, feste Zellen und Ränder", () => {
    const n = 64;
    const { problem, T0, tRef } = twoMaterialScene(n);
    const L = TWO_MATERIAL_SCENE.size;
    expect(problem.grid).toEqual({ nx: n, ny: n, dx: L / n, dy: L / n });
    const kinds = new Set(problem.k);
    expect(kinds).toEqual(new Set([MATERIALS.copper.k, MATERIALS.pvc.k]));
    let copper = 0;
    let fixed = 0;
    for (let p = 0; p < n * n; p++) {
      if (problem.k[p] === MATERIALS.copper.k) {
        copper++;
        expect(problem.rhoCp[p]).toBe(MATERIALS.copper.rhoCp);
      } else expect(problem.rhoCp[p]).toBe(MATERIALS.pvc.rhoCp);
      if (problem.fixed[p] === 1) {
        fixed++;
        expect(problem.fixedT[p]).toBeCloseTo(343.15, 12);
        expect(T0[p]).toBeCloseTo(343.15, 12);
      } else expect(T0[p]).toBeCloseTo(293.15, 12);
    }
    // Stab 0,8 L × 0,1 L, Heizkörper 0,1 L × 0,2 L (Zellmittelpunkte innerhalb)
    expect(copper).toBeGreaterThan(0.06 * n * n);
    expect(copper).toBeLessThan(0.1 * n * n);
    expect(fixed).toBeGreaterThan(0.015 * n * n);
    for (const side of ["west", "east", "south", "north"] as const) {
      expect(problem.bc[side]).toEqual({ type: "robin", h: 10, Tinf: 293.15 });
    }
    expect(tRef).toBe(293.15);
  });

  it("Δt_pos wird vom Kupfer bestimmt: ≤ ρc_p Δx²/(4k) des Kupfers", () => {
    const n = 128;
    const { problem } = twoMaterialScene(n);
    const dx = TWO_MATERIAL_SCENE.size / n;
    const cu = (MATERIALS.copper.rhoCp * dx * dx) / (4 * MATERIALS.copper.k);
    const dtPos = maxStableDt(buildCoefficients(problem));
    expect(dtPos).toBeLessThanOrEqual(cu * (1 + 1e-12));
    expect(dtPos).toBeGreaterThan(0.9 * cu);
  });

  it("ist spiegelsymmetrisch zur horizontalen Mittellinie", () => {
    const n = 50;
    const { problem } = twoMaterialScene(n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        expect(problem.k[j * n + i]).toBe(problem.k[(n - 1 - j) * n + i]);
        expect(problem.fixed[j * n + i]).toBe(problem.fixed[(n - 1 - j) * n + i]);
      }
    }
  });
});
