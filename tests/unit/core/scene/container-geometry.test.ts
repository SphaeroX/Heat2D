import { describe, expect, it } from "vitest";
import {
  circleSegmentArea,
  containerAreas,
  ellipseParallelPolygon,
  ellipsePerimeter,
  ellipseSegmentArea,
  expandShape,
} from "../../../../src/core/scene/container";
import { polygonSignedArea, shapeArea } from "../../../../src/core/scene/geometry";
import type { Container, Geometry, SceneDocument, Shape } from "../../../../src/core/scene/types";
import { sampleScene } from "./fixtures";

// Task_31, Geometrie der Behälter (Aufarbeitung docs/research/Task_31-behaelter-fuellung.md, 6.1). Orakel:
// geschlossene Flächenformeln (Rechteck, Kreisabschnitt, Ellipsenabschnitt durch Streckung, Steiner-Formel
// A − tL + πt² für den inneren Parallelbereich), unabhängig nachgerechnete Sollwerte der Aufarbeitung.

const rel = (a: number, b: number) => Math.abs(a / b - 1);

function doc(): SceneDocument {
  const d = sampleScene();
  return {
    ...d,
    domain: { width: 0.3, height: 0.3 },
    materials: {
      ...d.materials,
      water: { name: "Wasser", k: 0.59801, rho: 998.21, cp: 4184.1, phase: "fluid" },
      brass: { name: "Messing", k: 120, rho: 8440, cp: 377, phase: "solid" },
    },
    shapes: [],
  };
}

function box(geometry: Geometry, container: Container, rotation = 0): Shape {
  return {
    id: "b",
    name: "Behälter",
    geometry,
    transform: { x: 0.15, y: 0.15, rotation },
    material: "brass",
    role: { kind: "none" },
    container,
  };
}

const RECT: Geometry = { kind: "rect", width: 0.1, height: 0.06 };
const SIDES = { left: 0.003, right: 0.003, top: 0.003, bottom: 0.005 };

describe("Flächenformeln", () => {
  it("Kreisabschnitt r = 45 mm: Füllstand 0,25 / 0,5 / 0,8 (Kreis r_a = 50, t = 5)", () => {
    const r = 0.045;
    expect(rel(Math.PI * r * r, 6.361725e-3)).toBeLessThan(1e-6);
    expect(rel(Math.PI * (0.05 ** 2 - r * r), 1.492257e-3)).toBeLessThan(1e-6);
    for (const [lv, want] of [
      [0.25, 1.243724e-3],
      [0.5, 3.180863e-3],
      [0.8, 5.455952e-3],
    ] as const)
      expect(rel(circleSegmentArea(r, lv * 2 * r), want)).toBeLessThan(1e-6);
    // exakt: Halbkreis
    expect(rel(circleSegmentArea(r, r), (Math.PI * r * r) / 2)).toBeLessThan(1e-12);
  });

  it("Ellipsenabschnitt a = 50, b = 30, h = 15 mm; Grenzfälle", () => {
    expect(rel(ellipseSegmentArea(0.05, 0.03, 0.015), 9.212773e-4)).toBeLessThan(1e-6);
    expect(rel(ellipseSegmentArea(0.05, 0.03, 0.06), Math.PI * 0.05 * 0.03)).toBeLessThan(1e-12);
    expect(ellipseSegmentArea(0.05, 0.03, 0)).toBe(0);
  });

  it("Ellipsenumfang 60/40 mm = 0,31730879 m (elliptisches Integral)", () => {
    expect(rel(ellipsePerimeter(0.06, 0.04), 0.31730879)).toBeLessThan(1e-7);
    expect(rel(ellipsePerimeter(0.05, 0.05), 2 * Math.PI * 0.05)).toBeLessThan(1e-13);
  });
});

describe("Parallelkurve der Ellipse (flächentreues Polygon)", () => {
  it("a = 60, b = 40, t = 4 mm: Fläche A − tL + πt², jeder Punkt im Abstand t ± 1 %", () => {
    const [a, b, t] = [0.06, 0.04, 0.004];
    const pts = ellipseParallelPolygon(a, b, t);
    const Ai = Math.PI * a * b - t * ellipsePerimeter(a, b) + Math.PI * t * t;
    expect(rel(Ai, 6.320853e-3)).toBeLessThan(1e-6);
    expect(rel(Math.abs(polygonSignedArea(pts)), Ai)).toBeLessThan(1e-12);
    expect(pts.length).toBeGreaterThanOrEqual(64);
    expect(pts.length).toBeLessThanOrEqual(512);
    // Abstand zur Außenellipse: Minimum über eine feine Parametrisierung, dann Verfeinerung
    for (const [x, y] of pts) {
      let best = Number.POSITIVE_INFINITY;
      let th = 0;
      for (let k = 0; k < 4096; k++) {
        const s = (2 * Math.PI * k) / 4096;
        const d = Math.hypot(a * Math.cos(s) - x, b * Math.sin(s) - y);
        if (d < best) {
          best = d;
          th = s;
        }
      }
      let h = (2 * Math.PI) / 4096;
      for (let it = 0; it < 60; it++) {
        for (const s of [th - h, th + h]) {
          const d = Math.hypot(a * Math.cos(s) - x, b * Math.sin(s) - y);
          if (d < best) {
            best = d;
            th = s;
          }
        }
        h /= 2;
      }
      expect(Math.abs(best / t - 1)).toBeLessThan(0.01);
    }
  });
});

