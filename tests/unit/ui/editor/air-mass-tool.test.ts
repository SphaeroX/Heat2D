// Task_59: Werkzeug „Luftmasse“ (Taste A). Aufziehen wie ein Rechteck; die Form besteht aus dem strömenden Fluid,
// liegt unter allen Körpern (Position 0), hat die Anfangstemperatur der Szene und ist nach dem Loslassen ausgewählt.
// Genau ein Kommando (eine Undo-Stufe). Ohne Fluid in der Szene: Hinweis statt Form.
import { describe, expect, it } from "vitest";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import { shortcutFor } from "../../../../src/ui/editor/shortcuts";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };

function setup(doc: SceneDocument = sampleScene()) {
  const history = new SceneHistory(doc);
  let selected: string | null = null;
  const notes: string[] = [];
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => VIEW,
    fitView: () => VIEW,
    setView: () => {},
    preview: () => {},
    commit: (c) => {
      history.execute(c);
    },
    selected: () => selected,
    select: (id) => {
      selected = id;
    },
    newShapeDefaults: (kind) => ({ name: kind, material: "copper" }),
    notify: (k) => notes.push(k),
  };
  const ctl = new EditorController(host);
  ctl.setTool("airMass");
  return { ctl, history, selected: () => selected, notes };
}

const P = (x: number, y: number, over: Partial<PointerInput> = {}): PointerInput => ({
  id: 1,
  x,
  y,
  type: "mouse",
  ...over,
});

describe("Werkzeug Luftmasse", () => {
  it("Aufziehen legt eine Luftmasse unter alle Körper, ein Undo-Schritt, danach ausgewählt", () => {
    const { ctl, history, selected } = setup();
    const before = history.doc;
    const n = before.shapes.length;
    ctl.down(P(20, 380));
    ctl.move(P(60, 360));
    ctl.move(P(120, 330));
    ctl.up(P(120, 330));
    const doc = history.doc;
    expect(doc.shapes).toHaveLength(n + 1);
    const am = doc.shapes[0];
    expect(am?.material).toBe("air");
    expect(am?.initialTemperature).toBe(before.initialTemperature);
    expect(am?.geometry).toEqual({ kind: "rect", width: 0.1, height: 0.05 });
    expect(selected()).toBe(am?.id);
    expect(ctl.tool).toBe("select");
    history.undo();
    expect(history.doc).toEqual(before);
  });

  it("ohne Fluid in der Szene: keine Form, Hinweis", () => {
    const d = sampleScene();
    const solid: SceneDocument = {
      ...d,
      background: { material: "copper" },
      materials: { copper: d.materials.copper as never },
      shapes: [],
    };
    const { ctl, history, notes } = setup(solid);
    ctl.down(P(20, 380));
    ctl.move(P(120, 330));
    ctl.up(P(120, 330));
    expect(history.doc.shapes).toHaveLength(0);
    expect(notes).toContain("airMass.noFluid");
  });

  it("Taste A, Fadenkreuz", () => {
    const { ctl } = setup();
    expect(ctl.cursorAt(P(10, 10))).toBe("crosshair");
    expect(shortcutFor({ key: "a", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false })).toEqual(
      {
        kind: "tool",
        tool: "airMass",
      },
    );
  });
});
