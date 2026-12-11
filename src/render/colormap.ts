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
  viridis: [
    "#440154",
    "#482878",
    "#3E4989",
    "#31688E",
    "#26828E",
    "#1F9E89",
    "#35B779",
    "#6ECE58",
    "#B5DE2B",
    "#FDE725",
  ],
  cividis: [
    "#00224E",
    "#123570",
    "#3B496C",
    "#575D6D",
    "#707173",
    "#8A8678",
    "#A59C74",
    "#C3B369",
    "#E1CC55",
    "#FEE838",
  ],
  waermebild: [
    "#000000",
    "#1E0B57",
    "#4E0C8C",
    "#8A1A8D",
    "#C1306E",
    "#E55A35",
    "#F68C0F",
    "#FBC02D",
    "#FDE98A",
    "#FFFFFF",
  ],
  // Task_42: unbunt, Stützstellen gleichabständig in CIE L* (0 … 100) – Druck und Schwarz-Weiß-Kopien
  graustufen: [
    "#000000",
    "#1E1E1E",
    "#353535",
    "#4E4E4E",
    "#696969",
    "#858585",
    "#A2A2A2",
    "#C0C0C0",
    "#DFDFDF",
    "#FFFFFF",
  ],
} as const satisfies Record<string, readonly string[]>;

export type ColormapName = keyof typeof COLORMAPS;

/**
 * Task_52: divergierende Skala des Differenzfelds (ColorBrewer RdBu, umgekehrt; docs/design.md „differenz“).
 * Ungerade Zahl von Stützstellen: die mittlere (unbunt) liegt bei 0 K. Nicht im Farbskalen-Dropdown.
 */
export const DIFF_COLORMAP: readonly string[] = [
  "#2166AC",
  "#4393C3",
  "#92C5DE",
  "#D1E5F0",
  "#F7F7F7",
  "#FDDBC7",
  "#F4A582",
  "#D6604D",
  "#B2182B",
];

/** Index in eine 255er-LUT der Differenzskala: 0 K → 127, ±span → 0 bzw. 254 (begrenzt, symmetrisch). */
export function diffIndex(d: number, span: number): number {
  if (!(span > 0)) return 127;
  const t = Math.max(-1, Math.min(1, d / span));
  return 127 + Math.round(t * 127);
}

/** Reihenfolge im Farbskalen-Dropdown (Standard Temperatur: inferno). Turbo/Jet bewusst nicht. */
export const COLORMAP_NAMES: readonly ColormapName[] = ["inferno", "viridis", "cividis", "waermebild"];

/** Unbunte Skalen (Task_42): im Dropdown nach den Farbskalen, für Druck und Schwarz-Weiß. */
export const MONO_COLORMAP_NAMES: readonly ColormapName[] = ["graustufen"];

/** alle wählbaren Feldfarbskalen (Dropdown, Einstellung, API) */
export const FIELD_COLORMAP_NAMES: readonly ColormapName[] = [...COLORMAP_NAMES, ...MONO_COLORMAP_NAMES];

export function isColormapName(v: unknown): v is ColormapName {
  return typeof v === "string" && (FIELD_COLORMAP_NAMES as readonly string[]).includes(v);
}

/** CSS-Verlauf einer Farbskala (Legende, Dropdown-Vorschau); Richtung z. B. "to top". */
export function colormapGradient(name: ColormapName, direction: string): string {
  const stops = COLORMAPS[name];
  return `linear-gradient(${direction}, ${stops.map((c, i) => `${c} ${(i / (stops.length - 1)) * 100}%`).join(", ")})`;
}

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
