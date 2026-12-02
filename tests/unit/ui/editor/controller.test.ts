import { describe, expect, it } from "vitest";
import { applyCommand, type Command } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import { handlePoints } from "../../../../src/ui/editor/shape-ops";
import { screenToWorld, type View, worldToScreen } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

// Zeiger-Gesten des Editors mit simulierten Pointer-Ereignissen (Bildschirm-Pixel). Orakel: erwartete
// Weltmaße bei bekanntem Maßstab, Kommandos über die Historie (Undo/Redo).

/** 1000 px/m, Weltursprung bei (0, 400) px → Fangraster 1 cm = 10 px. */
const VIEW: View = { scale: 1000, ox: 0, oy: 400 };

function setup(doc: SceneDocument = { ...sampleScene(), shapes: [] }, view: View = VIEW) {
  const history = new SceneHistory(doc);
  const log = { previews: [] as (SceneDocument | null)[], commits: [] as Command[] };
  let selected: string | null = null;
  let v = view;
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => v,
    fitView: () => view,
    setView: (nv) => {
      v = nv;
    },
    preview: (d) => log.previews.push(d),
    commit: (cmd) => {
      log.commits.push(cmd);
      history.execute(cmd);
    },
    selected: () => selected,
    select: (id) => {
      selected = id;
    },
    newShapeDefaults: (kind) => ({ name: `Neu ${kind}`, material: "copper" }),
  };
  const ctl = new EditorController(host);
  return { ctl, history, log, view: () => v, sel: () => selected };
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
  const n = 4;
  for (let k = 1; k <= n; k++) {
    ctl.move(P(from[0] + ((to[0] - from[0]) * k) / n, from[1] + ((to[1] - from[1]) * k) / n, over));
  }
  ctl.up(P(to[0], to[1], over));
}

const onlyShape = (d: SceneDocument) => d.shapes[d.shapes.length - 1] as Shape;

describe("Zeichnen", () => {
  it("Rechteck per Pointer-Ereignissen: Formobjekt mit den erwarteten Weltmaßen, ein Kommando", () => {
    const { ctl, history, log, sel } = setup();
    ctl.setTool("rect");
    // (100, 300) px → (0,1; 0,1) m; (300, 200) px → (0,3; 0,2) m
    drag(ctl, [100, 300], [300, 200]);
    expect(log.commits).toHaveLength(1);
    expect(log.commits[0]?.type).toBe("addShape");
    const s = onlyShape(history.doc);
    expect(s.geometry).toEqual({ kind: "rect", width: 0.2, height: 0.1 });
    expect(s.transform.x).toBeCloseTo(0.2, 12);
    expect(s.transform.y).toBeCloseTo(0.15, 12);
    expect(s.material).toBe("copper");
    expect(s.role).toEqual({ kind: "none" });
    expect(sel()).toBe(s.id);
    expect(ctl.tool).toBe("select");
    // live: Zwischenstände als Vorschau, am Ende keine Vorschau mehr
    expect(log.previews.length).toBeGreaterThan(1);
    expect(log.previews.at(-1)).toBeNull();
    expect(log.previews.at(-2)?.shapes).toHaveLength(1);
  });

  it("Fangraster: Ecken rasten auf 1 cm ein; Alt schaltet das Raster ab", () => {
    const a = setup();
    a.ctl.setTool("ellipse");
    drag(a.ctl, [103, 296], [298, 204]);
    expect(onlyShape(a.history.doc).geometry).toEqual({ kind: "ellipse", width: 0.2, height: 0.1 });
    const b = setup();
    b.ctl.setTool("ellipse");
    drag(b.ctl, [103, 296], [298, 204], { alt: true });
    const g = onlyShape(b.history.doc).geometry;
    if (g.kind !== "ellipse") throw new Error();
    expect(g.width).toBeCloseTo(0.195, 12);
  });

  it("Maße beim Zeichnen werden als Overlay (m) geliefert; Esc bricht ab", () => {
    const { ctl, log } = setup();
    ctl.setTool("rect");
    ctl.down(P(100, 300));
    ctl.move(P(200, 250));
    expect(ctl.overlay().dims?.w).toBeCloseTo(0.1, 12);
    expect(ctl.overlay().dims?.h).toBeCloseTo(0.05, 12);
    ctl.cancel();
    expect(log.commits).toHaveLength(0);
    expect(log.previews.at(-1)).toBeNull();
    expect(ctl.overlay().dims).toBeNull();
  });

  it("Polygon per Klickpunkten, Klick auf den Startpunkt schließt", () => {
    const { ctl, history } = setup();
    ctl.setTool("polygon");
    for (const [x, y] of [
      [100, 300],
      [300, 300],
      [200, 100],
      [102, 298], // nahe Startpunkt → schließen
    ] as const) {
      ctl.down(P(x, y));
      ctl.up(P(x, y));
    }
    const s = onlyShape(history.doc);
    expect(s.geometry.kind).toBe("polygon");
    if (s.geometry.kind === "polygon") expect(s.geometry.points).toHaveLength(3);
    expect(s.transform.x).toBeCloseTo(0.2, 12);
    expect(s.transform.y).toBeCloseTo(0.2, 12);
  });

  it("Polygon: Doppelklick (zweiter Klick am letzten Punkt) schließt, Enter auch", () => {
    const { ctl, history } = setup();
    ctl.setTool("polygon");
    for (const [x, y] of [
      [100, 300],
      [300, 300],
      [200, 100],
      [200, 100],
    ] as const) {
      ctl.down(P(x, y));
      ctl.up(P(x, y));
    }
    expect(history.doc.shapes).toHaveLength(1);
    const b = setup();
    b.ctl.setTool("polygon");
    for (const [x, y] of [
      [100, 300],
      [300, 300],
      [250, 150],
      [150, 100],
    ] as const) {
      b.ctl.down(P(x, y));
      b.ctl.up(P(x, y));
    }
    expect(b.ctl.finishPolygon()).toBe(true);
    const g = onlyShape(b.history.doc).geometry;
    if (g.kind === "polygon") expect(g.points).toHaveLength(4);
  });
});

