// Strahlung im Editor (Task_16): an/aus und Strahlungsrand je Seite als Szenenkommando mit Undo, Vorgaben
// beim Wechsel des Randtyps, Emissionsgrad am Material als Kommando.
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { defaultRadiation, radiationBoundaryWithType } from "../../../../src/ui/editor/radiation";
import { MAT, scene } from "../../sim/raster/helpers";

describe("Strahlung als Szenenänderung", () => {
  it("schaltet die Strahlung ein und aus (Undo stellt den Zustand wieder her)", () => {
    const doc = scene({ shapes: [] });
    expect(doc.radiation).toBeUndefined();
    const on = applyCommand(doc, { type: "updateScene", changes: { radiation: defaultRadiation() } });
    expect(on.doc.radiation?.boundary.north).toEqual({ type: "environment" });
    expect(applyCommand(on.doc, on.inverse).doc.radiation).toBeUndefined();
    const off = applyCommand(on.doc, { type: "updateScene", changes: { radiation: null } });
    expect(off.doc.radiation).toBeUndefined();
    expect(applyCommand(off.doc, off.inverse).doc.radiation).toEqual(on.doc.radiation);
  });

  it("Randtyp wechseln; ungültige Temperatur wird abgelehnt", () => {
    const doc = applyCommand(scene({ shapes: [] }), {
      type: "updateScene",
      changes: { radiation: defaultRadiation() },
    }).doc;
    const b = { ...defaultRadiation().boundary, west: radiationBoundaryWithType("reflective") };
    expect(
      applyCommand(doc, { type: "updateScene", changes: { radiation: { boundary: b } } }).doc.radiation
        ?.boundary.west,
    ).toEqual({
      type: "reflective",
    });
    expect(radiationBoundaryWithType("environment", { type: "environment", temperature: 260 })).toEqual({
      type: "environment",
      temperature: 260,
    });
    expect(() =>
      applyCommand(doc, {
        type: "updateScene",
        changes: { radiation: { boundary: { ...b, east: { type: "environment", temperature: -5 } } } },
      }),
    ).toThrow();
  });

  it("Emissionsgrad am Material (setMaterial), Werte außerhalb 0…1 abgelehnt", () => {
    const doc = scene({ shapes: [] });
    const r = applyCommand(doc, {
      type: "setMaterial",
      id: "pvc",
      material: { ...MAT.pvc, phase: "solid", emissivity: 0.93 },
    });
    expect(r.doc.materials.pvc?.emissivity).toBe(0.93);
    expect(() =>
      applyCommand(doc, {
        type: "setMaterial",
        id: "pvc",
        material: { ...MAT.pvc, phase: "solid", emissivity: 1.3 },
      }),
    ).toThrow();
  });
});
