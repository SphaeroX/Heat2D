// Task_61: Anfangsfeld der Feuchte. Gespeichert wird die relative Feuchte (Umgebung bei der Szenentemperatur, Luftmasse
// bei ihrer Anfangstemperatur); gerechnet wird w = q₀ − q_b je Zelle, fluidvolumengewichtet. Orakel: Feuchteformeln
// (src/sim/humidity.ts, eigener Test), Flächen auf dem Zellgitter (exakt), angeschnittene Zelle ½.
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { decodeScene } from "../../../../src/core/scene/validate";
import { P_STD, specificHumidity, VAPOUR_DIFFUSIVITY } from "../../../../src/sim/humidity";
import { humidityField, humiditySettings } from "../../../../src/sim/raster/humidity";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";

const T_OUT = 275.15;
const T_IN = 294.15;

function doc(phiIn: number | undefined, humidity = true): SceneDocument {
  return {
    name: "F",
    domain: { width: 1, height: 0.5 },
    grid: { nx: 10, ny: 5 },
    initialTemperature: T_OUT,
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
        geometry: { kind: "rect", width: 0.45, height: 0.5 },
        transform: { x: 0.725, y: 0.25, rotation: 0 },
        material: "air",
        role: { kind: "none" },
        initialTemperature: T_IN,
        ...(phiIn === undefined ? {} : { initialHumidity: phiIn }),
      },
      {
        id: "W",
        name: "Wand",
        geometry: { kind: "rect", width: 0.1, height: 0.5 },
        transform: { x: 0.45, y: 0.25, rotation: 0 },
        material: "wall",
        role: { kind: "none" },
      },
    ],
    flow: {
      boundary: {
        west: { type: "outlet" },
        east: { type: "wall" },
        south: { type: "wall" },
        north: { type: "wall" },
      },
      ...(humidity ? { humidity: { ambient: 0.8 } } : {}),
    },
  };
}

describe("Feuchte: Einstellungen und Anfangsfeld", () => {
  it("Einstellungen: q_b aus der Umgebungsfeuchte bei der Szenentemperatur, Standardwerte", () => {
    const s = humiditySettings(doc(0.5));
    expect(s).not.toBeNull();
    expect(s?.qb).toBeCloseTo(specificHumidity(T_OUT, 0.8), 15);
    expect(s?.pressure).toBe(P_STD);
    expect(s?.diffusivity).toBe(VAPOUR_DIFFUSIVITY);
    expect(s?.buoyancy).toBe(true);
    expect(humiditySettings(doc(0.5, false))).toBeNull();
    const d = doc(0.5);
    const p = {
      ...d,
      flow: {
        ...(d.flow as NonNullable<SceneDocument["flow"]>),
        humidity: { ambient: 0.8, pressure: 90000, diffusivity: 1e-5, buoyancy: false },
      },
    };
    expect(humiditySettings(p)).toEqual({
      qb: specificHumidity(T_OUT, 0.8, 90000),
      pressure: 90000,
      diffusivity: 1e-5,
      buoyancy: false,
    });
  });

  it("Luftmasse 21 °C/50 %: w = q₀ − q_b innen, 0 außen und in der Wand, angeschnittene Zelle ½", () => {
    const d = doc(0.5);
    const w = humidityField(d, rasterizeScene(d)) as Float64Array;
    const dq = specificHumidity(T_IN, 0.5) - specificHumidity(T_OUT, 0.8);
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 10; i++) {
        const v = w[j * 10 + i] as number;
        if (i <= 4)
          expect(v).toBe(0); // außen und Wand (x 0,4…0,5)
        else if (i <= 8) expect(v).toBeCloseTo(dq, 15);
        else expect(v).toBeCloseTo(dq / 2, 15); // x 0,9…0,95 bedeckt
      }
    }
  });

  it("Luftmasse ohne eigene Feuchte trägt die spezifische Feuchte der Umgebung (w = 0)", () => {
    const d = doc(undefined);
    const w = humidityField(d, rasterizeScene(d)) as Float64Array;
    expect(w.every((v) => v === 0)).toBe(true);
  });

  it("Szenenformat: initialHumidity und flow.humidity geprüft, JSON-Rundreise; Kommando mit Undo", () => {
    const d = doc(0.5);
    expect(decodeScene(JSON.parse(JSON.stringify(d)))).toEqual(d);
    const bad = JSON.parse(JSON.stringify(d));
    bad.shapes[0].initialHumidity = 1.5;
    expect(() => decodeScene(bad)).toThrow(/initialHumidity/);
    const bad2 = JSON.parse(JSON.stringify(d));
    bad2.flow.humidity.ambient = -0.1;
    expect(() => decodeScene(bad2)).toThrow(/ambient/);
    const bad3 = JSON.parse(JSON.stringify(d));
    bad3.flow.humidity.pressure = 0;
    expect(() => decodeScene(bad3)).toThrow(/pressure/);
    const r = applyCommand(d, { type: "updateShape", id: "L1", changes: { initialHumidity: 0.6 } });
    expect(r.doc.shapes[0]?.initialHumidity).toBe(0.6);
    expect(applyCommand(r.doc, r.inverse).doc.shapes[0]?.initialHumidity).toBe(0.5);
    const r2 = applyCommand(d, { type: "updateShape", id: "L1", changes: { initialHumidity: null } });
    expect("initialHumidity" in (r2.doc.shapes[0] as object)).toBe(false);
  });
});
