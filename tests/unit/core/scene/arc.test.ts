// Kreisbogen (Task_73): Bogen über drei Punkte, tangentialer Bogen, Zerlegung in kubische Bézier-Stücke ≤ 90°.
// Orakel (docs/research/Task_73-kreisbogen.md): Punkte aus bekanntem Mittelpunkt/Radius/Winkeln erzeugt →
// Mittelpunkt, Radius und Öffnungswinkel analytisch; Radialfehler der Stücke ≤ 2,8·10⁻⁴ · r (Goldapp 1991,
// e(90°) = 2,73·10⁻⁴ · r) und nie nach innen; Tangente am Start parallel zur Vorgabe.
import { describe, expect, it } from "vitest";
import { arcCubics, arcThrough3, MAX_ARC_SWEEP, tangentArc } from "../../../../src/core/scene/arc";
import { type Cubic, cubicPoint } from "../../../../src/core/scene/path";

type V = [number, number];
const onCircle = (c: V, r: number, deg: number): V => [
  c[0] + r * Math.cos((deg * Math.PI) / 180),
  c[1] + r * Math.sin((deg * Math.PI) / 180),
];
const cross = (a: V, b: V) => a[0] * b[1] - a[1] * b[0];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1];
const angleBetween = (a: V, b: V) => Math.abs(Math.atan2(cross(a, b), dot(a, b)));

/** größte und kleinste radiale Abweichung |B(t) − c| − r über alle Stücke (10⁴ Stützstellen je Stück) */
function radialError(cs: readonly Cubic[], c: V, r: number): { max: number; min: number } {
  let max = -Infinity;
  let min = Infinity;
  for (const cu of cs) {
    for (let i = 0; i <= 10000; i++) {
      const [x, y] = cubicPoint(cu, i / 10000);
      const e = Math.hypot(x - c[0], y - c[1]) - r;
      max = Math.max(max, e);
      min = Math.min(min, e);
    }
  }
  return { max, min };
}

describe("arcThrough3: Kreis durch drei Punkte", () => {
  it("Halbkreis gegen den Uhrzeigersinn: Mittelpunkt, Radius, Startwinkel, Öffnungswinkel π", () => {
    const c: V = [0.3, -0.2];
    const a = arcThrough3(onCircle(c, 0.05, 0), onCircle(c, 0.05, 90), onCircle(c, 0.05, 180));
    if (!a) throw new Error("kein Bogen");
    expect(a.c[0]).toBeCloseTo(0.3, 14);
    expect(a.c[1]).toBeCloseTo(-0.2, 14);
    expect(a.r).toBeCloseTo(0.05, 14);
    expect(a.a0).toBeCloseTo(0, 12);
    expect(a.sweep).toBeCloseTo(Math.PI, 12);
  });

  it("im Uhrzeigersinn: negativer Öffnungswinkel", () => {
    const a = arcThrough3(onCircle([0, 0], 1, 180), onCircle([0, 0], 1, 90), onCircle([0, 0], 1, 0));
    expect(a?.sweep).toBeCloseTo(-Math.PI, 12);
    expect(a?.a0).toBeCloseTo(Math.PI, 12);
  });

  it("beliebige Lage: Winkel 10° → 100° → 250° ergibt 240°, auch über die ±180°-Grenze", () => {
    const c: V = [1.7, 2.3];
    const r = 0.0123;
    for (const [d0, d1, d2, want] of [
      [10, 100, 250, 240],
      [170, 200, 260, 90],
      [-30, -100, -300, -270],
      [5, 6, 358, 353],
    ] as const) {
      const a = arcThrough3(onCircle(c, r, d0), onCircle(c, r, d1), onCircle(c, r, d2));
      if (!a) throw new Error("kein Bogen");
      expect(Math.hypot(a.c[0] - c[0], a.c[1] - c[1]) / r).toBeLessThan(1e-10);
      expect(Math.abs(a.r - r) / r).toBeLessThan(1e-10);
      expect((a.sweep * 180) / Math.PI).toBeCloseTo(want, 8);
    }
  });

  it("kollineare oder zusammenfallende Punkte → null (Strecke)", () => {
    expect(arcThrough3([0, 0], [1, 1], [2, 2])).toBeNull();
    expect(arcThrough3([0, 0], [3, 0], [2, 0])).toBeNull();
    expect(arcThrough3([0, 0], [0, 0], [2, 1])).toBeNull();
    expect(arcThrough3([0, 0], [1, 2], [0, 0])).toBeNull();
  });
});

