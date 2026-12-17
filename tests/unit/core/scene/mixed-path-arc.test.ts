// Bogen-Abschnitte im gemischten Umriss (Task_73). Orakel (docs/research/Task_73-kreisbogen.md): Halbkreis aus
// Linie + Bogen – Fläche gegen eine unabhängige Green-Quadratur der Kontur (relativ ≤ 1e-6) und gegen π r²/2
// mit der Schranke aus dem Radialfehler (Bézier liegt nur außen, relativ ≤ 2,9·10⁻⁴); Radialfehler der
// Bogenstücke ≤ 2,8·10⁻⁴ · r; tangentialer Bogen über Kreuzprodukt der Griffrichtungen; kollineare Punkte →
// Strecke (Griffe null). Spline-Ketten = fitSpline mit vorgegebener Richtung (Task_72, dort geprüft).
import { describe, expect, it } from "vitest";
import { fitSpline } from "../../../../src/core/scene/fit-spline";
import {
  buildMixedContour,
  type ContourReport,
  type MixedPoint,
  outlineFromSegments,
  pathFromSegments,
  type SegmentKind,
} from "../../../../src/core/scene/mixed-path";
import {
  type Cubic,
  contourSignedArea,
  cubicPoint,
  isLineSegment,
  segmentsOf,
} from "../../../../src/core/scene/path";
import type { PathNode } from "../../../../src/core/scene/types";

type V = [number, number];
const cross = (a: readonly number[], b: readonly number[]) =>
  (a[0] as number) * (b[1] as number) - (a[1] as number) * (b[0] as number);
const dot = (a: readonly number[], b: readonly number[]) =>
  (a[0] as number) * (b[0] as number) + (a[1] as number) * (b[1] as number);
const angle = (a: readonly number[], b: readonly number[]) => Math.abs(Math.atan2(cross(a, b), dot(a, b)));
const hIn = (n: PathNode): V => (n.length === 6 ? [n[2], n[3]] : [0, 0]);
const hOut = (n: PathNode): V => (n.length === 6 ? [n[4], n[5]] : [0, 0]);

/** Fläche per Green-Integral, Mittelpunktregel (unabhängig von cubicArea) */
function quadArea(contour: readonly PathNode[]): number {
  let a = 0;
  const N = 20000;
  for (const c of segmentsOf(contour)) {
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) / N;
      const s = 1 - t;
      const [x, y] = cubicPoint(c, t);
      const dx = 3 * (s * s * (c[2] - c[0]) + 2 * s * t * (c[4] - c[2]) + t * t * (c[6] - c[4]));
      const dy = 3 * (s * s * (c[3] - c[1]) + 2 * s * t * (c[5] - c[3]) + t * t * (c[7] - c[5]));
      a += (0.5 * (x * dy - y * dx)) / N;
    }
  }
  return a;
}

function maxRadial(cs: readonly Cubic[], c: V, r: number): { max: number; min: number } {
  let max = -Infinity;
  let min = Infinity;
  for (const cu of cs)
    for (let i = 0; i <= 2000; i++) {
      const [x, y] = cubicPoint(cu, i / 2000);
      const e = Math.hypot(x - c[0], y - c[1]) - r;
      max = Math.max(max, e);
      min = Math.min(min, e);
    }
  return { max, min };
}

// Halbkreis über dem Durchmesser A → B (r = 10 mm, Mittelpunkt (20 mm | 10 mm)), Bogen B → oben → A schließt
const R = 0.01;
const C: V = [0.02, 0.01];
const A: V = [0.01, 0.01];
const B: V = [0.03, 0.01];
const TOP: V = [0.02, 0.02];

