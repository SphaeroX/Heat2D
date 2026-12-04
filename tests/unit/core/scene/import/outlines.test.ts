// Task_44: quellenneutrale Übernahme-Pipeline (Füllregeln → Pfadformen, Einpassen, Vereinfachen, Grenzen,
// Material je Gruppe, Strich als Wand, ein Undo-Schritt). Orakel geschlossen (Flächen, Maßstäbe) oder
// unabhängig gerechnet (Hausdorff-Abstand). Aufarbeitung docs/research/Task_44-svg-import.md, Abschnitte 4–6, 8.
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../../src/core/scene/commands";
import { imageMatrix, importCommand, planImport } from "../../../../../src/core/scene/import/outlines";
import { lineCubic } from "../../../../../src/core/scene/import/svg-path";
import type { ImportOutline, ImportSource } from "../../../../../src/core/scene/import/types";
import {
  type Cubic,
  MAX_CONTOURS,
  MAX_PATH_NODES,
  pathArea,
  pathWorldBounds,
  segmentsOf,
  validatePath,
} from "../../../../../src/core/scene/path";
import type { SceneDocument, Shape } from "../../../../../src/core/scene/types";
import { scene, shape } from "../../../sim/raster/helpers";

type P = [number, number];
const poly = (pts: P[], close = true): Cubic[] => {
  const out: Cubic[] = [];
  const n = pts.length;
  for (let i = 0; i < (close ? n : n - 1); i++) {
    const a = pts[i] as P;
    const b = pts[(i + 1) % n] as P;
    out.push(lineCubic(a[0], a[1], b[0], b[1]));
  }
  return out;
};
const outline = (contours: Cubic[][], over: Partial<ImportOutline> = {}): ImportOutline => ({
  contours: contours.map((c) => ({ cubics: c, closed: true })),
  fillRule: "nonzero",
  fill: true,
  group: "#000000",
  ...over,
});
const source = (outlines: ImportOutline[], over: Partial<ImportSource> = {}): ImportSource => ({
  outlines,
  yDown: true,
  unit: null,
  ignored: [],
  ...over,
});
const doc = (over: Partial<SceneDocument> = {}) =>
  scene({ domain: { width: 1, height: 1 }, grid: { nx: 100, ny: 100 }, shapes: [], ...over });
const square = (x: number, y: number, a: number, cw = false): P[] =>
  cw
    ? [
        [x, y],
        [x, y + a],
        [x + a, y + a],
        [x + a, y],
      ]
    : [
        [x, y],
        [x + a, y],
        [x + a, y + a],
        [x, y + a],
      ];
/** Pfadflächen aller geplanten Formen, in Quelleinheiten (Maßstab s) */
const srcArea = (p: ReturnType<typeof planImport>) =>
  p.shapes.reduce((a, s) => a + pathArea(s.geometry as never), 0) / (p.scale * p.scale);
const M1 = { placement: { mode: "matrix" as const, m: [1, 0, 0, 1, 0, 0] as const } };

