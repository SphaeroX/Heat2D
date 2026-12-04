// Pfadgeometrie (Task_23): Orakel aus docs/research/Task_23-freiform-splines.md, Abschnitt 2, 3 und 8.1.
// Sollwerte sind geschlossen hergeleitet (Green-Formel, A(k)) oder unabhängig numerisch gerechnet (Quadratur
// in diesem Test), nie aus der eigenen Zerlegung.
import { describe, expect, it } from "vitest";
import {
  type Cubic,
  cubicArea,
  flattenPath,
  pathArea,
  pathCentroid,
  pathFromEllipse,
  pathFromPolygon,
  pathFromRect,
  pathLocalBox,
  pathWorldBounds,
  segmentsOf,
  splitCubic,
  validatePath,
} from "../../../../src/core/scene/path";
import type { Geometry, PathNode } from "../../../../src/core/scene/types";

type PathGeometry = Extract<Geometry, { kind: "path" }>;

const K_MINIMAX = 0.5519150244935106;
const K_CLASSIC = (4 / 3) * (Math.SQRT2 - 1);
const A_K = (k: number) => 2 + (12 * k) / 5 - (3 * k * k) / 5;

/** Kreis aus vier Bögen, Mittelpunkt (cx, cy), gegen den Uhrzeigersinn (oder im Uhrzeigersinn). */
function circle(r: number, k = K_MINIMAX, cx = 0, cy = 0, cw = false): PathNode[] {
  const h = k * r;
  const nodes: PathNode[] = [
    [cx + r, cy, 0, -h, 0, h],
    [cx, cy + r, h, 0, -h, 0],
    [cx - r, cy, 0, h, 0, -h],
    [cx, cy - r, -h, 0, h, 0],
  ];
  if (!cw) return nodes;
  // umgekehrter Umlauf: Reihenfolge drehen, ein- und auslaufende Griffe tauschen
  return nodes
    .slice()
    .reverse()
    .map((n) => [n[0], n[1], n[4] as number, n[5] as number, n[2] as number, n[3] as number] as PathNode);
}

const path = (...contours: PathNode[][]): PathGeometry => ({ kind: "path", contours });

function evalCubic(c: Cubic, t: number): [number, number] {
  const s = 1 - t;
  const b0 = s * s * s;
  const b1 = 3 * s * s * t;
  const b2 = 3 * s * t * t;
  const b3 = t * t * t;
  return [b0 * c[0] + b1 * c[2] + b2 * c[4] + b3 * c[6], b0 * c[1] + b1 * c[3] + b2 * c[5] + b3 * c[7]];
}

/** dichte Abtastung der Kurve (unabhängig von der Zerlegung) */
function samples(g: PathGeometry, perSeg = 2000): [number, number][] {
  const out: [number, number][] = [];
  for (const c of g.contours)
    for (const s of segmentsOf(c)) for (let i = 0; i < perSeg; i++) out.push(evalCubic(s, i / perSeg));
  return out;
}

function polyArea(p: Float64Array): number {
  let a = 0;
  const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++)
    a += (p[2 * j] as number) * (p[2 * i + 1] as number) - (p[2 * i] as number) * (p[2 * j + 1] as number);
  return a / 2;
}

function distToPolyline(p: [number, number], loop: Float64Array): number {
  let best = Number.POSITIVE_INFINITY;
  const n = loop.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = loop[2 * i] as number;
    const ay = loop[2 * i + 1] as number;
    const ex = (loop[2 * j] as number) - ax;
    const ey = (loop[2 * j + 1] as number) - ay;
    const t = Math.min(1, Math.max(0, ((p[0] - ax) * ex + (p[1] - ay) * ey) / (ex * ex + ey * ey)));
    best = Math.min(best, Math.hypot(p[0] - ax - t * ex, p[1] - ay - t * ey));
  }
  return best;
}

