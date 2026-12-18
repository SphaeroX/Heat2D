// Ansicht per API (Task_42): view.get/view.set übersetzen zwischen den Ansichtseinstellungen der App
// (src/render/view-settings.ts) und einer schlanken, stabilen Form für Skripte und KI-Clients
// (Feld, Farbskala, Bereich, Isothermen, Pfeile, Overlays, Temperatureinheit). Seit Task_83 liegen feste
// Farbskalen je Größe in der Szene (`scene.colorScales`): `range` meint die angezeigte Größe, `scales` alle.
// Kein DOM.

import {
  type ColorScale,
  type ColorScales,
  colorScaleOf,
  isScaledField,
  normalizeColorScales,
  SCALED_FIELDS,
  type ScaledField,
  scaledFieldOf,
} from "../core/scene/color-scales";
import { isTempUnit, TEMP_UNITS, type TempUnit } from "../core/units/units";
import { FIELD_COLORMAP_NAMES, isColormapName } from "../render/colormap";
import { EXTRA_VIEWS, ISO_STEP_OPTIONS, type ViewField, type ViewSettings } from "../render/view-settings";
import { ApiError } from "./errors";
import { quantityParam } from "./schema";

export const VIEW_FIELDS: readonly ViewField[] = ["temperature", "speed", "vorticity", "material", "energy"];
/** Schalter über dem Feld: Materialdarstellung, Strömungs-Overlays, Zusatzansichten (Task_33) */
export const OVERLAY_KEYS = ["materials", "tracers", "streamlines", ...EXTRA_VIEWS] as const;
export type OverlayKey = (typeof OVERLAY_KEYS)[number];

export interface ApiView {
  field: ViewField;
  colormap: ViewSettings["colormap"];
  /** Skala der angezeigten Größe: "auto" oder fester Bereich in SI der Größe (Temperatur K) */
  range: "auto" | { min: number; max: number };
  /** alle festen Skalen der Szene je Größe (SI; fehlende Größe = automatisch) */
  scales: ColorScales;
  isotherms: boolean;
  /** Isothermen-Abstand ("auto" oder Wert aus 0,1 … 50, in K bzw. bei °F in °F) */
  isoStep: "auto" | number;
  arrows: boolean;
  arrowMode: ViewSettings["arrowMode"];
  overlays: Record<OverlayKey, boolean>;
  /** Temperatureinheit der Anzeige */
  unit: TempUnit;
}

export function apiView(s: ViewSettings, unit: TempUnit, scales?: ColorScales): ApiView {
  return {
    field: s.field,
    colormap: s.colormap,
    range: colorScaleOf(scales, s.field) ?? "auto",
    scales: structuredClone(normalizeColorScales(scales) ?? {}),
    isotherms: s.isotherms,
    isoStep: s.isoStep,
    arrows: s.arrows,
    arrowMode: s.arrowMode,
    overlays: Object.fromEntries(OVERLAY_KEYS.map((k) => [k, s[k]])) as Record<OverlayKey, boolean>,
    unit,
  };
}

const bad = (path: string, msg: string) => new ApiError("invalid_params", `${path}: ${msg}`, path);

/** Einheit der Grenzen je Größe für Text mit Einheit; null = nur Zahlen in SI */
const SCALE_QUANTITY: Partial<Record<ScaledField, "temperature" | "velocity">> = {
  temperature: "temperature",
  dewPoint: "temperature",
  speed: "velocity",
};

/** Grenzen einer Größe aus "auto" (→ null) oder { min, max }; wirft invalid_params mit Pfad. */
function scaleParam(field: ScaledField, raw: unknown, path: string): ColorScale | null {
  if (raw === "auto") return null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw bad(path, '"auto" oder { min, max } erwartet');
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(r))
    if (k !== "min" && k !== "max") throw bad(`${path}.${k}`, "unbekannt (min, max)");
  const q = SCALE_QUANTITY[field];
  const value = (v: unknown, k: "min" | "max") => {
    if (q) return quantityParam(v, q, `${path}.${k}`);
    if (typeof v !== "number" || !Number.isFinite(v))
      throw bad(`${path}.${k}`, "endliche Zahl (SI) erwartet");
    return v;
  };
  const min = value(r.min, "min");
  const max = value(r.max, "max");
  if (!(max > min)) throw bad(path, "max muss größer als min sein");
  return { min, max };
}

