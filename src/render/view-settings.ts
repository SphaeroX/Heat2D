// Ansichtseinstellungen der Feldvisualisierung (Task_10; seit Task_42 in src/render/, damit die Kommando-API sie nutzt): Farbskala, Isothermen, Wärmestrompfeile,
// Skalengrenzen. Browser-Einstellung wie die Anzeigeeinheiten, nicht Teil der Szene. Kein DOM.
// `resolveVisual` übersetzt Einstellung + Feldstatistik in die Darstellung (Bereich in K,
// Isothermen-Abstand, Pfeilreferenz) – dieselben Werte nutzen Renderer und Legende.

import {
  type ColorScale,
  type ColorScales,
  type ScaledField,
  scaledFieldOf,
} from "../core/scene/color-scales";
import { type ColormapName, isColormapName } from "./colormap";
import {
  type ArrowMode,
  AUTO_MIN_SPAN,
  autoIsoStep,
  autoRange,
  type ColorRange,
  niceStep,
  niceUp,
  type TempUnit,
  tempScale,
} from "./scale";

/**
 * Dargestelltes Feld: Temperatur, Geschwindigkeitsbetrag (Task_13) oder Wirbelstärke (Task_15) – die beiden nur
 * in Strömungsszenen – oder „Material“ (Task_25: Flächen deckend in Materialfarbe, darunter Temperatur).
 */
export type ViewField =
  | "temperature"
  | "speed"
  | "vorticity"
  | "material"
  | "energy"
  | "marker"
  | "humidity"
  | "mixingRatio"
  | "dewPoint";

/** Feuchte-Ansichten (Task_61) */
export const HUMIDITY_FIELDS = ["humidity", "mixingRatio", "dewPoint"] as const;
export type HumidityField = (typeof HUMIDITY_FIELDS)[number];
export const isHumidityField = (f: unknown): f is HumidityField =>
  typeof f === "string" && (HUMIDITY_FIELDS as readonly string[]).includes(f);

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
  /**
   * Alte Browser-Einstellung „Temperaturskala fest“ (bis Task_82). Seit Task_83 liegen feste Skalen je Größe in
   * der Szene (`scene.colorScales`); die App setzt hier immer „auto“ (Migration: verworfen), `resolveVisual`
   * beachtet den Wert nur noch ohne Szenenskala der Temperatur.
   */
  rangeMode: "auto" | "fixed";
  /** feste Grenzen, K (siehe `rangeMode`) */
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
    o.field === "energy" ||
    o.field === "marker" ||
    isHumidityField(o.field)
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
  /** Markierung vorhanden (Task_60): markierte Luftmasse und gekoppelte Strömung */
  marker?: boolean;
  /**
   * Feuchte vorhanden (Task_61): Bereich der Anfangswerte – Wasserbeladung in g/kg, Taupunkt in K (das Schema
   * erzeugt keine neuen Extrema, die Bereiche gelten für den ganzen Lauf)
   */
  humidity?: { xMin: number; xMax: number; tdMin: number; tdMax: number };
}

/** Farbskala der Feuchte-Ansichten (Task_61): viridis, wahrnehmungslinear; Markierungen weiß/magenta liegen außerhalb. */
export const HUMIDITY_COLORMAP: ColormapName = "viridis";

/** Bereich auf Vielfache eines runden Schritts um [lo, hi] (Feuchte-Ansichten), offset verschiebt das Raster. */
function niceBand(lo: number, hi: number, offset = 0): ColorRange {
  const a = lo - offset;
  const b = hi - offset;
  const step = niceStep(Math.max(b - a, 1e-9), 5);
  return { min: Math.floor(a / step) * step + offset, max: Math.ceil(b / step) * step + offset };
}

/** Farbskala der Markierung (Task_60, Anteil 0…1): viridis wie die Geschwindigkeit, wahrnehmungslinear. */
export const MARKER_COLORMAP: ColormapName = "viridis";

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
 * sonst gilt die Mindestspanne ab `tRefK` (Anfangszustand). `scales` = feste Farbskalen der Szene (Task_83, SI
 * der Größe): die der angezeigten Größe ersetzt deren automatischen Bereich.
 */