/** unregelmäßiger Testpfad: Wendepunkt, scharfe Ecke, Strecke */
const TEST_PATH: PathNode[] = [
  [0, 0, 0, 0, 6, -2],
  [14, 3, -3, -4, 3, 4],
  [20, 18, 2, -5, -6, 3],
  [8, 24],
  [-3, 12, 0, 6, -2, -5],
];

describe("Fläche nach Green (Abschnitt 2.2)", () => {
  it("Zufallssegment: geschlossene Formel = 1,0125", () => {
    expect(cubicArea([0.3, -1.2, 2.1, 0.7, -0.4, 1.9, 1.5, 2.2])).toBeCloseTo(1.0125, 14);
  });

  it("Strecke als Kubik = ½·P₀×P₃", () => {
    const [x0, y0, x3, y3] = [0.7, -0.2, 1.9, 2.3];
    const c: Cubic = [
      x0,
      y0,
      x0 + (x3 - x0) / 3,
      y0 + (y3 - y0) / 3,
      x0 + (2 * (x3 - x0)) / 3,
      y0 + (2 * (y3 - y0)) / 3,
      x3,
      y3,
    ];
    expect(cubicArea(c)).toBeCloseTo(0.5 * (x0 * y3 - y0 * x3), 15);
  });

  it("Vier-Bogen-Kreis: A(k) für beide Konstanten", () => {
    expect(pathArea(path(circle(1, K_CLASSIC)))).toBeCloseTo(3.142472332656507, 14);
    expect(A_K(K_CLASSIC)).toBeCloseTo(3.142472332656507, 14);
    const a = pathArea(path(circle(1)));
    expect(a).toBeCloseTo(3.141829942227422, 14);
    expect(a / Math.PI - 1).toBeCloseTo(7.553e-5, 8);
  });

  it("radiale Abweichung des Minimax-Kreises = ±1,9608·10⁻⁴", () => {
    const r = samples(path(circle(1))).map(([x, y]) => Math.hypot(x, y) - 1);
    const dev = Math.max(...r.map(Math.abs));
    expect(dev).toBeCloseTo(1.9608e-4, 7);
  });

  it("Rechteck aus vier Strecken: a·b", () => {
    const g = pathFromRect(0.3, 0.2);
    expect(pathArea(g)).toBeCloseTo(0.06, 15);
    expect(pathLocalBox(g)).toEqual({ x0: -0.15, y0: -0.1, x1: 0.15, y1: 0.1 });
  });

  it("Kreisring (Umlaufsinn beliebig): 3·A(k)", () => {
    for (const cw of [false, true])
      expect(pathArea(path(circle(2), circle(1, K_MINIMAX, 0, 0, cw)))).toBeCloseTo(3 * A_K(K_MINIMAX), 13);
  });

  it("zwei getrennte Teile addieren sich", () => {
    expect(pathArea(path(circle(1), circle(1, K_MINIMAX, 5, 0)))).toBeCloseTo(2 * A_K(K_MINIMAX), 13);
  });
});

describe("Schwerpunkt (Abschnitt 2.3)", () => {
  it("Viertelkreis-Sektor", () => {
    const h = K_MINIMAX;
    const g = path([
      [0, 0],
      [1, 0, 0, 0, 0, h],
      [0, 1, h, 0, 0, 0],
    ]);
    expect(pathArea(g)).toBeCloseTo(0.7854574855568556, 13);
    const [sx, sy] = pathCentroid(g);
    expect(sx).toBeCloseTo(0.4244210772549866, 13);
    expect(sy).toBeCloseTo(0.4244210772549866, 13);
  });

  it("Kreis: Mittelpunkt", () => {
    const [sx, sy] = pathCentroid(path(circle(1, K_MINIMAX, 2, -1)));
    expect(sx).toBeCloseTo(2, 14);
    expect(sy).toBeCloseTo(-1, 14);
  });
});

