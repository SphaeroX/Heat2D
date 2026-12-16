// Task_63: Einströmzustand im Editor – beim Wechsel zwischen Einlass und Auslass bleibt der Zustand erhalten,
// Wände verlieren ihn; Schalter „eigener Zustand“ setzt Temperatur T_b (und Umgebungsfeuchte) bzw. entfernt beides.
import { describe, expect, it } from "vitest";
import { flowBoundaryWithType, withInflowState } from "../../../../src/ui/editor/flow";

describe("Einströmzustand im Editor (Task_63)", () => {
  it("Einlass ↔ Auslass behält temperature/humidity, Wand verwirft sie", () => {
    const inlet = { type: "inlet" as const, velocity: 0.2, temperature: 290, humidity: 0.3 };
    expect(flowBoundaryWithType("outlet", inlet)).toEqual({
      type: "outlet",
      temperature: 290,
      humidity: 0.3,
    });
    expect(flowBoundaryWithType("inlet", { type: "outlet", temperature: 280 })).toEqual({
      type: "inlet",
      velocity: 0.1,
      temperature: 280,
    });
    expect(flowBoundaryWithType("wall", inlet)).toEqual({ type: "wall" });
  });

  it("eigener Zustand an/aus", () => {
    const b = { type: "outlet" as const };
    expect(withInflowState(b, true, 275.15, null)).toEqual({ type: "outlet", temperature: 275.15 });
    expect(withInflowState(b, true, 275.15, 0.8)).toEqual({
      type: "outlet",
      temperature: 275.15,
      humidity: 0.8,
    });
    expect(
      withInflowState({ type: "inlet", velocity: 0.1, temperature: 290, humidity: 0.4 }, false, 275.15, 0.8),
    ).toEqual({ type: "inlet", velocity: 0.1 });
  });
});
