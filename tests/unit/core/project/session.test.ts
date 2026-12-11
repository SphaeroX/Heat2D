// Task_50: Sitzung mit Varianten – je Variante eine eigene Undo-Historie, Wechsel ohne Vermischung.
import { describe, expect, it } from "vitest";
import { projectFromScene } from "../../../../src/core/project/project";
import { ProjectSession } from "../../../../src/core/project/session";
import type { Command } from "../../../../src/core/scene/commands";
import { sampleScene } from "../scene/fixtures";

const move = (x: number): Command => ({ type: "transformShape", id: "s1", transform: { x } });

describe("ProjectSession", () => {
  it("verhält sich wie SceneHistory für die aktive Variante", () => {
    const s = new ProjectSession(projectFromScene(sampleScene()));
    expect(s.doc).toEqual(sampleScene());
    expect(s.canUndo).toBe(false);
    s.execute(move(0.07));
    expect(s.doc.shapes[0]?.transform.x).toBe(0.07);
    expect(s.canUndo).toBe(true);
    expect(s.undo()).toBe(true);
    expect(s.doc.shapes[0]?.transform.x).toBe(0.1);
    expect(s.redo()).toBe(true);
    expect(s.project.cases[0]?.scene).toBe(s.doc);
  });

  it("Wechsel A → B → A: A unverändert, Undo in A wirkt nur auf A, Historie von B bleibt erhalten", () => {
    const s = new ProjectSession(projectFromScene(sampleScene()));
    s.execute(move(0.06)); // A: 0.1 → 0.06
    const b = s.addCase({ from: "C1" });
    expect(s.select(b)).toBe(true);
    expect(s.activeId).toBe("C2");
    expect(s.canUndo).toBe(false); // B hat eine eigene (leere) Historie
    s.execute(move(0.15)); // B: 0.06 → 0.15
    const docB = s.doc;
    s.select("C1");
    expect(s.doc.shapes[0]?.transform.x).toBe(0.06);
    expect(s.canUndo).toBe(true);
    s.undo(); // nur A
    expect(s.doc.shapes[0]?.transform.x).toBe(0.1);
    expect(s.project.cases[1]?.scene).toBe(docB);
    s.select("C2");
    expect(s.doc).toBe(docB);
    expect(s.canUndo).toBe(true);
    s.undo();
    expect(s.doc.shapes[0]?.transform.x).toBe(0.06);
    expect(s.project.cases[0]?.scene.shapes[0]?.transform.x).toBe(0.1);
  });

  it("subscribe meldet Änderungen und Wechsel, onSwitch nur Wechsel (mit neuer Szene)", () => {
    const s = new ProjectSession(projectFromScene(sampleScene()));
    const docs: number[] = [];
    const switches: string[] = [];
    s.subscribe((d) => docs.push(d.shapes[0]?.transform.x ?? Number.NaN));
    s.onSwitch((d, id) => switches.push(`${id}:${d.shapes[0]?.transform.x}`));
    s.execute(move(0.07));
    const b = s.addCase({ from: "C1" });
    s.select(b);
    expect(s.select(b)).toBe(false); // schon aktiv: kein Wechsel
    s.execute(move(0.12));
    s.select("C1");
    expect(docs).toEqual([0.07, 0.07, 0.12, 0.07]);
    expect(switches).toEqual(["C2:0.07", "C1:0.07"]);
  });

  it("Löschen der aktiven Variante wechselt; reset ersetzt nur die aktive Variante", () => {
    const s = new ProjectSession(projectFromScene(sampleScene()));
    const b = s.addCase({ from: "C1" });
    s.select(b);
    s.execute(move(0.12));
    const switches: string[] = [];
    s.onSwitch((_d, id) => switches.push(id));
    s.remove(b);
    expect(s.activeId).toBe("C1");
    expect(switches).toEqual(["C1"]);
    expect(s.project.cases).toHaveLength(1);
    s.execute(move(0.03));
    s.reset({ ...sampleScene(), name: "neu" });
    expect(s.canUndo).toBe(false);
    expect(s.doc.name).toBe("neu");
    expect(s.project.cases[0]?.scene.name).toBe("neu");
  });

  it("loadProject ersetzt alles und meldet einen Wechsel", () => {
    const s = new ProjectSession(projectFromScene(sampleScene()));
    s.execute(move(0.07));
    const p = projectFromScene({ ...sampleScene(), name: "X" });
    const switches: string[] = [];
    s.onSwitch((d) => switches.push(d.name));
    s.loadProject(p);
    expect(s.project).toEqual(p);
    expect(s.canUndo).toBe(false);
    expect(switches).toEqual(["X"]);
  });

  it("Varianten-Operationen ändern die Szenen nicht; casesChanged unterscheidet Inhalt von Auswahl", () => {
    const s = new ProjectSession(projectFromScene(sampleScene()));
    const p0 = s.project;
    const b = s.addCase({ from: "C1" });
    s.rename(b, "dicker");
    s.setNote(b, "Notiz");
    s.move(b, 0);
    expect(s.project.cases.map((c) => c.id)).toEqual(["C2", "C1"]);
    expect(s.project.cases[0]).toMatchObject({ name: "dicker", note: "Notiz", basedOn: "C1" });
    const before = s.project;
    s.select(b);
    expect(s.project.cases).toBe(before.cases); // reine Auswahl ändert die Liste nicht
    expect(p0.cases).toHaveLength(1);
  });
});