describe("Flächen der Teile (containerAreas und Zerlegung)", () => {
  it("Rechteck 100 × 60 mm, Wand 3 mm, Boden 5 mm, Füllstand 0,75: geschlossen und offen", () => {
    const c = containerAreas(box(RECT, { wallThickness: SIDES, fill: { material: "water", level: 0.75 } }));
    expect(rel(c.fill, 3.666e-3)).toBeLessThan(1e-12);
    expect(rel(c.empty, 1.222e-3)).toBeLessThan(1e-12);
    expect(rel(c.wall, 1.112e-3)).toBeLessThan(1e-12);
    const o = containerAreas(
      box(RECT, { wallThickness: SIDES, open: true, fill: { material: "water", level: 0.75 } }),
    );
    expect(rel(o.fill, 3.8775e-3)).toBeLessThan(1e-12);
    expect(rel(o.empty, 1.2925e-3)).toBeLessThan(1e-12);
    expect(rel(o.wall, 8.3e-4)).toBeLessThan(1e-12);
  });

  it("Kreis r = 50 mm, t = 5 mm: Wand exakt; Teilfüllung als Polygon < 2·10⁻⁴ relativ", () => {
    const circ: Geometry = { kind: "ellipse", width: 0.1, height: 0.1 };
    const full = containerAreas(box(circ, { wallThickness: 0.005, fill: { material: "water" } }));
    expect(rel(full.wall, 1.492257e-3)).toBeLessThan(1e-6);
    expect(full.empty).toBe(0);
    for (const [lv, want] of [
      [0.25, 1.243724e-3],
      [0.8, 5.455952e-3],
    ] as const) {
      const c = containerAreas(box(circ, { wallThickness: 0.005, fill: { material: "water", level: lv } }));
      expect(rel(c.fill, want)).toBeLessThan(2e-4);
      expect(rel(c.fill + c.empty, Math.PI * 0.045 ** 2)).toBeLessThan(1e-12);
    }
  });

  it("Ellipse 120 × 80 mm, t = 4 mm: Wand = tL − πt² (1,218970·10⁻³ m²)", () => {
    const c = containerAreas(box({ kind: "ellipse", width: 0.12, height: 0.08 }, { wallThickness: 0.004 }));
    expect(rel(c.wall, 1.21897e-3)).toBeLessThan(1e-6);
  });

  it("Summe der sichtbaren Teile = Außenfläche, auch gedreht (0°, 30°, 90°, 137°), alle Formarten", () => {
    const geos: Geometry[] = [
      RECT,
      { kind: "ellipse", width: 0.1, height: 0.1 },
      { kind: "ellipse", width: 0.12, height: 0.08 },
      {
        kind: "polygon",
        points: [
          [-0.05, -0.04],
          [0.05, -0.04],
          [0.05, 0.04],
          [0, 0.01],
          [-0.05, 0.04],
        ],
      },
    ];
    for (const g of geos)
      for (const deg of [0, 30, 90, 137]) {
        const s = box(
          g,
          { wallThickness: 0.004, fill: { material: "water", level: 0.4 } },
          (deg * Math.PI) / 180,
        );
        const c = containerAreas(s);
        expect(rel(c.wall + c.fill + c.empty, shapeArea(s)), `${g.kind} ${deg}°`).toBeLessThan(1e-9);
        expect(c.fill).toBeGreaterThan(0);
        expect(c.empty).toBeGreaterThan(0);
      }
  });

  it("Zerlegung: Teile in Stapelreihenfolge mit IDs id, id#empty, id#fill und den richtigen Stoffen", () => {
    const d = doc();
    const s = box(RECT, {
      wallThickness: 0.003,
      fill: { material: "water", level: 0.5, initialTemperature: 350, role: { kind: "heater", power: 5 } },
    });
    const parts = expandShape(s, d);
    expect(parts.map((p) => p.id)).toEqual(["b", "b#empty", "b#fill"]);
    expect(parts.map((p) => p.material)).toEqual(["brass", "air", "water"]);
    expect(parts[2]?.role).toEqual({ kind: "heater", power: 5 });
    expect(parts[2]?.initialTemperature).toBe(350);
    for (const p of parts) expect(p.container).toBeUndefined();
    const o = expandShape(
      box(RECT, { wallThickness: 0.003, open: true, fill: { material: "water", level: 0.5 } }),
      d,
    );
    expect(o.map((p) => p.id)).toEqual(["b#fill", "b"]);
    expect(o[1]?.geometry.kind).toBe("polygon");
    const empty = expandShape(box(RECT, { wallThickness: 0.003, emptyMaterial: "water" }), d);
    expect(empty.map((p) => [p.id, p.material])).toEqual([
      ["b", "brass"],
      ["b#empty", "water"],
    ]);
    const plain: Shape = { ...s, container: undefined };
    delete plain.container;
    expect(expandShape(plain, d)).toEqual([plain]);
  });
});
