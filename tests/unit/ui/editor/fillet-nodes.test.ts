// Ecken abrunden im Editor (Task_74): Knoten-Mehrfachauswahl per Umschalt-Klick im Knotenmodus, Anwendung über
// EditorController.fillet (eine Undo-Stufe, Vorschau ohne Historie, Meldungen bei Begrenzung bzw.
// übersprungenen Ecken). Orakel: Fläche des gefasten Quadrats a² − k·d²/2 (k Ecken), Knotenlagen bei bekanntem
// Maßstab (1000 px/m, Weltursprung bei (0, 400) px).
import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import { pathArea } from "../../../../src/core/scene/path";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };

function setup(doc: SceneDocument) {
  const history = new SceneHistory(doc);
  const log = { previews: [] as (SceneDocument | null)[], commits: [] as Command[], notes: [] as string[] };
  let selected: string | null = null;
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
    },
    notify: (key) => log.notes.push(key),
    newShapeDefaults: (kind) => ({ name: `Neu ${kind}`, material: "copper" }),
  };
  return { ctl: new EditorController(host), history, log, select: (id: string) => host.select(id) };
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

/** Quadrat 0,2 m um (0,2; 0,2) m: Ecken (0,1|0,1) (0,3|0,1) (0,3|0,3) (0,1|0,3) → Pixel (100|300) (300|300) (300|100) (100|100) */
const sq = (): Shape => ({
  id: "polygon-1",
  name: "Q",
  geometry: {
    kind: "polygon",
    points: [
      [-0.1, -0.1],
      [0.1, -0.1],
      [0.1, 0.1],
      [-0.1, 0.1],
    ],
  },
  transform: { x: 0.2, y: 0.2, rotation: 0 },
  material: "copper",
  role: { kind: "none" },
});

const cur = (h: SceneHistory) => h.doc.shapes[0] as Shape;

describe("Knoten-Mehrfachauswahl", () => {
  it("Umschalt-Klick fügt Knoten hinzu bzw. nimmt sie heraus; Klick ohne Umschalt wählt nur einen", () => {
    const { ctl } = setup({ ...sampleScene(), shapes: [sq()] });
    ctl.editNodes("polygon-1");
    click(ctl, 100, 300);
    expect(ctl.nodeSelection.nodes).toEqual([[0, 0]]);
    click(ctl, 300, 300, { shift: true });
    click(ctl, 300, 100, { shift: true });
    expect(ctl.nodeSelection.nodes).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
    ]);
    expect(ctl.overlay().nodes?.selected).toEqual([0, 1, 2]);
    click(ctl, 300, 300, { shift: true });
    expect(ctl.nodeSelection.nodes).toEqual([
      [0, 0],
      [0, 2],
    ]);
    click(ctl, 100, 100);
    expect(ctl.nodeSelection.nodes).toEqual([[0, 3]]);
    expect(ctl.nodeSelection.node).toEqual([0, 3]);
  });

  it("Umschalt-Klick ändert die Geometrie nicht (kein Ziehen, kein Kommando)", () => {
    const { ctl, log } = setup({ ...sampleScene(), shapes: [sq()] });
    ctl.editNodes("polygon-1");
    click(ctl, 100, 300);
    click(ctl, 300, 300, { shift: true });
    expect(log.commits).toHaveLength(0);
  });
});

describe("EditorController.fillet", () => {
  it("Knotenmodus: nur gewählte Knoten, eine Undo-Stufe, Auswahl danach leer", () => {
    const { ctl, history, log } = setup({ ...sampleScene(), shapes: [sq()] });
    ctl.editNodes("polygon-1");
    click(ctl, 100, 300);
    click(ctl, 300, 100, { shift: true });
    const rep = ctl.fillet(0.02, "chamfer");
    expect(rep?.applied).toEqual([0, 2]);
    expect(log.commits).toHaveLength(1);
    const g = cur(history).geometry;
    if (g.kind !== "path") throw new Error(g.kind);
    expect(pathArea(g)).toBeCloseTo(0.04 - 0.02 ** 2, 14);
    expect(ctl.nodeSelection.nodes).toEqual([]);
    expect(ctl.nodeEditId).toBe("polygon-1");
    history.undo();
    expect(cur(history).geometry.kind).toBe("polygon");
  });

  it("ohne Knotenmodus: alle Ecken der gewählten Form; Vorschau ohne Historie", () => {
    const { ctl, history, log, select } = setup({ ...sampleScene(), shapes: [sq()] });
    select("polygon-1");
    expect(ctl.fillet(0.02, "round", true)?.applied).toEqual([0, 1, 2, 3]);
    expect(log.commits).toHaveLength(0);
    const pv = log.previews.at(-1);
    expect(pv?.shapes[0]?.geometry.kind).toBe("path");
    ctl.fillet(0.02, "round");
    expect(log.commits).toHaveLength(1);
    const g = cur(history).geometry;
    if (g.kind !== "path") throw new Error(g.kind);
    const exact = 0.04 - (4 - Math.PI) * 0.02 ** 2;
    expect(pathArea(g) - exact).toBeLessThanOrEqual(2.9e-4 * Math.PI * 0.02 ** 2);
    expect(pathArea(g)).toBeGreaterThanOrEqual(exact);
  });

  it("Meldungen: begrenzt, keine Ecke, gesperrt", () => {
    const { ctl, log, select } = setup({ ...sampleScene(), shapes: [sq()] });
    select("polygon-1");
    ctl.fillet(0.5, "round");
    expect(log.notes).toContain("fillet.limited");
    ctl.fillet(0.01, "round");
    expect(log.notes).toContain("fillet.none");
    expect(log.commits).toHaveLength(1);
    const locked: Shape = { ...sq(), id: "polygon-2", locked: { size: true } };
    const s2 = setup({ ...sampleScene(), shapes: [locked] });
    s2.select("polygon-2");
    expect(s2.ctl.fillet(0.01, "round")).toBeNull();
    expect(s2.log.notes).toContain("lock.locked");
  });
});