describe("Füllregeln → Pfadformen (gerade-ungerade, überschneidungsfrei)", () => {
  const d = doc({ domain: { width: 100, height: 100 } });
  it("konzentrische Quadrate 20/10: nonzero 400, evenodd 300; gegenläufig beide 300", () => {
    for (const [cw, rule, want] of [
      [false, "nonzero", 400],
      [false, "evenodd", 300],
      [true, "nonzero", 300],
      [true, "evenodd", 300],
    ] as const) {
      const p = planImport(
        d,
        source([outline([poly(square(0, 0, 20)), poly(square(5, 5, 10, cw))], { fillRule: rule })]),
        M1,
      );
      expect(srcArea(p)).toBeCloseTo(want, 9);
      for (const s of p.shapes) expect(validatePath(s.geometry as never)).toBeNull();
    }
  });

  it("Pentagramm: nonzero = Stern, evenodd = fünf Zacken", () => {
    const R = 10;
    const pts: P[] = [0, 1, 2, 3, 4].map((k) => [
      R * Math.sin((4 * Math.PI * k) / 5) + 20,
      R * Math.cos((4 * Math.PI * k) / 5) + 20,
    ]);
    const r = (R * Math.cos((72 * Math.PI) / 180)) / Math.cos((36 * Math.PI) / 180);
    const s = 2 * r * Math.sin((36 * Math.PI) / 180);
    const spike = 0.5 * s * (R - r * Math.cos((36 * Math.PI) / 180));
    const pent = 2.5 * r * r * Math.sin((72 * Math.PI) / 180);
    const nz = planImport(d, source([outline([poly(pts)])]), M1);
    const eo = planImport(d, source([outline([poly(pts)], { fillRule: "evenodd" })]), M1);
    expect(srcArea(nz)).toBeCloseTo(5 * spike + pent, 9);
    expect(srcArea(eo)).toBeCloseTo(5 * spike, 9);
  });

  it("Acht (Selbstüberschneidung) → zwei Teile, gültig; merge aus → zwei Formen", () => {
    const eight = poly([
      [0, 0],
      [10, 10],
      [10, 0],
      [0, 10],
    ]);
    const p = planImport(d, source([outline([eight])]), { ...M1, merge: false });
    expect(p.shapes).toHaveLength(2);
    expect(srcArea(p)).toBeCloseTo(50, 9);
    const m = planImport(d, source([outline([eight])]), M1);
    expect(m.shapes).toHaveLength(1);
    expect((m.shapes[0]?.geometry as unknown as { contours: unknown[] } | undefined)?.contours).toHaveLength(
      2,
    );
  });

  it("Elemente einer Gruppe werden vereinigt; Kurven bleiben exakt erhalten", () => {
    const circle = (cx: number, cy: number, r: number): Cubic[] => {
      const k = 0.5519150244935106;
      return [
        [cx + r, cy, cx + r, cy + k * r, cx + k * r, cy + r, cx, cy + r],
        [cx, cy + r, cx - k * r, cy + r, cx - r, cy + k * r, cx - r, cy],
        [cx - r, cy, cx - r, cy - k * r, cx - k * r, cy - r, cx, cy - r],
        [cx, cy - r, cx + k * r, cy - r, cx + r, cy - k * r, cx + r, cy],
      ];
    };
    const p = planImport(d, source([outline([circle(10, 10, 5)]), outline([circle(30, 10, 5)])]), M1);
    expect(p.shapes).toHaveLength(1);
    const segs = (
      (p.shapes[0] as (typeof p.shapes)[number]).geometry as unknown as { contours: never[][] }
    ).contours.flatMap((c) => segmentsOf(c));
    expect(segs.filter((c) => c[2] !== c[0] || c[3] !== c[1]).length).toBe(8); // 8 Bögen, keine Sehnen
  });
});

describe("Einpassen und Maßstab", () => {
  const rect = (w: number, h: number) =>
    source([outline([poly(square(0, 0, 1).map(([x, y]) => [x * w, y * h]))])]);
  it("einpassen mit 10 % Rand: Seitenverhältnis erhalten, mittig", () => {
    const p = planImport(doc(), rect(100, 50));
    expect(p.scale).toBeCloseTo(0.008, 15);
    expect(p.bounds.x0).toBeCloseTo(0.1, 12);
    expect(p.bounds.x1).toBeCloseTo(0.9, 12);
    expect(p.bounds.y0).toBeCloseTo(0.3, 12);
    expect(p.bounds.y1).toBeCloseTo(0.7, 12);
  });

  it("Lage Boden: steht auf dem unteren Rand", () => {
    const p = planImport(doc(), rect(100, 50), { anchor: "bottom" });
    expect(p.bounds.y0).toBeCloseTo(0, 12);
  });

  it("wahre Größe aus der Einheit; ohne Einheit abgelehnt", () => {
    const p = planImport(doc(), { ...rect(100, 50), unit: 0.001 }, { placement: { mode: "trueSize" } });
    expect(p.scale).toBe(0.001);
    expect(p.bounds.x1 - p.bounds.x0).toBeCloseTo(0.1, 14);
    expect(() => planImport(doc(), rect(100, 50), { placement: { mode: "trueSize" } })).toThrow(/Größe/);
  });

  it("Bezugsmaß: Breite der Zeichnung = 4,5 m", () => {
    const p = planImport(doc({ domain: { width: 10, height: 5 } }), rect(900, 300), {
      placement: { mode: "reference", axis: "width", length: 4.5 },
    });
    expect(p.scale).toBeCloseTo(0.005, 15);
    expect(p.bounds.x1 - p.bounds.x0).toBeCloseTo(4.5, 12);
  });

  it("außerhalb des Gebiets → Warnung, nichts abgeschnitten", () => {
    const p = planImport(doc(), { ...rect(2000, 10), unit: 0.001 }, { placement: { mode: "trueSize" } });
    expect(p.warnings.some((w) => w.code === "outside")).toBe(true);
    expect(p.bounds.x1 - p.bounds.x0).toBeCloseTo(2, 12);
  });

  it("y-Spiegelung: Ecke oben links in der Quelle = oben links im Gebiet", () => {
    // „L“: waagrechter Balken oben (y klein in SVG)
    const L: P[] = [
      [0, 0],
      [10, 0],
      [10, 2],
      [2, 2],
      [2, 10],
      [0, 10],
    ];
    const p = planImport(doc(), source([outline([poly(L)])]));
    const s = p.shapes[0] as unknown as Shape;
    const g = s.geometry as unknown as { contours: number[][][] };
    const world =
      g.contours[0]?.map((n) => [(n[0] as number) + s.transform.x, (n[1] as number) + s.transform.y]) ?? [];
    // die Innenecke (2, 2) liegt rechts unterhalb der linken oberen Ecke
    const inner = world.find(
      ([x, y]) =>
        Math.abs((x as number) - (p.bounds.x0 + 0.2 * (p.bounds.x1 - p.bounds.x0))) < 1e-9 &&
        Math.abs((y as number) - (p.bounds.y1 - 0.2 * (p.bounds.y1 - p.bounds.y0))) < 1e-9,
    );
    expect(inner).toBeDefined();
  });
});