export function resolveVisual(
  s: ViewSettings,
  unit: TempUnit,
  stats: FieldStats | null,
  prevAuto: ColorRange | null,
  tRefK: number,
  flow: FlowFieldStats | null = null,
  energy: { min: number; max: number } | null = null,
  scales: ColorScales | null = null,
): Visual {
  const auto = stats ? autoRange(stats.minK, stats.maxK, unit) : null;
  const fixedT: ColorScale | null =
    scales?.temperature ?? (s.rangeMode === "fixed" ? { min: s.fixedMin, max: s.fixedMax } : null);
  /** feste Skala einer Größe (Kopie) oder null */
  const fixedOf = (f: ScaledField): ColorRange | null => {
    const v = scales?.[f];
    return v ? { min: v.min, max: v.max } : null;
  };
  const range = fixedT
    ? { min: fixedT.min, max: fixedT.max }
    : (auto ?? prevAuto ?? autoRange(tRefK, tRefK, unit) ?? { min: tRefK, max: tRefK + AUTO_MIN_SPAN });
  const ts = tempScale(unit);
  const stepK =
    (s.isoStep === "auto" ? autoIsoStep(range.min * ts.factor, range.max * ts.factor) : s.isoStep) /
    ts.factor;
  const qm = stats?.qMax ?? Number.NaN;
  const flowOverlay = { tracers: !!flow && s.tracers, streamlines: !!flow && s.streamlines };
  const materialLayer: Visual["materialLayer"] =
    s.field === "material" ? "full" : s.materials ? "blend" : "off";
  const heatField =
    s.field === "temperature" ||
    s.field === "material" ||
    s.field === "energy" ||
    (s.field === "marker" && !flow?.marker) ||
    (isHumidityField(s.field) && !flow?.humidity) ||
    !flow;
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
      speedRange: fixedOf("energy") ?? energy ?? { min: -1, max: 1 },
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
  if (s.field === "marker" && flow?.marker) {
    return {
      field: "marker",
      speedRange: fixedOf("marker") ?? { min: 0, max: 1 },
      colormap: MARKER_COLORMAP,
      range,
      isotherms: null,
      arrows: null,
      stats: false,
      flowOverlay,
      materialLayer,
      extras: { ...extras, fluxLines: false },
    };
  }
  if (isHumidityField(s.field) && flow?.humidity) {
    const h = flow.humidity;
    const fx = fixedOf(s.field);
    // Wasserbeladung: Datei in kg/kg, Ansicht in g/kg
    const speedRange = fx
      ? s.field === "mixingRatio"
        ? { min: fx.min * 1000, max: fx.max * 1000 }
        : fx
      : s.field === "humidity"
        ? { min: 0, max: 1 }
        : s.field === "mixingRatio"
          ? niceBand(h.xMin, h.xMax)
          : niceBand(h.tdMin, h.tdMax, 273.15);
    return {
      field: s.field,
      speedRange,
      colormap: HUMIDITY_COLORMAP,
      range,
      isotherms: null,
      arrows: null,
      stats: false,
      flowOverlay,
      materialLayer,
      extras: { ...extras, fluxLines: false },
    };
  }
  if (s.field === "vorticity" && flow) {
    const m = flow.maxVorticity ?? Number.NaN;
    const r = m > 0 ? niceUp(m) : 1;
    return {
      field: "vorticity",
      speedRange: fixedOf("vorticity") ?? { min: -r, max: r },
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
      speedRange: fixedOf("speed") ?? { min: 0, max: m > 0 ? niceUp(m) : 1 },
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
    stats: !fixedT || s.arrows,
    flowOverlay,
    materialLayer,
    extras,
  };
}

/**
 * Angezeigte Größe einer Darstellung mit ihrem Bereich in SI der Größe (wie `scene.colorScales`; Wasserbeladung
 * kg/kg statt g/kg der Ansicht) und ob er fest ist (Task_83: Legende, Popover, „Aktuellen Bereich übernehmen“).
 */
export function shownScale(
  v: Visual,
  scales: ColorScales | null | undefined,
): { field: ScaledField; range: ColorRange; fixed: boolean } | null {
  const field = scaledFieldOf(v.field);
  if (!field) return null;
  const r = field === "temperature" ? v.range : v.speedRange;
  const range =
    field === "mixingRatio" ? { min: r.min / 1000, max: r.max / 1000 } : { min: r.min, max: r.max };
  return { field, range, fixed: !!scales?.[field] };
}

/** Gleichheit zweier Werte für `sameVisual`: Zahlen mit NaN = NaN, Objekte rekursiv nach Schlüsseln. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") return Number.isNaN(a) && Number.isNaN(b);
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  return ka.every((k) => k in rb && sameValue(ra[k], rb[k]));
}

/**
 * Inhaltlich gleiche Darstellung (Task_67): Die Oberfläche bildet `visual` bei jeder Statistik neu; die Laufzeit
 * zeichnet nur bei echter Änderung neu (sonst zeichnet sie auch angehalten jedes Bild).
 */
export function sameVisual(a: Visual, b: Visual): boolean {
  return sameValue(a, b);
}
