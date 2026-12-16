// Sollwerte der Validierungsfälle (Task_21) – reine Daten mit Quelle. Eine Quelle für die Testsuite
// (tests/helpers, *.bench.test.ts) und die Validierungsgalerie der App. Herleitungen in docs/research/.

/** ISO 10211:2017, Normtoleranz Temperatur, K, und Wärmestrom, W/m. */
export const ISO_TOL_T = 0.1;
export const ISO_TOL_Q = 0.1;

/** ISO 10211 Fall 1: Sollwerte °C, Zeilen y = 7 … 1 m, Spalten x = 1 … 4 m (Mecway/QuickField, ISO 10211:2017). */
export const CASE1_REF: readonly (readonly number[])[] = [
  [9.7, 13.4, 14.7, 15.1],
  [5.3, 8.6, 10.3, 10.8],
  [3.2, 5.6, 7.0, 7.5],
  [2.0, 3.6, 4.7, 5.0],
  [1.3, 2.3, 3.0, 3.2],
  [0.7, 1.4, 1.8, 1.9],
  [0.3, 0.6, 0.8, 0.9],
];

export interface Case2Point {
  name: string;
  x: number;
  y: number;
  ref: number;
  /** Lage: Oberfläche oben/unten (Robin) oder Ecke/Grenze im Inneren */
  kind: "top" | "bottom" | "vertex";
}

/** ISO 10211 Fall 2: Punkte A–I (m) und Sollwerte °C. */
export const CASE2_POINTS: readonly Case2Point[] = [
  { name: "A", x: 0, y: 0.0475, ref: 7.1, kind: "top" },
  { name: "B", x: 0.5, y: 0.0475, ref: 0.8, kind: "top" },
  { name: "C", x: 0, y: 0.0415, ref: 7.9, kind: "vertex" },
  { name: "D", x: 0.015, y: 0.0415, ref: 6.3, kind: "vertex" },
  { name: "E", x: 0.5, y: 0.0415, ref: 0.8, kind: "vertex" },
  { name: "F", x: 0, y: 0.0365, ref: 16.4, kind: "vertex" },
  { name: "G", x: 0.015, y: 0.0365, ref: 16.3, kind: "vertex" },
  { name: "H", x: 0, y: 0, ref: 16.8, kind: "bottom" },
  { name: "I", x: 0.5, y: 0, ref: 18.3, kind: "bottom" },
];
/** ISO 10211 Fall 2: Wärmestrom durch das halbe Modell, W/m. */
export const CASE2_Q = 9.5;
/** ISO 10211 Fall 2: Ränder (h in W/(m²·K), Umgebung in °C). */
export const CASE2_TOP = { h: 1 / 0.06, tInf: 0 };
export const CASE2_BOTTOM = { h: 1 / 0.11, tInf: 20 };

/** de Vahl Davis (1983), Feinstlösung Hortmann et al. (1990): mittlere Nu an der heißen Wand, Pr = 0,71. */
export const HORTMANN: Readonly<Record<number, number>> = { 1e4: 2.245, 1e5: 4.522, 1e6: 8.825 };

/** Rayleigh-Bénard zwischen starren Platten: kritische Rayleigh-Zahl (Chandrasekhar 1961). */
export const RB_CRITICAL = 1707.76;

/** Deckelgetriebener Hohlraum Re = 1000: |ψ|min und Wirbelzentrum (Botella & Peyret 1998). */
export const BOTELLA_PSI = 0.1189366;
export const BOTELLA_CENTER = { x: 0.5308, y: 0.5652 };
/** Hohlraum Re = 100 (Ghia et al. 1982), grober Kontrollfall für Software-Adapter. */
export const GHIA_RE100_PSI = 0.1034;

/** DFG 2D-2 (Schäfer & Turek 1996; FEATFLOW-Feinstlösung): Strouhal-Zahl und C_D,max. */
export const DFG_ST = 0.30188;
export const DFG_CD_MAX = 3.22;

/** Parallele Platten w = h (Hottels Crossed-String-Regel): F = √2 − 1. */
export const HOTTEL_PARALLEL = { w: 0.5, h: 0.5, F: Math.SQRT2 - 1 };

export interface SourceRef {
  short: string;
  /** Aufarbeitung mit Herleitung */
  doc: string;
}

export const SOURCES: Readonly<Record<string, SourceRef>> = {
  iso10211: { short: "ISO 10211:2017, Anhang C", doc: "docs/research/Task_11-mehrgitter-stationaer.md" },
  hortmann: {
    short: "de Vahl Davis 1983; Hortmann et al. 1990",
    doc: "docs/research/Task_14-konvektion-kopplung.md",
  },
  rayleighBenard: {
    short: "Chandrasekhar 1961 (Ra_c = 1707,76)",
    doc: "docs/research/Task_14-konvektion-kopplung.md",
  },
  botella: { short: "Botella & Peyret 1998", doc: "docs/research/Task_13-stroemung-projektion.md" },
  dfg: { short: "Schäfer & Turek 1996 (DFG 2D-2)", doc: "docs/research/Task_13-stroemung-projektion.md" },
  hottel: { short: "Hottel (Crossed-String-Regel)", doc: "docs/research/Task_16-flaechenstrahlung.md" },
  hartel: {
    short: "Härtel, Meiburg & Necker 2000 (Lock-Exchange, Gr = 1,25·10⁶)",
    doc: "docs/research/Task_59-luftaustausch-feuchte.md",
  },
};

/**
 * Lock-Exchange (Schwerestrom), 2D-DNS Härtel, Meiburg & Necker (2000), J. Fluid Mech. 418: Frontgeschwindigkeit
 * Fr = u_f/√(g′h) mit h = halbe Kanalhöhe, Gr = 1,25·10⁶, Haftwände, Sc = 1 (Task_59, Aufarbeitung 7.6).
 */
export const HARTEL_FR = 0.574;
