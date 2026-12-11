// Objektfang im Editor (Task_49) und Feinschliff der Zeichenwerkzeuge: simulierte Pointer-Ereignisse bei
// 1000 px/m (Fangraster 1 cm = 10 px). Orakel: von Hand gerechnete Kanten; „bündig“ = gleicher Zahlenwert.
import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { shapeArea, shapeBounds } from "../../../../src/core/scene/geometry";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import { shapeTarget } from "../../../../src/ui/editor/object-snap";
import { handlePoints } from "../../../../src/ui/editor/shape-ops";
import { type View, worldToScreen } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

/** 1000 px/m, Weltursprung bei (0, 400) px → Fangraster 1 cm = 10 px. */
const VIEW: View = { scale: 1000, ox: 0, oy: 400 };

function setup(shapes: Shape[] = []) {
  const doc: SceneDocument = { ...sampleScene(), domain: { width: 1, height: 1 }, shapes };
  const history = new SceneHistory(doc);
  const log = { previews: [] as (SceneDocument | null)[], commits: [] as Command[], notes: [] as string[] };
  let selected: string | null = null;
  let selection: string[] = [];
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => VIEW,
    fitView: () => VIEW,
    setView: () => {},
    preview: (d) => log.previews.push(d),
    commit: (cmd) => {
      log.commits.push(cmd);
      history.execute(cmd);
    },
    selected: () => selected,
    select: (id) => {
      selected = id;
      selection = id ? [id] : [];
    },
    selection: () => selection,
    setSelection: (ids) => {
      selection = [...ids];
      selected = ids[ids.length - 1] ?? null;
    },
    notify: (key) => log.notes.push(key),
    newShapeDefaults: (kind) => ({ name: `Neu ${kind}`, material: "copper" }),
  };
  const ctl = new EditorController(host);
  return { ctl, host, history, log, sel: () => selected };
}

const P = (x: number, y: number, over: Partial<PointerInput> = {}): PointerInput => ({
  id: 1,
  x,
  y,
  type: "mouse",
  ...over,
});

function drag(
  ctl: EditorController,
  from: [number, number],
  to: [number, number],
  over: Partial<PointerInput> = {},
) {
  ctl.down(P(from[0], from[1], over));
  for (let k = 1; k <= 4; k++)
    ctl.move(P(from[0] + ((to[0] - from[0]) * k) / 4, from[1] + ((to[1] - from[1]) * k) / 4, over));
  ctl.up(P(to[0], to[1], over));
}

const rect = (id: string, x: number, y: number, w: number, h: number, extra: Partial<Shape> = {}): Shape => ({
  id,
  name: id,
  geometry: { kind: "rect", width: w, height: h },
  transform: { x, y, rotation: 0 },
  material: "copper",
  role: { kind: "none" },
  ...extra,
});
const box = (s: Shape) => shapeBounds(s);
const byId = (d: SceneDocument, id: string) => d.shapes.find((s) => s.id === id) as Shape;
const S = (x: number, y: number) => worldToScreen(VIEW, [x, y]);

// A liegt neben dem Raster: rechte Kante x = 0,1233 m (123,3 px), y 0,04 … 0,06
const A = rect("a", 0.1033, 0.05, 0.04, 0.02);

