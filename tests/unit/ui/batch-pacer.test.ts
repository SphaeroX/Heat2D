import { describe, expect, it } from "vitest";
import { BATCH_BUDGET_MS, BatchPacer, MAX_IN_FLIGHT } from "../../../src/ui/frame-budget";

// Task_66: Rechen-Batches unabhängig vom Bild – höchstens zwei Aufträge unterwegs, Rückmeldungen veralteter
// Batches (Löserwechsel) zählen nicht, GPU-Belegung ohne timestamp-query aus der Wanduhr: Ende minus
// max(Übermittlung, Ende des vorigen Batches) – ein Batch, der hinter dem vorigen wartet, zählt nur ab dessen Ende.

describe("BatchPacer (Task_66)", () => {
  it("Budget 4–6 ms GPU je Batch, höchstens zwei unterwegs", () => {
    expect(BATCH_BUDGET_MS).toBeGreaterThanOrEqual(4);
    expect(BATCH_BUDGET_MS).toBeLessThanOrEqual(6);
    expect(MAX_IN_FLIGHT).toBe(2);
  });

  it("zählt Aufträge unterwegs gegen die Grenze", () => {
    const p = new BatchPacer();
    expect(p.canIssue()).toBe(true);
    const a = p.issue(0);
    expect(p.canIssue()).toBe(true);
    expect(p.canIssue(1)).toBe(false);
    p.issue(1);
    expect(p.inFlight).toBe(2);
    expect(p.canIssue()).toBe(false);
    p.done(a, 5);
    expect(p.inFlight).toBe(1);
    expect(p.canIssue()).toBe(true);
  });

  it("Wanduhr-Belegung bei Überlappung: ab dem Ende des vorigen Batches", () => {
    const p = new BatchPacer();
    const a = p.issue(0);
    const b = p.issue(1);
    expect(p.done(a, 5)).toBeCloseTo(5, 12);
    // b wartete bis 5 auf a: Belegung 5 → 9 = 4 ms, nicht 8
    expect(p.done(b, 9)).toBeCloseTo(4, 12);
    // Lücke: c erst bei 20 übermittelt, fertig bei 23 → 3 ms
    const c = p.issue(20);
    expect(p.done(c, 23)).toBeCloseTo(3, 12);
  });

  it("veraltete Rückmeldung nach reset: ignoriert (null), Zähler neu", () => {
    const p = new BatchPacer();
    const a = p.issue(0);
    p.issue(1);
    p.reset();
    expect(p.inFlight).toBe(0);
    expect(p.done(a, 4)).toBeNull();
    expect(p.inFlight).toBe(0);
    const b = p.issue(10);
    expect(p.done(b, 12)).toBeCloseTo(2, 12);
  });
});
