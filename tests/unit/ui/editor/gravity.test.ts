import { describe, expect, it } from "vitest";
import { DEFAULT_GRAVITY } from "../../../../src/core/scene/gravity";
import {
  gravityArrow,
  gravityPresetOf,
  gravityWithKind,
  gravityWithMagnitude,
  gravityWithPreset,
} from "../../../../src/ui/editor/gravity";

// Task_32, Editor-Helfer: Voreinstellung erkennen/setzen, Art wechseln (radial: Zentrum = Gebietsmitte),
// Betrag ändern; Pfeil für die Feldanzeige (Richtung in Szenenkoordinaten).

const dom = { width: 0.3, height: 0.2 };

describe("Schwerkraft im Editor", () => {
  it("Voreinstellung erkennen und setzen (Richtung bleibt)", () => {
    expect(gravityPresetOf(DEFAULT_GRAVITY)).toBe("earth");
    expect(gravityPresetOf({ kind: "uniform", magnitude: 1.62, angle: 1 })).toBe("moon");
    expect(gravityPresetOf({ kind: "radial", magnitude: 0, x: 0, y: 0 })).toBe("zero");
    expect(gravityPresetOf({ kind: "uniform", magnitude: 5, angle: 0 })).toBe("custom");
    expect(gravityWithPreset({ kind: "uniform", magnitude: 5, angle: 0.3 }, "mars")).toEqual({
      kind: "uniform",
      magnitude: 3.71,
      angle: 0.3,
    });
    expect(gravityWithMagnitude(DEFAULT_GRAVITY, 2)).toEqual({ kind: "uniform", magnitude: 2, angle: 0 });
  });

  it("Art wechseln: radial mit Zentrum in der Gebietsmitte, zurück gleichförmig mit 0°; Betrag bleibt", () => {
    const r = gravityWithKind({ kind: "uniform", magnitude: 1.62, angle: 0.5 }, "radial", dom);
    expect(r).toEqual({ kind: "radial", magnitude: 1.62, x: 0.15, y: 0.1 });
    expect(gravityWithKind(r, "uniform", dom)).toEqual({ kind: "uniform", magnitude: 1.62, angle: 0 });
    expect(gravityWithKind(r, "radial", dom)).toBe(r);
  });

  it("Pfeil: gleichförmig aus der Gebietsmitte in g-Richtung, radial zum Zentrum; aus → null", () => {
    const a = gravityArrow(DEFAULT_GRAVITY, dom);
    expect(a).toMatchObject({ kind: "uniform", x: 0.15, y: 0.1, dx: 0, dy: -1 });
    const b = gravityArrow({ kind: "radial", magnitude: 1, x: 0.05, y: 0.02 }, dom);
    expect(b).toMatchObject({ kind: "radial", x: 0.05, y: 0.02 });
    expect(gravityArrow({ kind: "uniform", magnitude: 0, angle: 0 }, dom)).toBeNull();
  });
});
