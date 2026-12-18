// Kontur glätten im Editor (Task_80): EditorController.smoothShape – Vorschau ohne Historie (Inspector-Regler),
// Anwenden als genau ein Kommando (eine Undo-Stufe), gesperrte Form nur mit Hinweis. Orakel: gezacktes Quadrat
// 0,2 m (Zacken ± 2 mm) → 4 Strecken, Fläche ≤ Toleranz × Umfang neben a²; Undo stellt das Polygon her.
import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import { pathArea } from "../../../../src/core/scene/path";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost } from "../../../../src/ui/editor/controller";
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

/** Quadrat 0,2 m um (0,2; 0,2) m, Rand alle 2 mm, Zacken ± 2 mm quer zur Kante */
function jaggedSquare(locked = false): Shape {
  const pts: [number, number][] = [];
  const c: [number, number][] = [
    [-0.1, -0.1],
    [0.1, -0.1],
    [0.1, 0.1],
    [-0.1, 0.1],
  ];
  let k = 0;
  for (let e = 0; e < 4; e++) {
    const [ax, ay] = c[e] as [number, number];
    const [bx, by] = c[(e + 1) % 4] as [number, number];
    const nx = (by - ay) / 0.2;
    const ny = -(bx - ax) / 0.2;
    for (let i = 0; i < 100; i++) {
      const z = i === 0 ? 0 : (k++ % 2 === 0 ? 1 : -1) * 0.002;
      pts.push([ax + ((bx - ax) * i) / 100 + nx * z, ay + ((by - ay) * i) / 100 + ny * z]);
    }
  }
  return {
    id: "polygon-1",
    name: "Q",
    geometry: { kind: "polygon", points: pts },
    transform: { x: 0.2, y: 0.2, rotation: 0 },
    material: "copper",
    role: { kind: "none" },
    ...(locked ? { locked: { size: true } } : {}),
  };
}

describe("EditorController.smoothShape", () => {
  it("Vorschau ohne Historie, Anwenden = ein Kommando: 4 Strecken, Fläche ≤ tol × Umfang neben a²; Undo stellt her", () => {
    const shape = jaggedSquare();
    const { ctl, history, log, select } = setup({ ...sampleScene(), shapes: [shape] });
    select("polygon-1");
    const pv = ctl.smoothShape(0.005, true, true);
    expect(pv).toEqual({ nodes: 4 });
    expect(log.commits).toHaveLength(0);
    expect(log.previews.at(-1)).not.toBeNull();
    const r = ctl.smoothShape(0.005, true, false);
    expect(r).toEqual({ nodes: 4 });
    expect(log.commits).toHaveLength(1);
    const s = history.doc.shapes[0] as Shape;
    if (s.geometry.kind !== "path") throw new Error("kein Pfad");
    expect(Math.abs(pathArea(s.geometry) - 0.04)).toBeLessThanOrEqual(0.005 * 0.8);
    history.undo();
    expect(history.doc.shapes[0]).toEqual(shape);
  });

  it("gesperrte Form: kein Kommando, Hinweis lock.locked; ohne Auswahl null", () => {
    const { ctl, log, select } = setup({ ...sampleScene(), shapes: [jaggedSquare(true)] });
    expect(ctl.smoothShape(0.005, true, false)).toBeNull();
    select("polygon-1");
    expect(ctl.smoothShape(0.005, true, false)).toBeNull();
    expect(log.commits).toHaveLength(0);
    expect(log.notes).toContain("lock.locked");
  });
});
