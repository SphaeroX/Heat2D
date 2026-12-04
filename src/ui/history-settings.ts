// Speicherbudget des Verlaufs (Task_26) als Browser-Einstellung `heat2d.history` (nicht in der Szene).
// Vorgabe nach Gerät: 256 MiB GPU, 128 MiB auf kleinen Geräten (navigator.deviceMemory ≤ 4 oder grober
// Zeiger), 64 MiB im CPU-Modus. WebGPU kennt keine Abfrage des freien Grafikspeichers. Kein DOM.

export const HISTORY_STORAGE_KEY = "heat2d.history";
/** wählbare Budgets in MiB */
export const HISTORY_OPTIONS_MIB = [32, 64, 128, 256, 512, 1024] as const;
export type HistorySetting = (typeof HISTORY_OPTIONS_MIB)[number] | "off";

export interface HistoryDevice {
  cpu: boolean;
  small: boolean;
}

export function defaultHistoryMiB(d: HistoryDevice): number {
  return d.cpu ? 64 : d.small ? 128 : 256;
}

/** gespeicherter Wert → Einstellung; null = Vorgabe des Geräts */
export function parseHistorySetting(v: string | null): HistorySetting | null {
  if (v === "off") return "off";
  const n = Number(v);
  return (HISTORY_OPTIONS_MIB as readonly number[]).includes(n) ? (n as HistorySetting) : null;
}

export function historyBudgetBytes(s: HistorySetting | null, d: HistoryDevice): number {
  if (s === "off") return 0;
  return (s ?? defaultHistoryMiB(d)) * 2 ** 20;
}
