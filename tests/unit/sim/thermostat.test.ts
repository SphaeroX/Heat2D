// Thermostat (Task_17) am konzentrierten Glied C dT/dt = u P − (T − T_a)/R, exakt je Abtastschritt
// integriert (Strecke im Test, unabhängig vom Code). Orakel: docs/research/Task_17-sonne-thermostat.md, 6.1/6.2.
import { describe, expect, it } from "vitest";
import { ThermostatController } from "../../../src/sim/thermostat";

const C = 5e4;
const R = 0.05;
const P = 1000;
const TA = 278.15; // 5 °C
const TAU = R * C; // 2500 s

/** Strecke über h mit konstantem u exakt weiterrechnen. */
const plant = (T: number, u: number, h: number) => {
  const Tinf = TA + u * P * R;
  return Tinf + (T - Tinf) * Math.exp(-h / TAU);
};

describe("Zweipunktregler mit Hysterese", () => {
  it("Periode 238,16 s und Einschaltdauer 0,30 (h = 0,05 s), Band 20 °C ± 0,5 K bis auf θ·dT/dt", () => {
    const c = new ThermostatController({ sensor: "T1", mode: "onOff", setpoint: 293.15, hysteresis: 1 }, 1);
    const h = 0.05;
    let T = TA;
    let t = 0;
    const ons: number[] = [];
    let last = 0;
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    let on = 0;
    let total = 0;
    while (t < 20_000) {
      const u = c.update(T, h);
      if (u === 1 && last === 0) ons.push(t);
      last = u;
      T = plant(T, u, h);
      t += h;
      if (t > 5000) {
        lo = Math.min(lo, T);
        hi = Math.max(hi, T);
        on += u * h;
        total += h;
      }
    }
    const periods = ons
      .slice(-10)
      .map((v, k, a) => (k ? v - (a[k - 1] as number) : 0))
      .slice(1);
    const mean = periods.reduce((a, b) => a + b, 0) / periods.length;
    expect(Math.abs(mean - 238.162)).toBeLessThan(0.2);
    expect(Math.abs(on / total - 0.29994)).toBeLessThan(0.002);
    // Überschwingen ≤ (T∞ − T_hi)(1 − e^(−h/τ)) bzw. (T_lo − T_a)(1 − e^(−h/τ))
    expect(hi).toBeLessThan(293.65 + 34.5 * (1 - Math.exp(-h / TAU)) + 1e-9);
    expect(lo).toBeGreaterThan(292.65 - 14.5 * (1 - Math.exp(-h / TAU)) - 1e-9);
  });
});

describe("PI-Regler", () => {
  it("unsaturiert, T_i = τ: geschlossener Kreis erster Ordnung T(t) = 5 + 15 (1 − e^(−t/1250 s)) °C (< 1e-3 K bei h = 0,5 s)", () => {
    const c = new ThermostatController({ sensor: "T1", mode: "pi", setpoint: 293.15, kp: 0.04, ti: 2500 }, 1);
    const h = 0.5;
    let T = TA;
    let err = 0;
    for (let t = 0; t < 12_500; t += h) {
      const u = c.update(T, h);
      T = plant(T, u, h);
      const ref = TA + 15 * (1 - Math.exp(-(t + h) / 1250));
      err = Math.max(err, Math.abs(T - ref));
    }
    expect(err).toBeLessThan(1e-3);
    expect(Math.abs(T - 293.15)).toBeLessThan(1e-3);
  });

  it("gesättigt (K_p = 0,5, T_i = 600 s, Start 5 °C): Klemmen verhindert Überschwingen, Endwert 20 °C, I = 0,3", () => {
    const c = new ThermostatController({ sensor: "T1", mode: "pi", setpoint: 293.15, kp: 0.5, ti: 600 }, 1);
    const h = 1;
    let T = TA;
    let max = 0;
    for (let t = 0; t < 40_000; t += h) {
      const u = c.update(T, h);
      T = plant(T, u, h);
      max = Math.max(max, T);
    }
    expect(max).toBeLessThan(293.15 + 0.02);
    expect(Math.abs(T - 293.15)).toBeLessThan(1e-4);
    expect(c.output).toBeCloseTo(0.3, 4);
  });

  it("Kühlen (negative Leistung) spiegelt die Regel; Zurücksetzen löscht den Zustand", () => {
    const c = new ThermostatController({ sensor: "T1", mode: "onOff", setpoint: 293.15, hysteresis: 1 }, -1);
    expect(c.update(300, 1)).toBe(1);
    expect(c.update(292, 1)).toBe(0);
    const p = new ThermostatController({ sensor: "T1", mode: "pi", setpoint: 293.15, kp: 0.5, ti: 600 }, 1);
    p.update(280, 100);
    p.reset();
    expect(p.output).toBe(0);
  });
});
