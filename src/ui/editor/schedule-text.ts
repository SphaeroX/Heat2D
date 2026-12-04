// Zeitprofil (Task_35) als einzeiliger Text „t=Wert; t=Wert; …“: t in s, Wert in der Anzeigeeinheit
// (Heizung: %, feste Temperatur: Temperatureinheit). Dezimalkomma im deutschen Gebietsschema. Kein DOM.

import type { Locale } from "../i18n/translate";

const num = (s: string): number => {
  const t = s.trim().replace(",", ".");
  return t === "" ? Number.NaN : Number(t);
};

/** Text → Stützstellen (SI); null bei leerer oder ungültiger Eingabe (t ≥ 0, streng steigend). */
export function parseScheduleText(
  text: string,
  _locale: Locale,
  fromDisplay: (v: number) => number,
): [number, number][] | null {
  const parts = text
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (parts.length === 0) return null;
  const out: [number, number][] = [];
  for (const p of parts) {
    const kv = p.split("=");
    if (kv.length !== 2) return null;
    const t = num(kv[0] as string);
    const v = num(kv[1] as string);
    if (!Number.isFinite(t) || !Number.isFinite(v) || t < 0) return null;
    const prev = out[out.length - 1];
    if (prev && !(t > prev[0])) return null;
    const si = fromDisplay(v);
    if (!Number.isFinite(si)) return null;
    out.push([t, si]);
  }
  return out;
}

/** Stützstellen (SI) → Text in der Anzeigeeinheit. */
export function formatScheduleText(
  points: readonly (readonly [number, number])[],
  locale: Locale,
  toDisplay: (v: number) => number,
  digits = 3,
): string {
  const f = new Intl.NumberFormat(locale, { maximumFractionDigits: digits, useGrouping: false });
  return points.map(([t, v]) => `${f.format(t)}=${f.format(toDisplay(v))}`).join("; ");
}
