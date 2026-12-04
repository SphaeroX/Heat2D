// Skalenlogik der Feldvisualisierung (Task_10): Wert → Farbe, schöne Skalengrenzen und Ticks,
// Isothermen-Niveaus, Pfeilraster und Pfeillänge, Legendenmodell. Rein, ohne DOM/GPU; der Shader
// (`overlay.wgsl`, `field.wgsl`) setzt dieselben Formeln um. Temperaturen intern in K.

import { formatNumberLocale, type NumberLocale, type TempUnit } from "../core/units/units";
import { buildLut, COLORMAPS, type ColormapName } from "./colormap";

export type { TempUnit };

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

/**
 * Anzeige = (T − offsetK) · factor: K (0, 1), °C (273,15, 1), °F (459,67·5/9 = 255,372…, 9/5). Ein Isothermen-
 * Abstand Δ in der Anzeigeeinheit ist Δ/factor in K; Niveaus liegen bei offsetK + n·Δ/factor (Shader-Form).
 */
export function tempScale(u: TempUnit): { offsetK: number; factor: number } {
  if (u === "°C") return { offsetK: 273.15, factor: 1 };
  if (u === "°F") return { offsetK: (459.67 * 5) / 9, factor: 9 / 5 };
  return { offsetK: 0, factor: 1 };
}
const toDisplay = (k: number, u: TempUnit) => {
  const s = tempScale(u);
  return (k - s.offsetK) * s.factor;
};
const fromDisplay = (v: number, u: TempUnit) => {
  const s = tempScale(u);
  return v / s.factor + s.offsetK;
};
/** Einheit eines Temperaturabstands: K bei K und °C, °F bei °F */
export const tempStepUnit = (u: TempUnit): string => (u === "°F" ? "°F" : "K");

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

/** Isothermen-Niveaus (K) im Bereich: Vielfache des Abstands (`stepK` in K) in der Anzeigeeinheit. */
export function isoLevels(minK: number, maxK: number, stepK: number, unit: TempUnit): number[] {
  if (!(stepK > 0)) return [];
  const step = clean(stepK * tempScale(unit).factor);
  return ticksWithStep(toDisplay(minK, unit), toDisplay(maxK, unit), step).map((v) =>
    clean(fromDisplay(v, unit)),
  );
}

/** Pfeilabstand in Zellen (Zweierpotenz), sodass er am Schirm ≈ `ARROW_TARGET_PX` beträgt. */
export function arrowSpacingCells(cellPx: number, targetPx = ARROW_TARGET_PX): number {
  if (!(cellPx > 0)) return 1;
  return 2 ** Math.max(0, Math.round(Math.log2(targetPx / cellPx)));
}

/** Lage des Felds im Overlay-Ziel (Gerätepixel, y nach unten); gleiche Form wie `OverlayView`. */
export interface FieldViewRect {
  width: number;
  height: number;
  /** Gerätepixel je CSS-Pixel */
  dpr: number;
  field: { x: number; y: number; w: number; h: number };
}

/** Sichtbarer Pfeilausschnitt: Abstand s (Zellen) und Pfeilindizes a0…a0+na−1 (x) bzw. b0…b0+nb−1 (y). */
export interface ArrowWindow {
  s: number;
  a0: number;
  b0: number;
  na: number;
  nb: number;
}

/**
 * Pfeilorte im sichtbaren Teil des Felds (Task_10; gemeinsam für GPU-Overlay und CPU-Modus): Pfeil (a, b)
 * sitzt bei ((a + ½)·s, (b + ½)·s) Zellen, s = `arrowSpacingCells` der Zellgröße am Schirm.
 */
export function arrowWindow(v: FieldViewRect, nx: number, ny: number): ArrowWindow {
  if (!(v.field.w > 0) || !(v.field.h > 0) || !(nx > 0) || !(ny > 0))
    return { s: 1, a0: 0, b0: 0, na: 0, nb: 0 };
  const cellX = v.field.w / nx;
  const cellY = v.field.h / ny;
  const s = arrowSpacingCells(cellX / v.dpr);
  // sichtbare Zellbereiche (x nach rechts, y nach oben)
  const x0 = Math.max(0, -v.field.x / cellX);
  const x1 = Math.min(nx, (v.width - v.field.x) / cellX);
  const y0 = Math.max(0, ny - (v.height - v.field.y) / cellY);
  const y1 = Math.min(ny, ny + v.field.y / cellY);
  const lastA = Math.ceil(nx / s);
  const lastB = Math.ceil(ny / s);
  const a0 = Math.max(0, Math.floor(x0 / s - 0.5));
  const b0 = Math.max(0, Math.floor(y0 / s - 0.5));
  const a1 = Math.min(lastA, Math.ceil(x1 / s + 0.5));
  const b1 = Math.min(lastB, Math.ceil(y1 / s + 0.5));
  return { s, a0, b0, na: Math.max(0, a1 - a0), nb: Math.max(0, b1 - b0) };
}

/** Größte Pfeillänge in CSS-Pixeln (Legende, Zeichnung): 0,9 Pfeilabstände, höchstens 2·`ARROW_TARGET_PX`. */
export function arrowMaxCssPx(v: FieldViewRect, nx: number, s: number): number {
  const cellCss = v.field.w / v.dpr / nx;
  return Math.min(0.9 * s * cellCss, 2 * ARROW_TARGET_PX);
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
  /** Isothermen-Abstand in K, null = aus (Beschriftung in K, bei °F in °F) */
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
  const iso = o.isoStep && o.isoStep > 0 ? clean(o.isoStep * tempScale(o.unit).factor) : null;
  const isoMarks = iso ? ticksWithStep(lo, hi, iso).map((v) => (v - lo) / span) : [];
  return {
    unit: o.unit,
    ticks,
    isoMarks,
    isoLabel: iso ? `${formatNumberLocale(iso, o.locale, digitsFor(iso))} ${tempStepUnit(o.unit)}` : null,
  };
}

/** Legende des Geschwindigkeitsbetrags (Task_13): Ticks in m/s über [min, max]. */
export function speedLegendModel(
  range: ColorRange,
  locale: NumberLocale,
  target = 6,
): { ticks: LegendTick[] } {
  const span = Math.max(range.max - range.min, 1e-30);
  const step = niceStep(range.max - range.min, target);
  const digits = digitsFor(step);
  return {
    ticks: ticksWithStep(range.min, range.max, step).map((v) => ({
      pos: (v - range.min) / span,
      text: formatNumberLocale(v, locale, digits),
    })),
  };
}

/** Wärmestrombetrag der Pfeillegende („20 kW/m²“), Werte der 1-2-5-Reihe ohne überflüssige Stellen. */
export function formatFlux(q: number, locale: NumberLocale): string {
  if (!Number.isFinite(q)) return "–";
  const [v, unit] = q >= 1e6 ? [q / 1e6, "MW/m²"] : q >= 1e3 ? [q / 1e3, "kW/m²"] : [q, "W/m²"];
  const digits = v >= 1 ? 0 : digitsFor(v);
  return `${formatNumberLocale(clean(v), locale, digits)} ${unit}`;
}
