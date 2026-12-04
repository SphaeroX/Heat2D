// Rasterung von Pfadformen (Task_23, Aufarbeitung Abschnitt 8.2). Orakel: Green-Fläche des Pfads
// (geschlossene Formel, unabhängig von der Zerlegung), deckungsgleiche Rechteck-/Polygonformen, exakte
// Zellzahlen, Leistung P.
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { K_CIRCLE, pathArea } from "../../../../src/core/scene/path";
import type { PathNode, Shape } from "../../../../src/core/scene/types";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { CpuRasterBackend, SceneCompiler } from "../../../../src/sim/raster/compiler";
import { F, FIELD_COUNT, fieldValues } from "../../../../src/sim/raster/fields";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { rng, scene, shape } from "./helpers";

type C8 = [number, number, number, number, number, number, number, number];

/** Kontur aus einer geschlossenen Folge kubischer Segmente */
function contour(segs: C8[]): PathNode[] {
  return segs.map((s, i) => {
    const prev = segs[(i - 1 + segs.length) % segs.length] as C8;
    return [s[0], s[1], prev[4] - s[0], prev[5] - s[1], s[2] - s[0], s[3] - s[1]] as PathNode;
  });
}

function arcs(r: number, cx = 0, cy = 0): C8[] {
  const h = K_CIRCLE * r;
  return [
    [cx + r, cy, cx + r, cy + h, cx + h, cy + r, cx, cy + r],
    [cx, cy + r, cx - h, cy + r, cx - r, cy + h, cx - r, cy],
    [cx - r, cy, cx - r, cy - h, cx - h, cy - r, cx, cy - r],
    [cx, cy - r, cx + h, cy - r, cx + r, cy - h, cx + r, cy],
  ];
}

const circlePath = (r: number): Shape["geometry"] => ({ kind: "path", contours: [contour(arcs(r))] });

const TEST_PATH: PathNode[] = [
  [0, 0, 0, 0, 6, -2],
  [14, 3, -3, -4, 3, 4],
  [20, 18, 2, -5, -6, 3],
  [8, 24],
  [-3, 12, 0, 6, -2, -5],
].map((n) => n.map((v) => v / 100) as unknown as PathNode); // ≈ 27 × 27 Zellen bei h = 1/100 (Hülle ~0,24)

/** Anteilsfelder exakt (1e-12 rel.), Leitfähigkeiten (harmonische Mischung, k-Verhältnis bis 1,5·10⁴) 1e-10 rel. */
function expectSameFields(a: Float64Array, b: Float64Array): void {
  const K = new Set<number>([F.K_W, F.K_E, F.K_S, F.K_N]);
  for (let i = 0; i < a.length; i++) {
    const tol = K.has(i % FIELD_COUNT) ? 1e-10 : 1e-12;
    expect(Math.abs((a[i] as number) - (b[i] as number))).toBeLessThanOrEqual(
      tol * Math.max(1, Math.abs(a[i] as number)),
    );
  }
}

function solidArea(shapes: Shape[], n: number): number {
  const f = rasterizeScene(scene({ shapes, grid: { nx: n, ny: n } }));
  let A = 0;
  for (const v of fieldValues(f, F.SOLID)) A += v;
  return A / (n * n);
}

