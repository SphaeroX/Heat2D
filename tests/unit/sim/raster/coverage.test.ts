import { describe, expect, it } from "vitest";
import { halfPlaneCoverage, segmentCoverage } from "../../../../src/sim/raster/coverage";
import { clipHalfPlane, rng, shoelace } from "./helpers";

// Orakel: exakter Schnitt Rechteck ∩ Halbebene per Polygon-Clipping (Sutherland-Hodgman).

describe("Abdeckung einer Teilzelle durch eine Halbebene", () => {
  it("entspricht dem exakten Schnitt für beliebige Normalen, Abstände und Seitenverhältnisse (< 1e-12)", () => {
    const r = rng(5);
    for (let t = 0; t < 20_000; t++) {
      const hx = 0.1 + r();
      const hy = 0.1 + r();
      const phi = 2 * Math.PI * r();
      // einige exakt achsparallele Normalen
      const nx = t % 10 === 0 ? 1 : Math.cos(phi);
      const ny = t % 10 === 0 ? 0 : Math.sin(phi);
      const ext = 0.5 * (Math.abs(nx) * hx + Math.abs(ny) * hy);
      const s = (2 * r() - 1) * 1.3 * ext;
      const rect: [number, number][] = [
        [-hx / 2, -hy / 2],
        [hx / 2, -hy / 2],
        [hx / 2, hy / 2],
        [-hx / 2, hy / 2],
      ];
      const exact = shoelace(clipHalfPlane(rect, nx, ny, s)) / (hx * hy);
      const got = halfPlaneCoverage(s, Math.abs(nx) * hx, Math.abs(ny) * hy);
      expect(Math.abs(got - exact)).toBeLessThan(1e-12);
    }
  });

  it("Grenzfälle: ganz innen 1, ganz außen 0, auf der Mitte 1/2", () => {
    expect(halfPlaneCoverage(10, 1, 1)).toBe(1);
    expect(halfPlaneCoverage(-10, 1, 1)).toBe(0);
    expect(halfPlaneCoverage(0, 0.3, 0.7)).toBeCloseTo(0.5, 15);
    expect(halfPlaneCoverage(0, 1, 0)).toBeCloseTo(0.5, 15);
  });

  it("Strecke: Anteil der Länge in der Halbebene", () => {
    expect(segmentCoverage(0.25, 1)).toBeCloseTo(0.75, 15);
    expect(segmentCoverage(-0.25, 1)).toBeCloseTo(0.25, 15);
    expect(segmentCoverage(2, 1)).toBe(1);
    expect(segmentCoverage(-2, 1)).toBe(0);
    // Strecke parallel zur Kante: ganz drin oder ganz draußen
    expect(segmentCoverage(0.1, 0)).toBe(1);
    expect(segmentCoverage(-0.1, 0)).toBe(0);
  });
});