describe("Gruppen, Material, Reihenfolge", () => {
  it("Material/Rolle/T₀ je Gruppe; Standard = Material der zuletzt gezeichneten Form; Gruppe abwählbar", () => {
    const d = doc({
      shapes: [shape({ kind: "rect", width: 0.1, height: 0.1 }, { x: 0.5, y: 0.5 }, { material: "copper" })],
    });
    const src = source([
      outline([poly(square(0, 0, 10))], { group: "#ff0000", name: "Karosserie" }),
      outline([poly(square(20, 0, 10))], { group: "#0000ff" }),
      outline([poly(square(40, 0, 10))], { group: "#00ff00" }),
    ]);
    const p = planImport(d, src, {
      groups: {
        "#ff0000": { material: "steel", role: { kind: "heater", power: 50 }, initialTemperature: 350 },
        "#00ff00": { include: false },
      },
    });
    expect(p.groups.map((g) => [g.key, g.material, g.include])).toEqual([
      ["#ff0000", "steel", true],
      ["#0000ff", "copper", true],
      ["#00ff00", "copper", false],
    ]);
    expect(p.shapes.map((s) => [s.name, s.material, s.role.kind, s.initialTemperature])).toEqual([
      ["Karosserie", "steel", "heater", 350],
      ["#0000ff", "copper", "none", undefined],
    ]);
  });

  it("unbekanntes Material → Fehler", () => {
    expect(() =>
      planImport(doc(), source([outline([poly(square(0, 0, 1))])]), {
        groups: { "#000000": { material: "gold" } },
      }),
    ).toThrow(/Material/);
  });
});

