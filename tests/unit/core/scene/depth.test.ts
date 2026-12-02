import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import { sceneDepth } from "../../../../src/core/scene/types";
import { sampleScene } from "./fixtures";

// Tiefe der 2D-Szene (Task_08): optionales Feld `scene.depth` in m, Standard 1 m; Dateien ohne das Feld
// (Format v1 vor Task_08) behalten ihre Bedeutung.

describe("Szenentiefe", () => {
  it("fehlt sie, gilt 1 m; alte Dateien laden unverändert", () => {
    const doc = sampleScene();
    expect(doc.depth).toBeUndefined();
    expect(sceneDepth(doc)).toBe(1);
    expect(parseScene(serializeScene(doc))).toEqual(doc);
  });

  it("wird gespeichert, geladen und per Kommando geändert (mit Undo)", () => {
    const doc = sampleScene();
    const r = applyCommand(doc, { type: "updateScene", changes: { depth: 0.5 } });
    expect(sceneDepth(r.doc)).toBe(0.5);
    expect(parseScene(serializeScene(r.doc))).toEqual(r.doc);
    const back = applyCommand(r.doc, r.inverse).doc;
    expect(back).toEqual(doc);
  });

  it("muss > 0 sein (Pfad im Fehler)", () => {
    const f = JSON.parse(serializeScene(sampleScene()));
    f.scene.depth = 0;
    expect(() => parseScene(JSON.stringify(f))).toThrow(/scene\.depth/);
    expect(() => applyCommand(sampleScene(), { type: "updateScene", changes: { depth: -1 } })).toThrow(
      /depth/,
    );
  });
});
