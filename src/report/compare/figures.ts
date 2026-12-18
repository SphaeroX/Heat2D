// Bilder des Vergleichsberichts (Task_54): Feldbild je Variante mit gemeinsamer Farbskala und Differenzfeld je
// Variante gegen die Bezugsvariante (divergierende Skala „differenz“, ±größte Abweichung). Quelle ist das im
// Ergebnis gespeicherte Temperaturfeld (≤ 128 Zellen je Seite), dieselben Pixel wie in der Vergleichsansicht;
// PNG ohne DOM (`encodePng`), ganzzahlig vergrößert (nächster Nachbar), damit der Druck scharf bleibt.
// Task_85: Skala wie die Vergleichsansicht (`compareScale`: feste Skala der Szenen, sonst gemeinsamer Bereich) und
// Bildsätze je gewählter Größe (`compareImageSets`) für den Abschnitt „Bildvergleich“.
import { differenceField } from "../../core/project/field";
import { resultField, resultGrid } from "../../core/project/results";
import type { Project, ProjectCase } from "../../core/project/types";
import type { ScaledField } from "../../core/scene/color-scales";
import { buildLut, COLORMAPS, DIFF_COLORMAP, isColormapName } from "../../render/colormap";
import { encodePng } from "../../render/png";
import type { ReportFigure } from "../model";
import { type CompareScale, compareColormap, compareScale, diffPixels, fieldPixels } from "./view";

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

const casesOf = (project: Project, ids: readonly string[]): ProjectCase[] =>
  ids.map((id) => project.cases.find((c) => c.id === id)).filter((c): c is ProjectCase => !!c);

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
  const cases = casesOf(project, ids);
  const out: CompareFigures = { figures: [], figureIndex: { field: {}, diff: {} } };
  const cs = compareScale(
    cases.map((c) => ({ id: c.id, grid: c.result?.temperature ?? null, scales: c.scene.colorScales })),
    "temperature",
    reference,
  );
  const range = cs ? { minK: cs.min, maxK: cs.max } : null;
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

/** Bildsatz einer Größe für den Abschnitt „Bildvergleich“ (Task_85) */
export interface CompareImageSet {
  field: ScaledField;
  /** Farbskala der Feldbilder (wie die Ansicht: Temperatur und Energie die gewählte) */
  colormap: string;
  /** gemeinsame bzw. feste Skala (SI der Größe); null, wenn keine Variante ein Feld hat */
  scale: CompareScale | null;
  /** Index in `figures` des Feldbilds je Varianten-ID (fehlt: kein Feld dieser Größe) */
  images: Record<string, number>;
  /** Index des Differenzbilds gegen den Bezug je Varianten-ID; `domain` = anderes Gebiet, fehlt = kein Feld */
  diff: Record<string, number | "domain">;
}

const maxAbsOf = (d: ArrayLike<number>) => {
  let m = 0;
  for (let i = 0; i < d.length; i++) {
    const v = Math.abs(d[i] as number);
    if (v > m) m = v; // NaN (kein Fluid) zählt nicht
  }
  return m;
};

/**
 * Feld- und Differenzbilder je gewählter Größe (Task_85). Temperatur nutzt die Bilder aus `compareFigures`
 * (dieselben Indizes, keine doppelten PNG), die übrigen Größen werden an `base.figures` angehängt. Skala und
 * Farbskala wie die Vergleichsansicht (`compareScale`, `compareColormap`).
 */
export async function compareImageSets(
  project: Project,
  ids: readonly string[],
  reference: string,
  colormap: string,
  fields: readonly ScaledField[],
  base: CompareFigures,
): Promise<CompareImageSet[]> {
  const cases = casesOf(project, ids);
  const chosen = isColormapName(colormap) ? colormap : "inferno";
  const ref = project.cases.find((c) => c.id === reference)?.result;
  const diffLut = buildLut(DIFF_COLORMAP, 255);
  const out: CompareImageSet[] = [];
  const push = async (
    png: Uint8ClampedArray,
    nx: number,
    ny: number,
    f: Omit<ReportFigure, "png" | "width" | "height">,
  ) => {
    const k = factor(nx, ny);
    const big = upscale(png, nx, ny, k);
    base.figures.push({ png: await encodePng(big.rgba, big.w, big.h), width: big.w, height: big.h, ...f });
    return base.figures.length - 1;
  };
  for (const field of fields) {
    const cmap = compareColormap(field, chosen);
    const scale = compareScale(
      cases.map((c) => ({
        id: c.id,
        grid: !c.result
          ? null
          : field === "temperature"
            ? c.result.temperature
            : (c.result.fields?.[field] ?? null),
        scales: c.scene.colorScales,
      })),
      field,
      reference,
    );
    const set: CompareImageSet = { field, colormap: cmap, scale, images: {}, diff: {} };
    out.push(set);
    if (field === "temperature") {
      Object.assign(set.images, base.figureIndex.field);
      Object.assign(set.diff, base.figureIndex.diff);
      const fb = ref ? resultField(ref) : null;
      for (const c of cases)
        if (c.id !== reference && set.diff[c.id] === undefined && c.result && fb) {
          const fa = resultField(c.result);
          if (fa && !differenceField(fa, fb).ok) set.diff[c.id] = "domain";
        }
      continue;
    }
    const lut = buildLut(COLORMAPS[cmap]);
    if (scale)
      for (const c of cases) {
        const g = c.result ? resultGrid(c.result, field) : null;
        if (!c.result || !g) continue;
        set.images[c.id] = await push(fieldPixels(g, { minK: scale.min, maxK: scale.max }, lut), g.nx, g.ny, {
          time: c.result.time,
          scale: cmap,
          lo: scale.min,
          hi: scale.max,
        });
      }
    const gb = ref ? resultGrid(ref, field) : null;
    for (const c of cases) {
      if (c.id === reference || !c.result || !gb) continue;
      const ga = resultGrid(c.result, field);
      if (!ga) continue;
      const d = differenceField(ga, gb);
      if (!d.ok) {
        set.diff[c.id] = "domain";
        continue;
      }
      const span = maxAbsOf(d.field.data);
      set.diff[c.id] = await push(diffPixels(d.field, span, diffLut), d.field.nx, d.field.ny, {
        time: c.result.time,
        scale: "differenz",
        lo: -span,
        hi: span,
      });
    }
  }
  return out;
}
