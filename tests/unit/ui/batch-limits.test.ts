import { describe, expect, it } from "vitest";
import { BATCH_BUDGET_MS, batchLimits, isHeavyBatch } from "../../../src/ui/frame-budget";

// Task_66: Grenzen der Rechen-Batches. Zwei unterwegs und Verketten nur, solange ein Batch sein Budget einhalten
// kann; braucht schon der kleinste Batch mehr als das Doppelte (2048², Software-Adapter), rechnet die Laufzeit wie
// vor Task_66 einen Auftrag je Bild (Überlappen brächte dort < 10 %, verlängerte aber die Bildlatenz um einen Batch).
// Thermostate: einer unterwegs (Regelkreis über zurückgelesene Sensoren), Verketten erlaubt.

describe("batchLimits (Task_66)", () => {
  it("normal: zwei unterwegs, verketten", () => {
    expect(batchLimits({ heavy: false, thermostats: false })).toEqual({ inFlight: 2, chain: true });
  });
  it("Thermostate: einer unterwegs, verketten", () => {
    expect(batchLimits({ heavy: false, thermostats: true })).toEqual({ inFlight: 1, chain: true });
  });
  it("schwerer Batch: einer unterwegs, ein Batch je Bild", () => {
    expect(batchLimits({ heavy: true, thermostats: false })).toEqual({ inFlight: 1, chain: false });
    expect(batchLimits({ heavy: true, thermostats: true })).toEqual({ inFlight: 1, chain: false });
  });
  it("schwer = mehr als das doppelte Budget", () => {
    expect(isHeavyBatch(2 * BATCH_BUDGET_MS, BATCH_BUDGET_MS)).toBe(false);
    expect(isHeavyBatch(2 * BATCH_BUDGET_MS + 0.01, BATCH_BUDGET_MS)).toBe(true);
    expect(isHeavyBatch(Number.NaN, BATCH_BUDGET_MS)).toBe(false);
  });
});
