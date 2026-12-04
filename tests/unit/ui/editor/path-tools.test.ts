// Werkzeuge für Pfadformen im Editor (Task_23): Spline (Zeichenstift-Konvention), Freihand, Knotenmodus,
// Mehrfachauswahl per Umschalt-Klick. Orakel: Weltlage der Knoten bei bekanntem Maßstab, Fläche der
// gezeichneten Kreisspur (π r²), Kommandos über die Historie (genau eine Undo-Stufe je Geste).
import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { localToWorld } from "../../../../src/core/scene/geometry";
import { SceneHistory } from "../../../../src/core/scene/history";
import { pathArea, toPath, validatePath } from "../../../../src/core/scene/path";
import type { PathNode, SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

/** 1000 px/m, Weltursprung bei (0, 400) px. */
const VIEW: View = { scale: 1000, ox: 0, oy: 400 };
const W = (x: number, y: number): [number, number] => [x / 1000, (400 - y) / 1000];

function setup(doc: SceneDocument = { ...sampleScene(), shapes: [] }) {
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
  return { ctl, history, log, sel: () => selected, multi: () => selection };
}

const P = (x: number, y: number, over: Partial<PointerInput> = {}): PointerInput => ({
  id: 1,
  x,
  y,
  type: "mouse",
  ...over,
});

function click(ctl: EditorController, x: number, y: number, over: Partial<PointerInput> = {}) {
  ctl.down(P(x, y, over));
  ctl.up(P(x, y, over));
}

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

const last = (d: SceneDocument) => d.shapes[d.shapes.length - 1] as Shape;

function worldNodes(s: Shape): [number, number][] {
  if (s.geometry.kind !== "path") throw new Error(`kein Pfad: ${s.geometry.kind}`);
  return (s.geometry.contours[0] as PathNode[]).map((n) => localToWorld(s.transform, [n[0], n[1]]));
}

function shape(id: string, geometry: Shape["geometry"], x = 0.2, y = 0.2): Shape {
  return {
    id,
    name: id,
    geometry,
    transform: { x, y, rotation: 0 },
    material: "copper",
    role: { kind: "none" },
  };
}

describe("Spline-Werkzeug", () => {
  it("Klicks setzen Eckknoten, Klick auf den Startknoten schließt: ein Kommando, Pfad in Weltlage", () => {
    const { ctl, history, log, sel } = setup();
    ctl.setTool("spline");
    for (const [x, y] of [
      [100, 300],
      [300, 300],
      [200, 100],
    ] as const)
      click(ctl, x, y);
    expect(ctl.overlay().spline?.nodes).toHaveLength(3);
    click(ctl, 102, 298);
    expect(log.commits).toHaveLength(1);
    const s = last(history.doc);
    expect(s.geometry.kind).toBe("path");
    const w = worldNodes(s);
    const want = [W(100, 300), W(300, 300), W(200, 100)];
    w.forEach((p, i) => {
      expect(p[0]).toBeCloseTo((want[i] as number[])[0] as number, 12);
      expect(p[1]).toBeCloseTo((want[i] as number[])[1] as number, 12);
    });
    expect(sel()).toBe(s.id);
    expect(ctl.tool).toBe("select");
    expect(ctl.overlay().spline).toBeNull();
  });

  it("Ziehen setzt einen glatten Knoten mit symmetrischen Griffen (Zugrichtung = Ausgangsgriff)", () => {
    const { ctl, history } = setup();
    ctl.setTool("spline");
    drag(ctl, [100, 300], [150, 300]);
    click(ctl, 300, 300);
    click(ctl, 200, 100);
    expect(ctl.finishPolygon()).toBe(true);
    const s = last(history.doc);
    if (s.geometry.kind !== "path") throw new Error();
    const n0 = s.geometry.contours[0]?.[0] as PathNode;
    expect(n0).toHaveLength(6);
    expect(n0[2]).toBeCloseTo(-0.05, 12);
    expect(n0[3]).toBeCloseTo(0, 12);
    expect(n0[4]).toBeCloseTo(0.05, 12);
    expect(n0[5]).toBeCloseTo(0, 12);
  });

  it("Rücktaste entfernt den letzten Knoten, Esc bricht ohne Kommando ab, zwei Eckknoten schließen nicht", () => {
    const { ctl, log } = setup();
    ctl.setTool("spline");
    click(ctl, 100, 300);
    click(ctl, 300, 300);
    expect(ctl.finishPolygon()).toBe(false);
    click(ctl, 200, 100);
    expect(ctl.removeLastPoint()).toBe(true);
    expect(ctl.overlay().spline?.nodes).toHaveLength(2);
    expect(ctl.cancel()).toBe(true);
    expect(log.commits).toHaveLength(0);
    expect(ctl.overlay().spline).toBeNull();
  });
});

describe("Freihand-Werkzeug", () => {
  function circleStroke(ctl: EditorController, type: PointerInput["type"]) {
    const cx = 300;
    const cy = 200;
    const r = 100;
    ctl.down(P(cx + r, cy, { type }));
    for (let i = 1; i <= 200; i++) {
      const a = (2 * Math.PI * i) / 200;
      ctl.move(P(cx + r * Math.cos(a), cy + r * Math.sin(a), { type }));
    }
    ctl.up(P(cx + r, cy, { type }));
  }

  it("Kreisspur per Maus und Touch: genau ein Körper und eine Undo-Stufe, Fläche ≈ π r²", () => {
    for (const type of ["mouse", "touch"] as const) {
      const { ctl, history, log } = setup();
      ctl.setTool("freehand");
      circleStroke(ctl, type);
      expect(log.commits).toHaveLength(1);
      const s = last(history.doc);
      expect(s.geometry.kind).toBe("path");
      expect(Math.abs(pathArea(toPath(s.geometry)) / (Math.PI * 0.1 * 0.1) - 1)).toBeLessThan(0.01);
      expect(ctl.overlay().stroke).toBeNull();
      history.undo();
      expect(history.doc.shapes).toHaveLength(0);
    }
  });

  it("Spur während des Zeichnens im Overlay; Acht wird abgewiesen (kein Kommando, Hinweis)", () => {
    const { ctl, log } = setup();
    ctl.setTool("freehand");
    ctl.down(P(300, 200));
    for (let i = 1; i < 200; i++) {
      const t = (2 * Math.PI * i) / 200;
      ctl.move(P(300 + 150 * Math.sin(t), 200 + 80 * Math.sin(2 * t)));
    }
    expect(ctl.overlay().stroke?.length).toBeGreaterThan(100);
    ctl.up(P(300, 200));
    expect(log.commits).toHaveLength(0);
    expect(log.notes).toEqual(["freehand.selfIntersection"]);
  });
});

describe("Knotenmodus", () => {
  const tri = () =>
    shape("polygon-1", {
      kind: "polygon",
      points: [
        [-0.1, -0.1],
        [0.1, -0.1],
        [0, 0.1],
      ],
    });

  it("Doppelklick auf ein Polygon öffnet den Knotenmodus; Knoten ziehen = ein updateShape, bleibt Polygon", () => {
    const { ctl, history, log } = setup({ ...sampleScene(), shapes: [tri()] });
    ctl.doubleClick(P(200, 200));
    expect(ctl.nodeEditId).toBe("polygon-1");
    expect(ctl.overlay().nodes?.points).toHaveLength(3);
    // Knoten (0,1; 0,1) m liegt bei (100, 300) px
    drag(ctl, [100, 300], [80, 320]);
    expect(log.commits).toHaveLength(1);
    const g = last(history.doc).geometry;
    expect(g.kind).toBe("polygon");
    if (g.kind === "polygon") {
      expect(g.points[0]?.[0]).toBeCloseTo(-0.12, 12);
      expect(g.points[0]?.[1]).toBeCloseTo(-0.12, 12);
    }
    history.undo();
    expect(history.doc.shapes[0]).toEqual(tri());
    expect(ctl.cancel()).toBe(true);
    expect(ctl.nodeEditId).toBeNull();
  });

  it("Doppelklick auf eine Kante fügt einen Knoten ein; Knoten löschen; Kante krümmen macht einen Pfad", () => {
    const { ctl, history, log } = setup({ ...sampleScene(), shapes: [tri()] });
    ctl.editNodes("polygon-1");
    // Mitte der Unterkante: (0,2; 0,1) m → (200, 300) px
    ctl.doubleClick(P(200, 300));
    expect(log.commits).toHaveLength(1);
    let g = last(history.doc).geometry;
    expect(g.kind === "polygon" && g.points.length).toBe(4);
    // Knoten anklicken und löschen
    click(ctl, 200, 300);
    expect(ctl.deleteActiveNode()).toBe(true);
    g = last(history.doc).geometry;
    expect(g.kind === "polygon" && g.points.length).toBe(3);
    // Kante anklicken und krümmen
    click(ctl, 150, 300);
    expect(ctl.toggleActiveSegment()).toBe(true);
    g = last(history.doc).geometry;
    expect(g.kind).toBe("path");
    expect(log.commits).toHaveLength(3);
  });

  it("Griff ziehen ändert die Kurve (eine Undo-Stufe); Selbstüberschneidung wird nicht übernommen", () => {
    const blob = shape("path-1", {
      kind: "path",
      contours: [
        [
          [-0.1, 0, 0, -0.05, 0, 0.05],
          [0, 0.1, -0.05, 0, 0.05, 0],
          [0.1, 0, 0, 0.05, 0, -0.05],
          [0, -0.1, 0.05, 0, -0.05, 0],
        ],
      ],
    });
    const { ctl, history, log } = setup({ ...sampleScene(), shapes: [blob] });
    ctl.editNodes("path-1");
    // Ausgangsgriff des ersten Knotens: lokal (−0,1; 0,05) → Welt (0,1; 0,25) → (100, 150) px
    drag(ctl, [100, 150], [100, 120]);
    expect(log.commits).toHaveLength(1);
    const g = last(history.doc).geometry;
    if (g.kind !== "path") throw new Error();
    const n0 = g.contours[0]?.[0] as PathNode;
    expect(n0[5]).toBeCloseTo(0.08, 12);
    expect(n0[3]).toBeCloseTo(-0.08, 12); // gekoppelt (symmetrisch)
    // oberen Knoten (0,2; 0,3) m rechts unter den rechten Knoten ziehen → Selbstüberschneidung
    drag(ctl, [200, 100], [400, 250]);
    const g2 = last(history.doc).geometry;
    if (g2.kind !== "path") throw new Error();
    expect(validatePath(g2)).toBeNull();
    const top = g2.contours[0]?.[1] as PathNode;
    expect(Math.hypot(top[0] - 0.2, top[1] + 0.05)).toBeGreaterThan(0.01);
  });
});

describe("Mehrfachauswahl", () => {
  it("Umschalt-Klick fügt hinzu und entfernt wieder", () => {
    const a = shape("rect-1", { kind: "rect", width: 0.1, height: 0.1 }, 0.1, 0.1);
    const b = shape("rect-2", { kind: "rect", width: 0.1, height: 0.1 }, 0.3, 0.1);
    const { ctl, multi, sel } = setup({ ...sampleScene(), shapes: [a, b] });
    click(ctl, 100, 300);
    expect(multi()).toEqual(["rect-1"]);
    click(ctl, 300, 300, { shift: true });
    expect(multi()).toEqual(["rect-1", "rect-2"]);
    click(ctl, 100, 300, { shift: true });
    expect(multi()).toEqual(["rect-2"]);
    expect(sel()).toBe("rect-2");
  });
});
