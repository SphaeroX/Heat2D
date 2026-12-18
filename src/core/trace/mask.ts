// Grobe Objektmaske → Kontur (Task_78): Eine Maske (z. B. von einem Segmentierungsmodell, am Rand nur auf 1–3 px
// genau, Schatten teils mitgenommen) wird per Randverfeinerung im Band auf die Bildkante gelegt; optional mit Rädern
// und Bodenlinie. Danach die vorhandenen Stufen (Teile, Auswahl, Anpassung). Das Modell selbst ist nicht Teil des
// Kerns – hier kommt nur die Maske an. Festlegungen: docs/research/Task_78-fahrzeugkontur.md, Abschnitt 3.4.

import { boundsOf, frameOf, prepareBrush } from "./brush";
import type { ObjectPrep } from "./object";
import { applyWheels, chamfer, polygonField, refineContours } from "./refine";
import {
  DEFAULT_SELECTION,
  type RgbaImage,
  type TraceResult,
  type TraceSelection,
  traceParts,
  traceResult,
} from "./trace";
import { detectWheels } from "./wheels";

/** Maske in Bildpixeln: Werte 0 … 1 (≥ 0,5 = Objekt), Zeilen von oben */
export interface ObjectMask {
  data: ArrayLike<number>;
  width: number;
  height: number;
}

export interface MaskOptions {
  /** halbe Bandbreite um den Maskenrand (Bildpixel) */
  band: number;
  wheels: boolean;
  tolerateLightness: boolean;
  blur: number;
  minArea: number;
  detail: number;
  maxSide: number;
}

export const DEFAULT_MASK: MaskOptions = {
  band: 3,
  wheels: false,
  tolerateLightness: false,
  blur: 1,
  minArea: 0.001,
  detail: 1,
  maxSide: 1024,
};

/** Zug zur Maskenlage: Die Maske ist schon gut; ohne tragfähige Kante im Band bleibt der Rand auf ihr */
const MASK_PRIOR = 6;
/** ruhigerer Rand als beim Pinsel: Fotos mit Rauschen/JPEG, die Maske ist schon glatt */
const MASK_SMOOTH = 4;

/** Standardauswahl: größtes Teil, Löcher gefüllt (ein Fahrzeug) */
export const MASK_SELECTION: TraceSelection = { ...DEFAULT_SELECTION, keep: "largest", fillHoles: true };

/** Maske (Bildpixel, bilinear) in Arbeitspixeln */
export function maskToWork(op: ObjectPrep, mask: ObjectMask): Float32Array {
  const { w, h } = op;
  const out = new Float32Array(w * h);
  const mw = mask.width;
  const mh = mask.height;
  const fx = mw / op.imageWidth;
  const fy = mh / op.imageHeight;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = Math.min(mw - 1, Math.max(0, (op.ox + (i + 0.5) * op.sx) * fx - 0.5));
      const y = Math.min(mh - 1, Math.max(0, (op.oy + (j + 0.5) * op.sy) * fy - 0.5));
      const i0 = Math.min(mw - 2, Math.floor(x));
      const j0 = Math.min(mh - 2, Math.floor(y));
      const tx = x - i0;
      const ty = y - j0;
      const at = (a: number, b: number) => Number(mask.data[b * mw + a] ?? 0);
      out[j * w + i] =
        mw < 2 || mh < 2
          ? at(0, 0)
          : (1 - ty) * ((1 - tx) * at(i0, j0) + tx * at(i0 + 1, j0)) +
            ty * ((1 - tx) * at(i0, j0 + 1) + tx * at(i0 + 1, j0 + 1));
    }
  return out;
}

/** Feld v ∈ [0, 1] aus einer groben Maske: Band ± `band` um den Maskenrand, darin Randverfeinerung; Räder optional */
export function maskField(op: ObjectPrep, mask: ObjectMask, options: Partial<MaskOptions> = {}) {
  const o = { ...DEFAULT_MASK, ...options };
  const { w, h } = op;
  const m = maskToWork(op, mask);
  const fg = new Uint8Array(w * h);
  const bg = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if ((m[p] as number) >= 0.5) fg[p] = 1;
    else bg[p] = 1;
  }
  const dToBg = chamfer(bg, w, h);
  const dToFg = chamfer(fg, w, h);
  const B = o.band / Math.min(op.sx, op.sy);
  const region = new Uint8Array(w * h);
  const band = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (fg[p] && (dToBg[p] as number) > B) region[p] = 1;
    else if (bg[p] && (dToFg[p] as number) > B) region[p] = 0;
    else {
      region[p] = 2;
      band[p] = 1;
    }
  }
  const base = {
    w,
    h,
    imageWidth: op.imageWidth,
    imageHeight: op.imageHeight,
    ox: op.ox,
    oy: op.oy,
    sx: op.sx,
    sy: op.sy,
  };
  const start = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) start[p] = fg[p] as number;
  let any = false;
  for (let p = 0; p < w * h && !any; p++) any = fg[p] === 1;
  if (!any) return { ...base, v: start, wheels: null };
  const polys = refineContours(op, region, start, {
    radius: B + 1,
    tolerateLightness: o.tolerateLightness,
    prior: MASK_PRIOR,
    smooth: MASK_SMOOTH,
  });
  const R = boundsOf(band, w, h, 3);
  const v = polygonField(polys, w, h, R, start);
  let wheels = null;
  if (o.wheels) {
    wheels = detectWheels(op, frameOf(op, boundsOf(fg, w, h, Math.ceil(0.05 * Math.max(w, h)))));
    if (wheels) applyWheels(v, op, wheels, B + 2);
  }
  return { ...base, v, wheels };
}

/** Gesamtablauf: grobe Maske → Kontur (Standardauswahl: größtes Teil, Löcher gefüllt) */
export function maskTrace(
  img: RgbaImage,
  mask: ObjectMask,
  options: Partial<MaskOptions & TraceSelection> = {},
): TraceResult {
  const o = { ...DEFAULT_MASK, ...MASK_SELECTION, ...options };
  const field = maskField(prepareBrush(img, { ...o, refine: true }), mask, o);
  return traceResult(traceParts(field, { threshold: 0.5, minArea: o.minArea }), o);
}
