// Task_46: Prüfung des Foto-Erzeugers selbst – Soll-Maske gegen die analytische Fläche, Randpunkte auf dem Rand,
// Kennzahlen gegen bekannte Fälle, Determinismus.
import { describe, expect, it } from "vitest";
import {
  boundaryDistances,
  carArea,
  carBoundary,
  carMask,
  densify,
  G_SCALE,
  H,
  hardPhoto,
  hausdorff,
  inCar,
  inGlass,
  iou,
  rasterize,
  ringStroke,
  scenePhoto,
  sizeAt,
  targetRing,
  W,
  WHEEL_R,
  WHEELS,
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

// Task_78: schwere Fahrzeugszenen (Research Task_78, Abschnitt 6) und Kennzahlen je Abschnitt
describe("Foto-Erzeuger: schwere Szenen (Task_78)", () => {
  const px = (img: { width: number; data: ArrayLike<number> }, x: number, y: number) => {
    const p = 4 * (Math.floor(y) * img.width + Math.floor(x));
    return [img.data[p] as number, img.data[p + 1] as number, img.data[p + 2] as number];
  };
  const mean = (
    img: { width: number; data: ArrayLike<number> },
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ) => {
    let s = 0;
    let n = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const c = px(img, x, y);
        s += ((c[0] as number) + (c[1] as number) + (c[2] as number)) / 3;
        n++;
      }
    return s / n;
  };
  it("skalierte Soll-Maske: Summe = Fläche · s² (≤ 0,3 %), Größe 435 × 177", () => {
    expect(sizeAt(G_SCALE)).toEqual({ w: 435, h: 177 });
    let s = 0;
    for (const v of carMask(G_SCALE)) s += v;
    expect(Math.abs(s / (carArea() * G_SCALE * G_SCALE) - 1)).toBeLessThan(0.003);
    expect(carBoundary(G_SCALE).length).toBe(carBoundary().length);
  });
  it("Scheibenband beginnt 6 px unter der Dachkante und 5 px hinter den Schrägen", () => {
    expect(inGlass(260, 75.9)).toBe(false);
    expect(inGlass(260, 76.1)).toBe(true);
    expect(inGlass(318, 90)).toBe(false); // B-Säule
    // linke Schräge bei y = 100: Kante bei x ≈ 199 (Trapez), Glas erst ≥ 5 px senkrecht dahinter (≈ 6,6 px waagerecht)
    expect(inGlass(204, 100)).toBe(false);
    expect(inGlass(207, 100)).toBe(true);
  });
  it("Szene E: Lack 14 Stufen über der Wand, starke Kante 6 px unter der Dachkante", () => {
    const e = hardPhoto("E");
    const lack = mean(e, 250, 71, 290, 75);
    const wall = mean(e, 240, 50, 280, 66);
    const glass = mean(e, 250, 80, 290, 100);
    expect(lack - wall).toBeGreaterThan(11);
    expect(lack - wall).toBeLessThan(17);
    expect(lack - glass).toBeGreaterThan(150);
    const e2 = hardPhoto("E2");
    expect(mean(e2, 250, 71, 290, 75) - mean(e2, 240, 50, 280, 66)).toBeLessThan(9);
  });
  it("Szene F: Reifen nur wenige Stufen dunkler als der Schattenboden, Felge 10 px innerhalb", () => {
    const f = hardPhoto("F");
    const tyre = mean(f, 196, 215, 204, 220);
    const ground = mean(f, 190, 224, 210, 228);
    expect(ground - tyre).toBeGreaterThan(2);
    expect(ground - tyre).toBeLessThan(16);
    expect(mean(f, 196, 210, 204, 212) - tyre).toBeGreaterThan(100); // Felgenring r 20 … 22 unter der Nabe
  });
  it("Szenen deterministisch; G hat die skalierte Größe", () => {
    for (const s of ["E", "E2", "F", "G", "H"] as const) {
      const a = hardPhoto(s);
      const b = hardPhoto(s);
      expect(Buffer.from(a.data as Uint8ClampedArray).equals(Buffer.from(b.data as Uint8ClampedArray))).toBe(
        true,
      );
    }
    expect(hardPhoto("G").width).toBe(435);
  });
  it("Randabstände: gleiche Mengen 0, um 2 px versetzter Kreis ≈ 2 px; Abschnitt nur aus seinen Punkten", () => {
    const circle = (r: number) =>
      Array.from({ length: 2000 }, (_, k): [number, number] => [
        300 + r * Math.cos((2 * Math.PI * k) / 2000),
        130 + r * Math.sin((2 * Math.PI * k) / 2000),
      ]);
    const a = circle(50);
    expect(boundaryDistances(a, a).max).toBe(0);
    const d = boundaryDistances(circle(52), a);
    expect(d.mean).toBeCloseTo(2, 2);
    expect(d.p95).toBeCloseTo(2, 2);
    const top = boundaryDistances(circle(52), a, (_x, y) => y < 100);
    expect(top.max).toBeCloseTo(2, 2);
  });
  it("Strich um die Sollform: Versatz + außen, − innen; Ring geschlossen um die Fläche", () => {
    const ring = targetRing();
    for (const off of [5, -5]) {
      const st = ringStroke(ring, { seed: 1, step: 12, offset: off, jitter: 0 });
      expect(st.length).toBeGreaterThan(80);
      const inside = st.filter(([u, v]) => inCar(u * W, v * H)).length;
      // an den konkaven Ecken (Rad/Schweller) kann ein Punkt auf die andere Seite fallen
      if (off > 0) expect(inside).toBeLessThanOrEqual(4);
      else expect(inside).toBeGreaterThanOrEqual(st.length - 4);
    }
    expect(WHEELS.length).toBe(2);
    expect(WHEEL_R).toBe(32);
  });
});
