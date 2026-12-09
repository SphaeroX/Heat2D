// Messer im Editor (Task_48): Ziehen zeichnet eine gerade Schnittlinie (Umschalt: 15°), Loslassen schneidet
// die betroffenen Körper in genau einem Kommando; die Teile sind danach ausgewählt. Orakel: Teilflächen bei
// bekanntem Maßstab (1000 px/m).
import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { shapeArea } from "../../../../src/core/scene/geometry";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

/** 1000 px/m, Weltursprung bei (0, 400) px. */
const VIEW: View = { scale: 1000, ox: 0, oy: 400 };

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
  return { ctl, host, history, log, sel: () => selected, multi: () => selection };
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

const rect = (id: string, x: number, y: number, extra: Partial<Shape> = {}): Shape => ({
  id,
  name: id,
  geometry: { kind: "rect", width: 0.2, height: 0.2 },
  transform: { x, y, rotation: 0 },
  material: "copper",
  role: { kind: "none" },
  ...extra,
});
const docOf = (shapes: Shape[]): SceneDocument => ({ ...sampleScene(), shapes });

describe("Werkzeug Messer", () => {
  it("Ziehen quer durch ein Rechteck: ein Kommando, zwei Teile, Teile ausgewählt", () => {
    // Rechteck 0,1…0,3 m → Bildschirm x 100…300, y 100…300; Schnitt bei x = 250 px (0,25 m)
    const { ctl, history, log, multi } = setup(docOf([rect("a", 0.2, 0.2)]));
    ctl.setTool("knife");
    ctl.down(P(250, 50));
    ctl.move(P(250, 200));
    expect(ctl.overlay().knife).toEqual({ a: [250, 50], b: [250, 200] });
    ctl.move(P(250, 350));
    ctl.up(P(250, 350));
    expect(log.commits).toHaveLength(1);
    expect(ctl.overlay().knife).toBeNull();
    const parts = history.doc.shapes;
    expect(parts).toHaveLength(2);
    const areas = parts.map(shapeArea).sort((x, y) => x - y);
    expect(areas[0]).toBeCloseTo(0.05 * 0.2, 6);
    expect(areas[1]).toBeCloseTo(0.15 * 0.2, 6);
    expect([...multi()].sort()).toEqual(parts.map((s) => s.id).sort());
    history.undo();
    expect(history.doc.shapes.map((s) => s.id)).toEqual(["a"]);
  });

  it("Klick ohne Ziehen schneidet nicht; Linie daneben meldet „nichts durchtrennt“", () => {
    const { ctl, log } = setup(docOf([rect("a", 0.2, 0.2)]));
    ctl.setTool("knife");
    ctl.down(P(250, 200));
    ctl.up(P(250, 200));
    expect(log.commits).toHaveLength(0);
    drag(ctl, [500, 50], [500, 350]);
    expect(log.commits).toHaveLength(0);
    expect(log.notes).toContain("knife.noCut");
  });

  it("Umschalt rastet die Richtung auf 15°", () => {
    const { ctl } = setup(docOf([]));
    ctl.setTool("knife");
    ctl.down(P(100, 100, { shift: true }));
    ctl.move(P(300, 110, { shift: true }));
    const k = ctl.overlay().knife;
    expect(k?.b[1]).toBeCloseTo(100, 9);
    expect(k?.b[0]).toBeCloseTo(100 + Math.hypot(200, 10), 9);
  });

  it("mit Auswahl nur die ausgewählten Körper; gesperrte bleiben mit Hinweis", () => {
    // b überlappt a; nur a ausgewählt → b bleibt ganz
    const h = setup(docOf([rect("a", 0.2, 0.2), rect("b", 0.2, 0.25)]));
    h.ctl.setTool("knife");
    h.host.setSelection?.(["a"]);
    drag(h.ctl, [250, 0], [250, 400]);
    expect(h.history.doc.shapes.find((s) => s.id === "b")).toBeDefined();
    expect(h.history.doc.shapes).toHaveLength(3);
    const l = setup(docOf([rect("a", 0.2, 0.2, { locked: { size: true } })]));
    l.ctl.setTool("knife");
    drag(l.ctl, [250, 50], [250, 350]);
    expect(l.log.commits).toHaveLength(0);
    expect(l.log.notes).toContain("knife.locked");
  });
});
