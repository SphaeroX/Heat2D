import { describe, expect, it } from "vitest";
import { SceneHistory } from "../../../../src/core/scene/history";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import { shortcutFor } from "../../../../src/ui/editor/shortcuts";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

// Task_35: Werkzeug „Wärme“ (Wärmetropfer). Orakel: Weltkoordinaten bei bekanntem Maßstab (1000 px/m),
// Umschalt = kühlen, Loslassen/Abbruch beendet den Tropfer, keine Kommandos (nicht in der Undo-Historie).

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };

function setup() {
  const history = new SceneHistory(sampleScene());
  const calls: ({ at: [number, number]; cool: boolean } | null)[] = [];
  let commits = 0;
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => VIEW,
    fitView: () => VIEW,
    setView: () => {},
    preview: () => {},
    commit: () => {
      commits++;
    },
    selected: () => null,
    select: () => {},
    newShapeDefaults: (kind) => ({ name: kind, material: "copper" }),
    heatBrush: (b) => calls.push(b ? { at: [b.at[0], b.at[1]], cool: b.cool } : null),
    brushRadius: () => 0.01,
  };
  const ctl = new EditorController(host);
  ctl.setTool("heat");
  return { ctl, calls, commits: () => commits };
}

const P = (x: number, y: number, over: Partial<PointerInput> = {}): PointerInput => ({
  id: 1,
  x,
  y,
  type: "mouse",
  ...over,
});

describe("Werkzeug Wärme", () => {
  it("Drücken und Ziehen setzt den Tropfer an der Weltposition, Loslassen beendet; kein Kommando", () => {
    const { ctl, calls, commits } = setup();
    ctl.down(P(50, 350));
    ctl.move(P(80, 340));
    ctl.up(P(80, 340));
    expect(calls).toEqual([{ at: [0.05, 0.05], cool: false }, { at: [0.08, 0.06], cool: false }, null]);
    expect(commits()).toBe(0);
  });

  it("Umschalt kühlt; Touch und Stift wie Maus; Abbruch beendet", () => {
    const { ctl, calls } = setup();
    ctl.down(P(50, 350, { shift: true, type: "touch" }));
    expect(calls[0]).toEqual({ at: [0.05, 0.05], cool: true });
    ctl.cancel();
    expect(calls[1]).toBeNull();
    ctl.down(P(60, 350, { type: "pen" }));
    expect(calls[2]).toEqual({ at: [0.06, 0.05], cool: false });
  });

  it("Kreis im Overlay (Bildschirm, Radius in px), Cursor Fadenkreuz, Taste W", () => {
    const { ctl } = setup();
    expect(ctl.overlay().brush).toBeNull();
    ctl.down(P(50, 350, { shift: true }));
    expect(ctl.overlay().brush).toEqual({ at: [50, 350], r: 10, cool: true });
    expect(ctl.cursorAt(P(50, 350))).toBe("crosshair");
    ctl.up(P(50, 350));
    expect(ctl.overlay().brush).toBeNull();
    expect(shortcutFor({ key: "w", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false })).toEqual(
      {
        kind: "tool",
        tool: "heat",
      },
    );
  });
});
