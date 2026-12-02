// Skalenlogik der Feldvisualisierung (Task_10): Wert → Farbe, schöne Skalengrenzen und Ticks,
// Isothermen-Niveaus, Pfeilraster und Pfeillänge, Legendenmodell. Rein, ohne DOM/GPU; der Shader
// (`overlay.wgsl`, `field.wgsl`) setzt dieselben Formeln um. Temperaturen intern in K.

import { formatNumberLocale, type NumberLocale } from "../core/units/units";
import { buildLut, COLORMAPS, type ColormapName } from "./colormap";

export type TempUnit = "°C" | "K";
const C0 = 273.15;

/** Bereich der Farbskala in K. */
export interface ColorRange {
  min: number;
  max: number;
}

/** Länge der Wärmestrompfeile: linear oder logarithmisch über `ARROW_DECADES` Dekaden. */
export type ArrowMode = "linear" | "log";
export const ARROW_DECADES = 3;
/** angestrebter Abstand der Pfeile am Schirm, CSS-px */
export const ARROW_TARGET_PX = 28;
/** Mindestspanne der automatischen Skala, K (gleichmäßiges Feld bleibt ruhig dunkel) */
export const AUTO_MIN_SPAN = 10;

const toDisplay = (k: number, u: TempUnit) => (u === "°C" ? k - C0 : k);
const fromDisplay = (v: number, u: TempUnit) => (u === "°C" ? v + C0 : v);

/** Index in die 256er-LUT wie im Shader: round(clamp((v − min)/(max − min)) · 255). */
export function lutIndex(v: number, min: number, max: number, size = 256): number {
  const span = Math.max(max - min, 1e-30);
  const t = Math.min(1, Math.max(0, (v - min) / span));
  return Math.round(t * (size - 1));
}

/** RGB-Farbe eines Werts (K) für eine Farbskala und einen Bereich (K). */
export function colorAt(name: ColormapName, v: number, min: number, max: number): [number, number, number] {
  const lut = buildLut(COLORMAPS[name]);
  const k = lutIndex(v, min, max) * 4;
  return [lut[k] ?? 0, lut[k + 1] ?? 0, lut[k + 2] ?? 0];
}

/** Schöne Zahl der 1-2-5-Reihe nahe `raw` (Heckbert, gerundet). */
function niceRound(raw: number): number {
  const e = Math.floor(Math.log10(raw));
  const p = 10 ** e;
  const f = raw / p;
  const n = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10;
  return clean(n * p);
}

/** Rundungsreste entfernen (0,1 + 0,2 …). */
function clean(v: number): number {
  return Number.parseFloat(v.toPrecision(12));
}

/** Schritt der 1-2-5-Reihe für etwa `target` Intervalle über `span`. */
export function niceStep(span: number, target: number): number {
  if (!(span > 0) || !(target > 0)) return 1;
  return niceRound(span / target);
}

/** Kleinste Zahl der 1-2-5-Reihe ≥ v (v > 0). */
export function niceUp(v: number): number {
  if (!(v > 0)) return 0;
  const e = Math.floor(Math.log10(v));
  for (const k of [e, e + 1]) {
    for (const m of [1, 2, 5]) {
      const c = clean(m * 10 ** k);
      if (c >= v * (1 - 1e-12)) return c;
    }
  }
  return clean(10 ** (e + 1));
}

/** Vielfache des schönen Schritts innerhalb [min, max]. */
export function niceTicks(min: number, max: number, target = 6): number[] {
  return ticksWithStep(min, max, niceStep(max - min, target));
}

function ticksWithStep(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  const eps = step * 1e-9;
  for (let k = Math.ceil((min - eps) / step); k * step <= max + eps; k++) out.push(clean(k * step));
  return out;
}

function digitsFor(step: number): number {
  return Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9)));
}

/**
 * Automatische Grenzen aus Feldminimum/-maximum (K): in der Anzeigeeinheit nach außen auf Vielfache
 * eines schönen Schritts gerundet, mindestens `AUTO_MIN_SPAN` breit (unteres Ende bleibt am Minimum).
 */
