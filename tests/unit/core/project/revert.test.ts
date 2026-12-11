// Task_51: Körper auf den Ursprung zurücksetzen bzw. aus dem Ursprung wiederherstellen – je ein Kommando,
// eine Undo-Stufe, Sperren respektiert (src/core/project/revert.ts).
import { describe, expect, it } from "vitest";
import { diffScenes, isEmptyDiff } from "../../../../src/core/project/diff";
import { revertShapes } from "../../../../src/core/project/revert";
import { applyCommand, type Command } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { sampleScene } from "../scene/fixtures";

const clone = <T>(x: T): T => structuredClone(x);
const shape = (d: SceneDocument, id: string): Shape => d.shapes.find((s) => s.id === id) as Shape;

/** Variante: s1 verschoben, gedreht, vergrößert, Material und Rolle geändert; s2 gelöscht */
function variant(): { base: SceneDocument; target: SceneDocument } {
  const base = sampleScene();
  const target = clone(base);
  const s = shape(target, "s1");
  s.transform = { x: 0.1234, y: 0.0567, rotation: 1.1 };
  s.geometry = { kind: "rect", width: 0.05, height: 0.03 };
  s.material = "pvc";
  s.role = { kind: "heater", power: 3 };
  target.shapes = target.shapes.filter((x) => x.id !== "s2");
  return { base, target };
}

describe("Zurücksetzen auf den Ursprung", () => {
  it("Lage/Drehung/Geometrie exakt, Material und Rolle bleiben (Umfang „geometry“); ein Undo-Schritt", () => {
    const { base, target } = variant();
    const h = new SceneHistory(target);
    const r = revertShapes(base, h.doc, ["s1"]);
    expect(r.reverted).toEqual(["s1"]);
    expect(r.command).not.toBeNull();
    h.execute(r.command as Command);
    const s = shape(h.doc, "s1");
    const o = shape(base, "s1");
    expect(s.transform.x).toBe(o.transform.x);
    expect(s.transform.y).toBe(o.transform.y);
    expect(s.transform.rotation).toBe(o.transform.rotation);
    expect(s.geometry).toEqual(o.geometry);
    expect(s.material).toBe("pvc");
    expect(s.role).toEqual({ kind: "heater", power: 3 });
    expect(h.undo()).toBe(true);
    expect(h.doc).toEqual(target);
    expect(h.canUndo).toBe(false);
  });

  it("Umfang „all“: auch Material und Rolle → Diff der Form leer", () => {
    const { base, target } = variant();
    const r = revertShapes(base, target, ["s1"], { scope: "all" });
    const d = applyCommand(target, r.command as Command).doc;
    expect(diffScenes(base, d).shapes.map((x) => x.id)).toEqual(["s2"]);
  });

  it("aus dem Ursprung wiederherstellen: gelöschter Körper kommt an seine alte Stelle zurück", () => {
    const { base, target } = variant();
    const r = revertShapes(base, target, ["s2"]);
    expect(r.restored).toEqual(["s2"]);
    const d = applyCommand(target, r.command as Command).doc;
    expect(d.shapes.map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
    expect(shape(d, "s2")).toEqual(shape(base, "s2"));
  });

  it("alles auf einmal (Zurücksetzen + Wiederherstellen) ist ein Kommando; danach Diff leer", () => {
    const { base, target } = variant();
    const h = new SceneHistory(target);
    const r = revertShapes(base, target, ["s1", "s2"], { scope: "all" });
    h.execute(r.command as Command);
    expect(isEmptyDiff(diffScenes(base, h.doc))).toBe(true);
    h.undo();
    expect(h.doc).toEqual(target);
  });

  it("fehlendes Material kommt aus dem Ursprung mit", () => {
    const base = sampleScene();
    const target = clone(base);
    target.shapes = target.shapes.filter((s) => s.id !== "s2");
    delete (target.materials as Record<string, unknown>).pvc;
    const r = revertShapes(base, target, ["s2"]);
    const d = applyCommand(target, r.command as Command).doc;
    expect(d.materials.pvc).toEqual(base.materials.pvc);
  });

  it("gesperrte Form bleibt (außer mit force); unveränderte und neue Formen werden gemeldet", () => {
    const { base, target } = variant();
    shape(target, "s1").locked = { position: true };
    target.shapes.push({ ...clone(shape(base, "s3")), id: "s9" });
    let r = revertShapes(base, target, ["s1", "s3", "s9"]);
    expect(r.locked).toEqual(["s1"]);
    expect(r.unchanged).toEqual(["s3"]);
    expect(r.notInOrigin).toEqual(["s9"]);
    expect(r.command).toBeNull();
    r = revertShapes(base, target, ["s1"], { force: true });
    expect(r.reverted).toEqual(["s1"]);
    const d = applyCommand(target, r.command as Command).doc;
    expect(shape(d, "s1").transform).toEqual(shape(base, "s1").transform);
    // die Sperre selbst gehört zur Variante und bleibt
    expect(shape(d, "s1").locked).toEqual({ position: true });
  });

  it("ID im Ziel anderweitig belegt → nicht wiederherstellbar (Konflikt)", () => {
    const { base, target } = variant();
    target.sensors = [{ id: "s2", name: "T", kind: "thermometer", x: 0.01, y: 0.01 }];
    const r = revertShapes(base, target, ["s2"]);
    expect(r.conflict).toEqual(["s2"]);
    expect(r.command).toBeNull();
  });
});