describe("Vereinfachung und Grenzen", () => {
  /** Treppenkontur eines gerasterten Kreises (Pixelränder, wie aus Task_45) */
  function staircase(r: number): P[] {
    const inside = (i: number, j: number) => (i + 0.5 - r) ** 2 + (j + 0.5 - r) ** 2 <= r * r;
    // Randverfolgung über Pixelkanten (Uhrzeigersinn in Pixelkoordinaten)
    const edges = new Map<string, P>();
    const n = 2 * r;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        if (!inside(i, j)) continue;
        if (!(j > 0 && inside(i, j - 1))) edges.set(`${i},${j}`, [i + 1, j]);
        if (!(i < n - 1 && inside(i + 1, j))) edges.set(`${i + 1},${j}`, [i + 1, j + 1]);
        if (!(j < n - 1 && inside(i, j + 1))) edges.set(`${i + 1},${j + 1}`, [i, j + 1]);
        if (!(i > 0 && inside(i - 1, j))) edges.set(`${i},${j + 1}`, [i, j]);
      }
    const [k0, v0] = [...edges][0] as [string, P];
    const pts: P[] = [k0.split(",").map(Number) as P];
    let cur = v0;
    while (`${cur[0]},${cur[1]}` !== k0) {
      pts.push(cur);
      cur = edges.get(`${cur[0]},${cur[1]}`) as P;
    }
    return pts;
  }
  const segDist = (p: P, a: P, b: P) => {
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const l2 = ex * ex + ey * ey;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / l2)) : 0;
    return Math.hypot(p[0] - a[0] - t * ex, p[1] - a[1] - t * ey);
  };
  const distToPoly = (p: P, q: P[]) =>
    Math.min(...q.map((a, i) => segDist(p, a, q[(i + 1) % q.length] as P)));

  it("Treppenkontur r = 40 px: Hausdorff ≤ Toleranz, Knoten < 1/5, Fläche innerhalb der Schranke", () => {
    const pts = staircase(40);
    const tol = 1.5;
    const p = planImport(doc({ domain: { width: 100, height: 100 } }), source([outline([poly(pts)])]), {
      ...M1,
      simplify: tol,
    });
    const g = p.shapes[0]?.geometry as unknown as { contours: number[][][] };
    const t = p.shapes[0]?.transform as { x: number; y: number };
    const out = (g.contours[0] ?? []).map((n) => [(n[0] as number) + t.x, (n[1] as number) + t.y] as P);
    expect(out.length).toBeLessThan(pts.length / 5);
    const h1 = Math.max(...pts.map((q) => distToPoly(q, out)));
    const h2 = Math.max(...out.map((q) => distToPoly(q, pts)));
    expect(Math.max(h1, h2)).toBeLessThanOrEqual(tol + 1e-9);
    let a0 = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i] as P;
      const b = pts[(i + 1) % pts.length] as P;
      a0 += a[0] * b[1] - b[0] * a[1];
    }
    // Flächenfehler ≤ Umfang · Toleranz
    expect(Math.abs(srcArea(p) - Math.abs(a0) / 2)).toBeLessThan(2 * Math.PI * 40 * tol);
  });

  it("ohne Vereinfachung bleibt die Kontur exakt", () => {
    const pts = staircase(10);
    const p = planImport(doc({ domain: { width: 100, height: 100 } }), source([outline([poly(pts)])]), {
      ...M1,
      simplify: 0,
    });
    expect(srcArea(p)).toBeCloseTo(
      Math.abs(
        pts.reduce((a, q, i) => {
          const b = pts[(i + 1) % pts.length] as P;
          return a + q[0] * b[1] - b[0] * q[1];
        }, 0),
      ) / 2,
      9,
    );
  });

  it("> 64 Konturen in einer Gruppe → je Teil eine Form (Warnung)", () => {
    const many = Array.from({ length: 100 }, (_, k) =>
      outline([poly(square((k % 10) * 3, Math.floor(k / 10) * 3, 1))]),
    );
    const p = planImport(doc({ domain: { width: 100, height: 100 } }), source(many), M1);
    expect(p.shapes).toHaveLength(100);
    expect(p.warnings.some((w) => w.code === "split")).toBe(true);
    for (const s of p.shapes)
      expect((s.geometry as unknown as { contours: unknown[] }).contours.length).toBeLessThanOrEqual(
        MAX_CONTOURS,
      );
  });

  it("> 2048 Knoten in einem Teil → stärker vereinfacht (Warnung), gültig", () => {
    const n = 3000;
    const pts: P[] = Array.from({ length: n }, (_, k) => {
      const a = (2 * Math.PI * k) / n;
      const r = 40 + 0.3 * Math.sin(37 * a);
      return [50 + r * Math.cos(a), 50 + r * Math.sin(a)];
    });
    const p = planImport(doc({ domain: { width: 100, height: 100 } }), source([outline([poly(pts)])]), {
      ...M1,
      simplify: 0,
    });
    expect(p.warnings.some((w) => w.code === "simplified")).toBe(true);
    const g = p.shapes[0]?.geometry as unknown as { contours: unknown[][] };
    expect(g.contours.flat().length).toBeLessThanOrEqual(MAX_PATH_NODES);
    expect(validatePath(g as never)).toBeNull();
  });

  it("Teil dünner als eine Zelle → Warnung; zu kleines Teil → weggelassen (Warnung)", () => {
    const d = doc(); // Zellweite 0,01 m
    const thin = outline([poly(square(0, 0, 1).map(([x, y]) => [x * 0.5, y * 0.004]))]);
    const tiny = outline([poly(square(0.6, 0.6, 0.001))]);
    const p = planImport(d, source([thin, tiny]), M1);
    expect(p.warnings.find((w) => w.code === "thin")?.count).toBe(1);
    expect(p.warnings.find((w) => w.code === "tooSmall")?.count).toBe(1);
    expect(p.shapes).toHaveLength(1);
  });

  it("Kennzahlen: Formen, Knoten, Teile, Löcher", () => {
    const p = planImport(
      doc({ domain: { width: 100, height: 100 } }),
      source([
        outline([poly(square(0, 0, 20)), poly(square(5, 5, 10, true))]),
        outline([poly(square(40, 0, 5))], { group: "b" }),
      ]),
      M1,
    );
    expect(p.stats).toMatchObject({ shapes: 2, parts: 2, holes: 1, nodes: 12 });
  });
});

