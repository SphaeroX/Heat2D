import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

// Bugfix (E2E „Touch … Pinch zoomt“, seit Release 1.1.0): Zwei Finger drehen nur eine Form, die schon
// vor der Geste ausgewählt war (docs/design.md, Task_27). Setzt der erste Finger auf eine nicht ausgewählte
// Form, wählt er sie zwar an, die Zwei-Finger-Geste bleibt aber Pinch-Zoom der Ansicht.

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };

function setup(shapes: Shape[], selected: string[]) {
  const doc: SceneDocument = { ...sampleScene(), shapes };
  const history = new SceneHistory(doc);
  const commits: Command[] = [];
  const views: View[] = [];
  let view = VIEW;
  let selection = [...selected];
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => view,
    fitView: () => VIEW,
    setView: (v) => {
      view = v;
      views.push(v);
    },
    preview: () => {},
    commit: (cmd) => {
      commits.push(cmd);
      history.execute(cmd);
    },
    selected: () => selection.at(-1) ?? null,
    select: (id) => {
      selection = id ? [id] : [];
    },
    selection: () => selection,
    setSelection: (ids) => {
      selection = [...ids];
    },
    newShapeDefaults: () => ({ name: "Neu", material: "copper" }),
    notify: () => {},
  };
  return { ctl: new EditorController(host), history, commits, views, view: () => view };
}

/** Rechteck 80 × 40 mm um (x; 0,2) m = Bildschirm (1000·x, 200) */
const rect = (id: string, x: number): Shape => ({
  id,
  name: id,
  geometry: { kind: "rect", width: 0.08, height: 0.04 },
  transform: { x, y: 0.2, rotation: 0 },
  material: "copper",
  role: { kind: "none" },
});
const T = (id: number, x: number, y: number): PointerInput => ({ id, x, y, type: "touch" });

function pinchOn(ctl: EditorController) {
  // beide Finger auf Form „a“ (Mitte 200, 200), auseinander auf den doppelten Abstand
  ctl.down(T(1, 185, 200));
  ctl.down(T(2, 215, 200));
  ctl.move(T(1, 170, 200));
  ctl.move(T(2, 230, 200));
  ctl.up(T(1, 170, 200));
  ctl.up(T(2, 230, 200));
}

describe("Zwei Finger auf einer vorher nicht ausgewählten Form", () => {
  it("ohne Auswahl: Pinch zoomt die Ansicht, die Form wird nicht gedreht", () => {
    const s = setup([rect("a", 0.2)], []);
    pinchOn(s.ctl);
    expect(s.commits).toHaveLength(0);
    expect(s.history.doc.shapes[0]?.transform.rotation).toBe(0);
    expect(s.view().scale).toBeCloseTo(2000, 9);
  });

  it("andere Form ausgewählt: Pinch zoomt die Ansicht, keine Drehung", () => {
    const s = setup([rect("a", 0.2), rect("b", 0.35)], ["b"]);
    pinchOn(s.ctl);
    expect(s.commits).toHaveLength(0);
    for (const sh of s.history.doc.shapes) expect(sh.transform.rotation).toBe(0);
    expect(s.view().scale).toBeCloseTo(2000, 9);
  });
});
