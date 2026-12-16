// Task_60: Anfangsfeld der Markierung. Wert je Zelle = Fluidvolumen markierter Formen / Fluidvolumen der Zelle
// (fluidvolumengewichtet). Orakel: Flächen auf dem Zellgitter (exakt), angeschnittene Zelle mit bekanntem Anteil,
// darüberliegende Wand verdrängt die Markierung, ohne markierte Form kein Feld.
import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { decodeScene } from "../../../../src/core/scene/validate";
import { markerField, markerSettings } from "../../../../src/sim/raster/marker";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";

function doc(marked: boolean | undefined, wall = false): SceneDocument {
  return {
    name: "M",
    domain: { width: 1, height: 0.5 },
    grid: { nx: 10, ny: 5 },
    initialTemperature: 275.15,
    background: { material: "air" },
    boundary: {
      west: { type: "adiabatic" },
      east: { type: "adiabatic" },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: {
      air: { name: "Luft", k: 0.026, rho: 1.2, cp: 1006, phase: "fluid", mu: 1.8e-5, beta: 1 / 293 },
      wall: { name: "Wand", k: 1, rho: 1000, cp: 1000, phase: "solid" },
    },
    shapes: [
      {
        id: "L1",
        name: "Raumluft",
        // x = 0,5 … 0,95 m: Zelle 9 zur Hälfte bedeckt
        geometry: { kind: "rect", width: 0.45, height: 0.5 },
        transform: { x: 0.725, y: 0.25, rotation: 0 },
        material: "air",
        role: { kind: "none" },
        initialTemperature: 294.15,
        ...(marked === undefined ? {} : { marked }),
      },
      ...(wall
        ? [
            {
              id: "W",
              name: "Wand",
              geometry: { kind: "rect" as const, width: 0.1, height: 0.5 },
              transform: { x: 0.65, y: 0.25, rotation: 0 },
              material: "wall",
              role: { kind: "none" as const },
            },
          ]
        : []),
    ],
    flow: {
      boundary: {
        west: { type: "outlet" },
        east: { type: "wall" },
        south: { type: "wall" },
        north: { type: "wall" },
      },
      tracer: { diffusivity: 1e-5 },
    },
  };
}

describe("Markierung: Anfangsfeld", () => {
  it("markierte Luftmasse: 1 innen, 0 außen, angeschnittene Zelle ½", () => {
    const d = doc(true);
    const c = markerField(d, rasterizeScene(d));
    expect(c).not.toBeNull();
    const m = c as Float64Array;
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 10; i++) {
        const v = m[j * 10 + i] as number;
        if (i < 5) expect(v).toBeCloseTo(0, 12);
        else if (i < 9) expect(v).toBeCloseTo(1, 12);
        else expect(v).toBeCloseTo(0.5, 12);
      }
    }
  });

  it("darüberliegende Wand: Zellen der Wand ohne Fluid → 0", () => {
    const d = doc(true, true);
    const m = markerField(d, rasterizeScene(d)) as Float64Array;
    expect(m[6]).toBeCloseTo(0, 12);
    expect(m[5]).toBeCloseTo(1, 12);
    expect(m[7]).toBeCloseTo(1, 12);
  });

  it("ohne markierte Form oder ohne Strömung: kein Feld", () => {
    const d = doc(false);
    expect(markerField(d, rasterizeScene(d))).toBeNull();
    const u = doc(undefined);
    expect(markerField(u, rasterizeScene(u))).toBeNull();
    const { flow: _f, ...noFlow } = doc(true);
    expect(markerField(noFlow, rasterizeScene(noFlow))).toBeNull();
  });

  it("Einstellungen: Diffusivität aus flow.tracer, Standard 2·10⁻⁵ m²/s", () => {
    expect(markerSettings(doc(true))).toEqual({ diffusivity: 1e-5 });
    const d = doc(true);
    const { tracer: _t, ...flow } = d.flow as NonNullable<SceneDocument["flow"]>;
    expect(markerSettings({ ...d, flow })).toEqual({ diffusivity: 2e-5 });
    expect(markerSettings(doc(false))).toBeNull();
  });

  it("Szenenformat: marked und flow.tracer werden geprüft und überstehen JSON", () => {
    const d = doc(true);
    expect(decodeScene(JSON.parse(JSON.stringify(d)))).toEqual(d);
    const bad = JSON.parse(JSON.stringify(d));
    bad.shapes[0].marked = "ja";
    expect(() => decodeScene(bad)).toThrow(/marked/);
    const bad2 = JSON.parse(JSON.stringify(d));
    bad2.flow.tracer.diffusivity = -1;
    expect(() => decodeScene(bad2)).toThrow(/diffusivity/);
  });
});

describe("Kommando updateShape: marked (Task_60)", () => {
  it("setzt und entfernt die Markierung, Rückgängig stellt den alten Stand her", async () => {
    const { applyCommand } = await import("../../../../src/core/scene/commands");
    const d0 = doc(undefined);
    const r1 = applyCommand(d0, { type: "updateShape", id: "L1", changes: { marked: true } });
    expect(r1.doc.shapes[0]?.marked).toBe(true);
    expect(markerSettings(r1.doc)).not.toBeNull();
    const r2 = applyCommand(r1.doc, { type: "updateShape", id: "L1", changes: { marked: false } });
    expect("marked" in (r2.doc.shapes[0] as object)).toBe(false);
    const back = applyCommand(r1.doc, r1.inverse);
    expect("marked" in (back.doc.shapes[0] as object)).toBe(false);
    expect(applyCommand(r2.doc, r2.inverse).doc.shapes[0]?.marked).toBe(true);
  });
});
