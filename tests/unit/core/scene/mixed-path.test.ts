// Gemischter Umriss aus Linien- und Spline-Abschnitten (Task_72; Übergang standardmäßig Knick, `smooth` =
// tangential – Nutzerentscheidung 2026-12-17). Orakel: Strecken haben Griffe null
// (Kante exakt gerade), Knoten liegen exakt auf den Punkten, tangentialer Übergang über Kreuz-/Skalarprodukt
// der Griffrichtung mit der Linienrichtung, Spline-Ketten = fitSpline der Kette mit Kettenenden (Task_57,
// dort gegen Kreis/Gerade geprüft), Erkennung über classifyContour (Rundreise), Fläche eines Rechtecks mit
// Halbkreiskappe (2 + π/2) zwischen Schranken.
import { describe, expect, it } from "vitest";
import { classifyContour, type FitPoint, fitSpline } from "../../../../src/core/scene/fit-spline";
import {
  buildMixedContour,
  type MixedPoint,
  outlineFromSegments,
  pathFromSegments,
  type SegmentKind,
} from "../../../../src/core/scene/mixed-path";
import { pathArea, validatePath } from "../../../../src/core/scene/path";
import type { PathNode } from "../../../../src/core/scene/types";

type V = [number, number];
const pts = (xs: readonly V[]): MixedPoint[] => xs.map(([x, y]) => ({ x, y }));
/** Punkte mit glattem (tangentialem) Übergang an den Indizes `smooth`. */
const sm = (xs: readonly V[], smooth: number[]): MixedPoint[] =>
  xs.map(([x, y], i) => (smooth.includes(i) ? { x, y, smooth: true } : { x, y }));
const H = (n: PathNode): [number, number, number, number] =>
  n.length === 6 ? [n[2], n[3], n[4], n[5]] : [0, 0, 0, 0];
const cross = (a: readonly number[], b: readonly number[]) =>
  (a[0] as number) * (b[1] as number) - (a[1] as number) * (b[0] as number);
const dot = (a: readonly number[], b: readonly number[]) =>
  (a[0] as number) * (b[0] as number) + (a[1] as number) * (b[1] as number);
/** Winkel zwischen zwei Richtungen (rad). */
const angle = (a: readonly number[], b: readonly number[]) => Math.abs(Math.atan2(cross(a, b), dot(a, b)));

function expectNodes(a: readonly PathNode[], b: readonly PathNode[]) {
  expect(a).toHaveLength(b.length);
  a.forEach((n, i) => {
    const m = b[i] as PathNode;
    expect(n.length, `Knoten ${i}`).toBe(m.length);
    n.forEach((v, j) => {
      expect(v).toBeCloseTo(m[j] as number, 12);
    });
  });
}

// Linie A→B, Spline B→C→D, Linie D→E, Schließkante E→A als Linie
const A: V = [0, 0];
const B: V = [1, 0];
const C: V = [1.4, 0.5];
const D: V = [1, 1];
const E: V = [0, 1];
const SEGS: SegmentKind[] = ["line", "spline", "spline", "line", "line"];