describe("buildMixedContour mit Bogen über drei Punkte", () => {
  const pts: MixedPoint[] = [
    { x: A[0], y: A[1], through: TOP },
    { x: B[0], y: B[1] },
  ];
  const segs: SegmentKind[] = ["line", "arc"];

  it("Halbkreis: Knoten A, B und ein Zwischenknoten oben; Durchmesser gerade", () => {
    const c = buildMixedContour(pts, segs, true);
    expect(c).toHaveLength(3);
    expect([c[0]?.[0], c[0]?.[1]]).toEqual(A);
    expect([c[1]?.[0], c[1]?.[1]]).toEqual(B);
    expect((c[2]?.[0] as number) - TOP[0]).toBeCloseTo(0, 15);
    expect((c[2]?.[1] as number) - TOP[1]).toBeCloseTo(0, 15);
    expect(hOut(c[0] as PathNode)).toEqual([0, 0]);
    expect(hIn(c[1] as PathNode)).toEqual([0, 0]);
    const s = segmentsOf(c);
    expect(isLineSegment(s[0] as Cubic)).toBe(true);
  });

  it("Fläche: Pfadflächenformel = unabhängige Quadratur (≤ 1e-6), π r²/2 ≤ A ≤ (1 + 2,9·10⁻⁴)·π r²/2", () => {
    const c = buildMixedContour(pts, segs, true);
    const a = contourSignedArea(c);
    expect(Math.abs(a - quadArea(c)) / Math.abs(a)).toBeLessThan(1e-6);
    const half = (Math.PI * R * R) / 2;
    expect(a).toBeGreaterThanOrEqual(half);
    expect(a).toBeLessThanOrEqual(half * (1 + 2.9e-4));
  });

  it("Radialfehler der Bogenstücke ≤ 2,8·10⁻⁴ · r, nie nach innen", () => {
    const c = buildMixedContour(pts, segs, true);
    const arcs = segmentsOf(c).filter((s) => !isLineSegment(s));
    expect(arcs).toHaveLength(2);
    const e = maxRadial(arcs, C, R);
    expect(e.max / R).toBeLessThanOrEqual(2.8e-4);
    expect(e.min / R).toBeGreaterThan(-1e-12);
  });

  it("Bericht: Radius und Öffnungswinkel je Bogenkante", () => {
    const report: ContourReport = { arcs: new Map() };
    buildMixedContour(pts, segs, true, report);
    const arc = report.arcs.get(1);
    expect(arc?.r).toBeCloseTo(R, 14);
    expect(arc?.sweep).toBeCloseTo(Math.PI, 12);
    expect(report.arcs.has(0)).toBe(false);
  });

  it("kollineare Punkte → Strecke ohne Griffe, im Bericht null", () => {
    const report: ContourReport = { arcs: new Map() };
    const c = buildMixedContour(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0, through: [1.5, 0] },
      ],
      ["line", "arc"],
      false,
      report,
    );
    expect(c).toEqual([
      [0, 0],
      [1, 0],
      [2, 0],
    ]);
    expect(report.arcs.get(1)).toBeNull();
  });

  it("Spline nach dem Bogen: Standard Knick (Kette wie allein), mit smooth tangential an das Bogenende", () => {
    const base: MixedPoint[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0, through: [0.5, 0.4] },
      { x: 1.5, y: 0.6 },
      { x: 2.2, y: 0.4 },
    ];
    const segs3: SegmentKind[] = ["arc", "spline", "spline"];
    const kink = buildMixedContour(base, segs3, false);
    const alone = fitSpline(
      base.slice(1).map((p) => ({ x: p.x, y: p.y })),
      false,
    );
    // Spline-Teil: Ausgangsgriff am Übergang wie die Kette allein
    const j = kink.findIndex((n) => n[0] === 1 && n[1] === 0);
    expect(hOut(kink[j] as PathNode)).toEqual(hOut(alone[0] as PathNode));
    const smooth = buildMixedContour(
      base.map((p, i) => (i === 1 ? { ...p, smooth: true } : p)),
      segs3,
      false,
    );
    const k = smooth.findIndex((n) => n[0] === 1 && n[1] === 0);
    const n = smooth[k] as PathNode;
    expect(angle(hOut(n), [-hIn(n)[0], -hIn(n)[1]])).toBeLessThan(1e-9);
  });
});

