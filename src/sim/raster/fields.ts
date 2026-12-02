// Ausgabe der Rasterung: je Zelle FIELD_COUNT Werte (verschachtelt, Index p·FIELD_COUNT + Feld), identisch
// für CPU-Referenz (f64) und GPU-Kernel (f32). Bedeutung: docs/research/Task_06-szenenmodell-rasterung.md, 4.

import type { Grid } from "../ref/problem";

export const F = {
  /** volumengewichtete Wärmekapazität ρc_p, J/(m³·K) */
  RHOCP: 0,
  /** effektive Leitfähigkeit der westlichen/östlichen/südlichen/nördlichen Halbzelle, W/(m·K) */
  K_W: 1,
  K_E: 2,
  K_S: 3,
  K_N: 4,
  /** Volumenanteil fester Körper */
  FIXED: 5,
  /** Σ Anteil · T_fix (K); T_fix der Zelle = FIXED_TW / FIXED */
  FIXED_TW: 6,
  /** Volumenanteil von Wärmequellen */
  HEAT: 7,
  /** Slot der obersten Wärmequelle in der Zelle, −1 = keine */
  HEAT_ID: 8,
  /** Σ Anteil · ρc_p · T₀ (J/m³); T₀ der Zelle = RC_T0 / RHOCP (energietreu) */
  RC_T0: 9,
  /** Volumenanteil fester Phase (1 − Fluidanteil), für die Strömung ab Task_13 */
  SOLID: 10,
  /** offener (Fluid-)Anteil der West- bzw. Südfläche der Zelle, für die Strömung ab Task_13 */
  OPEN_W: 11,
  OPEN_S: 12,
} as const;

export const FIELD_COUNT = 13;

export interface RasterFields {
  grid: Grid;
  /** Länge nx·ny·FIELD_COUNT */
  data: Float64Array;
}

/** Halboffener Zellbereich [i0, i1) × [j0, j1). */
export interface CellRegion {
  i0: number;
  j0: number;
  i1: number;
  j1: number;
}

export function allocateFields(grid: Grid): RasterFields {
  return { grid: { ...grid }, data: new Float64Array(grid.nx * grid.ny * FIELD_COUNT) };
}

export function fullRegion(grid: Grid): CellRegion {
  return { i0: 0, j0: 0, i1: grid.nx, j1: grid.ny };
}

/** Kopie eines Feldes (Länge nx·ny). */
export function fieldValues(f: RasterFields, field: number): Float64Array {
  const n = f.grid.nx * f.grid.ny;
  const out = new Float64Array(n);
  for (let p = 0; p < n; p++) out[p] = f.data[p * FIELD_COUNT + field] as number;
  return out;
}