describe("Hülle (Abschnitt 2.5)", () => {
  it("gedrehter Kreis: enthält alle Kurvenpunkte, Überstand ≤ 1e-12", () => {
    const g = path(circle(1));
    const t = { x: 0.5, y: -0.2, rotation: 0.3 };
    const b = pathWorldBounds(g, t);
    const c = Math.cos(t.rotation);
    const s = Math.sin(t.rotation);
    const pts = samples(g, 5000).map(([u, v]) => [t.x + c * u - s * v, t.y + s * u + c * v] as const);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(b.x0 - 1e-12);
    expect(Math.max(...xs)).toBeLessThanOrEqual(b.x1 + 1e-12);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(b.y0 - 1e-12);
    expect(Math.max(...ys)).toBeLessThanOrEqual(b.y1 + 1e-12);
    expect(b.x0 - Math.min(...xs)).toBeGreaterThan(-1e-6);
    expect(b.x1 - t.x).toBeLessThanOrEqual(1.000196);
    expect(b.x1 - Math.max(...xs)).toBeLessThan(1e-6);
  });
});

describe("flächentreue Zerlegung (Abschnitt 3.3)", () => {
  const cases: [string, PathGeometry][] = [
    ...[1, 5, 50, 250].map((r) => [`Kreis r = ${r}`, path(circle(r))] as [string, PathGeometry]),
    ["Testpfad", path(TEST_PATH)],
  ];
  for (const [name, g] of cases) {
    for (const delta of [1 / 16, 1 / 64, 1 / 256]) {
      it(`${name}, δ = ${delta}: Fläche = Green, Abstand ≤ δ`, () => {
        const loops = flattenPath(g, delta);
        expect(loops).toHaveLength(1);
        const loop = loops[0] as Float64Array;
        const green = pathArea(g);
        expect(Math.abs(Math.abs(polyArea(loop)) - green) / green).toBeLessThan(1e-12);
        const pts = samples(g, 400);
        const maxD = Math.max(...pts.map((p) => distToPolyline(p, loop)));
        expect(maxD).toBeLessThanOrEqual(delta);
      });
    }
  }

  it("Kantenzahl Kreis r = 5 / 50 / 250 bei δ = 1/32: 32 / 96 / 212 (± 4)", () => {
    const n = [5, 50, 250].map((r) => (flattenPath(path(circle(r)), 1 / 32)[0] as Float64Array).length / 2);
    expect(Math.abs((n[0] as number) - 32)).toBeLessThanOrEqual(4);
    expect(Math.abs((n[1] as number) - 96)).toBeLessThanOrEqual(4);
    expect(Math.abs((n[2] as number) - 212)).toBeLessThanOrEqual(4);
  });

  it("Strecken bleiben Strecken (Polygon: genau die Punkte)", () => {
    const g = pathFromPolygon([
      [0, 0],
      [2, 0],
      [1, 1.5],
    ]);
    expect(Array.from(flattenPath(g, 0.01)[0] as Float64Array)).toEqual([0, 0, 2, 0, 1, 1.5]);
  });

  it("richtungssymmetrisch: Segment vorwärts = umgekehrtes Segment rückwärts (bitgleich)", () => {
    const fwd = path([
      [0, 0, 0, 0, 0.3, 0.9],
      [2, 0.4, 0.4, 1.1, 0, 0],
    ]);
    const rev = path([
      [2, 0.4, 0, 0, 0.4, 1.1],
      [0, 0, 0.3, 0.9, 0, 0],
    ]);
    const pts = (f: Float64Array) => Array.from({ length: f.length / 2 }, (_, i) => [f[2 * i], f[2 * i + 1]]);
    const a = pts(flattenPath(fwd, 0.01)[0] as Float64Array);
    const b = pts(flattenPath(rev, 0.01)[0] as Float64Array);
    // fwd: Segment 0 läuft (0,0) → (2,0.4); rev: Segment 0 ist dasselbe Segment rückwärts (2,0.4) → (0,0)
    const endA = a.findIndex((p) => p[0] === 2 && p[1] === 0.4);
    const endB = b.findIndex((p) => p[0] === 0 && p[1] === 0);
    expect(endA).toBeGreaterThan(3);
    expect(b.slice(0, endB + 1).reverse()).toEqual(a.slice(0, endA + 1));
  });
});

