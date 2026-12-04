import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { decodeScene } from "../../../../src/core/scene/validate";
import {
  containerChange,
  defaultWallThickness,
  makeContainerCommand,
  maxWallThickness,
} from "../../../../src/ui/editor/container";
import { sampleScene } from "../../core/scene/fixtures";

// Task_31, Editor-Helfer für Behälter: „Als Behälter“ (Standardwand, Wasserfüllung aus der Bibliothek, ein
// Undo-Schritt), Grenzen der Wanddicke wie die Prüfung, Änderungen als ein Kommando.

function doc(geometry: Shape["geometry"]): SceneDocument {
  const d = sampleScene();
  return {
    ...d,
    shapes: [
      {
        id: "s",
        name: "Topf",
        geometry,
        transform: { x: 0.1, y: 0.05, rotation: 0 },
        material: "copper",
        role: { kind: "none" },
      },
    ],
  };
}
const valid = (d: SceneDocument) => () => decodeScene(JSON.parse(JSON.stringify(d)));

describe("Behälter im Editor", () => {
  it("Als Behälter: Wasser aus der Bibliothek ergänzt, Wand 10 % der kleinsten Abmessung (≤ 5 mm), ein Schritt", () => {
    const d = doc({ kind: "rect", width: 0.06, height: 0.04 });
    expect(defaultWallThickness(d.shapes[0] as Shape)).toBeCloseTo(0.004, 12);
    const cmd = makeContainerCommand(d, d.shapes[0] as Shape, "de");
    const r = applyCommand(d, cmd);
    const c = r.doc.shapes[0]?.container;
    expect(c?.wallThickness).toBeCloseTo(0.004, 12);
    expect(c?.fill?.material).toBe("water");
    expect(r.doc.materials.water?.phase).toBe("fluid");
    expect(valid(r.doc)).not.toThrow();
    expect(applyCommand(r.doc, r.inverse).doc).toEqual(d);
    // große Form: Deckel 5 mm
    expect(
      defaultWallThickness({ ...(d.shapes[0] as Shape), geometry: { kind: "rect", width: 1, height: 1 } }),
    ).toBe(0.005);
  });

  it("Grenzen der Wanddicke wie die Prüfung (Rechteck geschlossen/offen, Ellipse)", () => {
    const rect = doc({ kind: "rect", width: 0.06, height: 0.04 }).shapes[0] as Shape;
    expect(maxWallThickness(rect, false)).toBeCloseTo(0.02, 12);
    expect(maxWallThickness(rect, true)).toBeCloseTo(0.03, 12);
    const ell = doc({ kind: "ellipse", width: 0.06, height: 0.02 }).shapes[0] as Shape;
    expect(maxWallThickness(ell, false)).toBeCloseTo(0.01 ** 2 / 0.03, 12);
  });

  it("containerChange: Wand zu dick wird abgelehnt (null), sonst ein gültiges updateShape", () => {
    const d = doc({ kind: "rect", width: 0.06, height: 0.04 });
    const made = applyCommand(d, makeContainerCommand(d, d.shapes[0] as Shape, "de")).doc;
    const s = made.shapes[0] as Shape;
    expect(containerChange(s, { wallThickness: 0.03 })).toBeNull();
    const ok = containerChange(s, { fill: { material: "water", level: 0.5 } });
    if (!ok) throw new Error("abgelehnt");
    const r = applyCommand(made, ok);
    expect(r.doc.shapes[0]?.container?.fill?.level).toBe(0.5);
    expect(valid(r.doc)).not.toThrow();
    // offen nur ohne Leerraum-Material
    const open = containerChange(s, { open: true });
    expect(open && applyCommand(made, open).doc.shapes[0]?.container?.open).toBe(true);
  });
});
