// Task_61: Feuchteformeln (Magnus nach Alduchov & Eskridge 1996). Orakel: Tabelle und Mischgerade der Aufarbeitung
// docs/research/Task_59-luftaustausch-feuchte.md, 7.5 (gleiche Formel: 10⁻³ relativ, Taupunkt ±0,05 K), Sättigungsdruck
// nach Wagner & Pruß (IAPWS-95, unabhängig: 0,3 %, Taupunkt ±0,1 K), Rundreise 10⁻¹².
import { describe, expect, it } from "vitest";
import {
  BETA_Q,
  dewPoint,
  humidAirDensity,
  mixingRatio,
  relativeHumidity,
  saturationPressure,
  specificFromMixing,
  specificHumidity,
  vapourPressure,
} from "../../../src/sim/humidity";

const K = 273.15;
const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);

describe("Feuchteformeln", () => {
  it("Sättigungsdruck gegen IAPWS-95 auf 0,3 %", () => {
    const iapws: [number, number][] = [
      [0, 611.213],
      [2, 705.969],
      [10, 1228.11],
      [20, 2339.19],
      [21, 2488.1],
      [22, 2645.22],
    ];
    for (const [t, ps] of iapws) expect(rel(saturationPressure(t + K), ps)).toBeLessThan(3e-3);
  });

  it("Tabelle 7.5: p_s, p_v, x, q, Taupunkt, Dichte", () => {
    const rows: [number, number, number, number | null, number][] = [
      // t °C, φ, x g/kg, q g/kg, Taupunkt °C
      [21, 0.5, 7.712, 7.653, 10.18],
      [22, 0.5, 8.205, 8.138, 11.1],
      [20, 0.5, 7.245, null, 9.26],
      [21, 0.6, 9.277, null, 12.94],
      [21, 0.4, 6.154, null, 6.88],
      [2, 0.8, 3.484, 3.472, -1.09],
      [2, 1, 4.361, null, 2.0],
      [0, 0.8, 3.015, null, -3.04],
      [-5, 0.8, 2.079, null, -7.92],
    ];
    for (const [t, phi, x, q, td] of rows) {
      const qq = specificHumidity(t + K, phi);
      expect(rel(mixingRatio(qq) * 1000, x)).toBeLessThan(1e-3);
      if (q !== null) expect(rel(qq * 1000, q)).toBeLessThan(1e-3);
      expect(Math.abs(dewPoint(qq) - K - td)).toBeLessThan(0.05);
    }
    expect(rel(saturationPressure(21 + K), 2481.89)).toBeLessThan(1e-3);
    expect(rel(vapourPressure(specificHumidity(21 + K, 0.5)), 1240.94)).toBeLessThan(1e-3);
    expect(rel(vapourPressure(specificHumidity(2 + K, 0.8)), 564.37)).toBeLessThan(1e-3);
    expect(rel(humidAirDensity(21 + K, specificHumidity(21 + K, 0.5)), 1.1944)).toBeLessThan(1e-3);
    expect(rel(humidAirDensity(2 + K, specificHumidity(2 + K, 0.8)), 1.2802)).toBeLessThan(1e-3);
    // Taupunkt gegen IAPWS-Umkehrung
    expect(Math.abs(dewPoint(specificHumidity(21 + K, 0.5)) - K - 10.19)).toBeLessThan(0.1);
    expect(Math.abs(dewPoint(specificHumidity(2 + K, 0.8)) - K + 1.08)).toBeLessThan(0.1);
  });

  it("Rundreise φ → q → φ und x ↔ q auf 10⁻¹²", () => {
    for (const t of [-10, 2, 21, 40])
      for (const phi of [0.05, 0.5, 0.8, 1.2]) {
        const q = specificHumidity(t + K, phi);
        expect(Math.abs(relativeHumidity(t + K, q) - phi)).toBeLessThan(1e-12);
        expect(Math.abs(specificFromMixing(mixingRatio(q)) - q)).toBeLessThan(1e-15);
      }
  });

  it("Mischgerade 2 °C/80 % in 21 °C/50 %: φ, Taupunkt, φ nach Erwärmen", () => {
    const qi = specificHumidity(21 + K, 0.5);
    const qa = specificHumidity(2 + K, 0.8);
    const rows: [number, number, number, number, number, number][] = [
      [0.25, 16.25, 6.608, 58.2, 8.01, 43.2],
      [0.5, 11.5, 5.562, 66.7, 5.51, 36.4],
      [0.8, 5.8, 4.308, 76.0, 1.89, 28.2],
      [1, 2, 3.472, 80.0, -1.09, 22.7],
    ];
    for (const [f, t, q, phi, td, phi21] of rows) {
      const T = (1 - f) * (21 + K) + f * (2 + K);
      const qq = (1 - f) * qi + f * qa;
      expect(Math.abs(T - K - t)).toBeLessThan(1e-9);
      expect(rel(qq * 1000, q)).toBeLessThan(1e-3);
      expect(Math.abs(relativeHumidity(T, qq) * 100 - phi)).toBeLessThan(0.06);
      expect(Math.abs(dewPoint(qq) - K - td)).toBeLessThan(0.05);
      expect(Math.abs(relativeHumidity(21 + K, qq) * 100 - phi21)).toBeLessThan(0.06);
    }
  });

  it("β_q = 1/ε − 1 = 0,608; b = g·β_q·Δq = 0,02493 m/s² für Δq = 4,181 g/kg", () => {
    expect(BETA_Q).toBeCloseTo(0.6078, 4);
    // Aufarbeitung rechnet mit gerundetem β_q = 0,608 (0,02493); exakt 0,02492
    expect(9.80665 * BETA_Q * 4.181e-3).toBeCloseTo(0.02493, 4);
  });
});
