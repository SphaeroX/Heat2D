// Materialdarstellung (Task_25, Kern ohne DOM): Farbmathematik (OKLab, WCAG-Kontrast, Simulation von
// Farbfehlsichtigkeit), automatische Farben eigener Materialien und die Auflösung von Farbe/Textur eines
// Szenenmaterials. Farbe und Textur sind reine Darstellung – sie gehen nie in Physik oder Bibliothekserkennung
// ein. Herleitung und Quellen: docs/research/Task_25-materialfarben-texturen.md.

import { isTextureId, type Material, TEXTURES, type TextureId } from "../scene/types";
import { libraryMaterial, type MaterialCategory, matchLibrary } from "./library";

export { isTextureId, TEXTURES, type TextureId };

/** Standardtextur je Bibliothekskategorie (einzelne Stoffe überschreiben in `materials.json`). */
export const CATEGORY_TEXTURE: Readonly<Record<MaterialCategory, TextureId>> = {
  metal: "brushed",
  electronics: "hatch",
  "glass-ceramic": "glass",
  building: "stipple",
  insulation: "fiber",
  wood: "grain",
  natural: "stipple",
  plastic: "dots",
  fluid: "none",
};

type Vec3 = readonly [number, number, number];

function hexToLinear(hex: string): Vec3 {
  const ch = (i: number) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [ch(1), ch(3), ch(5)];
}

function linearToOklab([r, g, b]: Vec3): Vec3 {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** sRGB `#RRGGBB` → OKLab (Ottosson 2020). */
export function srgbToOklab(hex: string): Vec3 {
  return linearToOklab(hexToLinear(hex));
}

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Farbabstand ΔE_OK (euklidisch in OKLab; Wahrnehmungsschwelle ≈ 0,02). */
export function deltaEOk(a: string, b: string): number {
  return dist(srgbToOklab(a), srgbToOklab(b));
}

/** Machado, Oliveira & Fernandes 2009, Schweregrad 1,0, auf linearem RGB. */
export const CVD_MATRICES = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
} as const satisfies Record<string, readonly (readonly [number, number, number])[]>;

/** Simulierte Fehlsichtigkeit auf linearem RGB (Werte auf [0, 1] begrenzt). */
export function simulateCvd(lin: Vec3, kind: keyof typeof CVD_MATRICES): Vec3 {
  const m = CVD_MATRICES[kind];
  const row = (k: 0 | 1 | 2) =>
    Math.min(1, Math.max(0, m[k][0] * lin[0] + m[k][1] * lin[1] + m[k][2] * lin[2]));
  return [row(0), row(1), row(2)];
}

/** kleinster Abstand zweier Farben über Normalsicht und (optional) Protan-/Deuteranopie */
function pairDelta(a: string, b: string, cvd: boolean): number {
  const la = hexToLinear(a);
  const lb = hexToLinear(b);
  let d = dist(linearToOklab(la), linearToOklab(lb));
  if (cvd)
    for (const k of ["protan", "deutan"] as const)
      d = Math.min(d, dist(linearToOklab(simulateCvd(la, k)), linearToOklab(simulateCvd(lb, k))));
  return d;
}

/** kleinster paarweiser Abstand einer Farbliste (mit `cvd` auch unter simulierter Fehlsichtigkeit) */
export function minDeltaE(colors: readonly string[], cvd: boolean): number {
  let d = Number.POSITIVE_INFINITY;
  for (let i = 0; i < colors.length; i++)
    for (let j = i + 1; j < colors.length; j++)
      d = Math.min(d, pairDelta(colors[i] as string, colors[j] as string, cvd));
  return d;
}

/** relative Leuchtdichte (WCAG 2.1) */
function luminance(hex: string): number {
  const [r, g, b] = hexToLinear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG-Kontrastverhältnis (1 … 21). */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Feste Palette für eigene Materialien (Maximin in OKLab inkl. simulierter Rot-/Grün-Schwäche, Aufarbeitung
 * Abschnitt 6). Reihenfolge = Vergabereihenfolge.
 */
export const AUTO_PALETTE: readonly string[] = [
  "#70B3F7",
  "#767700",
  "#E0D06E",
  "#576CB7",
  "#529F91",
  "#5CE7DF",
  "#4FC6A2",
  "#C0AF4D",
  "#638FD8",
  "#2C807C",
  "#949532",
  "#B3DBAA",
];

/**
 * Palettenfarbe mit dem größten kleinsten Abstand (inkl. Fehlsichtigkeit) zu den belegten Farben; bei
 * Gleichstand die frühere. Sind alle Palettenfarben belegt, beginnt die Vergabe von vorn.
 */
export function autoMaterialColor(used: readonly string[]): string {
  const taken = new Set(used.map((c) => c.toUpperCase()));
  const free = AUTO_PALETTE.filter((c) => !taken.has(c));
  if (free.length === 0) return AUTO_PALETTE[0] as string;
  if (used.length === 0) return free[0] as string;
  let best = free[0] as string;
  let bestD = -1;
  for (const c of free) {
    let d = Number.POSITIVE_INFINITY;
    for (const u of used) d = Math.min(d, pairDelta(c, u, true));
    if (d > bestD + 1e-12) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

export interface Appearance {
  color: string;
  texture: TextureId;
  /** own = Werte im Szenenmaterial, library = unverändertes Bibliotheksmaterial, auto = Rückfall */
  source: "own" | "library" | "auto";
}

/**
 * Farbe und Textur eines Szenenmaterials: eigene Werte → unverändertes Bibliotheksmaterial (`matchLibrary`)
 * → Kategorie → Rückfall (Fluid „none“, sonst „plain“). Eigene Materialien ohne Farbe bekommen eine stabile
 * Palettenfarbe nach dem Rang ihres Schlüssels unter den farblosen eigenen Materialien der Szene.
 */
export function materialAppearance(
  key: string,
  m: Material,
  materials: Readonly<Record<string, Material>> = {},
): Appearance {
  const lib = matchLibrary(key, m);
  const texture = m.texture ?? lib?.texture ?? (lib ? CATEGORY_TEXTURE[lib.category] : undefined);
  const fallbackTexture: TextureId = m.phase === "fluid" ? "none" : "plain";
  if (m.color !== undefined)
    return { color: m.color.toUpperCase(), texture: texture ?? fallbackTexture, source: "own" };
  if (lib) return { color: lib.color, texture: texture ?? fallbackTexture, source: "library" };
  const rank = Object.keys(materials)
    .filter((k) => {
      const x = materials[k] as Material;
      return x.color === undefined && !matchLibrary(k, x);
    })
    .sort()
    .indexOf(key);
  const color = AUTO_PALETTE[Math.max(0, rank) % AUTO_PALETTE.length] as string;
  return { color, texture: texture ?? fallbackTexture, source: "auto" };
}

/** Bibliotheksfarbe zu einer ID (für Listen) */
export const libraryColor = (id: string): string | undefined => libraryMaterial(id)?.color;
