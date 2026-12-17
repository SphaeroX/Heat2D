// Ecken abrunden (Task_74): Verrundung (Kreisbogen tangential an beide Kanten) und Fase an Ecken zwischen zwei
// geraden Kanten. Orakel: Tangentenlänge t = r / tan(α/2) (α = Innenwinkel), Mittelpunkt im Abstand r von
// beiden Kanten; Quadrat a mit Radius r an allen Ecken → Fläche a² − (4 − π) r² zweistufig (Task_73: Pfadfläche
// gegen unabhängige Green-Quadratur relativ ≤ 1e-6; gegen den Kreis mit Schranke 2,9·10⁻⁴·π r², weil die
// Bézier-Näherung nur außen liegt, docs/research/Task_73-kreisbogen.md); Fase d → a² − 2 d² (exakt).
import { describe, expect, it } from "vitest";
import { FilletError, filletContour, filletGeometry, filletPath } from "../../../../src/core/scene/fillet";
import {
  contourSignedArea,
  cubicPoint,
  isLineSegment,
  type PathGeometry,
  segmentsOf,
  validatePath,
} from "../../../../src/core/scene/path";
import type { PathNode } from "../../../../src/core/scene/types";

type V = [number, number];
const hIn = (n: PathNode): V => (n.length === 6 ? [n[2], n[3]] : [0, 0]);
const hOut = (n: PathNode): V => (n.length === 6 ? [n[4], n[5]] : [0, 0]);
const cross = (a: readonly number[], b: readonly number[]) =>
  (a[0] as number) * (b[1] as number) - (a[1] as number) * (b[0] as number);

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

const square = (a: number): PathNode[] => [
  [0, 0],
  [a, 0],
  [a, a],
  [0, a],
];

const has = (c: readonly PathNode[], p: V, tol = 1e-12) =>
  c.some((n) => Math.abs(n[0] - p[0]) <= tol && Math.abs(n[1] - p[1]) <= tol);