export function autoRange(minK: number, maxK: number, unit: TempUnit): ColorRange | null {
  if (!Number.isFinite(minK) || !Number.isFinite(maxK)) return null;
  const a = toDisplay(Math.min(minK, maxK), unit);
  const b = toDisplay(Math.max(minK, maxK), unit);
  const step = niceStep(Math.max(b - a, AUTO_MIN_SPAN), 6);
  // Toleranz 1e-3 Schritt: f32-Rauschen an schönen Werten (20,0 °C) soll keine Stufe mehr kosten
  const lo = clean(Math.floor(a / step + 1e-3) * step);
  const hi = Math.max(clean(Math.ceil(b / step - 1e-3) * step), clean(lo + AUTO_MIN_SPAN));
  return { min: fromDisplay(lo, unit), max: fromDisplay(hi, unit) };
}

/** Automatischer Isothermen-Abstand (K): etwa acht Linien über den Bereich. */
export function autoIsoStep(minK: number, maxK: number): number {
  return niceStep(Math.max(maxK - minK, 1e-6), 8);
}

/** Isothermen-Niveaus (K) im Bereich: Vielfache des Abstands in der Anzeigeeinheit. */
export function isoLevels(minK: number, maxK: number, stepK: number, unit: TempUnit): number[] {
  if (!(stepK > 0)) return [];
  return ticksWithStep(toDisplay(minK, unit), toDisplay(maxK, unit), stepK).map((v) =>
    clean(fromDisplay(v, unit)),
  );
}

/** Pfeilabstand in Zellen (Zweierpotenz), sodass er am Schirm ≈ `ARROW_TARGET_PX` beträgt. */
export function arrowSpacingCells(cellPx: number, targetPx = ARROW_TARGET_PX): number {
  if (!(cellPx > 0)) return 1;
  return 2 ** Math.max(0, Math.round(Math.log2(targetPx / cellPx)));
}

/** Pfeillänge (px) zum Betrag q bei Referenz qRef (volle Länge `lMax`). */
export function arrowLength(q: number, qRef: number, mode: ArrowMode, lMax: number): number {
  if (!(q > 0) || !(qRef > 0)) return 0;
  const f = mode === "linear" ? q / qRef : 1 + Math.log10(q / qRef) / ARROW_DECADES;
  return lMax * Math.min(1, Math.max(0, f));
}

export interface LegendTick {
  /** Lage auf der Skala, 0 = Minimum, 1 = Maximum */
  pos: number;
  text: string;
}

export interface LegendModel {
  unit: TempUnit;
  ticks: LegendTick[];
  /** Lage der Isothermen auf der Skala (0…1) */
  isoMarks: number[];
  /** Abstand der Isothermen mit Einheit, null ohne Isothermen */
  isoLabel: string | null;
}

/** Inhalt der Legende: Ticks in der Anzeigeeinheit, Isothermen-Marken, Beschriftung. */
export function legendModel(o: {
  range: ColorRange;
  unit: TempUnit;
  locale: NumberLocale;
  /** Isothermen-Abstand in K, null = aus */
  isoStep: number | null;
  target?: number;
}): LegendModel {
  const lo = toDisplay(o.range.min, o.unit);
  const hi = toDisplay(o.range.max, o.unit);
  const span = Math.max(hi - lo, 1e-30);
  const step = niceStep(hi - lo, o.target ?? 6);
  const digits = digitsFor(step);
  const ticks = ticksWithStep(lo, hi, step).map((v) => ({
    pos: (v - lo) / span,
    text: formatNumberLocale(v, o.locale, digits),
  }));
  const iso = o.isoStep && o.isoStep > 0 ? o.isoStep : null;
  const isoMarks = iso ? ticksWithStep(lo, hi, iso).map((v) => (v - lo) / span) : [];
  return {
    unit: o.unit,
    ticks,
    isoMarks,
    isoLabel: iso ? `${formatNumberLocale(iso, o.locale, digitsFor(iso))} K` : null,
  };
}

/** Wärmestrombetrag der Pfeillegende („20 kW/m²“), Werte der 1-2-5-Reihe ohne überflüssige Stellen. */
export function formatFlux(q: number, locale: NumberLocale): string {
  if (!Number.isFinite(q)) return "–";
  const [v, unit] = q >= 1e6 ? [q / 1e6, "MW/m²"] : q >= 1e3 ? [q / 1e3, "kW/m²"] : [q, "W/m²"];
  const digits = v >= 1 ? 0 : digitsFor(v);
  return `${formatNumberLocale(clean(v), locale, digits)} ${unit}`;
}
