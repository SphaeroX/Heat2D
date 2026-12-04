import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { localToWorld } from "../../../../src/core/scene/geometry";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { SceneDocument, Shape, ShapeLock } from "../../../../src/core/scene/types";
import {
  EditorController,
  type EditorHost,
  type PointerInput,
  ROTATE_HANDLE_PX,
} from "../../../../src/ui/editor/controller";
import { handlePoints } from "../../../../src/ui/editor/shape-ops";
import { type View, worldToScreen } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

// Task_27 im Editor-Controller: Drehgriff, Drehpunkt, Tastatur/Menü, Zwei-Finger-Drehen, Spiegeln,
// Sperren. Orakel: bekannte Weltlagen (1000 px/m), eine Undo-Stufe je Geste.

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };

function setup(shapes: Shape[]) {
  const doc: SceneDocument = { ...sampleScene(), shapes };
  const history = new SceneHistory(doc);
  const log = { commits: [] as Command[], notes: [] as string[] };
  let selection: string[] = [];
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
    selected: () => selection.at(-1) ?? null,
    select: (id) => {
      selection = id ? [id] : [];
    },
    selection: () => selection,
    setSelection: (ids) => {
      selection = [...ids];
    },
    newShapeDefaults: () => ({ name: "Neu", material: "copper" }),
    notify: (k) => log.notes.push(k),
  };
  return { ctl: new EditorController(host), history, log, select: (...ids: string[]) => (selection = ids) };
}

/** Rechteck 80 × 40 mm um (0,2; 0,2) m = Bildschirm (200, 200) */
const rect = (id = "a", locked?: ShapeLock, x = 0.2, y = 0.2): Shape => ({
  id,
  name: id,
  geometry: { kind: "rect", width: 0.08, height: 0.04 },
  transform: { x, y, rotation: 0 },
  material: "copper",
  role: { kind: "none" },
  ...(locked ? { locked } : {}),
});
const tri = (locked?: ShapeLock): Shape => ({
  ...rect("t", locked),
  geometry: {
    kind: "polygon",
    points: [
      [-0.02, -0.02],
      [0.03, -0.02],
      [-0.02, 0.02],
    ],
  },
});
const P = (x: number, y: number, over: Partial<PointerInput> = {}): PointerInput => ({
  id: 1,
  x,
  y,
  type: "mouse",
  ...over,
});
function drag(ctl: EditorController, from: number[], to: number[], over: Partial<PointerInput> = {}) {
  ctl.down(P(from[0] as number, from[1] as number, over));
  for (let k = 1; k <= 4; k++)
    ctl.move(
      P(
        (from[0] as number) + (((to[0] as number) - (from[0] as number)) * k) / 4,
        (from[1] as number) + (((to[1] as number) - (from[1] as number)) * k) / 4,
        over,
      ),
    );
  ctl.up(P(to[0] as number, to[1] as number, over));
}
const shape = (h: SceneHistory, id = "a") => h.doc.shapes.find((s) => s.id === id) as Shape;

