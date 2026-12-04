// Mitgelieferte Clipart (Task_34): eigene Strichzeichnungen im 24 × 24-Raster (y nach unten), gezeichnet als
// Kontur ohne Füllung – achromatisch wie die Feld-Overlays. Keine fremden Grafiken.

export const CLIPART_NAMES = [
  "sun",
  "cloud",
  "house",
  "tree",
  "person",
  "flame",
  "snowflake",
  "cup",
] as const;
export type ClipartName = (typeof CLIPART_NAMES)[number];

export interface Clipart {
  /** SVG-Pfade im Raster 24 × 24 */
  paths: string[];
}

export const CLIPART: Record<ClipartName, Clipart> = {
  sun: {
    paths: [
      "M12 7A5 5 0 1 0 12 17A5 5 0 1 0 12 7Z",
      "M12 1L12 4M12 20L12 23M1 12L4 12M20 12L23 12M4.2 4.2L6.3 6.3M17.7 17.7L19.8 19.8M4.2 19.8L6.3 17.7M17.7 6.3L19.8 4.2",
    ],
  },
  cloud: { paths: ["M6.5 18A4.5 4.5 0 0 1 6 9.1A6 6 0 0 1 17.6 8.2A5 5 0 0 1 18 18Z"] },
  house: { paths: ["M2 12L12 3L22 12", "M5 9.5L5 21L19 21L19 9.5", "M10 21L10 15L14 15L14 21"] },
  tree: { paths: ["M12 2L4.5 15L19.5 15Z", "M12 15L12 22", "M9 22L15 22"] },
  person: {
    paths: [
      "M12 2.5A2.5 2.5 0 1 0 12 7.5A2.5 2.5 0 1 0 12 2.5Z",
      "M12 7.5L12 15M6.5 10.5L17.5 10.5M12 15L8 22M12 15L16 22",
    ],
  },
  flame: {
    paths: [
      "M12 2C15 7 18.5 10 18.5 15A6.5 6.5 0 0 1 5.5 15C5.5 11 8.5 9 10 6C11 9 12 10 13.5 10.5C13.5 7.5 12.8 5 12 2Z",
    ],
  },
  snowflake: {
    paths: ["M12 2L12 22M3.3 7L20.7 17M3.3 17L20.7 7", "M9.5 3.5L12 6L14.5 3.5M9.5 20.5L12 18L14.5 20.5"],
  },
  cup: {
    paths: [
      "M4.5 8L16.5 8L15.5 21L5.5 21Z",
      "M16.3 10.5A3 3 0 0 1 16 16.5",
      "M8 2.5C7 4 9 5 8 6.5M12 2.5C11 4 13 5 12 6.5",
    ],
  },
};

export const isClipartName = (n: string): n is ClipartName =>
  (CLIPART_NAMES as readonly string[]).includes(n);
