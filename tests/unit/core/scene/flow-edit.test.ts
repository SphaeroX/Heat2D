// Strömung im Editor (Task_14): Strömung an/aus und Ränder je Seite als Szenenkommando mit Undo,
// Geschwindigkeiten als Größe „velocity“ im Einheitenmodul, Vorgaben beim Wechsel des Randtyps.
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { parseQuantity } from "../../../../src/core/units/units";
import { defaultFlow, flowBoundaryWithType } from "../../../../src/ui/editor/flow";
import { scene } from "../../sim/raster/helpers";

describe("Strömung als Szenenänderung", () => {
  it("schaltet die Strömung ein und aus (Undo stellt den Zustand wieder her)", () => {
    const doc = scene({ shapes: [] });
    expect(doc.flow).toBeUndefined();
    const on = applyCommand(doc, { type: "updateScene", changes: { flow: defaultFlow() } });
    expect(on.doc.flow?.boundary.west).toEqual({ type: "wall" });
    const back = applyCommand(on.doc, on.inverse);
    expect(back.doc.flow).toBeUndefined();
    const off = applyCommand(on.doc, { type: "updateScene", changes: { flow: null } });
    expect(off.doc.flow).toBeUndefined();
    expect(applyCommand(off.doc, off.inverse).doc.flow).toEqual(on.doc.flow);
  });

  it("ändert einen Strömungsrand; ungültige Werte werden abgelehnt", () => {
    const doc = applyCommand(scene({ shapes: [] }), {
      type: "updateScene",
      changes: { flow: defaultFlow() },
    }).doc;
    const flow = { boundary: { ...defaultFlow().boundary, west: flowBoundaryWithType("inlet") } };
    const r = applyCommand(doc, { type: "updateScene", changes: { flow } });
    expect(r.doc.flow?.boundary.west).toEqual({ type: "inlet", velocity: 0.1 });
    expect(() =>
      applyCommand(doc, {
        type: "updateScene",
        changes: { flow: { boundary: { ...flow.boundary, west: { type: "inlet", velocity: -1 } } } },
      }),
    ).toThrow();
  });

  it("Vorgaben je Randtyp", () => {
    expect(flowBoundaryWithType("wall")).toEqual({ type: "wall" });
    expect(flowBoundaryWithType("slip")).toEqual({ type: "slip" });
    expect(flowBoundaryWithType("outlet")).toEqual({ type: "outlet" });
    expect(flowBoundaryWithType("inlet", { type: "inlet", velocity: 0.4, profile: "parabolic" })).toEqual({
      type: "inlet",
      velocity: 0.4,
      profile: "parabolic",
    });
  });
});

describe("Geschwindigkeit im Einheitenmodul", () => {
  it("liest m/s, cm/s und km/h in DE und EN", () => {
    expect(parseQuantity("0,5 m/s", "velocity", "de")).toBe(0.5);
    expect(parseQuantity("20 cm/s", "velocity", "de")).toBeCloseTo(0.2, 15);
    expect(parseQuantity("3.6 km/h", "velocity", "en")).toBeCloseTo(1, 15);
  });
});