describe("Drehgriff und Drehpunkt", () => {
  it("Drehgriff über der oberen Kante: Ziehen dreht um die Position, Winkel-Chip, eine Undo-Stufe", () => {
    const { ctl, history, log, select } = setup([rect()]);
    select("a");
    // Griff 24 px über der oberen Kantenmitte (200, 180)
    const hx = 200;
    const hy = 180 - ROTATE_HANDLE_PX;
    ctl.down(P(hx, hy, { shift: true }));
    ctl.move(P(230, 170, { shift: true }));
    expect(ctl.overlay().angle).not.toBeNull();
    // 90° im Uhrzeigersinn auf dem Bildschirm: (200, 156) → (244, 200)
    ctl.move(P(200 + (200 - hy), 200, { shift: true }));
    expect(ctl.overlay().angle?.deg).toBeCloseTo(-90, 9);
    ctl.up(P(200 + (200 - hy), 200, { shift: true }));
    expect(log.commits).toHaveLength(1);
    expect(shape(history).transform.rotation).toBeCloseTo(-Math.PI / 2, 12);
    expect(shape(history).transform.x).toBe(0.2);
    expect(ctl.overlay().angle).toBeNull();
    history.undo();
    expect(shape(history).transform.rotation).toBe(0);
  });

  it("Drehpunkt-Marker ziehen rastet auf eine Ecke; Drehen hält die Ecke fest", () => {
    const { ctl, history, select } = setup([rect()]);
    select("a");
    expect(ctl.overlay().pivot).toEqual([200, 200]);
    // ohne Alt verschiebt Ziehen an der Mitte die Form (wie vor Task_27), nicht den Marker
    drag(ctl, [200, 200], [210, 200]);
    expect(history.doc.shapes[0]?.transform.x).toBeCloseTo(0.21, 12);
    history.undo();
    // mit Alt: Marker zur linken oberen Ecke (160, 180), knapp daneben losgelassen → rastet
    drag(ctl, [200, 200], [162, 182], { alt: true });
    expect(ctl.overlay().pivot?.[0]).toBeCloseTo(160, 9);
    expect(ctl.overlay().pivot?.[1]).toBeCloseTo(180, 9);
    expect(history.doc.shapes[0]?.transform.x).toBe(0.2); // Marker verschieben ändert die Form nicht
    const corner = handlePoints(shape(history)).tl;
    ctl.rotateSelection(Math.PI / 2);
    const s = shape(history);
    expect(s.transform.rotation).toBeCloseTo(Math.PI / 2, 12);
    // die Ecke, die vorher tl war (lokal (−0,04; 0,02)), liegt noch an derselben Stelle
    const now = localToWorld(s.transform, [-0.04, 0.02]);
    expect(now[0]).toBeCloseTo(corner[0], 12);
    expect(now[1]).toBeCloseTo(corner[1], 12);
  });

  it("Mehrfachauswahl: gemeinsame Drehung um die Mitte der gemeinsamen Hülle, ein Kommando", () => {
    const { ctl, history, log, select } = setup([rect("a"), rect("b", undefined, 0.3, 0.2)]);
    select("a", "b");
    ctl.rotateSelection(Math.PI);
    expect(log.commits).toHaveLength(1);
    expect(shape(history, "a").transform.x).toBeCloseTo(0.3, 12);
    expect(shape(history, "b").transform.x).toBeCloseTo(0.2, 12);
    expect(Math.abs(shape(history, "a").transform.rotation)).toBeCloseTo(Math.PI, 12);
  });

  it("Zwei Finger auf der ausgewählten Form drehen sie (statt zu zoomen), eine Undo-Stufe", () => {
    const { ctl, history, log, select } = setup([rect()]);
    select("a");
    const T = { type: "touch" as const };
    ctl.down(P(185, 200, { ...T, id: 1 }));
    ctl.down(P(215, 200, { ...T, id: 2 }));
    // Finger um die Mitte 90° im Uhrzeigersinn (Bildschirm) drehen
    ctl.move(P(200, 185, { ...T, id: 1 }));
    ctl.move(P(200, 215, { ...T, id: 2 }));
    ctl.up(P(200, 185, { ...T, id: 1 }));
    ctl.up(P(200, 215, { ...T, id: 2 }));
    expect(log.commits).toHaveLength(1);
    expect(shape(history).transform.rotation).toBeCloseTo(-Math.PI / 2, 12);
  });

  it("Spiegeln an der senkrechten Achse durch den Drehpunkt", () => {
    const { ctl, history, select } = setup([tri()]);
    select("t");
    ctl.flipSelection("h");
    const s = shape(history, "t");
    const p = localToWorld(s.transform, [0.03, 0.02]); // gespiegelte Spitze (0,23; 0,18) → (0,17; 0,18)
    expect(p[0]).toBeCloseTo(0.17, 12);
    expect(p[1]).toBeCloseTo(0.18, 12);
  });
});

describe("Sperren im Editor", () => {
  it("Größe gesperrt: kein Skaliergriff (Ziehen an der Kante verschiebt), Drehen erlaubt", () => {
    const { ctl, history, select } = setup([rect("a", { size: true })]);
    select("a");
    const r = worldToScreen(VIEW, handlePoints(shape(history)).r);
    drag(ctl, r, [r[0] + 40, r[1]]);
    const g = shape(history).geometry as { width: number };
    expect(g.width).toBe(0.08);
    ctl.rotateSelection(Math.PI / 12);
    expect(shape(history).transform.rotation).toBeCloseTo(Math.PI / 12, 12);
    expect(ctl.overlay().locked).toEqual({ size: true, position: false, rotation: false });
  });

  it("Lage gesperrt: Ziehen verschiebt nicht, Drehpunkt bleibt die Position", () => {
    const { ctl, history, log, select } = setup([rect("a", { position: true })]);
    select("a");
    drag(ctl, [200, 200], [260, 170]);
    expect(log.commits).toHaveLength(0);
    expect(shape(history).transform.x).toBe(0.2);
    expect(log.notes).toContain("lock.locked");
  });

  it("Drehung gesperrt: kein Drehgriff, Tastatur-Drehen abgewiesen; alles gesperrt: kein Spiegeln, keine Knoten", () => {
    const a = setup([rect("a", { rotation: true })]);
    a.select("a");
    expect(a.ctl.overlay().pivot).toBeNull();
    drag(a.ctl, [200, 180 - ROTATE_HANDLE_PX], [244, 200]);
    expect(shape(a.history).transform.rotation).toBe(0);
    a.select("a"); // der Klick neben die Form hat die Auswahl aufgehoben
    a.ctl.rotateSelection(Math.PI / 2);
    expect(shape(a.history).transform.rotation).toBe(0);
    expect(a.log.notes).toContain("lock.locked");

    const b = setup([tri({ size: true, position: true, rotation: true })]);
    b.select("t");
    b.ctl.flipSelection("v");
    expect(b.log.commits).toHaveLength(0);
    expect(b.ctl.editNodes("t")).toBe(false);
  });
});
