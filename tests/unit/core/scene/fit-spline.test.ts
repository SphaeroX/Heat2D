// Spline durch Passpunkte (Task_57) gegen unabhängige Orakel aus docs/research/Task_57-passpunkt-spline.md,
// Abschnitt 5: Interpolation, Tangentenstetigkeit, Kreisbogen 4/3·r·tan(α/4), Gerade, Ecken, Invarianz,
// Lokalität, Tangentenvorgabe, keine Schleifen, Erkennung automatischer Knoten.
import { describe, expect, it } from "vitest";
import {
  classifyContour,
  type FitPoint,
  fitSpline,
  hobbyVelocity,
} from "../../../../src/core/scene/fit-spline";
import { pathFromEllipse, segmentsOf, validatePath } from "../../../../src/core/scene/path";
import type { PathNode } from "../../../../src/core/scene/types";

type V = [number, number];
const pts = (xs: readonly V[]): FitPoint[] => xs.map(([x, y]) => ({ x, y }));
const H = (n: PathNode): [number, number, number, number] =>
  n.length === 6 ? [n[2], n[3], n[4], n[5]] : [0, 0, 0, 0];

/** Bézierpunkt, unabhängig vom Produktivcode. */
function bez(c: readonly number[], t: number): V {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const d = 3 * u * t * t;
  const e = t * t * t;
  return [
    a * (c[0] as number) + b * (c[2] as number) + d * (c[4] as number) + e * (c[6] as number),
    a * (c[1] as number) + b * (c[3] as number) + d * (c[5] as number) + e * (c[7] as number),
  ];
}
function cubics(nodes: readonly PathNode[], closed: boolean): number[][] {
  const out: number[][] = [];
  const m = nodes.length;
  for (let i = 0; i < (closed ? m : m - 1); i++) {
    const a = nodes[i] as PathNode;
    const b = nodes[(i + 1) % m] as PathNode;
    const [, , ox, oy] = H(a);
    const [ix, iy] = H(b);
    out.push([a[0], a[1], a[0] + ox, a[1] + oy, b[0] + ix, b[1] + iy, b[0], b[1]]);
  }
  return out;
}

