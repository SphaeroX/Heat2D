// Freihand: Vereinfachen (Ramer–Douglas–Peucker) und Kurvenanpassung nach Schneider (Task_23, Aufarbeitung
// Abschnitt 5 und 8.5). Orakel: bekannte Kurven (Kreis, kubische Bézierkurve, Quadrat), Abstände in Pixeln.
import { describe, expect, it } from "vitest";
import { fitCubics, simplifyRdp, strokeToPath } from "../../../../src/core/scene/fit";
import { cubicPoint, pathArea, segmentsOf, validatePath } from "../../../../src/core/scene/path";
import type { PathNode } from "../../../../src/core/scene/types";
import { rng } from "./fixtures";

type Pt = [number, number];

function distToCubics(p: Pt, cs: readonly (readonly number[])[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const c of cs)
    for (let i = 0; i <= 400; i++) {
      const [x, y] = cubicPoint(c as never, i / 400);
      best = Math.min(best, Math.hypot(x - p[0], y - p[1]));
    }
  return best;
}

const circlePts = (r: number, n: number, cx = 300, cy = 300): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });

function squareTrace(noise: number, seed = 3): Pt[] {
  const r = rng(seed);
  const corners: Pt[] = [
    [100, 100],
    [300, 100],
    [300, 300],
    [100, 300],
    [100, 100],
  ];
  const out: Pt[] = [];
  for (let k = 0; k < 4; k++) {
    const a = corners[k] as Pt;
    const b = corners[k + 1] as Pt;
    for (let i = 0; i < 50; i++) {
      const t = i / 50;
      out.push([
        a[0] + (b[0] - a[0]) * t + noise * (2 * r() - 1),
        a[1] + (b[1] - a[1]) * t + noise * (2 * r() - 1),
      ]);
    }
  }
  out.push([100, 100]);
  return out;
}

const identity = (p: Pt): Pt => p;

describe("Ramer–Douglas–Peucker", () => {
  it("Gerade mit Rauschen < ε: 2 Punkte; Rechteckspur: 4 Ecken + Start", () => {
    const r = rng(1);
    const line: Pt[] = Array.from({ length: 100 }, (_, i) => [i * 3, 0.4 * (2 * r() - 1)]);
    expect(simplifyRdp(line, 1)).toEqual([0, 99]);
    const keep = simplifyRdp(squareTrace(0.4), 1);
    expect(keep.length).toBe(5);
  });
});

describe("Kurvenanpassung nach Schneider", () => {
  it("200 Punkte eines Kreises r = 100 px: ≤ 6 Segmente, Abstand ≤ 2 px", () => {
    const pts = circlePts(100, 200);
    const cs = fitCubics(pts, 2, { closed: true });
    expect(cs.length).toBeLessThanOrEqual(6);
    for (const p of pts) expect(distToCubics(p, cs)).toBeLessThanOrEqual(2);
  });

  it("Abtastpunkte einer bekannten kubischen Kurve: 1 Segment, Abstand ≤ 0,5 px", () => {
    const c = [0, 0, 100, 200, 300, -100, 400, 100] as const;
    const pts: Pt[] = Array.from({ length: 80 }, (_, i) => cubicPoint(c, (i / 79) ** 1.1));
    const cs = fitCubics(pts, 0.5);
    expect(cs).toHaveLength(1);
    for (let i = 0; i <= 50; i++) expect(distToCubics(cubicPoint(c, i / 50), cs)).toBeLessThanOrEqual(0.5);
  });
});

