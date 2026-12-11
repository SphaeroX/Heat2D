// Task_53: mehrere Schnitte eines 3D-Modells mit gemeinsamer Einpassung. Orakel analytisch: Querschnitte der
// n-Eck-Pyramide (Fläche ∝ (1 − z/H)²), Symmetrie der Ikosaeder-Kugel, feste Modellpunkte (Bohrungsmitte).
import { describe, expect, it } from "vitest";
import { weldTriangles } from "../../../../src/core/mesh/read";
import { evenPositions, modelFrame, sliceSeries } from "../../../../src/core/mesh/series";
import { sliceMesh, sliceToSource } from "../../../../src/core/mesh/slice";
import { planImport } from "../../../../src/core/scene/import/outlines";
import { pathArea } from "../../../../src/core/scene/path";
import { scene } from "../../sim/raster/helpers";
import { evenOddArea, icosphere } from "./fixtures";
import { cone, coneWithHole, ngonArea } from "./series-fixtures";

const doc = scene({ shapes: [], domain: { width: 1, height: 1 }, grid: { nx: 100, ny: 100 } });
const totalArea = (plan: ReturnType<typeof planImport>) =>
  plan.shapes.reduce((a, s) => a + (s.geometry.kind === "path" ? pathArea(s.geometry) : 0), 0);

describe("evenPositions", () => {
  it("N Ebenen zwischen a und b mit oder ohne Ränder bzw. mittig in N gleichen Abschnitten", () => {
    expect(evenPositions(0, 10, 3, "include")).toEqual([0, 5, 10]);
    expect(evenPositions(0, 12, 3, "exclude")).toEqual([3, 6, 9]);
    expect(evenPositions(0, 12, 3, "centered")).toEqual([2, 6, 10]);
    expect(evenPositions(2, 4, 1, "include")).toEqual([3]);
    expect(evenPositions(0, 1, 0, "include")).toEqual([]);
  });
});