describe("Strich", () => {
  const d = doc({ domain: { width: 100, height: 100 } });
  const stroked = (closed: boolean, w = 2) =>
    source([
      {
        contours: [
          {
            cubics: closed
              ? poly(square(10, 10, 20))
              : poly(
                  [
                    [10, 10],
                    [40, 10],
                  ],
                  false,
                ),
            closed,
          },
        ],
        fillRule: "nonzero",
        fill: false,
        stroke: { width: w, join: "miter", cap: "butt" },
        group: "#ff0000",
      },
    ]);
  it("geschlossen, Standard „füllen“: Fläche des Umrisses", () => {
    expect(srcArea(planImport(d, stroked(true), M1))).toBeCloseTo(400, 9);
  });
  // Versatz auf dem Ganzzahlraster von clipper2 (q = Ausdehnung·2⁻³⁰): Flächenfehler ≲ Umfang·q ≈ 10⁻⁵
  it("als Wand (Gehrung): 2w·(a + b)", () => {
    expect(srcArea(planImport(d, stroked(true), { ...M1, strokeMode: "wall" }))).toBeCloseTo(2 * 2 * 40, 4);
  });
  it("offen: Standard weglassen (Warnung); als Wand L·w", () => {
    const skip = planImport(d, stroked(false), M1);
    expect(skip.shapes).toHaveLength(0);
    expect(skip.warnings.some((w) => w.code === "openStroke")).toBe(true);
    expect(srcArea(planImport(d, stroked(false), { ...M1, openStrokes: "wall" }))).toBeCloseTo(60, 4);
  });
  it("strokeMode skip: geschlossene Striche weglassen", () => {
    expect(planImport(d, stroked(true), { ...M1, strokeMode: "skip" }).shapes).toHaveLength(0);
  });
});

describe("Kommando: ein Undo-Schritt", () => {
  it("Import = ein batch; Undo stellt das Dokument her, Redo dieselben IDs; vorhandene IDs respektiert", () => {
    const base = doc({
      shapes: [shape({ kind: "rect", width: 0.1, height: 0.1 }, { x: 0.5, y: 0.5 }, { id: "path-1" })],
    });
    const p = planImport(
      base,
      source([outline([poly(square(0, 0, 10))]), outline([poly(square(20, 0, 10))], { group: "x" })]),
    );
    const { command, ids } = importCommand(base, p);
    expect(command.type).toBe("batch");
    expect(ids).toHaveLength(2);
    expect(ids).not.toContain("path-1");
    const r = applyCommand(base, command);
    expect(r.doc.shapes.map((s) => s.id)).toEqual(["path-1", ...ids]);
    expect(applyCommand(r.doc, r.inverse).doc).toEqual(base);
    expect(applyCommand(base, command).doc.shapes.map((s) => s.id)).toEqual(r.doc.shapes.map((s) => s.id));
    const b = pathWorldBounds(r.doc.shapes[1]?.geometry as never, r.doc.shapes[1]?.transform as never);
    expect(b.x0).toBeGreaterThanOrEqual(0);
  });
});

describe("imageMatrix: Bild im Feld → dieselbe Lage als Körper", () => {
  it("Viewport-Ecken landen auf den Bildecken (y gespiegelt); gestreckt wie im Feld (preserveAspectRatio none)", () => {
    const m = imageMatrix(
      { x: 10, y: 20, width: 100, height: 50 },
      { x: 0.5, y: 0.3, width: 0.2, height: 0.1 },
    );
    const at = (x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    expect(at(10, 20)[0]).toBeCloseTo(0.4, 14); // links oben
    expect(at(10, 20)[1]).toBeCloseTo(0.35, 14);
    expect(at(110, 70)[0]).toBeCloseTo(0.6, 14); // rechts unten
    expect(at(110, 70)[1]).toBeCloseTo(0.25, 14);
    // Bild doppelt so hoch wie die Datei: anisotrop gestreckt, Ecken bleiben auf den Bildecken
    const n = imageMatrix({ x: 0, y: 0, width: 100, height: 50 }, { x: 0, y: 0, width: 0.2, height: 0.2 });
    expect(n[0]).toBeCloseTo(0.002, 15);
    expect(n[3]).toBeCloseTo(-0.004, 15);
    expect(n[3] * 50 + n[5]).toBeCloseTo(-0.1, 14);
    expect(n[5]).toBeCloseTo(0.1, 14);
  });
});