describe("Flächentreue der Pfadrasterung", () => {
  it("Vier-Bogen-Kreis r = 5 / 20 Zellen, Testpfad: 30 Zufallslagen, |rel| ≤ 5·10⁻⁴", () => {
    const r = rng(23);
    const n = 100;
    const h = 1 / n;
    const cases: [Shape["geometry"], number][] = [
      [circlePath(5 * h), 0],
      [circlePath(20 * h), 0],
      [{ kind: "path", contours: [TEST_PATH] }, 0],
    ];
    for (const [g] of cases) {
      const exact = pathArea(g as never);
      for (let t = 0; t < 30; t++) {
        const s = shape(g, { x: 0.3 + 0.4 * r(), y: 0.3 + 0.4 * r(), rotation: 6.3 * r() });
        const A = solidArea([s], n);
        expect(Math.abs(A / exact - 1)).toBeLessThanOrEqual(5e-4);
        if (g !== cases[2]?.[0]) {
          // glatte konvexe Kontur: zu groß um 0 … 0,03 Δx² (Krümmungsfehler, Abschnitt 3.4)
          expect((A - exact) / (h * h)).toBeGreaterThanOrEqual(0);
          expect((A - exact) / (h * h)).toBeLessThanOrEqual(0.03);
        }
      }
    }
  });

  it("Pfad aus 4 Strecken = Rechteck und Pfad aus Strecken = Polygon (Anteile 1e-12, Leitfähigkeit 1e-10)", () => {
    const r = rng(5);
    for (let t = 0; t < 6; t++) {
      const tr = { x: 0.3 + 0.4 * r(), y: 0.3 + 0.4 * r(), rotation: 6.3 * r() };
      const w = 0.1 + 0.2 * r();
      const hgt = 0.1 + 0.2 * r();
      const rect = shape({ kind: "rect", width: w, height: hgt }, tr, { role: { kind: "heater", power: 5 } });
      const pts: [number, number][] = [
        [-w / 2, -hgt / 2],
        [w / 2, -hgt / 2],
        [w / 2, hgt / 2],
        [-w / 2, hgt / 2],
      ];
      const asPath = { ...rect, geometry: { kind: "path", contours: [pts] } } as Shape;
      const a = rasterizeScene(scene({ shapes: [rect] })).data;
      const b = rasterizeScene(scene({ shapes: [asPath] })).data;
      expectSameFields(a, b);
      const tri: [number, number][] = [
        [-0.1, -0.05],
        [0.12, -0.02],
        [0.03, 0.04],
        [0.0, 0.11],
      ];
      const poly = shape({ kind: "polygon", points: tri }, tr);
      const polyPath = { ...poly, geometry: { kind: "path", contours: [tri] } } as Shape;
      const c = rasterizeScene(scene({ shapes: [poly] })).data;
      const d = rasterizeScene(scene({ shapes: [polyPath] })).data;
      expectSameFields(c, d);
    }
  });

  it("zellbündiges Quadrat 10 × 10 mit Loch 4 × 4: genau 84 Zellen, Lochzellen = Hintergrund", () => {
    const n = 50;
    const h = 1 / n;
    const sq = (s: number): PathNode[] => [
      [-s / 2, -s / 2],
      [s / 2, -s / 2],
      [s / 2, s / 2],
      [-s / 2, s / 2],
    ];
    const s = shape({ kind: "path", contours: [sq(10 * h), sq(4 * h)] }, { x: 0.5, y: 0.5 });
    const f = rasterizeScene(scene({ shapes: [s], grid: { nx: n, ny: n } }));
    const solid = fieldValues(f, F.SOLID);
    let cells = 0;
    for (const v of solid) cells += v;
    expect(Math.abs(cells - 84)).toBeLessThan(1e-12);
    // Lochmitte: Zelle (24, 24) und (25, 25) sind Luft
    expect(solid[24 * n + 24]).toBe(0);
    expect(solid[25 * n + 25]).toBe(0);
    expect(solid[21 * n + 21]).toBe(1);
  });

  // Entlang der gemeinsamen Kurve keine Fuge (< 1e-12); nur die Zellen an den beiden T-Stößen (0, ±R) tragen
  // den bekannten Eckfehler der Halbebenen-Rasterung (Task_06, Abschnitt 2.4: bis ≈ ¼ Teilzelle je Ecke).
  it("zwei Pfadformen mit gemeinsamem Kurvensegment: Summe = ungeteilter Kreis (keine Fuge)", () => {
    const n = 60;
    const R = 0.3;
    const [a0, a1, a2, a3] = arcs(R, 0, 0) as [C8, C8, C8, C8];
    // S-Kurve von oben (0, R) nach unten (0, −R)
    const sCurve: C8 = [0, R, 0.6 * R, 0.3 * R, -0.6 * R, -0.3 * R, 0, -R];
    const rev = (c: C8): C8 => [c[6], c[7], c[4], c[5], c[2], c[3], c[0], c[1]];
    const left = shape(
      { kind: "path", contours: [contour([a1, a2, rev(sCurve)])] },
      { x: 0.5, y: 0.5, rotation: 0.3 },
    );
    const right = shape(
      { kind: "path", contours: [contour([a3, a0, sCurve])] },
      { x: 0.5, y: 0.5, rotation: 0.3 },
    );
    const whole = shape(
      { kind: "path", contours: [contour([a0, a1, a2, a3])] },
      { x: 0.5, y: 0.5, rotation: 0.3 },
    );
    const solidOf = (shapes: Shape[]) =>
      fieldValues(rasterizeScene(scene({ shapes, grid: { nx: n, ny: n } })), F.SOLID);
    const sum = solidOf([left, right]);
    const ref = solidOf([whole]);
    const co = Math.cos(0.3);
    const si = Math.sin(0.3);
    let corner = 0;
    for (let i = 0; i < ref.length; i++) {
      const x = ((i % n) + 0.5) / n - 0.5;
      const y = (Math.floor(i / n) + 0.5) / n - 0.5;
      const u = co * x + si * y;
      const v = -si * x + co * y;
      const d = Math.abs((sum[i] as number) - (ref[i] as number));
      if (Math.hypot(u, Math.abs(v) - R) < 1.5 / n) {
        corner = Math.max(corner, d);
        expect(d).toBeLessThan(1 / 32); // ≤ ½ Teilzelle (S = 4)
      } else expect(d).toBeLessThan(1e-12);
    }
    expect(corner).toBeGreaterThan(0);
  });

  it("Wärmequelle auf Pfad mit Loch und zwei Teilen, teils verdeckt: Σ q·V = P", () => {
    const P = 37;
    const n = 64;
    const g: Shape["geometry"] = {
      kind: "path",
      contours: [contour(arcs(0.12, -0.1, 0)), contour(arcs(0.05, -0.1, 0)), contour(arcs(0.06, 0.15, 0.05))],
    };
    const heater = shape(g, { x: 0.5, y: 0.5, rotation: 0.4 }, { role: { kind: "heater", power: P } });
    const cover = shape({ kind: "rect", width: 0.1, height: 0.3 }, { x: 0.62, y: 0.5 }, { material: "pvc" });
    const doc = scene({ shapes: [heater, cover], grid: { nx: n, ny: n } });
    const { problem } = assembleProblem(doc, rasterizeScene(doc));
    let injected = 0;
    for (let p = 0; p < problem.q.length; p++) injected += (problem.q[p] as number) / (n * n);
    expect(Math.abs(injected / P - 1)).toBeLessThan(1e-12);
  });

  it("inkrementell = vollständig nach Verschieben und Knotenänderung (bitgleich)", async () => {
    const compiler = new SceneCompiler(new CpuRasterBackend());
    const p = shape({ kind: "path", contours: [TEST_PATH] }, { x: 0.4, y: 0.4 }, {
      id: "pp",
    } as Partial<Shape>);
    let doc = scene({
      shapes: [shape({ kind: "rect", width: 0.6, height: 0.2 }), p],
      grid: { nx: 40, ny: 40 },
    });
    await compiler.compile(doc);
    doc = applyCommand(doc, { type: "transformShape", id: "pp", transform: { x: 0.55, rotation: 0.7 } }).doc;
    let res = await compiler.compile(doc);
    expect(res.region).not.toBe("full");
    expect(compiler.fields?.data).toEqual(rasterizeScene(doc, { heaterSlots: compiler.heaterSlots }).data);
    const moved = TEST_PATH.map((nd, i) =>
      i === 2 ? ([nd[0] + 0.03, nd[1], ...nd.slice(2)] as unknown as PathNode) : nd,
    );
    doc = applyCommand(doc, {
      type: "updateShape",
      id: "pp",
      changes: { geometry: { kind: "path", contours: [moved] } },
    }).doc;
    res = await compiler.compile(doc);
    expect(res.region).not.toBe("full");
    expect(compiler.fields?.data).toEqual(rasterizeScene(doc, { heaterSlots: compiler.heaterSlots }).data);
    expect(FIELD_COUNT).toBe(13);
  });
});