const circle = (angles: readonly number[], r = 0.3, c: V = [0.5, 0.5]): V[] =>
  angles.map((a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);

describe("Hobby-Geschwindigkeit", () => {
  it("f(0,0) = 1/3; symmetrisch f(θ,θ) = 2/(3(1+cos θ)); Obergrenze 4", () => {
    expect(hobbyVelocity(0, 0)).toBeCloseTo(1 / 3, 15);
    for (const t of [0.2, 0.5, Math.PI / 4, 1.2])
      expect(hobbyVelocity(t, t)).toBeCloseTo(2 / (3 * (1 + Math.cos(t))), 15);
    expect(hobbyVelocity(Math.PI, 0)).toBeLessThanOrEqual(4);
  });
});

describe("fitSpline: Interpolation und Glattheit", () => {
  const input: V[] = [
    [0, 0],
    [0.3, 0.05],
    [0.32, 0.4],
    [0.1, 0.5],
    [-0.2, 0.3],
    [-0.15, 0.1],
  ];

  it("geht exakt durch alle Passpunkte (offen und geschlossen)", () => {
    for (const closed of [false, true]) {
      const n = fitSpline(pts(input), closed);
      expect(n).toHaveLength(input.length);
      n.forEach((k, i) => {
        expect(k[0]).toBe((input[i] as V)[0]);
        expect(k[1]).toBe((input[i] as V)[1]);
      });
    }
  });

  it("geschlossen: an jedem Knoten tangentenstetig (Griffe gegenläufig parallel, numerische Tangente)", () => {
    const n = fitSpline(pts(input), true);
    const cs = cubics(n, true);
    n.forEach((k, i) => {
      const [ix, iy, ox, oy] = H(k);
      const li = Math.hypot(ix, iy);
      const lo = Math.hypot(ox, oy);
      expect(li).toBeGreaterThan(0);
      expect(lo).toBeGreaterThan(0);
      expect(Math.abs(ix * oy - iy * ox) / (li * lo)).toBeLessThan(1e-12);
      expect(ix * ox + iy * oy).toBeLessThan(0);
      // Differenzenquotient links (Ende des Vorgängersegments) und rechts (Anfang des Segments)
      const h = 1e-7;
      const prev = cs[(i - 1 + cs.length) % cs.length] as number[];
      const next = cs[i] as number[];
      const l0 = bez(prev, 1 - h);
      const l1 = bez(prev, 1);
      const r0 = bez(next, 0);
      const r1 = bez(next, h);
      const tl = [l1[0] - l0[0], l1[1] - l0[1]];
      const tr = [r1[0] - r0[0], r1[1] - r0[1]];
      const nl = Math.hypot(tl[0] as number, tl[1] as number);
      const nr = Math.hypot(tr[0] as number, tr[1] as number);
      expect(Math.abs((tl[0] as number) / nl - (tr[0] as number) / nr)).toBeLessThan(1e-5);
      expect(Math.abs((tl[1] as number) / nl - (tr[1] as number) / nr)).toBeLessThan(1e-5);
    });
  });
});

describe("fitSpline: Kreis und Gerade", () => {
  it("Punkte auf einem Kreis (gleich und ungleich verteilt): jedes Segment = Bogennäherung 4/3·r·tan(α/4)", () => {
    const r = 0.3;
    const sets = [
      [0, 1, 2].map((k) => (2 * Math.PI * k) / 3),
      [0, 1, 2, 3].map((k) => (Math.PI * k) / 2),
      [0, 1, 2, 3, 4, 5].map((k) => (Math.PI * k) / 3),
      [0, 0.4, 1.5, 2.2, 3.5, 4.1, 5.3],
    ];
    for (const ang of sets) {
      const n = fitSpline(pts(circle(ang, r)), true);
      const m = ang.length;
      for (let i = 0; i < m; i++) {
        const a0 = ang[i] as number;
        const a1 = i + 1 < m ? (ang[i + 1] as number) : (ang[0] as number) + 2 * Math.PI;
        const want = (4 / 3) * r * Math.tan((a1 - a0) / 4);
        const [, , ox, oy] = H(n[i] as PathNode);
        const [ix, iy] = H(n[(i + 1) % m] as PathNode);
        expect(Math.hypot(ox, oy)).toBeCloseTo(want, 12);
        expect(Math.hypot(ix, iy)).toBeCloseTo(want, 12);
        // Richtung = Kreistangente (gegen den Uhrzeigersinn)
        expect(ox / Math.hypot(ox, oy)).toBeCloseTo(-Math.sin(a0), 12);
        expect(oy / Math.hypot(ox, oy)).toBeCloseTo(Math.cos(a0), 12);
      }
    }
  });

  it("vier Punkte im Quadrat: größter Radiusfehler 2,7253·10⁻⁴·r", () => {
    const r = 1;
    const n = fitSpline(
      pts(
        circle(
          [0, 1, 2, 3].map((k) => (Math.PI * k) / 2),
          r,
          [0, 0],
        ),
      ),
      true,
    );
    let e = 0;
    for (const c of cubics(n, true))
      for (let k = 0; k <= 4000; k++) {
        const p = bez(c, k / 4000);
        e = Math.max(e, Math.abs(Math.hypot(p[0], p[1]) - r));
      }
    expect(e).toBeCloseTo(2.7253e-4, 7);
  });

  it("kollineare Punkte mit gemischten Abständen: Kontrollpunkte auf der Geraden, Griffe auf den Drittelpunkten", () => {
    const xs = [0, 0.01, 0.11, 0.111, 0.5];
    const dir: V = [0.6, 0.8];
    const n = fitSpline(pts(xs.map((s) => [0.1 + s * dir[0], 0.2 + s * dir[1]])), false);
    for (const c of cubics(n, false)) {
      for (const k of [0, 2, 4, 6]) {
        // auf der Geraden
        const dx = (c[k] as number) - 0.1;
        const dy = (c[k + 1] as number) - 0.2;
        expect(Math.abs(dx * dir[1] - dy * dir[0])).toBeLessThan(1e-14);
      }
      const L = Math.hypot((c[6] as number) - (c[0] as number), (c[7] as number) - (c[1] as number));
      const h1 = Math.hypot((c[2] as number) - (c[0] as number), (c[3] as number) - (c[1] as number));
      const h2 = Math.hypot((c[4] as number) - (c[6] as number), (c[5] as number) - (c[7] as number));
      // gerades Segment: Drittelpunkte oder (Kettenende) ohne Griffe
      for (const h of [h1, h2]) expect(h === 0 || Math.abs(h - L / 3) < 1e-14).toBe(true);
    }
  });

  it("zwei Punkte offen: gerade Strecke ohne Griffe", () => {
    expect(
      fitSpline(
        pts([
          [0, 0],
          [1, 1],
        ]),
        false,
      ),
    ).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });
});

describe("fitSpline: Ecken und Tangentenvorgaben", () => {
  it("zwei Eckpunkte nacheinander → gerades Segment; alle Ecken → Polygon", () => {
    const sq: FitPoint[] = [
      { x: 0, y: 0, corner: true },
      { x: 1, y: 0, corner: true },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const n = fitSpline(sq, true);
    expect(H(n[0] as PathNode)[2]).toBe(0);
    expect(H(n[0] as PathNode)[3]).toBe(0);
    expect(H(n[1] as PathNode)[0]).toBe(0);
    expect(H(n[1] as PathNode)[1]).toBe(0);
    // Eckpunkt mit glattem Nachbarn: Knick (Griffe nicht gegenläufig parallel)
    const [ix, iy] = H(n[0] as PathNode);
    expect(Math.hypot(ix, iy)).toBeGreaterThan(0);
    const all = fitSpline(
      sq.map((p) => ({ ...p, corner: true })),
      true,
    );
    expect(all).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);
  });

  it("Ecke an Punkten eines Kreises: Kettenende = gespiegelte Kreistangente (Bogen bleibt Kreisnäherung)", () => {
    const r = 1;
    const ang = [0, 1, 2, 3].map((k) => (Math.PI * k) / 2);
    const p = pts(circle(ang, r, [0, 0]));
    (p[0] as FitPoint).corner = true;
    const n = fitSpline(p, true);
    const want = (4 / 3) * r * Math.tan(Math.PI / 8);
    const [ix, iy, ox, oy] = H(n[0] as PathNode);
    expect(Math.hypot(ox, oy)).toBeCloseTo(want, 12);
    expect(Math.hypot(ix, iy)).toBeCloseTo(want, 12);
    expect(ox).toBeCloseTo(0, 12);
    expect(ix).toBeCloseTo(0, 12);
  });

  it("Tangentenvorgabe: Griffe = ±T exakt, Nachbarsegment startet in Richtung T", () => {
    const p: FitPoint[] = [
      { x: 0, y: 0, tangent: [0.05, 0.02] },
      { x: 0.3, y: 0 },
      { x: 0.2, y: 0.2 },
    ];
    const n = fitSpline(p, true);
    expect(H(n[0] as PathNode)).toEqual([-0.05, -0.02, 0.05, 0.02]);
  });

  it("fester Knoten (Griffe vorgegeben) bleibt unverändert", () => {
    const p: FitPoint[] = [
      { x: 0, y: 0, handles: [0.01, 0, 0, 0.03] },
      { x: 0.3, y: 0 },
      { x: 0.2, y: 0.2 },
    ];
    expect(H(fitSpline(p, true)[0] as PathNode)).toEqual([0.01, 0, 0, 0.03]);
  });
});

describe("fitSpline: Invarianz, Lokalität, keine Schleifen", () => {
  const base: V[] = [
    [0.1, 0.1],
    [0.4, 0.12],
    [0.45, 0.3],
    [0.3, 0.5],
    [0.12, 0.35],
  ];

  it("Verschiebung, Drehung, Skalierung transformieren mit", () => {
    const a = fitSpline(pts(base), true);
    const c = Math.cos(0.7);
    const s = Math.sin(0.7);
    const k = 2.5;
    const T = ([x, y]: V): V => [k * (c * x - s * y) + 0.3, k * (s * x + c * y) - 0.2];
    const R = ([x, y]: V): V => [k * (c * x - s * y), k * (s * x + c * y)];
    const b = fitSpline(pts(base.map(T)), true);
    a.forEach((n, i) => {
      const m = b[i] as PathNode;
      const p = T([n[0], n[1]]);
      expect(m[0]).toBeCloseTo(p[0], 12);
      expect(m[1]).toBeCloseTo(p[1], 12);
      const [ix, iy, ox, oy] = H(n);
      const hi = R([ix, iy]);
      const ho = R([ox, oy]);
      const [jx, jy, px, py] = H(m);
      expect(jx).toBeCloseTo(hi[0], 12);
      expect(jy).toBeCloseTo(hi[1], 12);
      expect(px).toBeCloseTo(ho[0], 12);
      expect(py).toBeCloseTo(ho[1], 12);
    });
  });

  it("Spiegelsymmetrische Eingabe → spiegelsymmetrische Ausgabe", () => {
    const sym: V[] = [
      [0, -0.2],
      [0.3, 0],
      [0, 0.25],
      [-0.3, 0],
    ];
    const n = fitSpline(pts(sym), true);
    // Spiegelachse x = 0: Knoten 1 ↔ 3, der Umlaufsinn kehrt sich um (Ein- und Ausgangsgriff tauschen)
    const [ix1, iy1, ox1, oy1] = H(n[1] as PathNode);
    const [ix3, iy3, ox3, oy3] = H(n[3] as PathNode);
    expect(ix3).toBeCloseTo(-ox1, 14);
    expect(iy3).toBeCloseTo(oy1, 14);
    expect(ox3).toBeCloseTo(-ix1, 14);
    expect(oy3).toBeCloseTo(iy1, 14);
  });

  it("Punkt anhängen ändert bei der offenen Kurve nur die letzten beiden Segmente", () => {
    const a = fitSpline(pts(base), false);
    const b = fitSpline(pts([...base, [0.05, 0.2]]), false);
    // Knoten 0 … n−3 unverändert (bitgleich)
    for (let i = 0; i < base.length - 2; i++) expect(b[i]).toEqual(a[i]);
  });

  it("Zufallspunkte eines konvexen Polygons mit gemischten Abständen: geschlossene Kurve ohne Selbstüberschneidung", () => {
    let seed = 12345;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let trial = 0; trial < 50; trial++) {
      const ang = Array.from({ length: 3 + Math.floor(rnd() * 8) }, () => rnd() * 2 * Math.PI).sort(
        (x, y) => x - y,
      );
      if (ang.some((a, i) => i > 0 && a - (ang[i - 1] as number) < 1e-3)) continue;
      const ell = ang.map((t): V => [0.4 * Math.cos(t), 0.15 * Math.sin(t)]);
      const n = fitSpline(pts(ell), true);
      expect(validatePath({ kind: "path", contours: [n] })).toBeNull();
      // jedes Segment bleibt im Dreieck aus Sehne und Tangenten: Kontrollpunkte auf derselben Seite der Sehne
      for (const c of segmentsOf(n)) {
        const sx = c[6] - c[0];
        const sy = c[7] - c[1];
        const s1 = sx * (c[3] - c[1]) - sy * (c[2] - c[0]);
        const s2 = sx * (c[5] - c[1]) - sy * (c[4] - c[0]);
        expect(s1 * s2).toBeGreaterThanOrEqual(-1e-18);
      }
    }
  });
});

