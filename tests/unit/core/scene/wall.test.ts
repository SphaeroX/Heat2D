// Offene Linien als Wand (Task_75): Mittellinie mit Dicke → geschlossene Kontur(en). Orakel analytisch:
// Rechteck L·t (relativ ≤ 1e-12, Ecken auf die exakte Lage zurückgezogen), Lage links/rechts = Rechteck um t/2
// verschoben, runde Enden L·t + π(t/2)² mit der Schranke des einbeschriebenen Polygons (Sehnenhöhe ≤ Toleranz:
// Fehlbetrag ≤ Bogenlänge · Toleranz), L-Winkel mit Gehrung (L₁ + L₂)·t. Kreisbogen-Wand zweistufig wie Task_73:
// gegen t · Länge der Bézier-Mittellinie (unabhängige Gauß-Quadratur; Parallelstreifen hat die Fläche t·L, solange
// der Krümmungsradius ≥ t/2) eng, gegen den Kreisring-Sektor θ/2·(r_a² − r_i²) mit dem Bézier-Radialfehler
// (≤ 2,73·10⁻⁴·r). Selbstüberschneidung: U mit Spalt < t → bereinigte Fläche = Hüllrechteck (L + t/2)(g + t);
// Halbkreis mit r < t/2 → Halbring + Halbkreis der Gegenseite π((r + t/2)² + (t/2 − r)²)/2.
import { describe, expect, it } from "vitest";
import { buildMixedContour, outlineFromSegments } from "../../../../src/core/scene/mixed-path";
import { type Cubic, MAX_PATH_NODES, validatePath } from "../../../../src/core/scene/path";
import type { PathNode } from "../../../../src/core/scene/types";
import {
  defaultWallThickness,
  WallError,
  wallFromNodes,
  wallFromPolyline,
  wallFromSegments,
} from "../../../../src/core/scene/wall";
import { sampleScene } from "./fixtures";

