// Veränderliche Quellen (Task_35): Linearisierung der Thermistor-Leistung je Zelle (α < 0 als A-Anteil, α > 0
// verzögert, Begrenzung ≥ 0), Zeitprofil als Faktor, Wärmetropfer als Zusatz zu B, Kenngrößen je Wärmequelle
// aus der Szene. Orakel: Aufarbeitung docs/research/Task_35-waermetropfer-thermistor.md, Abschnitt 3 und 5.
import { describe, expect, it } from "vitest";
import { brushSources, combineSources, heaterModulation } from "../../../src/sim/dynamics";
import { scene, shape } from "./raster/helpers";

describe("Thermistor in den Zellquellen", () => {
  const cells = Int32Array.from([0, 0, -1]);
  const qV = Float64Array.from([4, 6, 0]);
  const T = Float64Array.from([310, 320, 300]);
  it("α < 0: A = −g α, B = g f* − qV (Korrektur auf die Grundquelle)", () => {
    const c = combineSources(3, {
      heaters: {
        cells,
        qV,
        u: Float64Array.from([1]),
        alpha: Float64Array.from([-0.02]),
        reference: Float64Array.from([300]),
        scale: Float64Array.from([0.5]),
      },
      T,
    });
    // Zelle 0: g = 4·0,5 = 2, f* = 1 − 0,02·10 = 0,8 → B = 1,6 − 4, A = 0,04
    expect(c.A[0]).toBeCloseTo(0.04, 15);
    expect(c.B[0]).toBeCloseTo(1.6 - 4, 14);
    expect(c.Tb[0]).toBe(310);
    // Zelle 1: g = 3, f* = 0,6
    expect(c.A[1]).toBeCloseTo(0.06, 15);
    expect(c.B[1]).toBeCloseTo(1.8 - 6, 14);
    expect(c.A[2]).toBe(0);
    expect(c.B[2]).toBe(0);
    expect(Array.from(c.Aimp ?? [])).toEqual(Array.from(c.A));
  });
  it("α > 0: verzögert (A = 0); Begrenzung f* ≤ 0 → keine Leistung", () => {
    const up = combineSources(3, {
      heaters: {
        cells,
        qV,
        u: Float64Array.from([1]),
        alpha: Float64Array.from([0.05]),
        reference: Float64Array.from([300]),
      },
      T,
    });
    expect(up.A[0]).toBe(0);
    expect(up.B[0]).toBeCloseTo(4 * 1.5 - 4, 14);
    const off = combineSources(3, {
      heaters: {
        cells,
        qV,
        u: Float64Array.from([1]),
        alpha: Float64Array.from([-0.2]),
        reference: Float64Array.from([300]),
      },
      T,
    });
    expect(off.A[0]).toBe(0);
    expect(off.B[0]).toBe(-4);
  });
  it("ohne Thermistor und Profil: Korrektur (u − 1)·qV wie bisher, bitgleich", () => {
    const u = Float64Array.from([0.3]);
    const c = combineSources(3, { heaters: { cells, qV, u }, T });
    expect(c.B[0]).toBe((0.3 - 1) * 4);
    expect(c.B[1]).toBe((0.3 - 1) * 6);
    expect(c.Aimp).toBeUndefined();
  });
  it("Wärmetropfer addiert zu B", () => {
    const c = combineSources(3, { brush: Float64Array.from([0, 2, 5]), T });
    expect(Array.from(c.B)).toEqual([0, 2, 5]);
  });
});

describe("Kenngrößen je Wärmequelle", () => {
  it("Faktor = Profil zur Zeit t, α und T₀ aus der Rolle; inaktiv ohne Thermistor und Profil", () => {
    const d = scene({
      shapes: [
        shape({ kind: "rect", width: 0.1, height: 0.1 }, {}, { role: { kind: "heater", power: 10 } }),
        shape(
          { kind: "rect", width: 0.1, height: 0.1 },
          { x: 0.2 },
          {
            role: {
              kind: "heater",
              power: 50,
              thermistor: { alpha: -0.01, reference: 330 },
              schedule: {
                points: [
                  [0, 1],
                  [100, 0],
                ],
              },
            },
          },
        ),
      ],
    });
    const m = heaterModulation(d, 25);
    expect(m.active).toBe(true);
    expect(Array.from(m.scale)).toEqual([1, 0.75]);
    expect(Array.from(m.alpha)).toEqual([0, -0.01]);
    expect(m.reference[1]).toBe(330);
    const plain = heaterModulation(scene({ shapes: [d.shapes[0] as never] }), 25);
    expect(plain.active).toBe(false);
  });
});

describe("Wärmetropfer", () => {
  it("Leistung über die Zellen in der Kreisscheibe verteilt, Σ = P; kleiner Radius → Zelle unter dem Zeiger", () => {
    const grid = { nx: 10, ny: 10, dx: 0.01, dy: 0.01 };
    const fixed = new Uint8Array(100);
    const b = brushSources(grid, fixed, { x: 0.05, y: 0.05, radius: 0.02, power: 30 });
    let sum = 0;
    let n = 0;
    for (const v of b) {
      sum += v;
      if (v > 0) n++;
    }
    expect(sum).toBeCloseTo(30, 12);
    // Zellmittelpunkte (i + 0,5)·0,01 mit Abstand ≤ 0,02 zu (0,05, 0,05): 12 Zellen
    expect(n).toBe(12);
    const tiny = brushSources(grid, fixed, { x: 0.031, y: 0.072, radius: 0.001, power: -5 });
    expect(tiny[7 * 10 + 3]).toBe(-5);
    // feste Zellen bekommen nichts, die Leistung geht auf die übrigen
    const f2 = new Uint8Array(100);
    f2[4 * 10 + 4] = 1;
    const b2 = brushSources(grid, f2, { x: 0.05, y: 0.05, radius: 0.02, power: 30 });
    expect(b2[44]).toBe(0);
    expect(b2.reduce((a, v) => a + v, 0)).toBeCloseTo(30, 12);
  });
});
