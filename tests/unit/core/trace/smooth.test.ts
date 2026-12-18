// Task_80: Konturen glätten – Geraden, G1-stetige Kurven, Kreisbögen, scharfe Ecken. Orakel: analytische Formen,
// gerastert (Abdeckung 8 × 8), Iso-Kontur 0,5 und gleichverteiltes Rauschen ± a px auf jedem Konturpunkt; das
// synthetische Auto aus photo-fixtures.ts. Schranken: docs/research/Task_80-kontur-glaetten.md, Abschnitt 4.
import { describe, expect, it } from "vitest";
import { type Cubic, cubicPoint, isLineSegment } from "../../../../src/core/scene/path";
import { smoothContour, smoothPolyline } from "../../../../src/core/trace/smooth";
import { isoContours, traceImage } from "../../../../src/core/trace/trace";
import {
  carBoundary,
  carMask,
  densify,
  flatten,
  H,
  hausdorff,
  mulberry32,
  scenePhoto,
  W,
} from "./photo-fixtures";

type Pt = [number, number];

/** Abdeckung 8 × 8 je Pixel einer Innen-Funktion */
function coverage(inside: (x: number, y: number) => boolean, w: number, h: number): Float32Array {
  const m = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let c = 0;
      for (let a = 0; a < 8; a++)
        for (let b = 0; b < 8; b++) if (inside(i + (a + 0.5) / 8, j + (b + 0.5) / 8)) c++;
      m[j * w + i] = c / 64;
    }
  return m;
}

/** größte Iso-Kontur (0,5) mit Rauschen ± a px je Koordinate */
function noisyContour(field: Float32Array, w: number, h: number, a: number, seed = 3): Float64Array {
  const polys = isoContours(field, w, h, 0.5);
  let best = polys[0] as Float64Array;
  for (const p of polys) if (p.length > best.length) best = p;
  const rnd = mulberry32(seed);
  return best.map((v) => v + (2 * rnd() - 1) * a);
}

const turnDeg = (c0: Cubic, c1: Cubic) => {
  const dir = (x: number, y: number, fx: number, fy: number): Pt => {
    const l = Math.hypot(x, y);
    if (l > 1e-9) return [x / l, y / l];
    const m = Math.hypot(fx, fy);
    return [fx / m, fy / m];
  };
  const a = dir(c0[6] - c0[4], c0[7] - c0[5], c0[6] - c0[0], c0[7] - c0[1]);
  const b = dir(c1[2] - c1[0], c1[3] - c1[1], c1[6] - c1[0], c1[7] - c1[1]);
  return (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) * 180) / Math.PI;
};

/** Glätte-Maß (Vorlage vehicle-ab.test.ts): Richtungssprung an glatten Knoten, Mindeststücklänge außer an Ecken */
function smoothness(cubics: readonly Cubic[], corner: readonly boolean[]) {
  const n = cubics.length;
  let worstTurn = 0;
  let shortest = Infinity;
  for (let i = 0; i < n; i++) {
    const c = cubics[i] as Cubic;
    const prev = cubics[(i - 1 + n) % n] as Cubic;
    if (!corner[i]) worstTurn = Math.max(worstTurn, turnDeg(prev, c));
    const chord = Math.hypot(c[6] - c[0], c[7] - c[1]);
    if (!corner[i] && !corner[(i + 1) % n]) shortest = Math.min(shortest, chord);
  }
  return { worstTurn, shortest, corners: corner.filter(Boolean).length };
}