/** Fläche gerade-ungerade aus Strecken-Konturen (Löcher gegensinnig → Betrag der Summe) */
function area(contours: readonly (readonly PathNode[])[]): number {
  let a = 0;
  for (const c of contours) {
    for (let i = 0; i < c.length; i++) {
      const p = c[i] as PathNode;
      const q = c[(i + 1) % c.length] as PathNode;
      expect(p.length, "nur Strecken").toBe(2);
      a += p[0] * q[1] - q[0] * p[1];
    }
  }
  return Math.abs(a / 2);
}
function box(contours: readonly (readonly PathNode[])[]) {
  const xs = contours.flat().map((n) => n[0]);
  const ys = contours.flat().map((n) => n[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}
const valid = (contours: PathNode[][]) => validatePath({ kind: "path", contours });

/** Bogenlänge einer offenen Knotenfolge, Gauß-Legendre 5 Punkte je 64 Teilstücke (unabhängig) */
function bezierLength(nodes: readonly PathNode[]): number {
  const gx = [0, -0.5384693101056831, 0.5384693101056831, -0.906179845938664, 0.906179845938664];
  const gw = [
    0.5688888888888889, 0.47862867049936647, 0.47862867049936647, 0.23692688505618908, 0.23692688505618908,
  ];
  let len = 0;
  for (let i = 0; i + 1 < nodes.length; i++) {
    const a = nodes[i] as PathNode;
    const b = nodes[i + 1] as PathNode;
    const c: Cubic = [
      a[0],
      a[1],
      a[0] + (a[4] ?? 0),
      a[1] + (a[5] ?? 0),
      b[0] + (b[2] ?? 0),
      b[1] + (b[3] ?? 0),
      b[0],
      b[1],
    ];
    const d = (t: number) => {
      const u = 1 - t;
      const dx = 3 * u * u * (c[2] - c[0]) + 6 * u * t * (c[4] - c[2]) + 3 * t * t * (c[6] - c[4]);
      const dy = 3 * u * u * (c[3] - c[1]) + 6 * u * t * (c[5] - c[3]) + 3 * t * t * (c[7] - c[5]);
      return Math.hypot(dx, dy);
    };
    const K = 64;
    for (let k = 0; k < K; k++)
      gx.forEach((x, j) => {
        len += ((gw[j] as number) * d((k + (x + 1) / 2) / K)) / (2 * K);
      });
  }
  return len;
}

describe("wallFromPolyline – gerade Strecken", () => {
  const L = 0.3;
  const t = 0.02;
  it("mittig, stumpf: Rechteck L × t, Fläche exakt", () => {
    const r = wallFromPolyline([0.1, 0.05, 0.1 + L, 0.05], t, "center", "butt");
    expect(r.contours).toHaveLength(1);
    expect(valid(r.contours)).toBeNull();
    expect(Math.abs(area(r.contours) / (L * t) - 1)).toBeLessThanOrEqual(1e-12);
    const b = box(r.contours);
    expect(b.x0).toBe(0.1);
    expect(b.x1).toBe(0.1 + L);
    expect(b.y0).toBeCloseTo(0.05 - t / 2, 15);
    expect(b.y1).toBeCloseTo(0.05 + t / 2, 15);
    expect(r.overlap).toBe(false);
  });

  it("links bzw. rechts: Rechteck um t/2 zur Seite verschoben (links = gegen den Uhrzeigersinn zur Laufrichtung)", () => {
    const left = wallFromPolyline([0.1, 0.05, 0.1 + L, 0.05], t, "left", "butt");
    const right = wallFromPolyline([0.1, 0.05, 0.1 + L, 0.05], t, "right", "butt");
    for (const r of [left, right])
      expect(Math.abs(area(r.contours) / (L * t) - 1)).toBeLessThanOrEqual(1e-12);
    expect(box(left.contours).y0).toBeCloseTo(0.05, 15);
    expect(box(left.contours).y1).toBeCloseTo(0.05 + t, 15);
    expect(box(right.contours).y0).toBeCloseTo(0.05 - t, 15);
    expect(box(right.contours).y1).toBeCloseTo(0.05, 15);
    // Laufrichtung umgekehrt → Seiten tauschen
    const back = wallFromPolyline([0.1 + L, 0.05, 0.1, 0.05], t, "left", "butt");
    expect(box(back.contours).y1).toBeCloseTo(0.05, 15);
  });

  it("schräge Strecke, mittig: Fläche L·t (relativ ≤ 1e-12)", () => {
    const r = wallFromPolyline([0.01, 0.02, 0.01 + 0.3 * 0.6, 0.02 + 0.3 * 0.8], t, "center", "butt");
    expect(Math.abs(area(r.contours) / (L * t) - 1)).toBeLessThanOrEqual(1e-12);
  });

  it("runde Enden: L·t + π(t/2)², einbeschriebenes Polygon (0 ≤ Fehlbetrag ≤ 2π·(t/2)·Toleranz)", () => {
    const tol = 1e-6;
    const r = wallFromPolyline([0.1, 0.05, 0.1 + L, 0.05], t, "center", "round", tol);
    expect(valid(r.contours)).toBeNull();
    const exact = L * t + Math.PI * (t / 2) ** 2;
    const miss = exact - area(r.contours);
    expect(miss).toBeGreaterThanOrEqual(-1e-15);
    expect(miss).toBeLessThanOrEqual(2 * Math.PI * (t / 2) * tol + 1e-15);
    expect(r.overlap).toBe(false);
  });

  it("L-Winkel 90° mit Gehrung, mittig: (L₁ + L₂)·t", () => {
    const r = wallFromPolyline([0, 0, 0.3, 0, 0.3, 0.2], t, "center", "butt");
    expect(r.contours).toHaveLength(1);
    expect(Math.abs(area(r.contours) / (0.5 * t) - 1)).toBeLessThanOrEqual(1e-12);
    // Außenecke der Gehrung exakt
    expect(r.contours[0]).toContainEqual([0.3 + t / 2, -t / 2]);
    expect(r.overlap).toBe(false);
  });

  it("U mit Spalt < t (Selbstüberschneidung): vereinigt zum Hüllrechteck (L + t/2)(g + t), overlap gemeldet", () => {
    const L1 = 1;
    const tt = 0.5;
    const g = 0.25;
    const r = wallFromPolyline([0, 0, L1, 0, L1, g, 0, g], tt, "center", "butt");
    expect(r.contours).toHaveLength(1);
    expect(valid(r.contours)).toBeNull();
    expect(Math.abs(area(r.contours) / ((L1 + tt / 2) * (g + tt)) - 1)).toBeLessThanOrEqual(1e-12);
    expect(r.overlap).toBe(true);
  });

  it("U mit Spalt > t: zwei Wände und Steg, kein overlap, Fläche t·Länge", () => {
    const r = wallFromPolyline([0, 0, 1, 0, 1, 0.4, 0, 0.4], 0.1, "center", "butt");
    expect(Math.abs(area(r.contours) / (0.1 * 2.4) - 1)).toBeLessThanOrEqual(1e-12);
    expect(r.overlap).toBe(false);
  });

  it("Linienzug, der sich kreuzt, umschließt ein Loch (gerade-ungerade, gültiger Pfad)", () => {
    // Quadrat 1 × 1, letzter Abschnitt läuft über den Start hinaus
    const r = wallFromPolyline([0, 0, 1, 0, 1, 1, 0, 1, 0, -0.5], 0.1, "center", "butt");
    expect(r.contours.length).toBe(2);
    expect(valid(r.contours)).toBeNull();
    // Hülle 1,1 × 1,1 bis auf die Laschen; Loch 0,9 × 0,9
    expect(area(r.contours)).toBeCloseTo(1.1 * 1.1 - 0.9 * 0.9 + 0.1 * 0.45, 9);
  });

  it("weist Unsinn ab: < 2 Punkte, Dicke ≤ 0, Länge 0", () => {
    expect(() => wallFromPolyline([0, 0], 0.1, "center", "butt")).toThrow(WallError);
    expect(() => wallFromPolyline([0, 0, 1, 0], 0, "center", "butt")).toThrow(WallError);
    expect(() => wallFromPolyline([0, 0, 0, 0], 0.1, "center", "butt")).toThrow(WallError);
  });
});

describe("wallFromNodes – Kurven (Task_72/73 Segmentmodell)", () => {
  it("Kreisbogen-Wand (Halbkreis): gegen t·Bézierlänge eng, gegen θ/2·(r_a² − r_i²) mit Bézier-Schranke", () => {
    const r0 = 0.05;
    const t = 0.01;
    const nodes = buildMixedContour(
      [
        { x: r0, y: 0 },
        { x: -r0, y: 0, through: [0, r0] },
      ],
      ["arc"],
      false,
    );
    const tol = r0 * 1e-5;
    const res = wallFromNodes(nodes, { thickness: t, align: "center", cap: "butt", tolerance: tol });
    expect(valid(res.contours)).toBeNull();
    const a = area(res.contours);
    // Stufe 1: Parallelstreifen = t · Länge der Mittellinie; Sehnenzerlegung kürzt um ≤ φ²/6 (φ² ≈ 8·tol/r)
    expect(Math.abs(a / (t * bezierLength(nodes)) - 1)).toBeLessThanOrEqual(2e-5);
    // Stufe 2: Kreisring-Sektor, Bézier liegt bis 2,73·10⁻⁴·r außen
    const ra = r0 + t / 2;
    const ri = r0 - t / 2;
    const exact = (Math.PI / 2) * (ra * ra - ri * ri);
    expect(Math.abs(a / exact - 1)).toBeLessThanOrEqual(2.73e-4 + 2e-5);
    expect(res.overlap).toBe(false);
  });

  it("Halbkreis mit r < t/2: Innenseite fällt zusammen, bereinigte Fläche π((r + t/2)² + (t/2 − r)²)/2", () => {
    const r0 = 0.2;
    const t = 1;
    const nodes = buildMixedContour(
      [
        { x: r0, y: 0 },
        { x: -r0, y: 0, through: [0, r0] },
      ],
      ["arc"],
      false,
    );
    const res = wallFromNodes(nodes, { thickness: t, align: "center", cap: "butt", tolerance: 1e-5 });
    expect(valid(res.contours)).toBeNull();
    const exact = (Math.PI * ((r0 + t / 2) ** 2 + (t / 2 - r0) ** 2)) / 2;
    expect(Math.abs(area(res.contours) / exact - 1)).toBeLessThanOrEqual(2e-3);
    expect(res.overlap).toBe(true);
  });

  it("Linie + Spline gemischt: gültig, Fläche ≈ t · Länge (kein enger Bogen)", () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 0.1, y: 0 },
      { x: 0.2, y: 0.05 },
      { x: 0.3, y: 0 },
    ];
    const nodes = buildMixedContour(pts, ["line", "spline", "spline"], false);
    const t = 0.004;
    const res = wallFromNodes(nodes, { thickness: t, align: "left", cap: "butt", tolerance: 1e-6 });
    expect(valid(res.contours)).toBeNull();
    // links: Mittellinie um t/2 versetzt – Länge ändert sich um ≤ t/2 · Gesamtwinkeländerung
    expect(Math.abs(area(res.contours) / (t * bezierLength(nodes)) - 1)).toBeLessThanOrEqual(0.02);
  });

  it("bleibt unter der Knotengrenze (vergröbert die Zerlegung)", () => {
    const nodes = buildMixedContour(
      [
        { x: 1, y: 0 },
        { x: -1, y: 0, through: [0, 1] },
      ],
      ["arc"],
      false,
    );
    const res = wallFromNodes(nodes, { thickness: 0.01, align: "center", cap: "round", tolerance: 1e-12 });
    expect(res.contours.flat().length).toBeLessThanOrEqual(MAX_PATH_NODES);
    expect(valid(res.contours)).toBeNull();
  });
});

