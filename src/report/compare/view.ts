// Bilder und Kurven des Variantenvergleichs (Task_52, seit Task_54 hier statt in src/ui/compare-view.ts, damit
// Vergleichsansicht und Vergleichsbericht dieselben Funktionen nutzen): gemeinsame Farbskala der Feldbilder,
// Pixel aus Ergebnisfeldern, Differenzfeld (divergierend um 0 K) und Sensorkurven je Sensor über die Varianten.
// Ohne DOM. Gestaltung: docs/design.md, „Ergebnisse und Vergleich“.

import { decodeField, type ResultTemperature, type SensorUnit } from "../../core/project/results";
import { diffIndex } from "../../render/colormap";
import { lutIndex } from "../../render/scale";
import { REPORT_THEME } from "../theme";

/** gemeinsamer Bereich (K) aller Felder; null ohne Feld */
export function commonRange(temps: readonly (ResultTemperature | null | undefined)[]): {
  minK: number;
  maxK: number;
} | null {
  let minK = Number.POSITIVE_INFINITY;
  let maxK = Number.NEGATIVE_INFINITY;
  for (const t of temps) {
    if (!t) continue;
    const d = decodeField(t.data, t.nx * t.ny);
    for (const v of d) {
      if (v < minK) minK = v;
      if (v > maxK) maxK = v;
    }
  }
  return Number.isFinite(minK) ? { minK, maxK } : null;
}

interface Grid {
  nx: number;
  ny: number;
  data: ArrayLike<number>;
}

function pixels(f: Grid, index: (v: number) => number, lut: Uint8Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(f.nx * f.ny * 4);
  for (let j = 0; j < f.ny; j++)
    for (let i = 0; i < f.nx; i++) {
      const k = index(f.data[j * f.nx + i] as number) * 4;
      const o = ((f.ny - 1 - j) * f.nx + i) * 4; // Bildzeilen von oben
      out[o] = lut[k] as number;
      out[o + 1] = lut[k + 1] as number;
      out[o + 2] = lut[k + 2] as number;
      out[o + 3] = 255;
    }
  return out;
}

/** RGBA eines Temperaturfelds im gemeinsamen Bereich (256er-LUT) */
export function fieldPixels(
  f: Grid,
  range: { minK: number; maxK: number },
  lut: Uint8Array,
): Uint8ClampedArray {
  return pixels(f, (v) => lutIndex(v, range.minK, range.maxK, lut.length / 4), lut);
}

/** RGBA eines Differenzfelds, symmetrisch ±span um 0 K (255er-LUT der Differenzskala) */
export function diffPixels(f: Grid, span: number, lut: Uint8Array): Uint8ClampedArray {
  return pixels(f, (v) => diffIndex(v, span), lut);
}

export interface CurveCase {
  id: string;
  name: string;
  result?: {
    sensors: readonly {
      id: string;
      name: string;
      unit: SensorUnit;
      series: { t: number[]; v: (number | null)[] };
    }[];
  };
}

export interface SensorCurves {
  id: string;
  name: string;
  unit: SensorUnit;
  /** Achsenbereiche */
  t: [number, number];
  y: [number, number];
  lines: { id: string; name: string; dash: string; series: number; d: string }[];
}

/** Strichmuster je Variante (Graustufen lesbar; wie Berichte) */
export const CURVE_DASH: readonly string[] = REPORT_THEME.dash;

/**
 * Kurven je Sensor-ID (Reihenfolge des ersten Auftretens) über die Varianten mit Ergebnis; SVG-Pfade in einem
 * Rechteck width × height (y nach unten). Lücken (null) unterbrechen die Linie.
 */
export function sensorCurves(
  cases: readonly CurveCase[],
  box: { width: number; height: number },
): SensorCurves[] {
  const ids: { id: string; name: string; unit: SensorUnit }[] = [];
  for (const c of cases)
    for (const s of c.result?.sensors ?? [])
      if (!ids.some((x) => x.id === s.id)) ids.push({ id: s.id, name: s.name, unit: s.unit });
  return ids.map(({ id, name, unit }) => {
    let t0 = Number.POSITIVE_INFINITY;
    let t1 = Number.NEGATIVE_INFINITY;
    let y0 = Number.POSITIVE_INFINITY;
    let y1 = Number.NEGATIVE_INFINITY;
    const withSeries = cases
      .map((c, k) => ({ c, k, s: c.result?.sensors.find((x) => x.id === id) }))
      .filter((x) => x.s);
    for (const { s } of withSeries)
      s?.series.t.forEach((t, i) => {
        const v = s.series.v[i];
        if (v === null || v === undefined || !Number.isFinite(v)) return;
        t0 = Math.min(t0, t);
        t1 = Math.max(t1, t);
        y0 = Math.min(y0, v);
        y1 = Math.max(y1, v);
      });
    const tr: [number, number] = Number.isFinite(t0) ? [t0, t1] : [0, 1];
    const yr: [number, number] = Number.isFinite(y0) ? [y0, y1] : [0, 1];
    const sx = (t: number) => (tr[1] > tr[0] ? ((t - tr[0]) / (tr[1] - tr[0])) * box.width : 0);
    const sy = (v: number) =>
      yr[1] > yr[0] ? box.height - ((v - yr[0]) / (yr[1] - yr[0])) * box.height : box.height / 2;
    const r = (x: number) => Math.round(x * 100) / 100;
    const lines = withSeries.map(({ c, k, s }) => {
      let d = "";
      let pen = false;
      s?.series.t.forEach((t, i) => {
        const v = s.series.v[i];
        if (v === null || v === undefined || !Number.isFinite(v)) {
          pen = false;
          return;
        }
        d += `${pen ? "L" : "M"}${r(sx(t))} ${r(sy(v))}`;
        pen = true;
      });
      return {
        id: c.id,
        name: c.name,
        dash: CURVE_DASH[k % CURVE_DASH.length] ?? "",
        series: (k % 6) + 1,
        d,
      };
    });
    return { id, name, unit, t: tr, y: yr, lines };
  });
}
