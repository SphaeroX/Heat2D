// Task_59: Lock-Exchange im feineren Gitter (langsam, ≈ 30 s): f64 480 × 32, Fr = 0,574 ± 4 % (Aufarbeitung 7.6).
import { describe, expect, it } from "vitest";
import { LOCK_EXCHANGE, runLockExchangeRef } from "../../../src/validation/lock-exchange";
import { HARTEL_FR } from "../../../src/validation/references";

describe("Lock-Exchange fein (Task_59)", () => {
  it("f64 480 × 32: Fr = 0,574 ± 4 %, Schranken und Energie", { timeout: 300_000 }, () => {
    const r = runLockExchangeRef(480, 32);
    console.info(`Lock-Exchange 480×32: Fr = ${r.fr.toFixed(4)}, Schritte ${r.steps}`);
    expect(Math.abs(r.fr - HARTEL_FR) / HARTEL_FR).toBeLessThan(0.04);
    expect(r.tMin).toBeGreaterThan(LOCK_EXCHANGE.tCold - 1e-9);
    expect(r.tMax).toBeLessThan(LOCK_EXCHANGE.tCold + LOCK_EXCHANGE.dT + 1e-9);
    expect(r.energyRel).toBeLessThan(1e-10);
  });
});
