// Anzeigeeinheiten des Editors ↔ SI (Dokumentmodell): Länge mm ↔ m, Winkel ° ↔ rad, Temperatur °C ↔ K,
// Leistung W/m. Eingaben folgen dem Sprachformat (DE Dezimalkomma, EN Punkt). Kein DOM.

import { formatNumber } from "../i18n/format";
import type { Locale } from "../i18n/translate";

export type QuantityKind = "length" | "angle" | "temperature" | "power";

const KELVIN_OFFSET = 273.15;

/** Anzeigeeinheit je Größe (steht neben dem Eingabefeld). */
export const DISPLAY_UNIT: Record<QuantityKind, string> = {
  length: "mm",
  angle: "°",
  temperature: "°C",
  power: "W/m",
};

/** Einheiten je Größe: Umrechnung Eingabewert → SI. */
const UNITS: Record<QuantityKind, Record<string, (v: number) => number>> = {
  length: { mm: (v) => v / 1000, cm: (v) => v / 100, m: (v) => v },
  angle: { "°": (v) => (v * Math.PI) / 180, deg: (v) => (v * Math.PI) / 180, rad: (v) => v },
  temperature: { "°C": (v) => v + KELVIN_OFFSET, K: (v) => v },
  power: { "W/m": (v) => v },
};

const FROM_SI: Record<QuantityKind, (v: number) => number> = {
  length: (v) => v * 1000,
  angle: (v) => (v * 180) / Math.PI,
  temperature: (v) => v - KELVIN_OFFSET,
  power: (v) => v,
};

/** Zahl im Sprachformat (Tausendertrenner Leerzeichen/U+202F bzw. Komma, echtes Minus erlaubt). */
function parseLocaleNumber(text: string, locale: Locale): number | null {
  let s = text.replace(/[\s  ]/g, "").replace(/−/g, "-");
  if (locale === "de") {
    if ((s.match(/,/g) ?? []).length > 1) return null;
    s = s.replace(/\./g, "").replace(",", ".");
  } else {
    s = s.replace(/,(?=\d{3}(\D|$))/g, "");
    if (s.includes(",")) return null;
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

/**
 * Liest eine Eingabe wie „25 mm“, „2,5 cm“ oder „25“ (Anzeigeeinheit) und liefert den SI-Wert;
 * null bei ungültiger Eingabe, unbekannter Einheit oder Temperatur unter 0 K.
 */
export function parseQuantity(text: string, kind: QuantityKind, locale: Locale): number | null {
  const t = text.trim();
  const units = UNITS[kind];
  // längste passende Einheit am Ende (z. B. „W/m“ vor „m“)
  const names = Object.keys(units).sort((a, b) => b.length - a.length);
  let unit = DISPLAY_UNIT[kind];
  let num = t;
  for (const name of names) {
    if (t.endsWith(name)) {
      unit = name;
      num = t.slice(0, -name.length);
      break;
    }
  }
  if (/[a-zA-Z°/]/.test(num)) return null;
  const v = parseLocaleNumber(num, locale);
  const conv = units[unit];
  if (v === null || !conv) return null;
  const si = conv(v);
  if (kind === "temperature" && !(si > 0)) return null;
  return si;
}

/** SI-Wert → Text in der Anzeigeeinheit (ohne Einheit), eine Nachkommastelle. */
export function formatInput(si: number, kind: QuantityKind, locale: Locale, digits = 1): string {
  return formatNumber(FROM_SI[kind](si), locale, digits);
}

/** SI-Wert → Zahl in der Anzeigeeinheit. */
export function toDisplay(si: number, kind: QuantityKind): number {
  return FROM_SI[kind](si);
}

/** Anzeigeeinheit → SI. */
export function fromDisplay(v: number, kind: QuantityKind): number {
  return (UNITS[kind][DISPLAY_UNIT[kind]] as (v: number) => number)(v);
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
