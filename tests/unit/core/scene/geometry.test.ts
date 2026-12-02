import { describe, expect, it } from "vitest";
import {
  isSimplePolygon,
  localToWorld,
  polygonSignedArea,
  shapeArea,
  shapeBounds,
} from "../../../../src/core/scene/geometry";
import type { Shape } from "../../../../src/core/scene/types";

const base = { id: "a", name: "a", material: "m", role: { kind: "none" as const } };

describe("Geometrie der Formen (analytisch)", () => {
  it("Flächen: Rechteck b·h, Ellipse π·b·h/4, Polygon nach Gaußscher Trapezformel", () => {
    const t = { x: 1, y: 2, rotation: 0.7 };
    expect(shapeArea({ ...base, transform: t, geometry: { kind: "rect", width: 3, height: 2 } })).toBe(6);
    expect(
      shapeArea({ ...base, transform: t, geometry: { kind: "ellipse", width: 4, height: 2 } }),
    ).toBeCloseTo(2 * Math.PI, 14);
    // L-Form, Fläche 3
    const L = [
      [0, 0],
      [2, 0],
      [2, 1],
      [1, 1],
      [1, 2],
      [0, 2],
    ] as const;
    expect(shapeArea({ ...base, transform: t, geometry: { kind: "polygon", points: L } })).toBeCloseTo(3, 14);
    expect(polygonSignedArea(L)).toBeCloseTo(3, 14);
    expect(polygonSignedArea([...L].reverse())).toBeCloseTo(-3, 14);
  });

  it("localToWorld dreht gegen den Uhrzeigersinn um die Position", () => {
    const [x, y] = localToWorld({ x: 1, y: 1, rotation: Math.PI / 2 }, [2, 0]);
    expect(x).toBeCloseTo(1, 14);
    expect(y).toBeCloseTo(3, 14);
  });

  it("Hüllrechteck gedrehter Formen", () => {
    const r: Shape = {
      ...base,
      geometry: { kind: "rect", width: 2, height: 1 },
      transform: { x: 0, y: 0, rotation: Math.PI / 2 },
    };
    const b = shapeBounds(r);
    expect(b.x0).toBeCloseTo(-0.5, 14);
    expect(b.x1).toBeCloseTo(0.5, 14);
    expect(b.y0).toBeCloseTo(-1, 14);
    expect(b.y1).toBeCloseTo(1, 14);
    // Ellipse 45°: Halbachsen a = 2, b = 1 → Halbbreite √((a² + b²)/2)
    const e: Shape = {
      ...base,
      geometry: { kind: "ellipse", width: 4, height: 2 },
      transform: { x: 1, y: 0, rotation: Math.PI / 4 },
    };
    const be = shapeBounds(e);
    expect(be.x1 - 1).toBeCloseTo(Math.sqrt(2.5), 12);
    expect(-be.y0).toBeCloseTo(Math.sqrt(2.5), 12);
  });

  it("erkennt einfache und selbstüberschneidende Polygone", () => {
    expect(
      isSimplePolygon([
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]),
    ).toBe(true);
    // Schleife (Fliege)
    expect(
      isSimplePolygon([
        [0, 0],
        [1, 1],
        [1, 0],
        [0, 1],
      ]),
    ).toBe(false);
    // doppelter Punkt
    expect(
      isSimplePolygon([
        [0, 0],
        [1, 0],
        [1, 0],
        [0, 1],
      ]),
    ).toBe(false);
  });
});