describe("buildMixedContour mit tangentialem Bogen", () => {
  it("nach einer Linie: Starttangente = Linienrichtung, Ende exakt", () => {
    const p: MixedPoint[] = [
      { x: 0, y: 0 },
      { x: 0.02, y: 0.01 },
      { x: 0.035, y: 0.03 },
    ];
    const c = buildMixedContour(p, ["line", "arc"], false);
    const n = c[1] as PathNode;
    expect(angle(hOut(n), [0.02, 0.01])).toBeLessThan(1e-9);
    const end = c[c.length - 1] as PathNode;
    expect([end[0], end[1]]).toEqual([0.035, 0.03]);
  });

  it("zwei tangentiale Bögen hintereinander bleiben tangential", () => {
    const p: MixedPoint[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 1 },
      { x: 2.5, y: 0.2 },
    ];
    const c = buildMixedContour(p, ["line", "arc", "arc"], false);
    const n = c.find((q) => q[0] === 2 && q[1] === 1) as PathNode;
    expect(angle(hOut(n), [-hIn(n)[0], -hIn(n)[1]])).toBeLessThan(1e-9);
  });

  it("nach einem Spline: Starttangente = Endtangente des Splines", () => {
    const p: MixedPoint[] = [
      { x: 0, y: 0 },
      { x: 0.5, y: 0.4 },
      { x: 1, y: 0.3 },
      { x: 1.6, y: 0.9 },
    ];
    const c = buildMixedContour(p, ["spline", "spline", "arc"], false);
    const n = c[2] as PathNode;
    expect(angle(hOut(n), [-hIn(n)[0], -hIn(n)[1]])).toBeLessThan(1e-9);
  });

  it("als erster Abschnitt eines offenen Umrisses: Strecke (keine Vorgängerrichtung)", () => {
    const report: ContourReport = { arcs: new Map() };
    const c = buildMixedContour(
      [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      ["arc"],
      false,
      report,
    );
    expect(c).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect(report.arcs.get(0)).toBeNull();
  });

  it("geschlossen: tangentiale Schließkante schließt an die letzte Linie an", () => {
    const p: MixedPoint[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
    ];
    const c = buildMixedContour(p, ["line", "line", "arc"], true);
    const n = c[2] as PathNode;
    expect(angle(hOut(n), [0, 1])).toBeLessThan(1e-9);
    // Bogen schließt am Start
    const segs = segmentsOf(c);
    const lastSeg = segs[segs.length - 1] as Cubic;
    expect([lastSeg[6], lastSeg[7]]).toEqual([0, 0]);
  });

  it("geschlossen nur aus tangentialen Bögen und Linie ohne Zyklusfehler", () => {
    const p: MixedPoint[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1.5, y: 1 },
    ];
    const c = buildMixedContour(p, ["arc", "arc", "arc"], true);
    for (const n of c) for (const v of n) expect(Number.isFinite(v)).toBe(true);
  });
});

describe("Segmentliste mit Bögen (API, Task_73)", () => {
  it("Halbkreis: Linie, dann Bogen durch den Scheitel zurück zum Start", () => {
    const o = outlineFromSegments([
      { type: "line", points: [A, B] },
      { type: "arc", through: TOP, to: A },
    ]);
    expect(o.segs).toEqual(["line", "arc"]);
    expect(o.points[0]?.through).toEqual(TOP);
    const c = pathFromSegments([
      { type: "line", points: [A, B] },
      { type: "arc", through: TOP, to: A },
    ]);
    expect(c).toEqual(
      buildMixedContour(
        [
          { x: A[0], y: A[1], through: TOP },
          { x: B[0], y: B[1] },
        ],
        ["line", "arc"],
        true,
      ),
    );
  });

  it("tangentialer Bogen ohne through; endet er nicht am Start, schließt eine Linie", () => {
    const o = outlineFromSegments([
      {
        type: "line",
        points: [
          [0, 0],
          [1, 0],
        ],
      },
      { type: "arc", to: [1.5, 0.5] },
    ]);
    expect(o.segs).toEqual(["line", "arc", "line"]);
    expect(o.points[2]?.through).toBeUndefined();
  });

  it("Bogen als erster Abschnitt, fehlendes Ziel und Bogen > 359° werden abgewiesen", () => {
    expect(() => outlineFromSegments([{ type: "arc", to: [1, 1] }])).toThrow(/Start/);
    expect(() =>
      outlineFromSegments([
        {
          type: "line",
          points: [
            [0, 0],
            [1, 0],
          ],
        },
        { type: "arc" } as never,
      ]),
    ).toThrow(/to/);
    // Bogen von −30° über 150° bis −30,5° (gegen den Uhrzeigersinn): Öffnungswinkel 359,5°
    const p = (deg: number): V => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    expect(() =>
      pathFromSegments([
        { type: "line", points: [p(0), p(-30)] },
        { type: "arc", through: p(150), to: p(-30.5) },
      ]),
    ).toThrow(/359/);
  });
});
