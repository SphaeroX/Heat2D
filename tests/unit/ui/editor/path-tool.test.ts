// Pfad-Werkzeug (Task_72): Linie und Spline in einem offenen Umriss mischen und schließen. P startet im Modus
// Linie, B im Modus Spline; setSegmentMode/toggleSegmentMode wechseln den Modus des nächsten Abschnitts,
// P ↔ B behält den Umriss. Orakel: Weltlage der Klickpunkte bei bekanntem Maßstab, Kontur =
// buildMixedContour der Punkte (gegen Strecken/Tangenten/fitSpline in tests/unit/core/scene/mixed-path.test.ts
// geprüft), Formtyp polygon bzw. path, Kommandos über die Historie.
import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import type { FitPoint } from "../../../../src/core/scene/fit-spline";
import { localToWorld } from "../../../../src/core/scene/geometry";
import { SceneHistory } from "../../../../src/core/scene/history";
import { buildMixedContour, type SegmentKind } from "../../../../src/core/scene/mixed-path";
import type { Annotation, PathNode, SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

/** 1000 px/m, Weltursprung bei (0, 400) px. */
const VIEW: View = { scale: 1000, ox: 0, oy: 400 };
const W = (x: number, y: number): [number, number] => [x / 1000, (400 - y) / 1000];

function setup(tool: "polygon" | "spline" = "polygon", doc?: SceneDocument) {
  const history = new SceneHistory(doc ?? ({ ...sampleScene(), shapes: [] } as SceneDocument));
  const log = { commits: [] as Command[], notes: [] as string[], annots: [] as (string | null)[] };
  let selected: string | null = null;
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => VIEW,
    fitView: () => VIEW,
    setView: () => {},
    preview: () => {},
    commit: (cmd) => {
      log.commits.push(cmd);
      history.execute(cmd);
    },
    selected: () => selected,
    select: (id) => {
      selected = id;
    },
    notify: (key) => log.notes.push(key),
    selectAnnotation: (id) => log.annots.push(id),
    selectedAnnotation: () => null,
    newShapeDefaults: (kind) => ({ name: `Neu ${kind}`, material: "copper" }),
  };
  const ctl = new EditorController(host);
  ctl.setTool(tool);
  return { ctl, history, log };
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
const last = (d: SceneDocument) => d.shapes[d.shapes.length - 1] as Shape;
function worldContour(s: Shape): PathNode[] {
  if (s.geometry.kind !== "path") throw new Error(`kein Pfad: ${s.geometry.kind}`);
  return (s.geometry.contours[0] as PathNode[]).map((n) => {
    const [x, y] = localToWorld(s.transform, [n[0], n[1]]);
    return n.length === 6 ? [x, y, n[2], n[3], n[4], n[5]] : [x, y];
  });
}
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
const fp = (x: number, y: number, corner = false): FitPoint => {
  const [wx, wy] = W(x, y);
  return corner ? { x: wx, y: wy, corner } : { x: wx, y: wy };
};

// Auto-Silhouette: Unterboden als Linie, Front/Dach/Heck als Spline, am Start schließen
const FLOOR: [number, number][] = [
  [100, 300],
  [400, 300],
];
const ROOF: [number, number][] = [
  [420, 220],
  [300, 120],
  [150, 150],
];

describe("Pfad-Werkzeug: Linie und Spline mischen", () => {
  it("P startet im Modus Linie, B im Modus Spline", () => {
    expect(setup("polygon").ctl.segmentMode).toBe("line");
    expect(setup("spline").ctl.segmentMode).toBe("spline");
  });

  it("Linie → S → Spline-Punkte → Klick auf den Start: eine Pfadform, Kontur = buildMixedContour", () => {
    const { ctl, history, log } = setup();
    for (const [x, y] of FLOOR) click(ctl, x, y);
    ctl.setSegmentMode("spline");
    expect(ctl.segmentMode).toBe("spline");
    for (const [x, y] of ROOF) click(ctl, x, y);
    expect(log.commits).toHaveLength(0);
    click(ctl, 101, 301);
    expect(log.commits).toHaveLength(1);
    const s = last(history.doc);
    expect(s.geometry.kind).toBe("path");
    const pts = [...FLOOR, ...ROOF].map(([x, y]) => fp(x, y));
    const segs: SegmentKind[] = ["line", "spline", "spline", "spline", "spline"];
    const c = worldContour(s);
    expect(c).toHaveLength(5);
    expectNodes(c, buildMixedContour(pts, segs, true));
    // Unterboden exakt gerade: Griffe null an der Strecke
    expect((c[0] as PathNode).length === 2 || (c[0] as PathNode).slice(4).every((v) => v === 0)).toBe(true);
    expect(ctl.tool).toBe("select");
    expect(ctl.overlay().spline).toBeNull();
  });

  it("Spline → L → Linie, Enter schließt mit dem aktuellen Modus (Linie)", () => {
    const { ctl, history } = setup("spline");
    for (const [x, y] of [...ROOF].reverse()) click(ctl, x, y);
    ctl.setSegmentMode("line");
    click(ctl, 400, 300);
    click(ctl, 100, 300);
    expect(ctl.finishPolygon()).toBe(true);
    const pts = [...[...ROOF].reverse(), [400, 300], [100, 300]].map(([x, y]) =>
      fp(x as number, y as number),
    );
    const segs: SegmentKind[] = ["spline", "spline", "line", "line", "line"];
    expectNodes(worldContour(last(history.doc)), buildMixedContour(pts, segs, true));
  });

  it("nur Linien bleiben ein Polygon", () => {
    const { ctl, history } = setup();
    for (const [x, y] of [...FLOOR, [250, 120]] as [number, number][]) click(ctl, x, y);
    click(ctl, 100, 300);
    expect(last(history.doc).geometry.kind).toBe("polygon");
  });

  it("Tab-Umschalter wechselt den Modus; Umschalt beim Wechsel zu Spline = glatter Übergang (Standard Knick)", () => {
    const { ctl, history } = setup();
    for (const [x, y] of FLOOR) click(ctl, x, y);
    ctl.toggleSegmentMode();
    expect(ctl.segmentMode).toBe("spline");
    ctl.toggleSegmentMode();
    expect(ctl.segmentMode).toBe("line");
    ctl.setSegmentMode("spline", true);
    for (const [x, y] of ROOF) click(ctl, x, y);
    expect(ctl.finishPolygon()).toBe(true);
    const pts = [fp(100, 300), { ...fp(400, 300), smooth: true }, ...ROOF.map(([x, y]) => fp(x, y))];
    expectNodes(
      worldContour(last(history.doc)),
      buildMixedContour(pts, ["line", "spline", "spline", "spline", "spline"], true),
    );
  });

  it("Standard Knick; Umschalt+Klick auf dem letzten Spline-Punkt vor der Linie = glatter Übergang", () => {
    for (const shift of [false, true]) {
      const { ctl, history } = setup("spline");
      click(ctl, 150, 150);
      click(ctl, 300, 120);
      click(ctl, 420, 220, { shift });
      ctl.setSegmentMode("line");
      click(ctl, 400, 300);
      click(ctl, 100, 300);
      expect(ctl.finishPolygon()).toBe(true);
      const j = shift ? { ...fp(420, 220), smooth: true } : fp(420, 220);
      const pts = [fp(150, 150), fp(300, 120), j, fp(400, 300), fp(100, 300)];
      const c = worldContour(last(history.doc));
      expectNodes(c, buildMixedContour(pts, ["spline", "spline", "line", "line", "line"], true));
      // Eingangsgriff an (420|220) parallel zur folgenden Linie nur bei Umschalt
      const n = c[2] as PathNode;
      const [lx, ly] = [W(400, 300)[0] - W(420, 220)[0], W(400, 300)[1] - W(420, 220)[1]];
      const [ix, iy] = [n[2] as number, n[3] as number];
      const sin = Math.abs(ix * ly - iy * lx) / Math.hypot(ix, iy) / Math.hypot(lx, ly);
      if (shift) expect(sin).toBeLessThan(1e-9);
      else expect(sin).toBeGreaterThan(1e-3);
    }
  });

  it("Rücktaste über einen Moduswechsel hinweg", () => {
    const { ctl, history } = setup();
    for (const [x, y] of FLOOR) click(ctl, x, y);
    ctl.setSegmentMode("spline");
    click(ctl, 420, 220);
    expect(ctl.overlay().spline?.nodes).toHaveLength(3);
    expect(ctl.removeLastPoint()).toBe(true);
    ctl.setSegmentMode("line");
    expect(ctl.overlay().polygon?.points).toHaveLength(2);
    click(ctl, 250, 120);
    click(ctl, 100, 300);
    expect(last(history.doc).geometry.kind).toBe("polygon");
  });

  it("Wechsel P → B behält die Punkte (Modus Spline), B → P zurück zu Linie", () => {
    const { ctl, history } = setup();
    for (const [x, y] of FLOOR) click(ctl, x, y);
    ctl.setTool("spline");
    expect(ctl.tool).toBe("spline");
    expect(ctl.segmentMode).toBe("spline");
    expect(ctl.busy).toBe(true);
    for (const [x, y] of ROOF.slice(0, 2)) click(ctl, x, y);
    ctl.setTool("polygon");
    expect(ctl.segmentMode).toBe("line");
    click(ctl, 150, 150);
    click(ctl, 101, 301);
    const pts = [...FLOOR, ...ROOF].map(([x, y]) => fp(x, y));
    expectNodes(
      worldContour(last(history.doc)),
      buildMixedContour(pts, ["line", "spline", "spline", "line", "line"], true),
    );
  });

  it("Esc verwirft den gemischten Umriss; anderes Werkzeug verwirft ihn ebenfalls", () => {
    const { ctl, log } = setup();
    for (const [x, y] of FLOOR) click(ctl, x, y);
    ctl.setSegmentMode("spline");
    click(ctl, 420, 220);
    expect(ctl.cancel()).toBe(true);
    expect(ctl.busy).toBe(false);
    expect(ctl.overlay().spline).toBeNull();
    expect(ctl.overlay().polygon).toBeNull();
    for (const [x, y] of FLOOR) click(ctl, x, y);
    ctl.setTool("rect");
    expect(ctl.busy).toBe(false);
    expect(log.commits).toHaveLength(0);
  });

  it("Vorschau: Linienpunkte eckig, Spline-Punkte rund, Zeiger mit Abschnitt im aktuellen Modus", () => {
    const { ctl } = setup();
    for (const [x, y] of FLOOR) click(ctl, x, y);
    ctl.setSegmentMode("spline");
    click(ctl, 420, 220);
    ctl.move(P(300, 120));
    const ov = ctl.overlay().spline;
    expect(ov?.nodes.map((n) => n.corner)).toEqual([true, true, false]);
    expect(ov?.d.match(/C/g)).toHaveLength(3);
    expect(ov?.closed).toBe(false);
    ctl.move(P(101, 301));
    expect(ctl.overlay().spline?.closed).toBe(true);
  });

  it("zu wenige Punkte für eine gemischte Form: Hinweis, nichts übernommen", () => {
    const { ctl, log } = setup();
    click(ctl, 100, 300);
    ctl.setSegmentMode("spline");
    click(ctl, 300, 300);
    expect(ctl.finishPolygon()).toBe(false);
    expect(log.notes).toEqual(["spline.tooFew"]);
    expect(log.commits).toHaveLength(0);
  });

  it("ohne offenen Umriss ändert setSegmentMode nur den Startmodus", () => {
    const { ctl } = setup();
    ctl.setSegmentMode("spline");
    expect(ctl.busy).toBe(false);
    click(ctl, 100, 300);
    click(ctl, 300, 320);
    click(ctl, 330, 120);
    expect(ctl.overlay().spline?.nodes.every((n) => !n.corner)).toBe(true);
  });
});

describe("Pfad-Werkzeug über einer Bildvorlage (Nachzeichnen)", () => {
  /** Bild über fast das ganze Zeichenfeld; Ecke absichtlich neben dem Raster (0,0517 m) */
  const image = (layer: "front" | "back"): Annotation => ({
    id: "B1",
    kind: "image",
    src: "clipart:sun",
    x: 0.0517,
    y: 0.0517,
    width: 0.45,
    height: 0.33,
    layer,
  });

  for (const layer of ["front", "back"] as const) {
    it(`Bild „${layer}“: Klicks setzen Punkte, Doppelklick schließt, Bild unverändert und nicht ausgewählt`, () => {
      const img = image(layer);
      const { ctl, history, log } = setup("polygon", { ...sampleScene(), shapes: [], annotations: [img] });
      for (const [x, y] of FLOOR) click(ctl, x, y);
      ctl.setSegmentMode("spline");
      for (const [x, y] of ROOF.slice(0, 2)) click(ctl, x, y);
      ctl.doubleClick(P(300, 120));
      expect(log.commits).toHaveLength(1);
      expect(last(history.doc).geometry.kind).toBe("path");
      expect(worldContour(last(history.doc))).toHaveLength(4);
      expect(history.doc.annotations).toEqual([img]);
      expect(log.annots.filter((a) => a !== null)).toEqual([]);
    });
  }

  it("Objektfang rastet nicht an Bildrändern", () => {
    const img = image("front");
    const { ctl, history } = setup("polygon", { ...sampleScene(), shapes: [], annotations: [img] });
    // knapp neben der Bildecke (0,0517 | 0,0517) → (51,7 px | 348,3 px)
    click(ctl, 53, 347);
    click(ctl, 300, 340);
    click(ctl, 200, 150);
    expect(ctl.finishPolygon()).toBe(true);
    const s = last(history.doc);
    if (s.geometry.kind !== "polygon") throw new Error("kein Polygon");
    const first = localToWorld(s.transform, s.geometry.points[0] as [number, number]);
    expect(Math.abs(first[0] - 0.0517)).toBeGreaterThan(1e-6);
    expect(Math.abs(first[1] - 0.0517)).toBeGreaterThan(1e-6);
  });
});