describe("filletContour – Verrundung", () => {
  it("Quadrat, alle Ecken: Fläche a² − (4 − π) r² (zweistufig), Tangentenpunkte genau auf den Kanten", () => {
    const a = 0.1;
    const r = 0.02;
    const res = filletContour(square(a), null, r, "round");
    const c = res.contour;
    expect(res.applied).toEqual([0, 1, 2, 3]);
    expect(res.skipped).toEqual([]);
    expect(res.limited).toEqual([]);
    const A = contourSignedArea(c);
    expect(Math.abs(A - quadArea(c)) / A).toBeLessThan(1e-6);
    const exact = a * a - (4 - Math.PI) * r * r;
    expect(A).toBeGreaterThanOrEqual(exact * (1 - 1e-12));
    expect(A - exact).toBeLessThanOrEqual(2.9e-4 * Math.PI * r * r);
    // Tangentenpunkte (t = r bei 90°)
    for (const p of [
      [r, 0],
      [0, r],
      [a - r, 0],
      [a, r],
      [a, a - r],
      [a - r, a],
      [r, a],
      [0, a - r],
    ] as V[])
      expect(has(c, p)).toBe(true);
    // Ecken selbst sind weg
    expect(has(c, [0, 0], 1e-9)).toBe(false);
    // 4 gerade Kanten, 4 Bogenstücke
    const segs = segmentsOf(c);
    expect(segs.filter(isLineSegment)).toHaveLength(4);
    expect(segs.filter((s) => !isLineSegment(s))).toHaveLength(4);
    expect(validatePath({ kind: "path", contours: [c] })).toBeNull();
  });

  it("Bogen tangential an beide Kanten, Punkte auf dem Kreis um (r, r)", () => {
    const a = 1;
    const r = 0.3;
    const { contour: c } = filletContour(square(a), [0], r, "round");
    expect(c).toHaveLength(5);
    const seg = segmentsOf(c).find((s) => !isLineSegment(s));
    if (!seg) throw new Error("kein Bogen");
    // Start bei (0, r) (Kante von (0, a) herunter), Ende bei (r, 0)
    expect(seg[0]).toBeCloseTo(0, 14);
    expect(seg[1]).toBeCloseTo(r, 14);
    expect(seg[6]).toBeCloseTo(r, 14);
    expect(seg[7]).toBeCloseTo(0, 14);
    // Griffe tangential: am Start senkrecht nach unten, am Ende waagerecht
    expect(seg[2] - seg[0]).toBeCloseTo(0, 14);
    expect(seg[3] - seg[1]).toBeLessThan(0);
    expect(seg[5] - seg[7]).toBeCloseTo(0, 14);
    expect(seg[4] - seg[6]).toBeLessThan(0);
    for (let k = 0; k <= 64; k++) {
      const [x, y] = cubicPoint(seg, k / 64);
      const d = Math.hypot(x - r, y - r) - r;
      expect(d).toBeGreaterThanOrEqual(-1e-12);
      expect(d).toBeLessThanOrEqual(2.8e-4 * r);
    }
  });

  it.each([
    ["spitz 30°", 30],
    ["stumpf 135°", 135],
    ["sehr stumpf 170°", 170],
  ])("Ecke %s: Abstand Ecke → Tangentenpunkt t = r / tan(α/2)", (_n, deg) => {
    const al = (deg * Math.PI) / 180;
    const L = 10;
    const r = 0.5;
    // Dreieck: Ecke im Ursprung, Kanten entlang (1, 0) und (cos α, sin α)
    const tri: PathNode[] = [
      [0, 0],
      [L, 0],
      [L * Math.cos(al), L * Math.sin(al)],
    ];
    const res = filletContour(tri, [0], r, "round");
    expect(res.applied).toEqual([0]);
    const t = r / Math.tan(al / 2);
    expect(has(res.contour, [t, 0], 1e-12)).toBe(true);
    expect(has(res.contour, [t * Math.cos(al), t * Math.sin(al)], 1e-12)).toBe(true);
    // Mittelpunkt auf der Winkelhalbierenden im Abstand r / sin(α/2); alle Bogenknoten auf dem Kreis
    const m = r / Math.sin(al / 2);
    const cx = m * Math.cos(al / 2);
    const cy = m * Math.sin(al / 2);
    const arcNodes = res.contour.filter((n) => n.length === 6);
    expect(arcNodes.length).toBeGreaterThanOrEqual(2);
    for (const n of arcNodes) expect(Math.abs(Math.hypot(n[0] - cx, n[1] - cy) - r)).toBeLessThan(1e-12);
  });

  it("Radius zu groß → begrenzt auf a/2 (Kreis-ähnlich), Meldung mit wirksamem Radius", () => {
    const a = 0.04;
    const res = filletContour(square(a), null, a, "round");
    expect(res.limited.map((l) => l.node)).toEqual([0, 1, 2, 3]);
    for (const l of res.limited) expect(l.radius).toBeCloseTo(a / 2, 14);
    // Tangentenpunkte fallen auf den Kantenmitten zusammen → 4 glatte Knoten, keine geraden Kanten
    expect(res.contour).toHaveLength(4);
    expect(segmentsOf(res.contour).some(isLineSegment)).toBe(false);
    const A = contourSignedArea(res.contour);
    const circle = (Math.PI * a * a) / 4;
    expect(A).toBeGreaterThanOrEqual(circle * (1 - 1e-12));
    expect(A).toBeLessThanOrEqual(circle * (1 + 2.9e-4));
    for (const n of res.contour) {
      const i = hIn(n);
      const o = hOut(n);
      expect(Math.abs(cross(i, o))).toBeLessThan(1e-15); // glatt: Griffe gegenüber
    }
    expect(validatePath({ kind: "path", contours: [res.contour] })).toBeNull();
  });

  it("Ecke Strecke/Kurve wird übersprungen und gemeldet, gerade Ecken werden verrundet", () => {
    // Quadrat, obere Kante (2 → 3) gekrümmt
    const c: PathNode[] = [
      [0, 0],
      [1, 0],
      [1, 1, 0, 0, -0.2, 0.3],
      [0, 1, 0.2, 0.3, 0, 0],
    ];
    const res = filletContour(c, null, 0.1, "round");
    expect(res.applied).toEqual([0, 1]);
    expect(res.skipped).toEqual([
      { node: 2, reason: "curve" },
      { node: 3, reason: "curve" },
    ]);
  });

  it("gewählte Knoten: nur diese; Knoten ohne Knick wird als „straight“ gemeldet", () => {
    const c: PathNode[] = [
      [0, 0],
      [0.5, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    const res = filletContour(c, [1, 3], 0.1, "round");
    expect(res.applied).toEqual([3]);
    expect(res.skipped).toEqual([{ node: 1, reason: "straight" }]);
    expect(has(res.contour, [0, 0])).toBe(true);
    expect(has(res.contour, [0.5, 0])).toBe(true);
    expect(has(res.contour, [1, 1], 1e-9)).toBe(false);
  });

  it("alle Ecken: Knoten ohne Knick und glatte Kurvenknoten werden still übergangen", () => {
    const c: PathNode[] = [
      [0, 0],
      [0.5, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    const res = filletContour(c, null, 0.1, "round");
    expect(res.applied).toEqual([0, 2, 3, 4]);
    expect(res.skipped).toEqual([]);
  });

  it("ungültiger Radius wirft", () => {
    expect(() => filletContour(square(1), null, 0, "round")).toThrow();
    expect(() => filletContour(square(1), null, Number.NaN, "round")).toThrow();
  });
});

describe("filletContour – Fase", () => {
  it("Quadrat, alle Ecken: Fläche a² − 2 d², nur Strecken", () => {
    const a = 0.1;
    const d = 0.015;
    const res = filletContour(square(a), null, d, "chamfer");
    expect(res.contour).toHaveLength(8);
    expect(segmentsOf(res.contour).every(isLineSegment)).toBe(true);
    expect(contourSignedArea(res.contour)).toBeCloseTo(a * a - 2 * d * d, 15);
    expect(has(res.contour, [d, 0])).toBe(true);
    expect(has(res.contour, [0, d])).toBe(true);
  });

  it("zu großer Abstand → halbe Kante (Raute)", () => {
    const res = filletContour(square(2), null, 5, "chamfer");
    expect(res.limited.map((l) => l.radius)).toEqual([1, 1, 1, 1]);
    expect(res.contour).toHaveLength(4);
    expect(contourSignedArea(res.contour)).toBeCloseTo(2, 14);
  });
});

describe("filletPath – Knotenindizes über alle Konturen", () => {
  it("zweite Kontur über fortlaufenden Index; Meldungen ebenso", () => {
    const g: PathGeometry = {
      kind: "path",
      contours: [
        square(1),
        [
          [0.25, 0.25],
          [0.25, 0.75],
          [0.75, 0.75],
          [0.75, 0.25],
        ],
      ],
    };
    const res = filletPath(g, [5, 9], 0.05, "chamfer");
    expect(res.applied).toEqual([5]);
    expect(res.skipped).toEqual([]);
    expect(res.unknown).toEqual([9]);
    expect(res.geometry.contours[0]).toEqual(square(1));
    expect(res.geometry.contours[1]).toHaveLength(5);
    // Loch: Fläche nach gerade-ungerade, Fase am Loch vergrößert die Fläche um d²/2
    const outer = contourSignedArea(res.geometry.contours[0] as PathNode[]);
    const inner = Math.abs(contourSignedArea(res.geometry.contours[1] as PathNode[]));
    expect(outer - inner).toBeCloseTo(1 - 0.25 + 0.05 ** 2 / 2, 14);
  });
});

describe("filletGeometry – Rechteck/Polygon/Pfad, Fehlerfälle", () => {
  it("Rechteck wird Pfad (Knoten wie pathFromRect), Polygon ebenso", () => {
    const r = filletGeometry({ kind: "rect", width: 2, height: 1 }, [0], 0.1, "chamfer");
    expect(r.geometry.kind).toBe("path");
    expect(r.applied).toEqual([0]);
    expect(has(r.geometry.contours[0] as PathNode[], [-0.9, -0.5])).toBe(true);
    const p = filletGeometry(
      {
        kind: "polygon",
        points: [
          [0, 0],
          [1, 0],
          [0, 1],
        ],
      },
      null,
      0.05,
      "round",
    );
    expect(p.applied).toEqual([0, 1, 2]);
  });

  it("Fehler: Ellipse, unbekannter Knoten, keine passende Ecke", () => {
    const code = (f: () => unknown) => {
      try {
        f();
      } catch (e) {
        return e instanceof FilletError ? e.code : "other";
      }
      return "none-thrown";
    };
    expect(code(() => filletGeometry({ kind: "ellipse", width: 1, height: 1 }, null, 0.1, "round"))).toBe(
      "noCorners",
    );
    expect(code(() => filletGeometry({ kind: "rect", width: 1, height: 1 }, [4], 0.1, "round"))).toBe(
      "unknownNode",
    );
    const round = filletGeometry({ kind: "rect", width: 1, height: 1 }, null, 0.5, "round").geometry;
    expect(code(() => filletGeometry(round, null, 0.1, "round"))).toBe("noCorners");
  });
});
