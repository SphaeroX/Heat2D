// Anzeigeeinheit der festen Skalengrenzen (Task_83): Umrechnung SI der Größe ↔ Eingabe im Legenden-Popover und
// in den Anzeigeoptionen. `scaleDisplay` liegt seit Task_85 in src/render/scale-display.ts (auch für den
// Vergleichsbericht) und wird hier weitergereicht. Kein DOM.
import { formatNumberLocale, type NumberLocale, parseNumber } from "../core/units/units";

export { type ScaleDisplay, scaleDisplay } from "../render/scale-display";

/** Wert für das Eingabefeld: 6 signifikante Stellen im Sprachformat */
export function formatScaleInput(v: number, locale: NumberLocale): string {
  return formatNumberLocale(Number(v.toPrecision(6)), locale, "auto");
}

/** Eingabe lesen (Sprachformat, ersatzweise das andere); ungültig → null */
export function parseScaleInput(text: string, locale: NumberLocale): number | null {
  if (text.trim() === "") return null;
  return parseNumber(text, locale) ?? parseNumber(text, locale === "de" ? "en" : "de");
}
