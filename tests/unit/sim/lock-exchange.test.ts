// Task_59: Lock-Exchange (Schwerestrom) als Orakel für getrennte Luftmassen. Szene = Hintergrund (kalt) + Luftmasse
// (warm, gleicher Materialschlüssel), f64-Referenzlöser über den Szenenpfad. Sollwert Fr = 0,574 (Härtel, Meiburg &
// Necker 2000, Gr = 1,25·10⁶, Haftwände); Aufbau und Toleranzen: docs/research/Task_59-luftaustausch-feuchte.md, 7.6.
import { describe, expect, it } from "vitest";
import { decodeScene } from "../../../src/core/scene/validate";
import {
  fitFrontSpeed,
  LOCK_EXCHANGE,
  lockExchangeScene,
  runLockExchangeRef,
} from "../../../src/validation/lock-exchange";
import { HARTEL_FR } from "../../../src/validation/references";

describe("Lock-Exchange (Task_59)", () => {
  it("Parameter ergeben Gr = 1,25·10⁶ und u_b = √(g′h)", () => {
    const { h, beta, dT, nu } = LOCK_EXCHANGE;
    const gPrime = 9.80665 * beta * dT;
    const ub = Math.sqrt(gPrime * h);
    expect(((ub * h) / nu) ** 2).toBeCloseTo(1.25e6, -3);
    expect(LOCK_EXCHANGE.ub).toBeCloseTo(ub, 12);
    expect(HARTEL_FR).toBe(0.574);
  });

  it("Szene ist gültig: Luftmasse aus dem strömenden Fluid über der linken Hälfte", () => {
    const doc = lockExchangeScene(240, 16);
    expect(() => decodeScene(doc)).not.toThrow();
    expect(doc.shapes).toHaveLength(1);
    expect(doc.shapes[0]?.material).toBe(doc.background.material);
    expect(doc.shapes[0]?.initialTemperature).toBeGreaterThan(doc.initialTemperature);
  });

  it("Frontgeschwindigkeit aus Stichproben: Ausgleichsgerade im Fenster", () => {
    const s = Array.from({ length: 50 }, (_, k) => ({ t: k * 0.4, x: 0.5 * k * 0.4 + 0.1 }));
    expect(fitFrontSpeed(s, 5, 15)).toBeCloseTo(0.5, 12);
  });

  it("f64 240 × 16: Fr = 0,574 ± 6 %, T in den Anfangsgrenzen, Energie erhalten", () => {
    const r = runLockExchangeRef(240, 16);
    console.info(`Lock-Exchange 240×16: Fr = ${r.fr.toFixed(4)}, Schritte ${r.steps}`);
    expect(Math.abs(r.fr - HARTEL_FR) / HARTEL_FR).toBeLessThan(0.06);
    expect(r.tMin).toBeGreaterThan(LOCK_EXCHANGE.tCold - 1e-9);
    expect(r.tMax).toBeLessThan(LOCK_EXCHANGE.tCold + LOCK_EXCHANGE.dT + 1e-9);
    expect(r.energyRel).toBeLessThan(1e-10);
    expect(r.maxSpeed).toBeGreaterThan(0.3 * LOCK_EXCHANGE.ub);
    // Öffnungsformel q = (C_d/3)·√(g′H³) mit H = Kanalhöhe: Plausibilitätsband 0,15…0,33 (Aufarbeitung 7.6);
    // netto fließt durch die Mittellinie nichts (Massenerhaltung, geschlossener Kanal)
    console.info(
      `Lock-Exchange 240×16: q* = ${r.qStar.toFixed(4)}, |Q_netto|/Q⁺ ≤ ${r.netRel.toExponential(2)}`,
    );
    expect(r.qStar).toBeGreaterThan(0.15);
    expect(r.qStar).toBeLessThan(0.33);
    expect(r.netRel).toBeLessThan(1e-6);
  });
});
