// Ansicht per API (Task_42): view.get/view.set übersetzen zwischen den Ansichtseinstellungen der App
// (src/render/view-settings.ts) und einer schlanken, stabilen Form für Skripte und KI-Clients
// (Feld, Farbskala, Bereich, Isothermen, Pfeile, Overlays, Temperatureinheit). Kein DOM.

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
  /** "auto" oder fester Bereich in K */
  range: "auto" | { min: number; max: number };
  isotherms: boolean;
  /** Isothermen-Abstand ("auto" oder Wert aus 0,1 … 50, in K bzw. bei °F in °F) */
  isoStep: "auto" | number;
  arrows: boolean;
  arrowMode: ViewSettings["arrowMode"];
  overlays: Record<OverlayKey, boolean>;
  /** Temperatureinheit der Anzeige */
  unit: TempUnit;
}

export function apiView(s: ViewSettings, unit: TempUnit): ApiView {
  return {
    field: s.field,
    colormap: s.colormap,
    range: s.rangeMode === "auto" ? "auto" : { min: s.fixedMin, max: s.fixedMax },
    isotherms: s.isotherms,
    isoStep: s.isoStep,
    arrows: s.arrows,
    arrowMode: s.arrowMode,
    overlays: Object.fromEntries(OVERLAY_KEYS.map((k) => [k, s[k]])) as Record<OverlayKey, boolean>,
    unit,
  };
}

const bad = (path: string, msg: string) => new ApiError("invalid_params", `${path}: ${msg}`, path);

/** Parameter von view.set → Änderung der Einstellungen und ggf. Einheit; wirft invalid_params. */
export function viewPatch(p: Record<string, unknown>): { settings: Partial<ViewSettings>; unit?: TempUnit } {
  const out: Partial<ViewSettings> = {};
  if (p.field !== undefined) out.field = p.field as ViewField;
  if (p.colormap !== undefined) {
    if (!isColormapName(p.colormap)) throw bad("colormap", `eine von ${FIELD_COLORMAP_NAMES.join(", ")}`);
    out.colormap = p.colormap;
  }
  if (p.range !== undefined) {
    if (p.range === "auto") out.rangeMode = "auto";
    else if (p.range && typeof p.range === "object" && !Array.isArray(p.range)) {
      const r = p.range as Record<string, unknown>;
      const min = quantityParam(r.min, "temperature", "range.min");
      const max = quantityParam(r.max, "temperature", "range.max");
      if (!(max > min)) throw bad("range", "max muss größer als min sein");
      Object.assign(out, { rangeMode: "fixed", fixedMin: min, fixedMax: max });
    } else throw bad("range", '"auto" oder { min, max } erwartet');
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
  return unit ? { settings: out, unit } : { settings: out };
}
