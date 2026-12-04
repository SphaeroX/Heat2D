// Ansichtseinstellungen der Feldvisualisierung (Task_10; seit Task_42 in src/render/, damit die Kommando-API sie nutzt): Farbskala, Isothermen, Wärmestrompfeile,
// Skalengrenzen. Browser-Einstellung wie die Anzeigeeinheiten, nicht Teil der Szene. Kein DOM.
// `resolveVisual` übersetzt Einstellung + Feldstatistik in die Darstellung (Bereich in K,
// Isothermen-Abstand, Pfeilreferenz) – dieselben Werte nutzen Renderer und Legende.

import { type ColormapName, isColormapName } from "./colormap";
import {
  type ArrowMode,
  AUTO_MIN_SPAN,
  autoIsoStep,
  autoRange,
  type ColorRange,
  niceUp,
  type TempUnit,
  tempScale,
} from "./scale";

/**
 * Dargestelltes Feld: Temperatur, Geschwindigkeitsbetrag (Task_13) oder Wirbelstärke (Task_15) – die beiden nur
 * in Strömungsszenen – oder „Material“ (Task_25: Flächen deckend in Materialfarbe, darunter Temperatur).
 */
export type ViewField = "temperature" | "speed" | "vorticity" | "material" | "energy";

/** Zusatzansichten (Task_33), je Schalter; Standard aus. */
export const EXTRA_VIEWS = [
  "fluxLines",
  "velocityArrows",
  "rulers",
  "grid",
  "viewFactors",
  "sunRays",
] as const;
export type ExtraView = (typeof EXTRA_VIEWS)[number];

export interface ViewSettings {
  field: ViewField;
  colormap: ColormapName;
  isotherms: boolean;
  arrows: boolean;
  rangeMode: "auto" | "fixed";
  /** feste Grenzen, K */
  fixedMin: number;
  fixedMax: number;
  /** Isothermen-Abstand in der Abstandseinheit (K; bei °F in °F) oder automatisch */
  isoStep: "auto" | number;
  arrowMode: ArrowMode;
  /** Tracer-Partikel (Task_15, nur in Strömungsszenen) */
  tracers: boolean;
  /** Stromlinien (Task_15, nur in Strömungsszenen) */
  streamlines: boolean;
  /** Materialdarstellung über dem Feld (Task_25: Saum + Muster), Standard an */
  materials: boolean;
  /** Task_33: Wärmestromlinien, Geschwindigkeitspfeile, Lineale, Raster, Sichtfaktorlinien, Sonnenstrahlen */
  fluxLines: boolean;
  velocityArrows: boolean;
  rulers: boolean;
  grid: boolean;
  viewFactors: boolean;
  sunRays: boolean;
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
  tracers: false,
  streamlines: false,
  materials: true,
  fluxLines: false,
  velocityArrows: false,
  rulers: false,
  grid: false,
  viewFactors: false,
  sunRays: false,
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
  if (
    o.field === "temperature" ||
    o.field === "speed" ||
    o.field === "vorticity" ||
    o.field === "material" ||
    o.field === "energy"
  )
    d.field = o.field;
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
  if (typeof o.tracers === "boolean") d.tracers = o.tracers;
  if (typeof o.streamlines === "boolean") d.streamlines = o.streamlines;
  if (typeof o.materials === "boolean") d.materials = o.materials;
  for (const k of EXTRA_VIEWS) if (typeof o[k] === "boolean") d[k] = o[k];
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

/** Feldstatistik der Strömung (Task_13/15): |u|max in m/s und |ω|max in 1/s (NaN ohne Messung). */
export interface FlowFieldStats {
  maxSpeed: number;
  maxVorticity?: number;
}

/** Farbskala der Wirbelstärke (vorzeichenbehaftet, symmetrischer Bereich): cividis, wahrnehmungslinear und farbfehlsichtigenfreundlich. */
export const VORTICITY_COLORMAP: ColormapName = "cividis";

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
  /** Isothermen bei offsetK + n·stepK (offsetK 273,15 bei °C-, 255,372 bei °F-Niveaus) */
  isotherms: { stepK: number; offsetK: number } | null;
  /** Pfeile; qRef NaN, solange kein Betrag gemessen ist (dann nur rechnen, nicht zeichnen) */
  arrows: { mode: ArrowMode; qRef: number } | null;
  /** Feldstatistik anfordern */
  stats: boolean;
  /** Strömungs-Overlays (Task_15); beide aus ohne Strömung */
  flowOverlay: { tracers: boolean; streamlines: boolean };
  /** Materialebene (Task_25): aus, Mischung (Saum + Muster) oder deckend (Ansicht „Material“) */
  materialLayer: "off" | "blend" | "full";
  /**
   * Zusatzansichten (Task_33): `energy` = Feld Wärmeenergie (Bereich in `speedRange`, J/m³), die übrigen wie die
   * Schalter, Geschwindigkeitspfeile nur mit Strömung, Wärmestromlinien nur bei Temperatur/Energie.
   */
  extras: { energy: boolean } & Record<ExtraView, boolean>;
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
  energy: { min: number; max: number } | null = null,
): Visual {
  const auto = stats ? autoRange(stats.minK, stats.maxK, unit) : null;
  const range =
    s.rangeMode === "fixed"
      ? { min: s.fixedMin, max: s.fixedMax }
      : (auto ?? prevAuto ?? autoRange(tRefK, tRefK, unit) ?? { min: tRefK, max: tRefK + AUTO_MIN_SPAN });
  const ts = tempScale(unit);
  const stepK =
    (s.isoStep === "auto" ? autoIsoStep(range.min * ts.factor, range.max * ts.factor) : s.isoStep) /
    ts.factor;
  const qm = stats?.qMax ?? Number.NaN;
  const flowOverlay = { tracers: !!flow && s.tracers, streamlines: !!flow && s.streamlines };
  const materialLayer: Visual["materialLayer"] =
    s.field === "material" ? "full" : s.materials ? "blend" : "off";
  const heatField = s.field === "temperature" || s.field === "material" || s.field === "energy" || !flow;
  const extras: Visual["extras"] = {
    energy: s.field === "energy",
    fluxLines: s.fluxLines && heatField,
    velocityArrows: s.velocityArrows && !!flow,
    rulers: s.rulers,
    grid: s.grid,
    viewFactors: s.viewFactors,
    sunRays: s.sunRays,
  };
  if (s.field === "energy") {
    return {
      field: "energy",
      speedRange: energy ?? { min: -1, max: 1 },
      colormap: s.colormap,
      range,
      isotherms: null,
      arrows: null,
      stats: false,
      flowOverlay,
      materialLayer,
      extras,
    };
  }
  if (s.field === "vorticity" && flow) {
    const m = flow.maxVorticity ?? Number.NaN;
    const r = m > 0 ? niceUp(m) : 1;
    return {
      field: "vorticity",
      speedRange: { min: -r, max: r },
      colormap: VORTICITY_COLORMAP,
      range,
      isotherms: null,
      arrows: null,
      stats: false,
      flowOverlay,
      materialLayer,
      extras,
    };
  }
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
      flowOverlay,
      materialLayer,
      extras,
    };
  }
  return {
    field: "temperature",
    speedRange: { min: 0, max: 1 },
    colormap: s.colormap,
    range,
    isotherms: s.isotherms ? { stepK, offsetK: ts.offsetK } : null,
    arrows: s.arrows ? { mode: s.arrowMode, qRef: qm > 0 ? niceUp(qm) : Number.NaN } : null,
    stats: s.rangeMode === "auto" || s.arrows,
    flowOverlay,
    materialLayer,
    extras,
  };
}
