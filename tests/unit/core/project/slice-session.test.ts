// Task_53: Sitzung – ganzes Projekt ersetzen ohne fremde Historien zu verlieren (Serie anlegen/zurücknehmen) und
// „Schnitt neu legen“ mit Herkunft im selben Undo-Schritt.
import { describe, expect, it } from "vitest";
import { projectFromScene } from "../../../../src/core/project/project";
import { ProjectSession } from "../../../../src/core/project/session";
import { MESH_SLICE_KIND, type MeshSliceOrigin } from "../../../../src/core/project/slice-origin";
import type { Command } from "../../../../src/core/scene/commands";
import { sampleScene } from "../scene/fixtures";

const move = (x: number): Command => ({ type: "transformShape", id: "s1", transform: { x } });
const origin = (position: number): MeshSliceOrigin => ({
  kind: MESH_SLICE_KIND,
  model: { name: "m.stl", checksum: "0123456789abcdef" },
  axis: "z",
  position,
  unit: 0.001,
  matrix: [1, 0, 0, 1, 0, 0],
  shapes: ["s1"],
});

describe("ProjectSession – Task_53", () => {
  it("replaceProject behält Historien unveränderter Varianten, meldet einen Wechsel nur bei neuer aktiver Szene", () => {
    const s = new ProjectSession(projectFromScene(sampleScene()));
    s.execute(move(0.06));
    const before = s.project;
    const switched: boolean[] = [];
    s.subscribe((_d, sw) => switched.push(sw));
    const extra = { ...before.cases[0], id: "C2", name: "B" } as (typeof before.cases)[0];
    s.replaceProject({ ...before, cases: [...before.cases, extra] });
    expect(s.project.cases).toHaveLength(2);
    expect(s.canUndo).toBe(true); // Historie von A blieb
    expect(switched).toEqual([]);
    s.replaceProject({ ...s.project, active: "C2" });
    expect(s.activeId).toBe("C2");
    expect(switched).toEqual([true]);
  });

  it("executeWithOrigin: Undo/Redo setzen die Herkunft mit zurück bzw. wieder", () => {
    const p = projectFromScene(sampleScene());
    const s = new ProjectSession({
      ...p,
      cases: [{ ...(p.cases[0] as (typeof p.cases)[0]), origin: origin(3) }],
    });
    s.executeWithOrigin(move(0.07), origin(9));
    expect(s.project.cases[0]?.origin).toEqual(origin(9));
    expect(s.doc.shapes[0]?.transform.x).toBe(0.07);
    s.undo();
    expect(s.project.cases[0]?.origin).toEqual(origin(3));
    expect(s.doc.shapes[0]?.transform.x).toBe(0.1);
    s.redo();
    expect(s.project.cases[0]?.origin).toEqual(origin(9));
    // gewöhnliche Bearbeitung danach lässt die Herkunft stehen
    s.execute(move(0.08));
    s.undo();
    expect(s.project.cases[0]?.origin).toEqual(origin(9));
  });
});
