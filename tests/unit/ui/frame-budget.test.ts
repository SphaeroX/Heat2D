import { describe, expect, it } from "vitest";
import { adaptStepsPerFrame } from "../../../src/ui/frame-budget";

describe("Frame-Zeitbudget: Schritte je Bild anpassen", () => {
  it("über dem Budget: proportional verkleinern, nie unter 1", () => {
    expect(adaptStepsPerFrame(100, 24, 12, 1000)).toBe(50);
    expect(adaptStepsPerFrame(100, 1200, 12, 1000)).toBe(1);
    expect(adaptStepsPerFrame(1, 50, 12, 1000)).toBe(1);
  });

  it("deutlich unter dem Budget: um höchstens 25 % wachsen, nie über das Maximum", () => {
    expect(adaptStepsPerFrame(100, 4, 12, 1000)).toBe(125);
    expect(adaptStepsPerFrame(100, 4, 12, 110)).toBe(110);
    expect(adaptStepsPerFrame(1, 0.1, 12, 1000)).toBe(2);
  });

  it("im Band [70 %, 110 %] des Budgets unverändert; Maximum gilt immer", () => {
    expect(adaptStepsPerFrame(100, 10, 12, 1000)).toBe(100);
    expect(adaptStepsPerFrame(100, 13, 12, 1000)).toBe(100);
    expect(adaptStepsPerFrame(500, 10, 12, 200)).toBe(200);
  });

  it("ungültige Messung (NaN, ≤ 0) ändert nichts außer dem Maximum", () => {
    expect(adaptStepsPerFrame(100, Number.NaN, 12, 1000)).toBe(100);
    expect(adaptStepsPerFrame(100, 0, 12, 50)).toBe(50);
  });
});
