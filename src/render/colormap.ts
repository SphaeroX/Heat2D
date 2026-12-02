/**
 * Feldfarbskalen: Stützstellen gleichmäßig von 0 bis 1, lineare Interpolation (docs/design.md,
 * Abschnitt "Feldfarbskalen"). Die Stützstellen sind Design-Werte; diese Datei ist neben
 * src/ui/theme/tokens.css die einzige Stelle mit Farbwerten (Feld, nicht UI-Chrome).
 */
export const COLORMAPS = {
  inferno: [
    "#000004",
    "#1B0C41",
    "#4A0C6B",
    "#781C6D",
    "#A52C60",
    "#CF4446",
    "#ED6925",
    "#FB9B06",
    "#F7D13D",
    "#FCFFA4",
  ],
} as const satisfies Record<string, readonly string[]>;

export type ColormapName = keyof typeof COLORMAPS;

export function hexToRgb(hex: string): [number, number, number] {
  const v = Number.parseInt(hex.replace("#", ""), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** RGBA8-Nachschlagetabelle mit `size` Einträgen (Standard 256). */
export function buildLut(stops: readonly string[], size = 256): Uint8Array {
  const rgb = stops.map(hexToRgb);
  const lut = new Uint8Array(size * 4);
  const segs = rgb.length - 1;
  for (let k = 0; k < size; k++) {
    const t = size === 1 ? 0 : k / (size - 1);
    const x = t * segs;
    const s = Math.min(Math.floor(x), segs - 1);
    const f = x - s;
    const a = rgb[s] ?? [0, 0, 0];
    const b = rgb[s + 1] ?? a;
    for (let c = 0; c < 3; c++) {
      const lo = a[c] ?? 0;
      lut[k * 4 + c] = Math.round(lo + ((b[c] ?? lo) - lo) * f);
    }
    lut[k * 4 + 3] = 255;
  }
  return lut;
}