describe("wallFromSegments / outlineFromSegments offen (API)", () => {
  it("offene Segmentliste: Punkte und Kanten ohne Schließkante", () => {
    const o = outlineFromSegments(
      [
        {
          type: "line",
          points: [
            [0, 0],
            [1, 0],
          ],
        },
        { type: "arc", through: [1.5, 0.5], to: [1, 1] },
      ],
      false,
    );
    expect(o.points).toHaveLength(3);
    expect(o.segs).toEqual(["line", "arc"]);
    // offen genügen zwei Punkte; ein Endpunkt auf dem Start schließt nicht
    expect(
      outlineFromSegments(
        [
          {
            type: "line",
            points: [
              [0, 0],
              [1, 0],
            ],
          },
        ],
        false,
      ).segs,
    ).toEqual(["line"]);
    expect(() => outlineFromSegments([{ type: "line", points: [[0, 0]] }], false)).toThrow();
  });

  it("wallFromSegments: L-Winkel aus zwei Linienabschnitten = (L₁ + L₂)·t", () => {
    const res = wallFromSegments(
      [
        {
          type: "line",
          points: [
            [0, 0],
            [0.3, 0],
            [0.3, 0.2],
          ],
        },
      ],
      {
        thickness: 0.02,
        align: "center",
        cap: "butt",
        tolerance: 1e-6,
      },
    );
    expect(Math.abs(area(res.contours) / (0.5 * 0.02) - 1)).toBeLessThanOrEqual(1e-12);
  });

  it("wallFromSegments weist Bögen über 359° ab", () => {
    expect(() =>
      wallFromSegments(
        [
          { type: "line", points: [[0, 0]] },
          { type: "arc", through: [1, 1], to: [0.0001, -0.0001] },
        ],
        { thickness: 0.01, align: "center", cap: "butt", tolerance: 1e-6 },
      ),
    ).toThrow(/359/);
  });
});

describe("defaultWallThickness", () => {
  it("2 Zellen, aufgerundet auf eine gültige Ziffer", () => {
    const doc = sampleScene(); // 0,2 m / 40 = 5 mm Zelle
    expect(defaultWallThickness(doc)).toBe(0.01);
    expect(defaultWallThickness({ ...doc, grid: { nx: 128, ny: 64 } })).toBe(0.004);
    expect(defaultWallThickness({ ...doc, grid: { nx: 100, ny: 50 } })).toBe(0.004);
  });
});
