// Task_36 im Editor: Tiefenverlust ein/aus (Vorgabe h = 10 W/(m²K), T∞ = Umgebung), Randprofil setzen und
// entfernen (T bleibt), Umgebungstemperatur zieht Wände mit Profil nicht um ihr Profil.
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import type { BoundarySpec } from "../../../../src/core/scene/types";
import { ambientChanges, boundaryWithProfile, depthLossChanges } from "../../../../src/ui/editor/boundary";
import { sampleScene } from "../../core/scene/fixtures";

describe("Tiefenverlust und Randprofil im Editor", () => {
  it("ein: Vorgaben; aus: Feld entfernt; Änderung einzelner Werte", () => {
    const d = sampleScene();
    const on = applyCommand(d, { type: "updateScene", changes: depthLossChanges(d, true) }).doc;
    expect(on.depthLoss).toEqual({ h: 10, Tinf: d.initialTemperature });
    const h = applyCommand(on, { type: "updateScene", changes: depthLossChanges(on, { h: 25 }) }).doc;
    expect(h.depthLoss).toEqual({ h: 25, Tinf: d.initialTemperature });
    const off = applyCommand(h, { type: "updateScene", changes: depthLossChanges(h, false) }).doc;
    expect(off.depthLoss).toBeUndefined();
  });

  it("Profil setzen/entfernen behält T; Umgebung ändert T, nicht das Profil", () => {
    const b = { type: "dirichlet" as const, T: 300 };
    const p = boundaryWithProfile(b, [
      [0, 300],
      [0.1, 350],
    ]) as Extract<BoundarySpec, { type: "dirichlet" }>;
    expect(p).toEqual({
      type: "dirichlet",
      T: 300,
      profile: [
        [0, 300],
        [0.1, 350],
      ],
    });
    expect(boundaryWithProfile(p, null)).toEqual({ type: "dirichlet", T: 300 });
    const d = sampleScene();
    const doc = { ...d, boundary: { ...d.boundary, west: { ...p, T: d.initialTemperature } } };
    const ch = ambientChanges(doc, d.initialTemperature + 5);
    expect(ch.boundary?.west).toEqual({ type: "dirichlet", T: d.initialTemperature + 5, profile: p.profile });
  });
});