describe("Objektfang in den Gesten", () => {
  it("Zeiger genau auf einem Rasterpunkt: das Raster gewinnt (bestehendes Verhalten bleibt)", () => {
    const { ctl, history } = setup([A]);
    ctl.setTool("rect");
    drag(ctl, [120, 250], [200, 200]); // x = 0,12 exakt auf dem Raster, 3,3 px neben der Kante von A
    const s = history.doc.shapes.at(-1) as Shape;
    expect(box(s).x0).toBeCloseTo(0.12, 12);
    const B = rect("b", 0.3, 0.3, 0.02, 0.02); // x0 = 0,29
    const t = setup([A, B]);
    const [cx, cy] = S(0.3, 0.3);
    drag(t.ctl, [cx, cy], [cx - 170, cy]); // Versatz genau −0,17 m (Raster) → x0 = 0,12, 3,3 px neben A
    expect(box(byId(t.history.doc, "b")).x0).toBeCloseTo(0.12, 12);
  });

  it("Rechteck neben A aufziehen: linke Kante exakt auf der rechten Kante von A (vor dem Raster)", () => {
    const { ctl, history } = setup([A]);
    ctl.setTool("rect");
    drag(ctl, [126, 250], [200, 200]); // Start 2,7 px rechts der Kante (Raster gäbe 0,13)
    const s = history.doc.shapes.at(-1) as Shape;
    expect(s.id).not.toBe("a");
    expect(box(s).x0).toBe(box(A).x1);
    expect(box(s).x1).toBeCloseTo(0.2, 12); // nicht gefangene Ecke auf dem Raster
  });

  it("Verschieben rastet an: linke Kante von B auf der rechten Kante von A", () => {
    const B = rect("b", 0.3, 0.3, 0.02, 0.02); // x0 = 0,29
    const { ctl, history } = setup([A, B]);
    const [cx, cy] = S(0.3, 0.3);
    drag(ctl, [cx, cy], [cx - 162.7, cy]); // Rohlage x0 = 0,1273 (4 px neben A)
    expect(box(byId(history.doc, "b")).x0).toBe(box(A).x1);
  });

  it("Skalieren am linken Griff rastet an", () => {
    const B = rect("b", 0.3, 0.05, 0.02, 0.02);
    const { ctl, history, host } = setup([A, B]);
    host.select("b");
    const l = S(...handlePoints(B).l);
    drag(ctl, l, [126, l[1]]);
    const b = byId(history.doc, "b");
    expect(box(b).x0).toBe(box(A).x1);
    expect(box(b).x1).toBeCloseTo(0.31, 12);
  });

  it("Alt schaltet Objektfang und Raster ab", () => {
    const { ctl, history } = setup([A]);
    ctl.setTool("rect");
    drag(ctl, [126, 250], [200, 200], { alt: true });
    expect(box(history.doc.shapes.at(-1) as Shape).x0).toBeCloseTo(0.126, 12);
  });

  it("Schalter aus: nur das Fangraster", () => {
    const { ctl, history } = setup([A]);
    ctl.objectSnap = false;
    ctl.setTool("rect");
    drag(ctl, [126, 250], [200, 200]);
    expect(box(history.doc.shapes.at(-1) as Shape).x0).toBeCloseTo(0.13, 12);
  });

  it("Overlay meldet Hilfslinien während der Geste und null danach", () => {
    const B = rect("b", 0.3, 0.3, 0.02, 0.02);
    const { ctl } = setup([A, B]);
    const [cx, cy] = S(0.3, 0.3);
    ctl.down(P(cx, cy));
    ctl.move(P(cx - 80, cy));
    ctl.move(P(cx - 162.7, cy));
    const ov = ctl.overlay().snap;
    expect(ov?.lines.length).toBeGreaterThan(0);
    // Hilfslinie senkrecht bei x = 123,3 px
    expect(ov?.lines.some(([a, b]) => Math.abs(a[0] - 123.3) < 1e-6 && Math.abs(b[0] - 123.3) < 1e-6)).toBe(
      true,
    );
    ctl.up(P(cx - 162.7, cy));
    expect(ctl.overlay().snap).toBeNull();
  });

  it("Polygonpunkte rasten auf Knoten (Ecke von A) mit Fangpunkt-Marker", () => {
    const { ctl } = setup([A]);
    ctl.setTool("polygon");
    const c = S(box(A).x1, box(A).y1);
    ctl.move(P(c[0] + 2, c[1] + 3));
    expect(ctl.overlay().snap?.point).not.toBeNull();
    ctl.down(P(c[0] + 2, c[1] + 3));
    ctl.up(P(c[0] + 2, c[1] + 3));
    const pts = ctl.overlay().polygon?.points ?? [];
    expect(pts[0]?.[0]).toBeCloseTo(c[0], 9);
    expect(pts[0]?.[1]).toBeCloseTo(c[1], 9);
  });

  it("Messer: Endpunkte rasten auf gegenüberliegende Ecken → zwei gleich große Dreiecke", () => {
    const R = rect("r", 0.25, 0.25, 0.1, 0.1); // Ecken (0,2 | 0,2) … (0,3 | 0,3)
    const { ctl, history } = setup([R]);
    ctl.setTool("knife");
    const a = S(0.2, 0.3);
    const b = S(0.3, 0.2);
    drag(ctl, [a[0] + 3, a[1] - 2], [b[0] - 2, b[1] + 3]);
    expect(history.doc.shapes).toHaveLength(2);
    for (const s of history.doc.shapes) expect(shapeArea(s)).toBeCloseTo(0.005, 6);
  });

  it("gesperrte Formen sind Fangziel und bleiben unverändert", () => {
    const L = rect("a", 0.1033, 0.05, 0.04, 0.02, { locked: { position: true, size: true } });
    const B = rect("b", 0.3, 0.3, 0.02, 0.02);
    const { ctl, history } = setup([L, B]);
    const [cx, cy] = S(0.3, 0.3);
    drag(ctl, [cx, cy], [cx - 162.7, cy]);
    expect(box(byId(history.doc, "b")).x0).toBe(box(L).x1);
    expect(byId(history.doc, "a")).toEqual(L);
  });

  it("Fangziele einer Form: Rechteck hat 4 Knoten und 4 gerade Kanten", () => {
    const t = shapeTarget(A);
    expect(t.nodes).toHaveLength(4);
    expect(t.edges).toHaveLength(4);
  });
});

