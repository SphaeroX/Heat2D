// Task_46: Prüfung des Foto-Erzeugers selbst – Soll-Maske gegen die analytische Fläche, Randpunkte auf dem Rand,
// Kennzahlen gegen bekannte Fälle, Determinismus.
import { describe, expect, it } from "vitest";
import {
  carArea,
  carBoundary,
  carMask,
  densify,
  H,
  hausdorff,
  inCar,
  iou,
  rasterize,
  scenePhoto,
  W,
} from "./photo-fixtures";

describe("Foto-Erzeuger", () => {
  it("Maskensumme = analytische Fläche (≤ 0,2 %)", () => {
    let s = 0;
    for (const v of carMask()) s += v;
    expect(Math.abs(s / carArea() - 1)).toBeLessThan(0.002);
  });
  it("Randpunkte liegen auf dem Rand (innen und außen in 0,3 px Nähe)", () => {
    const b = carBoundary();
    expect(b.length).toBeGreaterThan(3000);
    for (const [x, y] of b.filter((_, k) => k % 37 === 0)) {
      const around = [
        [0.3, 0],
        [-0.3, 0],
        [0, 0.3],
        [0, -0.3],
      ].map(([dx, dy]) => inCar(x + (dx as number), y + (dy as number)));
      expect(around.some((v) => v)).toBe(true);
      expect(around.some((v) => !v)).toBe(true);
    }
  });
  it("Kennzahlen: IoU eines Rechtecks gegen sich verschoben, Hausdorff zweier Quadrate", () => {
    const sq = (x: number, y: number, s: number): [number, number][] => [
      [x, y],
      [x + s, y],
      [x + s, y + s],
      [x, y + s],
    ];
    const a = rasterize([sq(100, 100, 50)]);
    const b = rasterize([sq(110, 100, 50)]);
    expect(iou(a, a)).toBe(1);
    expect(iou(a, b)).toBeCloseTo(40 / 60, 6);
    expect(hausdorff(densify(sq(100, 100, 50)), densify(sq(103, 100, 50)))).toBeCloseTo(3, 6);
  });
  it("Szenen deterministisch, Größe stimmt", () => {
    for (const s of ["A", "B", "C", "D"] as const) {
      const a = scenePhoto(s);
      const b = scenePhoto(s);
      expect(a.width).toBe(W);
      expect(a.height).toBe(H);
      expect(Buffer.from(a.data as Uint8ClampedArray).equals(Buffer.from(b.data as Uint8ClampedArray))).toBe(
        true,
      );
    }
  });
});
