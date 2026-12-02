// Genauigkeitsmodus als Browser-Einstellung (wie Ansicht und Anzeigeeinheiten, nicht Teil der Szene).

import type { AccuracyMode } from "../sim/modes";

export const MODE_STORAGE_KEY = "heat2d.mode";

interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export function loadMode(storage: StorageLike | null): AccuracyMode {
  try {
    return storage?.getItem(MODE_STORAGE_KEY) === "accurate" ? "accurate" : "interactive";
  } catch {
    return "interactive";
  }
}

export function saveMode(storage: StorageLike | null, mode: AccuracyMode): void {
  try {
    storage?.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // Speicher gesperrt (privater Modus): Einstellung gilt nur für diese Sitzung
  }
}
