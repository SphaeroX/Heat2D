// Task_63: Einlass-Zustand je Seite. Szenenfelder `temperature`/`humidity` an `inlet`/`outlet`, daraus die
// Einströmwerte je Seite (Temperatur in K, Feuchte als w = q_ein − q_b), und die Randflüsse der f64-Advektion mit
// dem Wert der jeweiligen Seite (Handrechnung).
import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../src/core/scene/types";
import { decodeScene as validateScene } from "../../../src/core/scene/validate";
import { specificHumidity } from "../../../src/sim/humidity";
import { inflowHumidity, inflowTemperature, sideValue } from "../../../src/sim/inflow";
import { humiditySettings } from "../../../src/sim/raster/humidity";
import { advectiveFaceFlux } from "../../../src/sim/ref/convection";
import { type ScalarGeometry, scalarRate } from "../../../src/sim/ref/scalar";

const TB = 275.15;

function doc(flow?: SceneDocument["flow"]): SceneDocument {
  return {
    name: "Kanal",
    domain: { width: 0.4, height: 0.1 },
    grid: { nx: 8, ny: 2 },
    initialTemperature: TB,
    background: { material: "air" },
    boundary: {
      west: { type: "adiabatic" },
      east: { type: "adiabatic" },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: {
      air: { name: "Luft", k: 0.0259, rho: 1.2, cp: 1006, phase: "fluid", mu: 1.81e-5, beta: 1 / 293.15 },
    },
    shapes: [],
    ...(flow ? { flow } : {}),
  };
}

const walls = { south: { type: "wall" as const }, north: { type: "wall" as const } };

describe("Szenenfelder (Task_63)", () => {
  it("inlet und outlet tragen temperature und humidity; Prüfung mit Pfad", () => {
    const d = doc({
      boundary: {
        west: { type: "inlet", velocity: 0.1, temperature: 291.15, humidity: 0.4 },
        east: { type: "outlet", temperature: 280, humidity: 0.9 },
        ...walls,
      },
    });
    const v = validateScene(JSON.parse(JSON.stringify(d)));
    expect(v.flow?.boundary.west).toEqual({
      type: "inlet",
      velocity: 0.1,
      temperature: 291.15,
      humidity: 0.4,
    });
    expect(v.flow?.boundary.east).toEqual({ type: "outlet", temperature: 280, humidity: 0.9 });
    const bad = (b: unknown) => () =>
      validateScene(
        JSON.parse(JSON.stringify({ ...d, flow: { boundary: { ...d.flow?.boundary, west: b } } })),
      );
    expect(bad({ type: "inlet", velocity: 0.1, temperature: 0 })).toThrow(
      /flow\.boundary\.west\.temperature/,
    );
    expect(bad({ type: "outlet", humidity: 1.2 })).toThrow(/flow\.boundary\.west\.humidity/);
    expect(bad({ type: "outlet", humidity: -0.1 })).toThrow(/flow\.boundary\.west\.humidity/);
    expect(bad({ type: "wall", temperature: 290 })).toThrow(/flow\.boundary\.west/);
  });

  it("ohne die neuen Felder: kein Einströmwert je Seite (Löser bitgleich mit dem Bezugswert)", () => {
    expect(inflowTemperature(doc())).toBeNull();
    const d = doc({
      boundary: { west: { type: "inlet", velocity: 0.1 }, east: { type: "outlet" }, ...walls },
    });
    expect(inflowTemperature(d)).toBeNull();
    expect(inflowHumidity(d, humiditySettings(d))).toBeNull();
  });

  it("Temperatur je Seite, fehlende Seiten mit T_b", () => {
    const d = doc({
      boundary: {
        west: { type: "inlet", velocity: 0.1, temperature: 293.15 },
        east: { type: "outlet" },
        ...walls,
      },
    });
    expect(inflowTemperature(d)).toEqual({ west: 293.15, east: TB, south: TB, north: TB });
  });

  it("Feuchte je Seite als w = q(T_Seite, φ) − q_b; ohne φ trägt die Seite q_b (w = 0)", () => {
    const d = doc({
      boundary: {
        west: { type: "inlet", velocity: 0.1, temperature: 291.15, humidity: 0.4 },
        east: { type: "outlet", temperature: 300 },
        south: { type: "outlet", humidity: 0.95 },
        north: { type: "wall" },
      },
      humidity: { ambient: 0.8 },
    });
    const hs = humiditySettings(d);
    expect(hs).not.toBeNull();
    const qb = specificHumidity(TB, 0.8);
    const w = inflowHumidity(d, hs);
    expect(w?.west).toBeCloseTo(specificHumidity(291.15, 0.4) - qb, 15);
    expect(w?.east).toBe(0);
    expect(w?.south).toBeCloseTo(specificHumidity(TB, 0.95) - qb, 15);
    expect(w?.north).toBe(0);
    // ohne Feuchte in der Szene: keine Feuchte-Einströmwerte
    expect(inflowHumidity(doc(d.flow && { boundary: d.flow.boundary }), null)).toBeNull();
  });

  it("sideValue: Zahl gilt für alle Seiten", () => {
    expect(sideValue(3, "north")).toBe(3);
    expect(sideValue({ west: 1, east: 2, south: 3, north: 4 }, "east")).toBe(2);
  });
});

describe("Randflüsse mit Einströmwert je Seite (Handrechnung)", () => {
  // 2 × 1 Zellen, T = (10, 20); u-Flächen i = 0..2, v-Flächen (i, j) mit j = 0 (Süd) und 1 (Nord)
  const T = [10, 20];
  const fu = [1, 0, -2];
  const fv = [0.5, 0, -0.25, 0];
  const cf = 3;
  const tin = { west: 100, east: 200, south: 300, north: 400 };

  it("einströmend der Wert der Seite, ausströmend die Zelle", () => {
    const { hx, hy } = advectiveFaceFlux(2, 1, T, fu, fv, cf, tin);
    expect(hx(0, 0)).toBe(cf * 1 * 100);
    expect(hx(2, 0)).toBe(cf * -2 * 200);
    expect(hy(0, 0)).toBe(cf * 0.5 * 300);
    expect(hy(1, 0)).toBe(0);
    expect(hy(0, 1)).toBe(cf * -0.25 * 400);
    // Ausströmen: Zellwert, unabhängig vom Einströmwert
    const out = advectiveFaceFlux(2, 1, T, [-1, 0, 2], [-0.5, 0, 0.25, 0], cf, tin);
    expect(out.hx(0, 0)).toBe(cf * -1 * 10);
    expect(out.hx(2, 0)).toBe(cf * 2 * 20);
    expect(out.hy(0, 0)).toBe(cf * -0.5 * 10);
    expect(out.hy(0, 1)).toBe(cf * 0.25 * 10);
  });

  it("Zahl als Einströmwert: wie bisher an allen Seiten", () => {
    const a = advectiveFaceFlux(2, 1, T, fu, fv, cf, 7);
    const b = advectiveFaceFlux(2, 1, T, fu, fv, cf, { west: 7, east: 7, south: 7, north: 7 });
    for (const i of [0, 1, 2]) expect(a.hx(i, 0)).toBe(b.hx(i, 0));
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const)
      expect(a.hy(i, j)).toBe(b.hy(i, j));
  });

  it("Skalarrate: Zufuhr je Seite F·w_Seite", () => {
    const sg: ScalarGeometry = {
      nx: 2,
      ny: 1,
      dx: 1,
      dy: 1,
      tu: new Float64Array(3).fill(1),
      tv: new Float64Array(4).fill(1),
      eps: new Float64Array([1, 1]),
    };
    const r = scalarRate(sg, new Float64Array([0, 0]), fu, fv, 0, tin);
    // Zelle 0: West ein 1·100, Süd ein 0,5·300, Nord ein 0,25·400; Zelle 1: Ost ein 2·200
    expect(r[0]).toBe(100 + 150 + 100);
    expect(r[1]).toBe(400);
  });
});