describe("Strich → Pfad", () => {
  it("Kreisspur: geschlossener glatter Pfad, Fläche innerhalb 1 % von πr²", () => {
    const res = strokeToPath(circlePts(100, 200), { toWorld: identity, closePx: 12 });
    if ("error" in res) throw new Error(res.error);
    expect(validatePath(res.geometry)).toBeNull();
    expect(Math.abs(pathArea(res.geometry) / (Math.PI * 100 * 100) - 1)).toBeLessThan(0.01);
    expect(res.transform.x).toBeCloseTo(300, 0);
  });

  it("Quadratspur mit 1 px Rauschen: 4 Eckknoten (± 3 px), Kanten gerade oder Pfeilhöhe ≤ 2 px", () => {
    const res = strokeToPath(squareTrace(1), { toWorld: identity, closePx: 12 });
    if ("error" in res) throw new Error(res.error);
    const c = res.geometry.contours[0] as PathNode[];
    const world = c.map((n) => [n[0] + res.transform.x, n[1] + res.transform.y] as Pt);
    const corners: Pt[] = [
      [100, 100],
      [300, 100],
      [300, 300],
      [100, 300],
    ];
    for (const k of corners)
      expect(Math.min(...world.map((w) => Math.hypot(w[0] - k[0], w[1] - k[1])))).toBeLessThanOrEqual(3);
    expect(c.length).toBe(4);
    for (const s of segmentsOf(c)) {
      const mid = cubicPoint(s, 0.5);
      const chordMid = [(s[0] + s[6]) / 2, (s[1] + s[7]) / 2];
      expect(
        Math.hypot(mid[0] - (chordMid[0] as number), mid[1] - (chordMid[1] as number)),
      ).toBeLessThanOrEqual(2);
    }
  });

  it("Kringel am Schluss wird abgeschnitten, Acht wird abgewiesen", () => {
    // Kreis r = 100, kurz vor dem Ziel nach innen (95), dann über den Start hinaus nach außen (110):
    // der Schluss kreuzt den Anfangsbogen genau einmal (bei ≈ 0,067 rad)
    const pts: Pt[] = [];
    const end = 2 * Math.PI + 0.4;
    for (let a = 0; a <= end; a += 0.02) {
      const r =
        a < 2 * Math.PI - 0.6
          ? 100
          : a < 2 * Math.PI - 0.1
            ? 100 - 10 * (a - (2 * Math.PI - 0.6))
            : 95 + 30 * (a - (2 * Math.PI - 0.1));
      pts.push([300 + r * Math.cos(a), 300 + r * Math.sin(a)]);
    }
    // Ende weit weg vom Start (nicht einfach schließbar), Selbstschnitt am Anfang
    const res = strokeToPath(pts, { toWorld: identity, closePx: 2 });
    if ("error" in res) throw new Error(res.error);
    expect(validatePath(res.geometry)).toBeNull();
    const eight: Pt[] = Array.from({ length: 200 }, (_, i) => {
      const t = (2 * Math.PI * i) / 200;
      return [300 + 150 * Math.sin(t), 300 + 80 * Math.sin(2 * t)];
    });
    expect(strokeToPath(eight, { toWorld: identity, closePx: 12 })).toEqual({ error: "selfIntersection" });
  });

  it("gleiche Bildschirmspur bei Zoom 0,5× und 4×: gleiche Knotenzahl, Welt skaliert", () => {
    const pts = squareTrace(1, 9).concat(circlePts(60, 80, 200, 200).slice(0, 0));
    const a = strokeToPath(pts, { toWorld: (p) => [p[0] / 500, -p[1] / 500], closePx: 12 });
    const b = strokeToPath(pts, { toWorld: (p) => [p[0] / 4000, -p[1] / 4000], closePx: 12 });
    if ("error" in a || "error" in b) throw new Error("abgewiesen");
    expect(a.geometry.contours[0]?.length).toBe(b.geometry.contours[0]?.length);
    expect(pathArea(a.geometry) / pathArea(b.geometry)).toBeCloseTo(64, 9);
  });

  it("zu kleiner Strich: Fehler „tooSmall“", () => {
    expect(
      strokeToPath(
        [
          [0, 0],
          [1, 1],
          [0, 1],
        ],
        { toWorld: identity, closePx: 12 },
      ),
    ).toEqual({ error: "tooSmall" });
  });
});
