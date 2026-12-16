// Task_61: abgeleitete Feuchte-Ansichten je Zelle aus T und w = q − q_b (Aufarbeitung Task_59, 4 und 6). Orakel:
// Feuchteformeln (eigener Test gegen Tabelle 7.5) und die Markierungsregeln: Übersättigung φ > 1, Tauwasser-Risiko an
// einer Fluidzelle, deren Nachbarzelle ohne Fluid kälter ist als ihr Taupunkt; Zellen ohne Fluid tragen den Platzhalter.
import { describe, expect, it } from "vitest";
import { dewPoint, mixingRatio, relativeHumidity, specificHumidity } from "../../../src/sim/humidity";
import {
  HUMIDITY_VIEW_MODE,
  humidityViewField,
  VIEW_NO_FLUID,
  VIEW_RISK,
  VIEW_SUPERSAT,
} from "../../../src/sim/humidity-view";

const K = 273.15;

describe("Feuchte-Ansichten", () => {
  // 4 × 1: Fluid 21 °C/50 %, Fluid 21 °C/50 % neben kalter Wand (5 °C), Wand, Fluid 2 °C übersättigt (120 %)
  const qb = specificHumidity(2 + K, 0.8);
  const q50 = specificHumidity(21 + K, 0.5);
  const q120 = specificHumidity(2 + K, 1.2);
  const T = Float64Array.from([21 + K, 21 + K, 5 + K, 2 + K]);
  const w = Float64Array.from([q50 - qb, q50 - qb, -1e30, q120 - qb]);
  const run = (mode: number) => humidityViewField(mode, T, w, 4, 1, qb, 101325);

  it("relative Feuchte φ, Wasserbeladung x in g/kg, Taupunkt in K", () => {
    const rh = run(HUMIDITY_VIEW_MODE.relative);
    expect(rh[0]).toBeCloseTo(relativeHumidity(21 + K, q50), 12);
    const x = run(HUMIDITY_VIEW_MODE.mixingRatio);
    expect(x[0]).toBeCloseTo(mixingRatio(q50) * 1000, 10);
    const td = run(HUMIDITY_VIEW_MODE.dewPoint);
    expect(td[0]).toBeCloseTo(dewPoint(q50), 10);
  });

  it("Markierungen: Tauwasser-Risiko, Übersättigung, Wand ohne Fluid als Platzhalter", () => {
    for (const mode of [0, 1, 2]) {
      const v = run(mode);
      expect(v[1]).toBe(VIEW_RISK); // Wand 5 °C < Taupunkt 10,2 °C
      expect(v[2]).toBe(VIEW_NO_FLUID);
      expect(v[3]).toBe(VIEW_SUPERSAT); // Taupunkt 4,58 °C < Wand 5 °C: kein Risiko, aber φ = 120 %
    }
  });

  it("Übersättigung ohne kalte Nachbarwand", () => {
    const T2 = Float64Array.from([2 + K, 2 + K]);
    const w2 = Float64Array.from([q120 - qb, 0]);
    const v = humidityViewField(HUMIDITY_VIEW_MODE.relative, T2, w2, 2, 1, qb, 101325);
    expect(v[0]).toBe(VIEW_SUPERSAT);
    expect(v[1]).toBeCloseTo(0.8, 12);
    // warme Wand (25 °C) neben feuchter Luft: kein Risiko
    const T3 = Float64Array.from([21 + K, 25 + K]);
    const w3 = Float64Array.from([q50 - qb, -1e30]);
    expect(humidityViewField(0, T3, w3, 2, 1, qb, 101325)[0]).toBeCloseTo(0.5, 12);
  });
});