describe("classifyContour: automatische Knoten ohne Dateifeld erkennen", () => {
  it("fitSpline-Kontur: alle automatisch (glatt bzw. Ecke); Tangentenvorgabe fest", () => {
    const p: FitPoint[] = [
      { x: 0, y: 0, corner: true },
      { x: 0.3, y: 0.02 },
      { x: 0.35, y: 0.3, tangent: [-0.02, 0.06] },
      { x: 0.1, y: 0.4 },
      { x: -0.1, y: 0.2 },
    ];
    const n = fitSpline(p, true);
    const k = classifyContour(n);
    expect(k.map((q) => (q.handles ? "fest" : q.corner ? "ecke" : "auto"))).toEqual([
      "ecke",
      "auto",
      "fest",
      "auto",
      "auto",
    ]);
    // erneute Rechnung mit der Erkennung ergibt dieselbe Kontur
    const again = fitSpline(k, true);
    again.forEach((m, i) => {
      (m as readonly number[]).forEach((v, j) => {
        expect(v).toBeCloseTo((n[i] as readonly number[])[j] as number, 12);
      });
    });
  });

  it("Ellipse (K_CIRCLE-Griffe) und Polygon: Ellipse fest, Polygon automatisch eckig", () => {
    const e = pathFromEllipse(0.2, 0.2).contours[0] as PathNode[];
    expect(classifyContour(e).every((q) => q.handles !== undefined)).toBe(true);
    const poly: PathNode[] = [
      [0, 0],
      [1, 0],
      [0.5, 1],
    ];
    const k = classifyContour(poly);
    expect(k.every((q) => q.corner && !q.handles)).toBe(true);
  });
});