describe("Auswählen und Transformieren", () => {
  function withShape() {
    const doc = sampleScene();
    const s1 = { ...(doc.shapes[0] as Shape), transform: { x: 0.2, y: 0.2, rotation: 0 } };
    return setup({ ...doc, shapes: [s1] });
  }

  it("Klick wählt aus, Klick ins Leere hebt die Auswahl auf", () => {
    const { ctl, sel } = withShape();
    ctl.down(P(200, 200));
    ctl.up(P(200, 200));
    expect(sel()).toBe("s1");
    ctl.down(P(50, 50));
    ctl.up(P(50, 50));
    expect(sel()).toBeNull();
  });

  it("Verschieben: Vorschau während der Geste, beim Loslassen ein Kommando; Undo/Redo", () => {
    const { ctl, history, log } = withShape();
    drag(ctl, [200, 200], [260, 170]);
    expect(log.commits).toHaveLength(1);
    expect(log.commits[0]?.type).toBe("transformShape");
    const s = onlyShape(history.doc);
    expect(s.transform.x).toBeCloseTo(0.26, 12);
    expect(s.transform.y).toBeCloseTo(0.23, 12);
    expect(log.previews.filter((d) => d !== null).length).toBeGreaterThanOrEqual(3);
    history.undo();
    expect(onlyShape(history.doc).transform.x).toBeCloseTo(0.2, 12);
    history.redo();
    expect(onlyShape(history.doc).transform.x).toBeCloseTo(0.26, 12);
  });

  it("Skalieren am rechten Griff der ausgewählten Form", () => {
    const { ctl, history, view } = withShape();
    ctl.down(P(200, 200));
    ctl.up(P(200, 200));
    const r = worldToScreen(view(), handlePoints(onlyShape(history.doc)).r);
    drag(ctl, [r[0], r[1]], [r[0] + 40, r[1]]);
    const g = onlyShape(history.doc).geometry;
    if (g.kind !== "rect") throw new Error();
    expect(g.width).toBeCloseTo(0.08 + 0.04, 12);
    expect(onlyShape(history.doc).transform.x).toBeCloseTo(0.22, 12);
  });

  it("Drehen außerhalb einer Ecke; Umschalt rastet auf 15°", () => {
    const { ctl, history, view } = withShape();
    ctl.down(P(200, 200));
    ctl.up(P(200, 200));
    const tr = worldToScreen(view(), handlePoints(onlyShape(history.doc)).tr);
    const start: [number, number] = [tr[0] + 8, tr[1] - 8];
    // Ziel: Zeiger 90° weiter um den Mittelpunkt (200, 200)
    const end: [number, number] = [200 - (start[1] - 200), 200 + (start[0] - 200)];
    ctl.down(P(start[0], start[1], { shift: true }));
    ctl.move(P((start[0] + end[0]) / 2, (start[1] + end[1]) / 2 - 20, { shift: true }));
    ctl.move(P(end[0], end[1], { shift: true }));
    ctl.up(P(end[0], end[1], { shift: true }));
    // Bildschirm y nach unten: 90° auf dem Bildschirm im Uhrzeigersinn = −90° in der Welt
    expect(onlyShape(history.doc).transform.rotation).toBeCloseTo(-Math.PI / 2, 12);
  });
});

describe("Ansicht: Hand, Zoom, Touch-Gesten", () => {
  it("Hand verschiebt die Ansicht", () => {
    const { ctl, view } = setup();
    ctl.setTool("hand");
    drag(ctl, [100, 100], [130, 80]);
    expect(view().ox).toBe(30);
    expect(view().oy).toBe(380);
  });

  it("zwei Finger: Pinch zoomt um das Abstandsverhältnis, Mittelpunkt folgt den Fingern", () => {
    const { ctl, view, log } = setup();
    ctl.setTool("rect");
    ctl.down(P(100, 200, { id: 1, type: "touch" }));
    ctl.move(P(110, 200, { id: 1, type: "touch" }));
    ctl.down(P(300, 200, { id: 2, type: "touch" }));
    // Zeichnen wird abgebrochen, sobald der zweite Finger kommt
    expect(log.previews.at(-1)).toBeNull();
    const mid0 = screenToWorld(view(), [205, 200]);
    ctl.move(P(10, 200, { id: 1, type: "touch" }));
    ctl.move(P(400, 210, { id: 2, type: "touch" }));
    expect(view().scale).toBeCloseTo((1000 * 390.128) / 190, 0);
    // Weltpunkt der alten Mitte liegt jetzt unter der neuen Mitte
    const now = worldToScreen(view(), mid0);
    expect(now[0]).toBeCloseTo(205, 6);
    expect(now[1]).toBeCloseTo(205, 6);
    ctl.up(P(10, 200, { id: 1, type: "touch" }));
    ctl.up(P(400, 210, { id: 2, type: "touch" }));
    expect(log.commits).toHaveLength(0);
  });

  it("Mausrad zoomt am Zeiger", () => {
    const { ctl, view } = setup();
    const w = screenToWorld(view(), [250, 150]);
    ctl.wheel(250, 150, -100);
    expect(view().scale).toBeGreaterThan(1000);
    const back = worldToScreen(view(), w);
    expect(back[0]).toBeCloseTo(250, 9);
    expect(back[1]).toBeCloseTo(150, 9);
  });
});

void applyCommand;
