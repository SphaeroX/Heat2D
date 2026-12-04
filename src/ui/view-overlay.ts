// Zusatzansichten (Task_33): aus den Laufzeitdaten (`ViewData`, Strahlungsgeometrie, Sonnenstand) das
// Modell der Feld-Overlays bauen – Wärmestromlinien, Geschwindigkeitspfeile, Sichtfaktorlinien, Sonnenstrahlen,
// Raster und Lineale – sowie die Wärmeenergiedichte. Rein; Zeichnung in `src/render/view-draw.ts`.

import type { ViewOverlayModel } from "../render/view-draw";
import {
  energyDensity,
  energyRange,
  sunRays,
  traceFieldLines,
  velocityArrows,
  viewFactorLines,
} from "../render/view-models";
import { velocityAt } from "../sim/sensors/program";
import type { RadiationGeometry, ViewData } from "./runtime";
import type { Visual } from "./view-settings";

/** Saatabstand der Wärmestromlinien und Abstand der Geschwindigkeitspfeile in CSS-Pixeln */
export const FLUX_SEED_PX = 64;
export const VELOCITY_SPACING_PX = 32;
/** Wärmestromlinien nur, wo |q| ≥ 1 % des größten Betrags */
export const FLUX_MIN_REL = 0.01;
/** Sichtfaktorlinien ab F ≥ 0,05, höchstens 200; 24 Sonnenstrahlen */
export const VF_MIN = 0.05;
export const VF_MAX_LINES = 200;
export const SUN_RAY_COUNT = 24;

export interface OverlayInput {
  domain: { width: number; height: number };
  extras: Visual["extras"];
  data: ViewData | null;
  rad: RadiationGeometry | null;
  /** Sonnenhöhe β (rad) über dem Horizont, null = keine Sonne bzw. Nacht */
  sunBeta: number | null;
  /** Fangraster in m (Rasterweite) */
  gridStep: number | null;
  /** Maßstab der Ansicht, px/m */
  pxPerM: number;
}

export function buildOverlayModel(i: OverlayInput): ViewOverlayModel {
  const { extras: x, data: d } = i;
  let fluxLines: ViewOverlayModel["fluxLines"] = null;
  if (x.fluxLines && d?.flux) {
    const { qxAt, qyAt } = d.flux;
    const sx = Math.max(2, Math.min(40, Math.round((i.domain.width * i.pxPerM) / FLUX_SEED_PX)));
    const sy = Math.max(2, Math.min(40, Math.round((i.domain.height * i.pxPerM) / FLUX_SEED_PX)));
    // Schwelle 1 % des größten Betrags (Stichprobe auf einem feinen Raster): kein Rundungsrauschen als Linien
    let qMax = 0;
    for (let j = 0; j < 4 * sy; j++)
      for (let k = 0; k < 4 * sx; k++) {
        const fx = ((k + 0.5) / (4 * sx)) * d.nx;
        const fy = ((j + 0.5) / (4 * sy)) * d.ny;
        const q = Math.hypot(qxAt(fx, fy), qyAt(fx, fy));
        if (q > qMax) qMax = q;
      }
    const thr = FLUX_MIN_REL * qMax;
    fluxLines = traceFieldLines((fx, fy) => [qxAt(fx, fy), qyAt(fx, fy)], d.nx, d.ny, {
      seedsX: sx,
      seedsY: sy,
      points: 80,
      inside: (fx, fy) => Math.hypot(qxAt(fx, fy), qyAt(fx, fy)) >= thr,
    }).map((l) => l.map(([fx, fy]) => [fx * d.dx, fy * d.dy] as [number, number]));
  }
  let velocity: ViewOverlayModel["velocity"] = null;
  if (x.velocityArrows && d?.flow) {
    const s = Math.max(1, Math.round(VELOCITY_SPACING_PX / (i.pxPerM * d.dx)));
    const arrows = velocityArrows(d.nx, d.ny, d.flow.u, d.flow.v, s).map((a) => ({
      x: a.x * d.dx,
      y: a.y * d.dy,
      u: a.u,
      v: a.v,
    }));
    let ref = 0;
    for (const a of arrows) ref = Math.max(ref, Math.hypot(a.u, a.v));
    velocity = { arrows, spacing: s * d.dx, ref };
  }
  const viewFactors =
    x.viewFactors && i.rad
      ? viewFactorLines(i.rad.patches, i.rad.vf, { minF: VF_MIN, maxLines: VF_MAX_LINES })
      : null;
  const sun =
    x.sunRays && i.rad && i.sunBeta !== null && i.sunBeta > 0
      ? sunRays(i.rad.patches, i.rad.domain, i.sunBeta, SUN_RAY_COUNT)
      : null;
  return {
    domain: i.domain,
    fluxLines,
    velocity,
    viewFactors,
    sunRays: sun,
    grid: x.grid ? i.gridStep : null,
    rulers: x.rulers,
  };
}

/** Energiedichte e = ρc_p·(T − T_anfang) in J/m³ und ihr Farbbereich; null ohne ρc_p (CPU-Modus). */
export function energyOf(
  d: ViewData,
  initialTemperature: number,
): { e: Float32Array; range: { min: number; max: number } } | null {
  if (!d.rhoCp) return null;
  const e = energyDensity(d.theta, d.rhoCp, initialTemperature - d.tRef);
  return { e, range: energyRange(e) };
}

/** Anzeigeeinheit der Energiedichte: kJ/m³ bis 1 MJ/m³, darüber MJ/m³. */
export function energyLegendUnit(max: number): { factor: number; unit: string } {
  return Math.abs(max) > 1e6 ? { factor: 1e-6, unit: "MJ/m³" } : { factor: 1e-3, unit: "kJ/m³" };
}

/**
 * Feldleser am Zeiger (Task_33): Energiedichte der Zelle (J/m³), Geschwindigkeitsbetrag (m/s, MAC bilinear)
 * und Wärmestromdichte |q| (W/m², bilinear aus den Flächenflüssen); null, wo die Daten fehlen oder der Punkt
 * außerhalb des Gebiets liegt.
 */
export function pointerReadout(
  d: ViewData,
  [x, y]: readonly [number, number],
  initialTemperature: number,
): { energy: number | null; speed: number | null; flux: number | null } {
  const fx = x / d.dx;
  const fy = y / d.dy;
  if (!(fx >= 0 && fy >= 0 && fx <= d.nx && fy <= d.ny)) return { energy: null, speed: null, flux: null };
  const i = Math.min(d.nx - 1, Math.floor(fx));
  const j = Math.min(d.ny - 1, Math.floor(fy));
  const p = j * d.nx + i;
  const energy = d.rhoCp
    ? (d.rhoCp[p] as number) * ((d.theta[p] as number) - (initialTemperature - d.tRef))
    : null;
  const speed = d.flow ? Math.hypot(...velocityAt(d.nx, d.ny, d.flow.u, d.flow.v, fx, fy)) : null;
  const flux = d.flux ? Math.hypot(d.flux.qxAt(fx, fy), d.flux.qyAt(fx, fy)) : null;
  return { energy, speed, flux };
}
