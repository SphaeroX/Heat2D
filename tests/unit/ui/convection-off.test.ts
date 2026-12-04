// Task_24: „Konvektion wird nicht gerechnet“ genau dann, wenn die Szene Strömung hat (und die Strömung auf
// diesem Rechenweg überhaupt läuft) und der Leitungs-Zeitraffer aktiv ist. Gemeinsam für Oberfläche und API.
import { describe, expect, it } from "vitest";
import { convectionOff, runtimeWarnings } from "../../../src/ui/time-control";

describe("Zustand „Konvektion aus“", () => {
  it("nur bei Strömung an ∧ Leitungs-Zeitraffer", () => {
    expect(convectionOff({ flow: true, timeMode: "conduction" })).toBe(true);
    expect(convectionOff({ flow: true, timeMode: "transient" })).toBe(false);
    expect(convectionOff({ flow: false, timeMode: "conduction" })).toBe(false);
    expect(convectionOff({ flow: false, timeMode: "transient" })).toBe(false);
  });

  it("nicht, wenn die Strömung ohnehin nicht gerechnet werden kann (CPU-Modus, eigener Hinweis)", () => {
    expect(convectionOff({ flow: true, unsupported: true, timeMode: "conduction" })).toBe(false);
  });

  it("Warnliste für den Laufzeitzustand", () => {
    expect(runtimeWarnings({ flow: true, timeMode: "conduction" })).toEqual(["convectionOff"]);
    expect(runtimeWarnings({ flow: true, timeMode: "transient" })).toEqual([]);
  });
});
