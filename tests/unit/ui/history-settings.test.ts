import { describe, expect, it } from "vitest";
import {
  defaultHistoryMiB,
  HISTORY_OPTIONS_MIB,
  historyBudgetBytes,
  parseHistorySetting,
} from "../../../src/ui/history-settings";

// Task_26: Speicherbudget des Verlaufs als Browser-Einstellung `heat2d.history` (MiB oder „off“).
describe("Verlaufs-Einstellung", () => {
  it("Vorgabe: 256 MiB GPU, 128 MiB auf kleinen Geräten, 64 MiB im CPU-Modus", () => {
    expect(defaultHistoryMiB({ cpu: false, small: false })).toBe(256);
    expect(defaultHistoryMiB({ cpu: false, small: true })).toBe(128);
    expect(defaultHistoryMiB({ cpu: true, small: false })).toBe(64);
  });
  it("gespeicherter Wert: Zahl aus der Auswahl oder off; sonst Vorgabe (null)", () => {
    expect(parseHistorySetting("off")).toBe("off");
    expect(parseHistorySetting("512")).toBe(512);
    expect(parseHistorySetting("17")).toBeNull();
    expect(parseHistorySetting(null)).toBeNull();
    expect(HISTORY_OPTIONS_MIB).toContain(64);
  });
  it("Budget in Byte; off = 0", () => {
    expect(historyBudgetBytes("off", { cpu: false, small: false })).toBe(0);
    expect(historyBudgetBytes(null, { cpu: true, small: false })).toBe(64 * 2 ** 20);
    expect(historyBudgetBytes(128, { cpu: false, small: false })).toBe(128 * 2 ** 20);
  });
});
