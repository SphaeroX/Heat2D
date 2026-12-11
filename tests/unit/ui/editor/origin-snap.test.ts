// Task_51: Geisterkonturen der Ursprungsvariante als Fangziele – ein verschobener Körper rastet beim
// Zurückziehen exakt (bitgleich) auf seiner Ursprungslage ein. 1000 px/m wie object-snap-tool.test.ts.
import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import { type View, worldToScreen } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };
const S = (x: number, y: number) => worldToScreen(VIEW, [x, y]);
const P = (x: number, y: number, over: Partial<PointerInput> = {}): PointerInput => ({
  id: 1,
  x,
  y,
  type: "mouse",
  ...over,
});

const body = (x: number, y: number): Shape => ({
  id: "b",
  name: "b",
  geometry: { kind: "rect", width: 0.0412, height: 0.0177 },
  transform: { x, y, rotation: 0.3 },
  material: "copper",
  role: { kind: "none" },
});
/** Ursprungslage neben jedem Raster */
const ORIGIN = body(0.1033, 0.0517);

function setup(ghosts: () => readonly Shape[]) {
  const doc: SceneDocument = { ...sampleScene(), domain: { width: 1, height: 1 }, shapes: [body(0.3, 0.2)] };
  const history = new SceneHistory(doc);
  const commits: Command[] = [];
  let selected: string | null = null;
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => VIEW,
    fitView: () => VIEW,
    setView: () => {},
    preview: () => {},
    commit: (cmd) => {
      commits.push(cmd);
      history.execute(cmd);
    },
    selected: () => selected,
    select: (id) => {
      selected = id;
    },
    newShapeDefaults: (kind) => ({ name: kind, material: "copper" }),
    ghosts,
  };
  return { ctl: new EditorController(host), history, commits };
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

const moved = (h: SceneHistory) => (h.doc.shapes[0] as Shape).transform;

describe("Fang an der Ursprungslage (Task_51)", () => {
  it("Zurückziehen bis auf wenige px → Lage exakt die des Ursprungs (toBe), ein Kommando", () => {
    const { ctl, history, commits } = setup(() => [ORIGIN]);
    const from = S(0.3, 0.2);
    const to = S(0.1033, 0.0517);
    drag(ctl, from, [to[0] + 2.5, to[1] - 1.5]);
    expect(commits).toHaveLength(1);
    expect(moved(history).x).toBe(0.1033);
    expect(moved(history).y).toBe(0.0517);
    expect(moved(history).rotation).toBe(0.3);
  });

  it("ohne Überlagerung (keine Geister) kein Fang an der Ursprungslage", () => {
    const { ctl, history } = setup(() => []);
    const from = S(0.3, 0.2);
    const to = S(0.1033, 0.0517);
    drag(ctl, from, [to[0] + 2.5, to[1] - 1.5]);
    expect(moved(history).x).not.toBe(0.1033);
  });

  it("Alt schaltet den Fang aus; weit weg kein Fang", () => {
    let r = setup(() => [ORIGIN]);
    const from = S(0.3, 0.2);
    const to = S(0.1033, 0.0517);
    drag(r.ctl, from, [to[0] + 2.5, to[1] - 1.5], { alt: true });
    expect(moved(r.history).x).not.toBe(0.1033);
    r = setup(() => [ORIGIN]);
    drag(r.ctl, from, [to[0] + 40, to[1] - 30]);
    expect(moved(r.history).x).not.toBe(0.1033);
  });

  it("Geisterkonturen sind auch allgemeine Fangziele (Kante eines anderen Ursprungskörpers)", () => {
    const other: Shape = { ...body(0.5, 0.5), id: "g", transform: { x: 0.5, y: 0.5, rotation: 0 } };
    const { ctl, history } = setup(() => [other]);
    // Körper b (ungedreht wäre einfacher; hier gedreht) – Ziel: Zeichnen eines Rechtecks rastet an der Geisterkante
    ctl.setTool("rect");
    const edge = 0.5 + 0.0412 / 2; // rechte Kante des Geists, neben dem Raster
    const a = S(edge, 0.45);
    drag(ctl, [a[0] + 2, a[1]], [a[0] + 80, a[1] - 60]);
    const drawn = history.doc.shapes[history.doc.shapes.length - 1] as Shape;
    expect(drawn.id).not.toBe("b");
    const g = drawn.geometry as { width: number };
    expect(drawn.transform.x - g.width / 2).toBeCloseTo(edge, 12);
  });
});
