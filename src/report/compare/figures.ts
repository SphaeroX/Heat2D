// Bilder des Vergleichsberichts (Task_54): Feldbild je Variante mit gemeinsamer Farbskala und Differenzfeld je
// Variante gegen die Bezugsvariante (divergierende Skala „differenz“, ±größte Abweichung). Quelle ist das im
// Ergebnis gespeicherte Temperaturfeld (≤ 128 Zellen je Seite), dieselben Pixel wie in der Vergleichsansicht;
// PNG ohne DOM (`encodePng`), ganzzahlig vergrößert (nächster Nachbar), damit der Druck scharf bleibt.
import { differenceField } from "../../core/project/field";
import { resultField } from "../../core/project/results";
import type { Project } from "../../core/project/types";
import { buildLut, COLORMAPS, DIFF_COLORMAP, isColormapName } from "../../render/colormap";
import { encodePng } from "../../render/png";
import type { ReportFigure } from "../model";
import { commonRange, diffPixels, fieldPixels } from "./view";

/** längste Bildseite nach dem Vergrößern höchstens so viele px (Faktor ganzzahlig, mindestens 1) */
export const FIGURE_TARGET_PX = 384;

/** Pixel ganzzahlig vergrößern (nächster Nachbar) */
export function upscale(
  px: Uint8ClampedArray,
  nx: number,
  ny: number,
  f: number,
): { rgba: Uint8Array; w: number; h: number } {
  const w = nx * f;
  const h = ny * f;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.floor(y / f);
    for (let x = 0; x < w; x++) {
      const s = (sy * nx + Math.floor(x / f)) * 4;
      const o = (y * w + x) * 4;
      out[o] = px[s] as number;
      out[o + 1] = px[s + 1] as number;
      out[o + 2] = px[s + 2] as number;
      out[o + 3] = px[s + 3] as number;
    }
  }
  return { rgba: out, w, h };
}

const factor = (nx: number, ny: number) => Math.max(1, Math.floor(FIGURE_TARGET_PX / Math.max(nx, ny)));

export interface CompareFigures {
  figures: ReportFigure[];
  figureIndex: { field: Record<string, number>; diff: Record<string, number> };
}

/** Feld- und Differenzbilder der gezeigten Varianten (Reihenfolge: Felder in `ids`, dann Differenzen). */
export async function compareFigures(
  project: Project,
  ids: readonly string[],
  reference: string,
  colormap: string,
): Promise<CompareFigures> {
  const cases = ids.map((id) => project.cases.find((c) => c.id === id)).filter((c) => !!c);
  const out: CompareFigures = { figures: [], figureIndex: { field: {}, diff: {} } };
  const range = commonRange(cases.map((c) => c?.result?.temperature ?? null));
  const scale = isColormapName(colormap) ? colormap : "inferno";
  const lut = buildLut(COLORMAPS[scale]);
  if (range)
    for (const c of cases) {
      const f = c?.result ? resultField(c.result) : null;
      if (!c?.result || !f) continue;
      const k = factor(f.nx, f.ny);
      const big = upscale(fieldPixels(f, range, lut), f.nx, f.ny, k);
      out.figureIndex.field[c.id] = out.figures.length;
      out.figures.push({
        png: await encodePng(big.rgba, big.w, big.h),
        width: big.w,
        height: big.h,
        time: c.result.time,
        scale,
        lo: range.minK,
        hi: range.maxK,
      });
    }
  const ref = project.cases.find((c) => c.id === reference)?.result;
  const fb = ref ? resultField(ref) : null;
  const diffLut = buildLut(DIFF_COLORMAP, 255);
  for (const c of cases) {
    if (!c || c.id === reference || !c.result || !fb) continue;
    const fa = resultField(c.result);
    if (!fa) continue;
    const d = differenceField(fa, fb);
    if (!d.ok) continue;
    const k = factor(d.field.nx, d.field.ny);
    const big = upscale(diffPixels(d.field, d.maxAbs, diffLut), d.field.nx, d.field.ny, k);
    out.figureIndex.diff[c.id] = out.figures.length;
    out.figures.push({
      png: await encodePng(big.rgba, big.w, big.h),
      width: big.w,
      height: big.h,
      time: c.result.time,
      scale: "differenz",
      lo: -d.maxAbs,
      hi: d.maxAbs,
    });
  }
  return out;
}
