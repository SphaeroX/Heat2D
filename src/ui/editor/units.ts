// Anzeigeeinheiten des Editors ↔ SI (Dokumentmodell). Dünne Hülle um das zentrale Einheitenmodul
// `src/core/units/units.ts` (Task_08); kein DOM.

import {
  DEFAULT_UNIT,
  formatQuantityValue,
  fromUnit,
  parseQuantity as parseCore,
  type QuantityKind,
  toUnit,
  type UnitContext,
} from "../../core/units/units";
import type { Locale } from "../i18n/translate";

export type { QuantityKind, UnitContext };

/** Standard-Anzeigeeinheit je Größe (steht neben dem Eingabefeld). */
export const DISPLAY_UNIT: Record<QuantityKind, string> = DEFAULT_UNIT;

/** Anzeigeoptionen: Einheit (Standard: DISPLAY_UNIT) und Szenentiefe für Leistung in W. */
export interface DisplayOptions {
  unit?: string;
  depth?: number;
}

/**
 * Liest eine Eingabe wie „25 mm“, „2,5 cm“ oder „25“ (Anzeigeeinheit) und liefert den SI-Wert;
 * null bei ungültiger Eingabe, unbekannter Einheit oder Temperatur unter 0 K.
 */
export function parseQuantity(
  text: string,
  kind: QuantityKind,
  locale: Locale,
  opts: DisplayOptions = {},
): number | null {
  return parseCore(text, kind, locale, opts);
}

/** SI-Wert → Text in der Anzeigeeinheit (ohne Einheit), feste Nachkommastellen. */
export function formatInput(
  si: number,
  kind: QuantityKind,
  locale: Locale,
  digits = 1,
  opts: DisplayOptions = {},
): string {
  return formatQuantityValue(si, kind, locale, { ...opts, digits });
}

/** SI-Wert → Zahl in der Anzeigeeinheit. */
export function toDisplay(si: number, kind: QuantityKind, opts: DisplayOptions = {}): number {
  return toUnit(si, kind, opts.unit ?? DISPLAY_UNIT[kind], { depth: opts.depth ?? 1 });
}

/** Anzeigeeinheit → SI. */
export function fromDisplay(v: number, kind: QuantityKind, opts: DisplayOptions = {}): number {
  return fromUnit(v, kind, opts.unit ?? DISPLAY_UNIT[kind], { depth: opts.depth ?? 1 });
}

/** Mindestabstand der Fangrasterlinien auf dem Bildschirm, px. */
export const SNAP_MIN_PX = 8;

/** Fangrasterweite in m: kleinste Zahl 1·, 2·, 5·10^k, die mindestens SNAP_MIN_PX Pixel breit ist. */
export function snapStep(scale: number): number {
  const min = SNAP_MIN_PX / scale;
  let e = Math.floor(Math.log10(min));
  for (;;) {
    for (const m of [1, 2, 5]) {
      const step = m * 10 ** e;
      if (step * scale >= SNAP_MIN_PX * (1 - 1e-12)) return Number((m * 10 ** e).toPrecision(12));
    }
    e++;
  }
}

/** Nächstes Vielfaches von `step` (auf 12 signifikante Stellen gerundet, ohne Gleitkomma-Rest). */
export function snap(v: number, step: number): number {
  return Number((Math.round(v / step) * step).toPrecision(12));
}
