import { describe, expect, it } from "vitest";
import { applyCommand, CommandError } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import { deepCopy, randomCommand, rng, sampleScene } from "./fixtures";

describe("Kommandos", () => {
  it("addShape/deleteShape/transformShape/updateShape/reorderShape wirken wie beschrieben", () => {
    let doc = sampleScene();
    const added = {
      id: "neu",
      name: "Neu",
      geometry: { kind: "rect" as const, width: 0.01, height: 0.01 },
      transform: { x: 0.02, y: 0.02, rotation: 0 },
      material: "pvc",
      role: { kind: "none" as const },
    };
    doc = applyCommand(doc, { type: "addShape", shape: added, index: 1 }).doc;
    expect(doc.shapes.map((s) => s.id)).toEqual(["s1", "neu", "s2", "s3"]);
    doc = applyCommand(doc, { type: "transformShape", id: "neu", transform: { x: 0.05 } }).doc;
    expect(doc.shapes[1]?.transform).toEqual({ x: 0.05, y: 0.02, rotation: 0 });
    doc = applyCommand(doc, {
      type: "updateShape",
      id: "neu",
      changes: { role: { kind: "heater", power: 3 }, initialTemperature: 300 },
    }).doc;
    expect(doc.shapes[1]?.role).toEqual({ kind: "heater", power: 3 });
    expect(doc.shapes[1]?.initialTemperature).toBe(300);
    doc = applyCommand(doc, { type: "updateShape", id: "neu", changes: { initialTemperature: null } }).doc;
    expect("initialTemperature" in (doc.shapes[1] ?? {})).toBe(false);
    doc = applyCommand(doc, { type: "reorderShape", id: "neu", index: 3 }).doc;
    expect(doc.shapes.map((s) => s.id)).toEqual(["s1", "s2", "s3", "neu"]);
    doc = applyCommand(doc, { type: "deleteShape", id: "s2" }).doc;
    expect(doc.shapes.map((s) => s.id)).toEqual(["s1", "s3", "neu"]);
  });

  it("verändert das Ausgangsdokument nie (unveränderliche Dokumente)", () => {
    const doc = sampleScene();
    const before = deepCopy(doc);
    const r = rng(3);
    const counter = { n: 0 };
    let cur = doc;
    for (let i = 0; i < 200; i++) cur = applyCommand(cur, randomCommand(r, cur, counter)).doc;
    expect(doc).toEqual(before);
  });

  it("ungültige Kommandos werfen CommandError und lassen das Dokument unverändert", () => {
    const doc = sampleScene();
    const before = deepCopy(doc);
    expect(() => applyCommand(doc, { type: "deleteShape", id: "gibt-es-nicht" })).toThrow(CommandError);
    expect(() =>
      applyCommand(doc, {
        type: "addShape",
        shape: { ...(doc.shapes[0] as (typeof doc.shapes)[number]) },
      }),
    ).toThrow(/doppelt|bereits/);
    expect(() =>
      applyCommand(doc, { type: "updateShape", id: "s1", changes: { material: "unobtainium" } }),
    ).toThrow(/unobtainium/);
    expect(() =>
      applyCommand(doc, {
        type: "updateShape",
        id: "s1",
        changes: { geometry: { kind: "rect", width: -1, height: 1 } },
      }),
    ).toThrow(CommandError);
    expect(() => applyCommand(doc, { type: "setMaterial", id: "copper", material: null })).toThrow(
      /verwendet/,
    );
    expect(() =>
      applyCommand(doc, {
        type: "batch",
        commands: [
          { type: "transformShape", id: "s1", transform: { x: 0 } },
          { type: "deleteShape", id: "fehlt" },
        ],
      }),
    ).toThrow(CommandError);
    expect(doc).toEqual(before);
  });

  it("Inverse: apply(apply(doc, c).inverse) ergibt wieder doc", () => {
    const r = rng(11);
    const counter = { n: 0 };
    let doc = sampleScene();
    for (let i = 0; i < 300; i++) {
      const cmd = randomCommand(r, doc, counter);
      const { doc: next, inverse } = applyCommand(doc, cmd);
      expect(applyCommand(next, inverse).doc).toEqual(doc);
      doc = next;
    }
  });
});

describe("Undo/Redo (SceneHistory)", () => {
  it("beliebige Kommandofolge, danach vollständiges Undo ergibt die Ausgangsszene; Redo die Endszene", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = rng(seed);
      const counter = { n: 0 };
      const start = sampleScene();
      const h = new SceneHistory(start, { limit: 10_000 });
      const n = 50 + Math.floor(r() * 100);
      for (let i = 0; i < n; i++) h.execute(randomCommand(r, h.doc, counter));
      const end = deepCopy(h.doc);
      let undos = 0;
      while (h.undo()) undos++;
      expect(undos).toBe(n);
      expect(h.doc).toEqual(start);
      expect(h.canUndo).toBe(false);
      while (h.redo());
      expect(h.doc).toEqual(end);
    }
  });

  it("neues Kommando nach Undo verwirft den Redo-Zweig; Grenze der Historie", () => {
    const h = new SceneHistory(sampleScene(), { limit: 3 });
    for (let i = 1; i <= 5; i++) h.execute({ type: "transformShape", id: "s1", transform: { x: i / 100 } });
    let undos = 0;
    while (h.undo()) undos++;
    expect(undos).toBe(3);
    expect(h.doc.shapes[0]?.transform.x).toBeCloseTo(0.02, 15);
    h.redo();
    h.execute({ type: "transformShape", id: "s1", transform: { x: 0.09 } });
    expect(h.canRedo).toBe(false);
  });

  it("meldet Änderungen an Abonnenten; ein fehlgeschlagenes Kommando ändert nichts", () => {
    const h = new SceneHistory(sampleScene());
    const seen: string[] = [];
    const off = h.subscribe((d) => seen.push(d.name));
    h.execute({ type: "updateScene", changes: { name: "A" } });
    expect(() => h.execute({ type: "deleteShape", id: "x" })).toThrow(CommandError);
    h.undo();
    h.redo();
    off();
    h.undo();
    expect(seen).toEqual(["A", "Probe", "A"]);
    expect(h.canRedo).toBe(true);
  });

  it("reset ersetzt das Dokument und leert die Historie (z. B. nach dem Laden)", () => {
    const h = new SceneHistory(sampleScene());
    h.execute({ type: "updateScene", changes: { name: "A" } });
    const other = { ...sampleScene(), name: "Geladen" };
    h.reset(other);
    expect(h.doc.name).toBe("Geladen");
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(false);
  });
});