describe("sliceSeries", () => {
  it("Kegel: Schnitt in Höhe z ist das n-Eck mit Umkreis R(1 − z/H), Fläche ≈ π(R(1 − z/H))²", () => {
    const R = 10;
    const H = 20;
    const m = weldTriangles(cone(R, H));
    const zs = [2, 7.5, 13, 18];
    const r = sliceSeries(
      m,
      zs.map((position) => ({ axis: "z" as const, position })),
      { unit: 0.001 },
    );
    expect(r.empty).toEqual([]);
    expect(r.items.map((i) => i.index)).toEqual([0, 1, 2, 3]);
    r.items.forEach((it, k) => {
      const rho = R * (1 - (zs[k] as number) / H);
      const a = evenOddArea(it.slice.loops);
      expect(Math.abs(a / ngonArea(rho) - 1)).toBeLessThan(1e-12);
      expect(Math.abs(a / (Math.PI * rho * rho) - 1)).toBeLessThan(1e-3);
    });
  });

  it("gemeinsamer Maßstab: Flächenverhältnis zweier Varianten = analytisches Verhältnis (1 − z₁/H)²/(1 − z₂/H)²", () => {
    const H = 20;
    const m = weldTriangles(cone(10, H));
    const zs = [3, 12];
    const r = sliceSeries(
      m,
      zs.map((position) => ({ axis: "z" as const, position })),
      { unit: 0.001 },
    );
    const opts = { placement: { mode: "fit" as const, margin: 0.1 }, simplify: 0 };
    const [a, b] = r.items.map((it) => totalArea(planImport(doc, it.source, opts))) as [number, number];
    const exact = ((1 - 3 / H) / (1 - 12 / H)) ** 2;
    expect(Math.abs(a / b / exact - 1)).toBeLessThan(1e-6);
    // gleiche Abbildung für alle Schnitte derselben Achse, aus der Modellhülle
    const [pa, pb] = r.items.map((it) => planImport(doc, it.source, opts));
    expect(pa?.matrix).toEqual(pb?.matrix);
    expect(pa?.scale).toBeCloseTo((1 * 0.8) / 20, 12); // Hülle 20 × 20 (Ebene x, y) → 0,8 m
  });

  it("Kugel: symmetrische Serie um die Mitte ergibt paarweise gleiche Flächen", () => {
    const m = weldTriangles(icosphere(5, 4));
    for (const axis of ["x", "y", "z"] as const) {
      const ps = evenPositions(-4, 4, 5, "include");
      const r = sliceSeries(
        m,
        ps.map((position) => ({ axis, position })),
        { unit: 1 },
      );
      const areas = r.items.map((it) => evenOddArea(it.slice.loops));
      expect(areas).toHaveLength(5);
      for (let k = 0; k < 2; k++)
        expect(Math.abs((areas[k] as number) / (areas[4 - k] as number) - 1)).toBeLessThan(1e-9);
    }
  });

  it("gleiche Modellpunkte liegen in allen Varianten einer Achse an derselben Stelle (Bohrungsmitte)", () => {
    const { tri, hole } = coneWithHole();
    const m = weldTriangles(tri);
    const zs = [4.5, 5, 5.5];
    const r = sliceSeries(
      m,
      zs.map((position) => ({ axis: "z" as const, position })),
      { unit: 0.001 },
    );
    const plans = r.items.map((it) =>
      planImport(doc, it.source, { placement: { mode: "fit" }, simplify: 0, anchor: "bottom" }),
    );
    const centers = plans.map((p) => {
      const [a, b, c, d, e, f] = p.matrix;
      return [a * hole[0] + c * hole[1] + e, b * hole[0] + d * hole[1] + f] as const;
    });
    for (const c of centers) {
      expect(c[0]).toBeCloseTo((centers[0] as readonly number[])[0] as number, 12);
      expect(c[1]).toBeCloseTo((centers[0] as readonly number[])[1] as number, 12);
    }
    // die Bohrung im Plan liegt tatsächlich dort (Hülle der kleineren Kontur)
    plans.forEach((p, k) => {
      const s = p.shapes[0];
      if (!s || s.geometry.kind !== "path") throw new Error("Pfad erwartet");
      expect(s.geometry.contours).toHaveLength(2);
      const boxes = s.geometry.contours.map((cs) => {
        const xs = cs.map((n) => n[0] + s.transform.x);
        const ys = cs.map((n) => n[1] + s.transform.y);
        return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      });
      const hb = boxes.sort((u, v) => u.x1 - u.x0 - (v.x1 - v.x0))[0] as (typeof boxes)[0];
      const c = centers[k] as readonly [number, number];
      expect((hb.x0 + hb.x1) / 2).toBeCloseTo(c[0], 8);
      expect((hb.y0 + hb.y1) / 2).toBeCloseTo(c[1], 8);
    });
  });

  it("gemischte Achsen: je Achse eigene Hülle, leere Ebenen werden gemeldet und übersprungen", () => {
    const m = weldTriangles(cone(10, 20));
    const r = sliceSeries(
      m,
      [
        { axis: "z", position: 5 },
        { axis: "x", position: 0 },
        { axis: "z", position: 25 }, // über der Spitze
        { axis: "y", position: -3 },
      ],
      { unit: 1 },
    );
    expect(r.items.map((i) => i.index)).toEqual([0, 1, 3]);
    expect(r.empty).toEqual([{ index: 2, plane: { axis: "z", position: 25 } }]);
    expect(r.items[0]?.source.frame).toEqual(modelFrame(m, "z"));
    expect(r.items[1]?.source.frame).toEqual(modelFrame(m, "x"));
    // X-Schnitt: Ebene (y, z), Hülle y ∈ [−R, R], z ∈ [0, H]
    const fx = modelFrame(m, "x");
    expect(fx.y).toBe(0);
    expect(fx.height).toBe(20);
    expect(fx.width).toBeCloseTo(20, 9);
  });

  it("Serie mit einer Ebene = Einzelschnitt aus Task_47 (gleiche Schleifen und Umrisse)", () => {
    const m = weldTriangles(icosphere(5, 3));
    const r = sliceSeries(m, [{ axis: "y", position: 1.3 }], { unit: 0.01 });
    const single = sliceMesh(m, "y", 1.3);
    const src = sliceToSource(single, 0.01);
    expect(r.items).toHaveLength(1);
    expect(r.items[0]?.slice).toEqual(single);
    const { frame, ...rest } = r.items[0]?.source ?? { frame: undefined };
    expect(rest).toEqual(src);
    expect(frame).toEqual(modelFrame(m, "y"));
  });
});