describe("Feinschliff der Zeichenwerkzeuge", () => {
  it("1. Esc bricht Verschieben und Skalieren ab: Vorschau weg, kein Kommando", () => {
    const B = rect("b", 0.3, 0.3, 0.02, 0.02);
    const { ctl, log, history, host } = setup([B]);
    const [cx, cy] = S(0.3, 0.3);
    ctl.down(P(cx, cy));
    ctl.move(P(cx + 40, cy));
    expect(ctl.cancel()).toBe(true);
    ctl.up(P(cx + 40, cy));
    host.select("b");
    const r = S(...handlePoints(B).r);
    ctl.down(P(r[0], r[1]));
    ctl.move(P(r[0] + 30, r[1]));
    expect(ctl.cancel()).toBe(true);
    ctl.up(P(r[0] + 30, r[1]));
    expect(log.commits).toHaveLength(0);
    expect(log.previews.at(-1)).toBeNull();
    expect(byId(history.doc, "b")).toEqual(B);
    expect(ctl.overlay().snap).toBeNull();
    expect(ctl.overlay().dims).toBeNull();
    expect(ctl.overlay().offset).toBeNull();
  });

  it("2. Pfeiltasten: Auswahl um eine Fangweite (Umschalt zehn), ein Kommando je Druck, gesperrte bleiben", () => {
    const B = rect("b", 0.3, 0.3, 0.02, 0.02);
    const C = rect("c", 0.5, 0.5, 0.02, 0.02);
    const L = rect("l", 0.7, 0.7, 0.02, 0.02, { locked: { position: true } });
    const { ctl, host, history, log } = setup([B, C, L]);
    host.setSelection?.(["b", "c", "l"]);
    expect(ctl.nudgeSelection(1, 0)).toBe(true);
    expect(log.commits).toHaveLength(1);
    expect(byId(history.doc, "b").transform.x).toBeCloseTo(0.31, 12);
    expect(byId(history.doc, "c").transform.x).toBeCloseTo(0.51, 12);
    expect(byId(history.doc, "l").transform.x).toBe(0.7);
    expect(log.notes).toContain("lock.locked");
    expect(ctl.nudgeSelection(0, -10)).toBe(true);
    expect(log.commits).toHaveLength(2);
    expect(byId(history.doc, "b").transform.y).toBeCloseTo(0.2, 12);
    history.undo();
    expect(byId(history.doc, "b").transform.y).toBe(0.3);
  });

  it("3. Polygon: Rücktaste entfernt den letzten Punkt; Umschalt rastet das Segment auf 15°", () => {
    const { ctl } = setup();
    ctl.setTool("polygon");
    const click = (x: number, y: number, over: Partial<PointerInput> = {}) => {
      ctl.down(P(x, y, over));
      ctl.up(P(x, y, over));
    };
    click(100, 300); // (0,1 | 0,1)
    click(200, 290, { shift: true }); // 5,7° → 0°, Länge 0,1005 → 0,1 (Raster)
    let pts = ctl.overlay().polygon?.points ?? [];
    expect(pts).toHaveLength(2);
    expect(pts[1]?.[0]).toBeCloseTo(200, 9);
    expect(pts[1]?.[1]).toBeCloseTo(300, 9);
    click(200 + 72, 300 - 68, { shift: true }); // ≈ 43° → 45°, Länge 0,099 → 0,1
    pts = ctl.overlay().polygon?.points ?? [];
    expect(pts[2]?.[0]).toBeCloseTo(200 + 100 * Math.SQRT1_2, 6);
    expect(pts[2]?.[1]).toBeCloseTo(300 - 100 * Math.SQRT1_2, 6);
    expect(ctl.removeLastPoint()).toBe(true);
    expect(ctl.overlay().polygon?.points).toHaveLength(2);
  });

  it("4. Maß-Chip beim Verschieben: Versatz Δx/Δy (m), danach weg", () => {
    const B = rect("b", 0.3, 0.3, 0.02, 0.02);
    const { ctl } = setup([B]);
    const [cx, cy] = S(0.3, 0.3);
    ctl.down(P(cx, cy));
    ctl.move(P(cx + 25, cy));
    ctl.move(P(cx + 50, cy + 20));
    const o = ctl.overlay().offset;
    expect(o?.dx).toBeCloseTo(0.05, 12);
    expect(o?.dy).toBeCloseTo(-0.02, 12);
    ctl.up(P(cx + 50, cy + 20));
    expect(ctl.overlay().offset).toBeNull();
  });

  it("5. Rechteck/Ellipse: Strg zieht aus der Mitte auf", () => {
    const { ctl, history } = setup();
    ctl.setTool("ellipse");
    drag(ctl, [200, 200], [250, 230], { ctrl: true }); // Mitte (0,2 | 0,2), Ecke (0,25 | 0,17)
    const s = history.doc.shapes.at(-1) as Shape;
    expect(s.transform.x).toBeCloseTo(0.2, 12);
    expect(s.transform.y).toBeCloseTo(0.2, 12);
    expect(s.geometry).toEqual({ kind: "ellipse", width: 0.1, height: 0.06 });
  });
});