/**
 * Parameter von view.set → Änderung der Einstellungen, ggf. Einheit und Skalen (`scales`: je Größe Grenzen oder
 * null = automatisch). `range` gilt für die angezeigte Größe nach einem Feldwechsel (`currentField` = bisher
 * angezeigt). Wirft invalid_params.
 */
export function viewPatch(
  p: Record<string, unknown>,
  currentField: ViewField = "temperature",
): {
  settings: Partial<ViewSettings>;
  unit?: TempUnit;
  scales?: Partial<Record<ScaledField, ColorScale | null>>;
} {
  const out: Partial<ViewSettings> = {};
  let scales: Partial<Record<ScaledField, ColorScale | null>> | undefined;
  if (p.field !== undefined) out.field = p.field as ViewField;
  if (p.colormap !== undefined) {
    if (!isColormapName(p.colormap)) throw bad("colormap", `eine von ${FIELD_COLORMAP_NAMES.join(", ")}`);
    out.colormap = p.colormap;
  }
  if (p.scales !== undefined) {
    const o = p.scales;
    if (!o || typeof o !== "object" || Array.isArray(o))
      throw bad("scales", "Objekt { Größe: auto | { min, max } }");
    scales = {};
    for (const [k, v] of Object.entries(o)) {
      if (!isScaledField(k)) throw bad(`scales.${k}`, `unbekannte Größe (${SCALED_FIELDS.join(", ")})`);
      scales[k] = scaleParam(k, v, `scales.${k}`);
    }
  }
  if (p.range !== undefined) {
    const f = scaledFieldOf(out.field ?? currentField);
    if (!f) throw bad("range", "die angezeigte Ansicht hat keine Farbskala");
    scales = { ...(scales ?? {}), [f]: scaleParam(f, p.range, "range") };
  }
  if (p.isotherms !== undefined) out.isotherms = p.isotherms as boolean;
  if (p.isoStep !== undefined) {
    if (p.isoStep !== "auto" && !(ISO_STEP_OPTIONS as readonly unknown[]).includes(p.isoStep))
      throw bad("isoStep", `"auto" oder einer von ${ISO_STEP_OPTIONS.join(", ")}`);
    out.isoStep = p.isoStep as ViewSettings["isoStep"];
  }
  if (p.arrows !== undefined) out.arrows = p.arrows as boolean;
  if (p.arrowMode !== undefined) out.arrowMode = p.arrowMode as ViewSettings["arrowMode"];
  if (p.overlays !== undefined) {
    const o = p.overlays;
    if (!o || typeof o !== "object" || Array.isArray(o)) throw bad("overlays", "Objekt erwartet");
    for (const [k, v] of Object.entries(o)) {
      if (!(OVERLAY_KEYS as readonly string[]).includes(k))
        throw bad(`overlays.${k}`, `unbekannt (${OVERLAY_KEYS.join(", ")})`);
      if (typeof v !== "boolean") throw bad(`overlays.${k}`, "true oder false erwartet");
      out[k as OverlayKey] = v;
    }
  }
  let unit: TempUnit | undefined;
  if (p.unit !== undefined) {
    if (!isTempUnit(p.unit)) throw bad("unit", `eine von ${TEMP_UNITS.join(", ")}`);
    unit = p.unit;
  }
  return { settings: out, ...(unit ? { unit } : {}), ...(scales ? { scales } : {}) };
}

/** Skalen der Szene nach einer Änderung aus `viewPatch` (undefined = alle automatisch). */
export function applyScales(
  cur: ColorScales | undefined,
  patch: Partial<Record<ScaledField, ColorScale | null>>,
): ColorScales | undefined {
  const next: ColorScales = { ...(cur ?? {}) };
  for (const [k, v] of Object.entries(patch) as [ScaledField, ColorScale | null][]) {
    if (v) next[k] = v;
    else delete next[k];
  }
  return normalizeColorScales(next);
}