describe("Rechteck mit Rauschen", () => {
  const [x0, y0, x1, y1] = [40.3, 30.6, 240.2, 150.4];
  const field = coverage((x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1, 280, 180);
  const c = noisyContour(field, 280, 180, 0.7);
  const r = smoothContour(c, { tolerance: 1.5 });
  it("genau 4 Strecken, alle Griffe null, alle Knoten Ecken", () => {
    expect(r.cubics).toHaveLength(4);
    for (const q of r.cubics) expect(isLineSegment(q)).toBe(true);
    expect(r.corner).toEqual([true, true, true, true]);
  });
  it("Ecken ≤ 0,5 px neben den wahren Ecken", () => {
    const truth: Pt[] = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    for (const q of r.cubics) {
      const d = Math.min(...truth.map(([x, y]) => Math.hypot(q[0] - x, q[1] - y)));
      expect(d).toBeLessThanOrEqual(0.5);
    }
  });
});

describe("Kreis r = 50 px mit Rauschen", () => {
  const [cx, cy, R] = [80.4, 79.7, 50];
  const field = coverage((x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= R * R, 160, 160);
  const r = smoothContour(noisyContour(field, 160, 160, 0.7), { tolerance: 1.5 });
  it("höchstens 8 Bézier-Segmente, keine Ecke, keine Strecke", () => {
    expect(r.cubics.length).toBeLessThanOrEqual(8);
    expect(r.corner.some(Boolean)).toBe(false);
    for (const q of r.cubics) expect(isLineSegment(q)).toBe(false);
  });
  it("Radialfehler ≤ 0,5 px, G1 an allen Knoten (≤ 1°)", () => {
    for (const q of r.cubics)
      for (let k = 0; k <= 32; k++) {
        const [x, y] = cubicPoint(q, k / 32);
        expect(Math.abs(Math.hypot(x - cx, y - cy) - R)).toBeLessThanOrEqual(0.5);
      }
    expect(smoothness(r.cubics, r.corner).worstTurn).toBeLessThanOrEqual(1);
  });
});

describe("Radlauf: Halbkreis aus einer Geraden ausgeschnitten", () => {
  // Rechteck x 20…300, y 40…120, unten Halbkreis r 40 um (160, 120) ausgespart
  const [cx, cy, R] = [160, 120, 40];
  const field = coverage(
    (x, y) => x >= 20 && x <= 300 && y >= 40 && y <= 120 && (x - cx) ** 2 + (y - cy) ** 2 > R * R,
    320,
    150,
  );
  const r = smoothContour(noisyContour(field, 320, 150, 0.5), { tolerance: 1.5 });
  const lines = r.cubics.filter(isLineSegment);
  const curves = r.cubics.filter((q) => !isLineSegment(q));
  it("fünf Strecken (oben, Seiten, zwei Bodenstücke) und der Bogen aus höchstens 4 Kurvenstücken", () => {
    expect(lines).toHaveLength(5);
    expect(curves.length).toBeGreaterThanOrEqual(2);
    expect(curves.length).toBeLessThanOrEqual(4);
  });
  it("Bogen radial ≤ 0,5 px, Übergänge Gerade → Bogen ≤ 1 px neben (120, 120) und (200, 120)", () => {
    for (const q of curves)
      for (let k = 0; k <= 32; k++) {
        const [x, y] = cubicPoint(q, k / 32);
        expect(Math.abs(Math.hypot(x - cx, y - cy) - R)).toBeLessThanOrEqual(0.5);
      }
    const ends = curves.flatMap((q) => [
      [q[0], q[1]],
      [q[6], q[7]],
    ]);
    for (const [x, y] of [
      [120, 120],
      [200, 120],
    ] as Pt[])
      expect(
        Math.min(...ends.map(([ex, ey]) => Math.hypot((ex as number) - x, (ey as number) - y))),
      ).toBeLessThanOrEqual(1);
  });
  it("innerhalb des Bogens G1 (≤ 1°)", () => {
    const n = r.cubics.length;
    for (let i = 0; i < n; i++) {
      const a = r.cubics[i] as Cubic;
      const b = r.cubics[(i + 1) % n] as Cubic;
      if (!isLineSegment(a) && !isLineSegment(b)) expect(turnDeg(a, b)).toBeLessThanOrEqual(1);
    }
  });
});

describe("Fahrzeugsilhouette (photo-fixtures)", () => {
  const BOUNDARY = carBoundary();
  const c = noisyContour(carMask(), W, H, 0.7);
  const r = smoothContour(c, { tolerance: 1.5 });
  it("≤ 60 Knoten, Abweichung mittel ≤ 1 px, max ≤ 2,5 px", () => {
    expect(r.cubics.length).toBeLessThanOrEqual(60);
    const pts = densify(flatten(r.cubics, 24), 0.5);
    let sum = 0;
    for (const [x, y] of pts) sum += Math.min(...BOUNDARY.map(([bx, by]) => Math.hypot(bx - x, by - y)));
    expect(sum / pts.length).toBeLessThanOrEqual(1);
    expect(hausdorff(pts, BOUNDARY)).toBeLessThanOrEqual(2.5);
  });
  it("Glätte: an glatten Knoten ≤ 20° Richtungswechsel, keine Stücke < 3 px außer an Ecken, wenige Ecken", () => {
    const s = smoothness(r.cubics, r.corner);
    expect(s.worstTurn).toBeLessThanOrEqual(20);
    expect(s.shortest).toBeGreaterThanOrEqual(3);
    expect(s.corners).toBeLessThanOrEqual(12);
  });
});

describe("Glätte im Trace-Ablauf", () => {
  const img = scenePhoto("A");
  const nodesAt = (detail: number) =>
    traceImage(img, { keep: "largest", fillHoles: true, smooth: true, detail }).stats.nodes;
  it("smooth: Knotenzahl fällt monoton mit der Toleranz und liegt unter der bisherigen Vektorisierung", () => {
    const tols = [0.5, 1, 1.5, 2, 4, 8];
    const n = tols.map(nodesAt);
    for (let k = 1; k < n.length; k++) expect(n[k] as number).toBeLessThanOrEqual(n[k - 1] as number);
    const legacy = traceImage(img, { keep: "largest", fillHoles: true, detail: 1.5 }).stats.nodes;
    expect(nodesAt(1.5)).toBeLessThan(legacy);
  });
  it("ohne smooth bitgleich wie bisher (Voreinstellung der API unverändert)", () => {
    const a = traceImage(img, { keep: "largest", fillHoles: true });
    const b = traceImage(img, { keep: "largest", fillHoles: true, smooth: false });
    expect(b.source).toEqual(a.source);
  });
});

describe("offener Linienzug (Kantenfang)", () => {
  it("verrauschte Gerade → genau eine Strecke mit exakten Endpunkten", () => {
    const rnd = mulberry32(5);
    const pts: Pt[] = [];
    for (let k = 0; k <= 120; k++) pts.push([10 + k, 20 + 0.3 * k + (2 * rnd() - 1) * 0.6]);
    pts[0] = [10, 20];
    pts[120] = [130, 56];
    const r = smoothPolyline(pts, { tolerance: 1.5 });
    expect(r).toHaveLength(1);
    expect(isLineSegment(r[0] as Cubic)).toBe(true);
    expect([...(r[0] as Cubic)]).toEqual([10, 20, 10, 20, 130, 56, 130, 56]);
  });
  it("Gerade, dann Viertelkreis: Strecke + glatte Kurve, Anschluss G1, Abweichung ≤ 1,5 px", () => {
    const rnd = mulberry32(9);
    const pts: Pt[] = [];
    for (let k = 0; k <= 80; k++) pts.push([k, (2 * rnd() - 1) * 0.5]);
    for (let k = 1; k <= 60; k++) {
      const a = ((k / 60) * Math.PI) / 2;
      pts.push([80 + 40 * Math.sin(a), 40 - 40 * Math.cos(a) + (2 * rnd() - 1) * 0.5]);
    }
    pts[0] = [0, 0];
    const r = smoothPolyline(pts, { tolerance: 1.5 });
    expect(isLineSegment(r[0] as Cubic)).toBe(true);
    expect(r.length).toBeLessThanOrEqual(4);
    for (let i = 1; i < r.length; i++)
      expect(turnDeg(r[i - 1] as Cubic, r[i] as Cubic)).toBeLessThanOrEqual(3);
    for (const [x, y] of flatten(r, 16)) {
      const d = x <= 80 ? Math.abs(y) : Math.abs(Math.hypot(x - 80, y - 40) - 40);
      expect(d).toBeLessThanOrEqual(1.5);
    }
  });
});