describe("tangentArc: Bogen tangential an eine Richtung", () => {
  it("Viertelkreis nach links: Mittelpunkt auf der Normalen, Öffnungswinkel π/2", () => {
    const a = tangentArc([0, 0], [2, 0], [1, 1]);
    if (!a) throw new Error("kein Bogen");
    expect(a.c[0]).toBeCloseTo(0, 14);
    expect(a.c[1]).toBeCloseTo(1, 14);
    expect(a.r).toBeCloseTo(1, 14);
    expect(a.sweep).toBeCloseTo(Math.PI / 2, 12);
  });

  it("Halbkreis nach rechts (im Uhrzeigersinn), beliebiger Maßstab", () => {
    const a = tangentArc([0.01, 0.02], [0, 3], [0.03, 0.02]);
    if (!a) throw new Error("kein Bogen");
    expect(a.c[0]).toBeCloseTo(0.02, 14);
    expect(a.c[1]).toBeCloseTo(0.02, 14);
    expect(a.r).toBeCloseTo(0.01, 14);
    expect(a.sweep).toBeCloseTo(-Math.PI, 12);
  });

  it("Tangente am Start = vorgegebene Richtung, Ende exakt auf dem Zielpunkt", () => {
    const d: V = [Math.cos(0.7), Math.sin(0.7)];
    const from: V = [0.2, 0.1];
    const to: V = [0.23, 0.18];
    const a = tangentArc(from, d, to);
    if (!a) throw new Error("kein Bogen");
    const cs = arcCubics(a, from, to);
    const c0 = cs[0] as Cubic;
    expect(angleBetween([c0[2] - c0[0], c0[3] - c0[1]], d)).toBeLessThan(1e-9);
    const cl = cs[cs.length - 1] as Cubic;
    expect([cl[6], cl[7]]).toEqual(to);
    expect([c0[0], c0[1]]).toEqual(from);
  });

  it("Zielpunkt auf der Tangentenlinie (vor oder hinter dem Start) → null", () => {
    expect(tangentArc([0, 0], [1, 0], [2, 0])).toBeNull();
    expect(tangentArc([0, 0], [1, 0], [-2, 0])).toBeNull();
    expect(tangentArc([0, 0], [0, 0], [1, 1])).toBeNull();
    expect(tangentArc([0, 0], [1, 0], [0, 0])).toBeNull();
  });
});

describe("arcCubics: Zerlegung in Stücke ≤ 90°", () => {
  it("Stückzahl ⌈|θ|/90°⌉, stetig verkettet, Endpunkte exakt", () => {
    const c: V = [0.5, 0.5];
    for (const [d0, d1, d2, n] of [
      [0, 30, 60, 1],
      [0, 45, 90, 1],
      [0, 50, 91, 2],
      [0, 90, 180, 2],
      [0, 100, 270, 3],
      [0, 200, 358, 4],
    ] as const) {
      const from = onCircle(c, 0.1, d0);
      const to = onCircle(c, 0.1, d2);
      const a = arcThrough3(from, onCircle(c, 0.1, d1), to);
      if (!a) throw new Error("kein Bogen");
      const cs = arcCubics(a, from, to);
      expect(cs).toHaveLength(n);
      expect([cs[0]?.[0], cs[0]?.[1]]).toEqual(from);
      expect([cs[n - 1]?.[6], cs[n - 1]?.[7]]).toEqual(to);
      for (let i = 1; i < n; i++) {
        expect(cs[i]?.[0]).toBe(cs[i - 1]?.[6]);
        expect(cs[i]?.[1]).toBe(cs[i - 1]?.[7]);
      }
    }
  });

  it("Radialfehler ≤ 2,8·10⁻⁴ · r und nie nach innen (Goldapp 1991)", () => {
    const c: V = [-0.3, 0.8];
    const r = 0.042;
    for (const [d0, d1, d2] of [
      [0, 45, 90],
      [10, 100, 250],
      [0, 179, 358],
      [0, -60, -200],
    ] as const) {
      const from = onCircle(c, r, d0);
      const to = onCircle(c, r, d2);
      const a = arcThrough3(from, onCircle(c, r, d1), to);
      if (!a) throw new Error("kein Bogen");
      const e = radialError(arcCubics(a, from, to), c, r);
      expect(e.max / r).toBeLessThanOrEqual(2.8e-4);
      expect(e.min / r).toBeGreaterThan(-1e-12);
    }
    // genau 90°: Fehler erreicht fast die Schranke 2,7257·10⁻⁴ (Formel 2 sin⁶(θ/4) / (27 cos²(θ/4)))
    const from = onCircle(c, r, 0);
    const to = onCircle(c, r, 90);
    const a = arcThrough3(from, onCircle(c, r, 45), to);
    if (!a) throw new Error("kein Bogen");
    const e = radialError(arcCubics(a, from, to), c, r);
    expect(e.max / r).toBeGreaterThan(2.7e-4);
  });

  it("Grenze für den Öffnungswinkel: 359°", () => {
    expect((MAX_ARC_SWEEP * 180) / Math.PI).toBeCloseTo(359, 12);
  });
});