describe("buildMixedContour", () => {
  it("nur Linien: Knoten ohne Griffe, Lage exakt", () => {
    const P: V[] = [
      [0, 0],
      [0.3, 0.1],
      [0.25, 0.4],
      [-0.1, 0.2],
    ];
    for (const closed of [true, false]) {
      const segs: SegmentKind[] = P.map(() => "line");
      const c = buildMixedContour(pts(P), segs, closed);
      expect(c).toEqual(P);
    }
  });

  it("nur Spline: identisch mit fitSpline (offen und geschlossen, Ecken bleiben)", () => {
    const P: FitPoint[] = [
      { x: 0, y: 0 },
      { x: 0.3, y: 0.05, corner: true },
      { x: 0.32, y: 0.3 },
      { x: 0.05, y: 0.35, tangent: [-0.05, -0.02] },
    ];
    const segs: SegmentKind[] = P.map(() => "spline");
    expect(buildMixedContour(P, segs, true)).toEqual(fitSpline(P, true));
    expect(buildMixedContour(P, segs, false)).toEqual(fitSpline(P, false));
  });

  it("Linie + Spline + Linie: Strecken exakt gerade, Knoten auf den Punkten, Ecken an den Übergängen", () => {
    const c = buildMixedContour(pts([A, B, C, D, E]), SEGS, true);
    expect(c).toHaveLength(5);
    c.forEach((n, i) => {
      expect([n[0], n[1]]).toEqual([A, B, C, D, E][i]);
    });
    // Streckenseiten ohne Griffe: A ganz, B Eingang, D Ausgang, E ganz
    expect(H(c[0] as PathNode)).toEqual([0, 0, 0, 0]);
    expect(H(c[1] as PathNode).slice(0, 2)).toEqual([0, 0]);
    expect(H(c[3] as PathNode).slice(2)).toEqual([0, 0]);
    expect(H(c[4] as PathNode)).toEqual([0, 0, 0, 0]);
    // Spline-Seiten mit Griffen, C glatt (Griffe gegenläufig parallel)
    const [ix, iy, ox, oy] = H(c[2] as PathNode);
    expect(Math.hypot(ix, iy)).toBeGreaterThan(0);
    expect(Math.abs(cross([ix, iy], [ox, oy]))).toBeLessThan(1e-12);
    expect(dot([ix, iy], [ox, oy])).toBeLessThan(0);
  });

  it("smooth am Übergang: Kurvenrichtung = Linienrichtung (Winkel < 1e-9)", () => {
    const c = buildMixedContour(sm([A, B, C, D, E], [1, 3]), SEGS, true);
    const outB = H(c[1] as PathNode).slice(2);
    expect(angle(outB, [B[0] - A[0], B[1] - A[1]])).toBeLessThan(1e-9);
    // Eingangsgriff zeigt gegen die Laufrichtung: −in ∥ Richtung D → E
    const inD = H(c[3] as PathNode).slice(0, 2);
    expect(angle([-(inD[0] as number), -(inD[1] as number)], [E[0] - D[0], E[1] - D[1]])).toBeLessThan(1e-9);
  });

  it("Standard am Übergang ist ein Knick: Spline-Kette wie fitSpline mit Kettenenden", () => {
    const P = pts([A, B, C, D, E]);
    const c = buildMixedContour(P, SEGS, true);
    const chain = fitSpline([P[1], P[2], P[3]] as FitPoint[], false);
    expect(H(c[1] as PathNode).slice(2)).toEqual(H(chain[0] as PathNode).slice(2));
    expect(H(c[2] as PathNode)).toEqual(H(chain[1] as PathNode));
    expect(H(c[3] as PathNode).slice(0, 2)).toEqual(H(chain[2] as PathNode).slice(0, 2));
    // nicht tangential: Richtung aus der gespiegelten Kreistangente
    expect(angle(H(c[1] as PathNode).slice(2), [1, 0])).toBeGreaterThan(1e-3);
  });

  it("geschlossen über einen Spline-Abschnitt: Kette läuft über den Startpunkt", () => {
    // Linie A→B, Spline B→C→A (Schließkante Spline)
    const P = sm([A, B, C], [0, 1]);
    const c = buildMixedContour(P, ["line", "spline", "spline"], true);
    expect(H(c[0] as PathNode).slice(2)).toEqual([0, 0]);
    expect(H(c[1] as PathNode).slice(0, 2)).toEqual([0, 0]);
    // tangential an beiden Enden der Kette
    expect(angle(H(c[1] as PathNode).slice(2), [1, 0])).toBeLessThan(1e-9);
    const inA = H(c[0] as PathNode).slice(0, 2);
    expect(angle([-(inA[0] as number), -(inA[1] as number)], [1, 0])).toBeLessThan(1e-9);
    expect(validatePath({ kind: "path", contours: [c] })).toBeNull();
  });

  it("geschlossen, Schließkante Linie nach Spline-Start: Kette am Anfang des Umrisses", () => {
    // Spline A→B→C, Linie C→D, Linie D→A
    const P = sm([A, [0.5, -0.3], B, D], [0, 2]);
    const c = buildMixedContour(P, ["spline", "spline", "line", "line"], true);
    expect(H(c[2] as PathNode).slice(2)).toEqual([0, 0]);
    expect(H(c[3] as PathNode)).toEqual([0, 0, 0, 0]);
    expect(H(c[0] as PathNode).slice(0, 2)).toEqual([0, 0]);
    // A: Spline verlässt A tangential zur Linie D → A (Richtung (−1, −1))
    expect(angle(H(c[0] as PathNode).slice(2), [-1, -1])).toBeLessThan(1e-9);
  });

  it("offener Umriss (Vorschau): Endpunkte sind Kettenenden ohne Vorgabe", () => {
    const P = sm([A, B, C, D], [1]);
    const c = buildMixedContour(P, ["line", "spline", "spline"], false);
    expect(H(c[0] as PathNode)).toEqual([0, 0, 0, 0]);
    expect(angle(H(c[1] as PathNode).slice(2), [1, 0])).toBeLessThan(1e-9);
    expect((c[3] as PathNode).length).toBe(6);
    expect(H(c[3] as PathNode).slice(2)).toEqual([0, 0]);
  });

  it("Knotenbearbeitung: classifyContour erkennt die Mischung (Rundreise bis 1e-12)", () => {
    for (const P of [pts([A, B, C, D, E]), sm([A, B, C, D, E], [1, 3])]) {
      const k = buildMixedContour(P, SEGS, true);
      expectNodes(fitSpline(classifyContour(k), true), k);
    }
    const c = buildMixedContour(pts([A, B, C, D, E]), SEGS, true);
    const specs = classifyContour(c);
    // reine Linienecken bleiben automatische Ecken, der glatte Passpunkt C bleibt automatisch
    expect(specs[0]).toEqual({ x: 0, y: 0, corner: true });
    expect(specs[2]).toEqual({ x: C[0], y: C[1] });
  });
});

