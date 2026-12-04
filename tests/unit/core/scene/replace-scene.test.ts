import { describe, expect, it } from "vitest";
import { applyCommand, CommandError } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import { sampleScene } from "./fixtures";

// Task_43: Szenenstand übernehmen (Spulen über eine Bearbeitung hinweg) als ein Bearbeitungsschritt.
// Orakel: das Ergebnis ist genau das übergebene Dokument (gleiches Objekt, damit die Laufzeit es als bereits
// übernommen erkennt), Rückgängig liefert das vorige Dokument; ungültige Szenen werden abgelehnt.

describe("replaceScene", () => {
  it("ersetzt das Dokument (gleiches Objekt), Undo/Redo stellen beide Stände her", () => {
    const a = sampleScene();
    const b = { ...a, initialTemperature: a.initialTemperature + 5 };
    const h = new SceneHistory(a);
    h.execute({ type: "replaceScene", doc: b });
    expect(h.doc).toBe(b);
    h.undo();
    expect(h.doc).toBe(a);
    h.redo();
    expect(h.doc).toBe(b);
  });

  it("ungültige Szene → CommandError", () => {
    const a = sampleScene();
    expect(() => applyCommand(a, { type: "replaceScene", doc: { ...a, grid: { nx: 0, ny: 0 } } })).toThrow(
      CommandError,
    );
  });
});
