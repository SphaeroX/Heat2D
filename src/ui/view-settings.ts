// Ansichtseinstellungen der Feldvisualisierung (Task_10): Farbskala, Isothermen, Wärmestrompfeile,
// Skalengrenzen. Browser-Einstellung wie die Anzeigeeinheiten, nicht Teil der Szene. Kein DOM.
// `resolveVisual` übersetzt Einstellung + Feldstatistik in die Darstellung (Bereich in K,
// Isothermen-Abstand, Pfeilreferenz) – dieselben Werte nutzen Renderer und Legende.

import { type ColormapName, isColormapName } from "../render/colormap";
import {
  type ArrowMode,
  AUTO_MIN_SPAN,
  autoIsoStep,
  autoRange,
  type ColorRange,
  niceUp,
  type TempUnit,
} from "../render/scale";

/** Dargestelltes Feld: Temperatur oder Geschwindigkeitsbetrag (Task_13, nur in Strömungsszenen). */
export type ViewField = "temperature" | "speed";

export interface ViewSettings {
  field: ViewField;
  colormap: ColormapName;
  isotherms: boolean;
  arrows: boolean;
  rangeMode: "auto" | "fixed";
  /** feste Grenzen, K */
  fixedMin: number;
  fixedMax: number;
  /** Isothermen-Abstand in K oder automatisch */
  isoStep: "auto" | number;
  arrowMode: ArrowMode;
}

export const VIEW_SETTINGS_STORAGE_KEY = "heat2d.view";
export const ISO_STEP_OPTIONS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50] as const;

export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  field: "temperature",
  colormap: "inferno",
  isotherms: true,
  arrows: true,
  rangeMode: "auto",
  fixedMin: 293.15,
  fixedMax: 343.15,
  isoStep: "auto",
  arrowMode: "log",
};

export function parseViewSettings(text: string | null | undefined): ViewSettings {
  const d = { ...DEFAULT_VIEW_SETTINGS };
  let o: Partial<Record<keyof ViewSettings, unknown>> | null = null;
  try {
    o = JSON.parse(text ?? "null");
  } catch {
    return d;
  }
  if (!o || typeof o !== "object") return d;
  if (o.field === "temperature" || o.field === "speed") d.field = o.field;
  if (isColormapName(o.colormap)) d.colormap = o.colormap;
  if (typeof o.isotherms === "boolean") d.isotherms = o.isotherms;
  if (typeof o.arrows === "boolean") d.arrows = o.arrows;
  if (o.rangeMode === "auto" || o.rangeMode === "fixed") d.rangeMode = o.rangeMode;
  const lo = o.fixedMin;
  const hi = o.fixedMax;
  if (
    typeof lo === "number" &&
    typeof hi === "number" &&
    Number.isFinite(lo) &&
    Number.isFinite(hi) &&
    hi > lo
  ) {
    d.fixedMin = lo;
    d.fixedMax = hi;
  }
  if (typeof o.isoStep === "number" && (ISO_STEP_OPTIONS as readonly number[]).includes(o.isoStep))
    d.isoStep = o.isoStep;
  if (o.arrowMode === "linear" || o.arrowMode === "log") d.arrowMode = o.arrowMode;
  return d;
}

export function serializeViewSettings(s: ViewSettings): string {
  return JSON.stringify(s);
}

/** Feldstatistik aus der Laufzeit (K bzw. W/m²). */
export interface FieldStats {
  minK: number;
  maxK: number;
  qMax: number;
}

/** Feldstatistik der Strömung (Task_13): obere Schranke von |u| in m/s (NaN ohne Messung). */
export interface FlowFieldStats {
  maxSpeed: number;
}

/** Farbskala des Geschwindigkeitsbetrags (docs/design.md, Farbskalen: Geschwindigkeit = viridis). */
export const SPEED_COLORMAP: ColormapName = "viridis";

export interface Visual {
  /** dargestelltes Feld (Geschwindigkeit nur, wenn die Szene Strömung hat) */
  field: ViewField;
  /** Bereich des Geschwindigkeitsbetrags, m/s */
  speedRange: ColorRange;
  colormap: ColormapName;
  /** Farbskalenbereich, K */
  range: ColorRange;
  /** Isothermen; offsetK = 273,15 bei °C-Niveaus */
  isotherms: { stepK: number; offsetK: number } | null;
  /** Pfeile; qRef NaN, solange kein Betrag gemessen ist (dann nur rechnen, nicht zeichnen) */
  arrows: { mode: ArrowMode; qRef: number } | null;
  /** Feldstatistik anfordern */
  stats: boolean;
}

/**
 * Darstellung aus Einstellung und Statistik. Ohne Statistik bleibt der vorige automatische Bereich,
 * sonst gilt die Mindestspanne ab `tRefK` (Anfangszustand).
 */
export function resolveVisual(
  s: ViewSettings,
  unit: TempUnit,
  stats: FieldStats | null,
  prevAuto: ColorRange | null,
  tRefK: number,
  flow: FlowFieldStats | null = null,
): Visual {
  const auto = stats ? autoRange(stats.minK, stats.maxK, unit) : null;
  const range =
    s.rangeMode === "fixed"
      ? { min: s.fixedMin, max: s.fixedMax }
      : (auto ?? prevAuto ?? autoRange(tRefK, tRefK, unit) ?? { min: tRefK, max: tRefK + AUTO_MIN_SPAN });
  const stepK = s.isoStep === "auto" ? autoIsoStep(range.min, range.max) : s.isoStep;
  const qm = stats?.qMax ?? Number.NaN;
  if (s.field === "speed" && flow) {
    const m = flow.maxSpeed;
    return {
      field: "speed",
      speedRange: { min: 0, max: m > 0 ? niceUp(m) : 1 },
      colormap: SPEED_COLORMAP,
      range,
      isotherms: null,
      arrows: null,
      stats: false,
    };
  }
  return {
    field: "temperature",
    speedRange: { min: 0, max: 1 },
    colormap: s.colormap,
    range,
    isotherms: s.isotherms ? { stepK, offsetK: unit === "°C" ? 273.15 : 0 } : null,
    arrows: s.arrows ? { mode: s.arrowMode, qRef: qm > 0 ? niceUp(qm) : Number.NaN } : null,
    stats: s.rangeMode === "auto" || s.arrows,
  };
}
