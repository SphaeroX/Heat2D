// Feste Farbskalen je Anzeigegröße (Task_83): reines Darstellungsfeld der Szene (`scene.colorScales`), ohne
// Einfluss auf Rechnung, Fingerabdruck und Löser. Werte in SI der Größe; fehlender Eintrag = automatisch.

/**
 * Anzeigegrößen mit eigener Farbskala und ihre Einheit in der Datei: Temperatur K, Energiedichte J/m³,
 * Geschwindigkeitsbetrag m/s, Wirbelstärke 1/s, Markierungsanteil 0…1, relative Feuchte 0…1,
 * Wasserbeladung kg/kg, Taupunkt K. Die Ansicht „Material“ zeigt darunter die Temperatur (Temperaturskala).
 */
export const SCALED_FIELDS = [
  "temperature",
  "energy",
  "speed",
  "vorticity",
  "marker",
  "humidity",
  "mixingRatio",
  "dewPoint",
] as const;
export type ScaledField = (typeof SCALED_FIELDS)[number];

/** feste Grenzen einer Farbskala in SI der Größe (min < max, beide endlich) */
export interface ColorScale {
  min: number;
  max: number;
}
export type ColorScales = Partial<Record<ScaledField, ColorScale>>;

export const isScaledField = (f: unknown): f is ScaledField =>
  typeof f === "string" && (SCALED_FIELDS as readonly string[]).includes(f);

/** Größe, deren Skala eine Ansicht nutzt („material“ → Temperatur); null ohne Farbskala. */
export function scaledFieldOf(viewField: string): ScaledField | null {
  if (viewField === "material") return "temperature";
  return isScaledField(viewField) ? viewField : null;
}

export function validColorScale(s: { min: number; max: number }): boolean {
  return Number.isFinite(s.min) && Number.isFinite(s.max) && s.max > s.min;
}

/** Nur bekannte Größen mit gültiger Spanne, in fester Reihenfolge; leer → undefined. */
export function normalizeColorScales(s: ColorScales | null | undefined): ColorScales | undefined {
  if (!s) return undefined;
  const out: ColorScales = {};
  for (const f of SCALED_FIELDS) {
    const v = s[f];
    if (v && typeof v.min === "number" && typeof v.max === "number" && validColorScale(v))
      out[f] = { min: v.min, max: v.max };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Skalen mit gesetzter (oder mit `null` entfernter) Skala einer Größe; Eingabe bleibt unverändert. */
export function withColorScale(
  s: ColorScales | null | undefined,
  field: ScaledField,
  scale: ColorScale | null,
): ColorScales | undefined {
  const next: ColorScales = { ...(s ?? {}) };
  if (scale) next[field] = { min: scale.min, max: scale.max };
  else delete next[field];
  return normalizeColorScales(next);
}

/** feste Skala der angezeigten Größe (Ansichtsfeld wie „material“ erlaubt) oder null = automatisch */
export function colorScaleOf(s: ColorScales | null | undefined, viewField: string): ColorScale | null {
  const f = scaledFieldOf(viewField);
  const v = f ? s?.[f] : undefined;
  return v ? { min: v.min, max: v.max } : null;
}