describe("pathFromSegments / outlineFromSegments", () => {
  it("Segmentliste → Punkte und Abschnittstypen; Schließen als Linie, wenn der letzte Punkt nicht der Start ist", () => {
    const o = outlineFromSegments([
      { type: "line", points: [A, B] },
      { type: "spline", points: [C, D] },
      { type: "line", points: [E] },
    ]);
    expect(o.points.map((p) => [p.x, p.y])).toEqual([A, B, C, D, E]);
    expect(o.segs).toEqual(SEGS);
  });

  it("letzter Punkt = Start: der letzte Abschnitt schließt (Spline-Schließkante)", () => {
    const o = outlineFromSegments([
      { type: "line", points: [A, B] },
      { type: "spline", points: [C, A] },
    ]);
    expect(o.points).toHaveLength(3);
    expect(o.segs).toEqual(["line", "spline", "spline"]);
  });

  it("smooth macht den Anfangspunkt des Abschnitts glatt, corners setzen Eckpunkte", () => {
    const o = outlineFromSegments([
      { type: "line", points: [A, B] },
      { type: "spline", points: [C, D], smooth: true, corners: [0] },
      { type: "line", points: [E] },
    ]);
    expect(o.points[1]?.smooth).toBe(true);
    expect(o.points[2]?.corner).toBe(true);
    expect(o.points[3]?.corner).toBeUndefined();
    expect(o.points[3]?.smooth).toBeUndefined();
    // smooth am ersten Abschnitt: Startpunkt glatt
    const st = outlineFromSegments([
      { type: "line", points: [A, B], smooth: true },
      { type: "spline", points: [C, A] },
    ]);
    expect(st.points[0]?.smooth).toBe(true);
  });

  it("Rechteck mit glatter Spline-Kappe: Fläche nahe 2 + π/2 (Halbkreis), reiner Linienumriss exakt", () => {
    const cap = pathFromSegments([
      {
        type: "line",
        smooth: true,
        points: [
          [0, 1],
          [0, 0],
          [2, 0],
          [2, 1],
        ],
      },
      {
        type: "spline",
        smooth: true,
        points: [
          [1, 2],
          [0, 1],
        ],
      },
    ]);
    const a = pathArea({ kind: "path", contours: [cap] });
    expect(Math.abs(a - (2 + Math.PI / 2))).toBeLessThan(5e-3);
    const box = pathFromSegments([
      {
        type: "line",
        points: [
          [0, 0],
          [2, 0],
          [2, 1],
          [0, 1],
        ],
      },
    ]);
    expect(pathArea({ kind: "path", contours: [box] })).toBe(2);
  });

  it("ungültige Eingaben werden abgelehnt", () => {
    expect(() => outlineFromSegments([])).toThrow();
    expect(() => outlineFromSegments([{ type: "line", points: [A, B] }])).toThrow();
    expect(() => outlineFromSegments([{ type: "curve" as SegmentKind, points: [A, B, C] }])).toThrow();
  });
});