describe("Teilen (de Casteljau)", () => {
  it("bei t = 0,3: Teile zusammen gleiche Fläche, Knoten liegt auf B(0,3)", () => {
    const c: Cubic = [0.3, -1.2, 2.1, 0.7, -0.4, 1.9, 1.5, 2.2];
    const [l, r] = splitCubic(c, 0.3);
    expect(cubicArea(l) + cubicArea(r)).toBeCloseTo(cubicArea(c), 15);
    const p = evalCubic(c, 0.3);
    expect(l[6]).toBeCloseTo(p[0], 15);
    expect(l[7]).toBeCloseTo(p[1], 15);
    expect(r[0]).toBe(l[6]);
    expect(r[1]).toBe(l[7]);
  });
});

describe("Umwandlung", () => {
  it("Ellipse → Pfad: Fläche A(k)·a·b, Hülle exakt", () => {
    const g = pathFromEllipse(0.4, 0.2);
    expect(pathArea(g)).toBeCloseTo(A_K(K_MINIMAX) * 0.2 * 0.1, 15);
    const b = pathLocalBox(g);
    expect(b.x1).toBeCloseTo(0.2, 15);
    expect(b.y1).toBeCloseTo(0.1, 15);
  });
});

describe("Gültigkeit (Abschnitt 7.3)", () => {
  it("lässt gültige Pfade zu", () => {
    expect(validatePath(path(circle(1)))).toBeNull();
    expect(validatePath(path(TEST_PATH))).toBeNull();
    expect(validatePath(path(circle(2), circle(1)))).toBeNull();
  });

  it("Loch berührt Außenkontur in einem Punkt: gültig", () => {
    const outer: PathNode[] = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ];
    const hole: PathNode[] = [
      [0, 2],
      [2, 1],
      [2, 3],
    ];
    expect(validatePath(path(outer, hole))).toBeNull();
  });

  it("weist ab: Acht, deckungsgleiche Konturen, 1 Knoten, NaN, Länge-null-Segment, zu viele Knoten", () => {
    const eight = path([
      [0, 0],
      [2, 2],
      [2, 0],
      [0, 2],
    ]);
    expect(validatePath(eight)).toMatch(/überschneid/);
    expect(validatePath(path(circle(1), circle(1)))).toMatch(/überschneid|überdeck/);
    expect(validatePath(path([[0, 0]]))).toMatch(/Knoten/);
    expect(
      validatePath(
        path([
          [0, 0],
          [1, Number.NaN],
          [0, 1],
        ]),
      ),
    ).toMatch(/endlich/);
    expect(
      validatePath(
        path([
          [0, 0],
          [1, 0],
          [1, 0],
          [0, 1],
        ]),
      ),
    ).toMatch(/Länge/);
    const many: PathNode[] = Array.from({ length: 2049 }, (_, i) => {
      const a = (2 * Math.PI * i) / 2049;
      return [Math.cos(a), Math.sin(a)] as PathNode;
    });
    expect(validatePath(path(many))).toMatch(/2048/);
    expect(
      validatePath(
        path([
          [0, 0],
          [1, 0],
        ]),
      ),
    ).toMatch(/gekrümmt|Knoten/);
    expect(
      validatePath(
        path([
          [0, 0],
          [1, 0, 2, 3, 4],
        ] as unknown as PathNode[]),
      ),
    ).toMatch(/2 oder 6/);
  });

  it("Kreuzung gekrümmter Segmente wird erkannt", () => {
    // Schleife: S-förmige Kurve, die eine Strecke kreuzt
    const g = path([
      [0, 0, 0, 0, 3, 3],
      [2, 0, -3, 3, 0, 0],
      [2, 1],
      [0, 1],
    ]);
    expect(validatePath(g)).toMatch(/überschneid/);
  });
});
