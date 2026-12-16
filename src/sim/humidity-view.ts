// Feuchte-Ansichten (Task_61): je Zelle aus T (K) und w = q − q_b abgeleitete Größe – relative Feuchte φ (0…1,
// ungekappt), Wasserbeladung x (g/kg) oder Taupunkt (K) – mit zwei Markierungen (Aufarbeitung Task_59, 4):
// Tauwasser-Risiko (Fluidzelle, deren 4-Nachbar ohne Fluid kälter ist als ihr Taupunkt) und Übersättigung (φ > 1).
// Kondensation wird nicht gerechnet. CPU-Referenz des GPU-Passes `humidity-view.wgsl` (gleiche Regeln).

import { dewPoint, mixingRatio, relativeHumidity } from "./humidity";

export const HUMIDITY_VIEW_MODE = { relative: 0, mixingRatio: 1, dewPoint: 2 } as const;
export type HumidityViewMode = (typeof HUMIDITY_VIEW_MODE)[keyof typeof HUMIDITY_VIEW_MODE];

/** Platzhalter der Ansicht: kein Fluid (grau), Übersättigung, Tauwasser-Risiko (field.wgsl färbt sie eigens) */
export const VIEW_NO_FLUID = -1e30;
export const VIEW_SUPERSAT = 2e29;
export const VIEW_RISK = 1e30;
const NO_FLUID_BELOW = -1e29;

/** Ansichtswerte je Zelle; `w` trägt in Zellen ohne Fluid einen Platzhalter < −10²⁹. */
export function humidityViewField(
  mode: number,
  T: ArrayLike<number>,
  w: ArrayLike<number>,
  nx: number,
  ny: number,
  qb: number,
  p: number,
): Float64Array {
  const out = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const wk = w[k] as number;
      if (wk < NO_FLUID_BELOW) {
        out[k] = VIEW_NO_FLUID;
        continue;
      }
      const q = qb + wk;
      const Tk = T[k] as number;
      const td = dewPoint(q, p);
      let risk = false;
      const nb = [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, j > 0 ? k - nx : -1, j < ny - 1 ? k + nx : -1];
      for (const n of nb)
        if (n >= 0 && (w[n] as number) < NO_FLUID_BELOW && (T[n] as number) < td) risk = true;
      const phi = relativeHumidity(Tk, q, p);
      if (risk) out[k] = VIEW_RISK;
      else if (phi > 1) out[k] = VIEW_SUPERSAT;
      else if (mode === HUMIDITY_VIEW_MODE.relative) out[k] = phi;
      else if (mode === HUMIDITY_VIEW_MODE.mixingRatio) out[k] = mixingRatio(q) * 1000;
      else out[k] = td;
    }
  }
  return out;
}
