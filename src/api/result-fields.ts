// Ergebnisfelder weiterer Anzeigegrößen (Task_84): aus den Rohfeldern der Laufzeit (MAC-Geschwindigkeiten, ρc_p,
// Skalare der Kopplung) die Zellfelder |u|, ω, Energie, Markierung und Feuchte in SI ableiten und – im Budget
// des Ergebnisses – reduziert als `CaseResult.fields` ablegen. Gleiche Regeln wie die GPU-Darstellung
// (flow.wgsl `speed`/`vorticity_at`, humidity-view). Ohne DOM.

import { remapMasked } from "../core/project/field";
import {
  encodeField,
  RESULT_FIELD_NAMES,
  type ResultFieldName,
  type ResultFields,
} from "../core/project/results";
import { dewPoint, mixingRatio, relativeHumidity } from "../sim/humidity";

/**
 * Rohfelder der Laufzeit für weitere Ergebnisfelder (gleiches Gitter wie das Temperaturfeld); fehlende Teile
 * ergeben kein Feld. `flow`: u an senkrechten Flächen ((nx+1)·ny, j·(nx+1) + i), v an waagerechten
 * (nx·(ny+1), j·nx + i), m/s. `rhoCp` je Zelle J/(m³·K). Skalare: Zellen ohne Fluid < −10²⁹.
 */
export interface HostExtraFields {
  rhoCp?: ArrayLike<number> | null;
  flow?: { u: ArrayLike<number>; v: ArrayLike<number> } | null;
  /** Markierungsanteil 0…1 */
  marker?: ArrayLike<number> | null;
  /** Feuchte als w = q − q_b (kg/kg) mit Grundwert q_b und Luftdruck (Pa) */
  humidity?: { w: ArrayLike<number>; qb: number; pressure: number } | null;
}

const NO_FLUID_BELOW = -1e29;

/** Geschwindigkeitsbetrag in den Zellmitten (Mittel der beiden Flächenwerte je Richtung), m/s */
export function speedField(u: ArrayLike<number>, v: ArrayLike<number>, nx: number, ny: number): Float64Array {
  const out = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const w = j * (nx + 1) + i;
      const s = j * nx + i;
      const uc = 0.5 * ((u[w] as number) + (u[w + 1] as number));
      const vc = 0.5 * ((v[s] as number) + (v[s + nx] as number));
      out[j * nx + i] = Math.hypot(uc, vc);
    }
  return out;
}

/** Wirbelstärke ω = ∂v/∂x − ∂u/∂y in den Zellmitten, zentrale Differenzen (einseitig am Rand), 1/s */
export function vorticityField(
  u: ArrayLike<number>,
  v: ArrayLike<number>,
  nx: number,
  ny: number,
  dx: number,
  dy: number,
): Float64Array {
  const out = new Float64Array(nx * ny);
  const vc = (i: number, j: number) => 0.5 * ((v[j * nx + i] as number) + (v[(j + 1) * nx + i] as number));
  const uc = (i: number, j: number) =>
    0.5 * ((u[j * (nx + 1) + i] as number) + (u[j * (nx + 1) + i + 1] as number));
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const il = Math.max(0, i - 1);
      const ir = Math.min(nx - 1, i + 1);
      const jb = Math.max(0, j - 1);
      const jt = Math.min(ny - 1, j + 1);
      let w = 0;
      if (ir > il) w += (vc(ir, j) - vc(il, j)) / ((ir - il) * dx);
      if (jt > jb) w -= (uc(i, jt) - uc(i, jb)) / ((jt - jb) * dy);
      out[j * nx + i] = w;
    }
  return out;
}

/** Wärmeenergie gegenüber der Anfangstemperatur ρc_p·(T − T₀), J/m³ (wie die Ansicht „Energie“) */
export function energyField(rhoCp: ArrayLike<number>, T: ArrayLike<number>, t0: number): Float64Array {
  const out = new Float64Array(T.length);
  for (let k = 0; k < out.length; k++) out[k] = (rhoCp[k] as number) * ((T[k] as number) - t0);
  return out;
}

/** Skalar der Kopplung mit NaN statt Platzhalter in Zellen ohne Fluid */
function scalarField(w: ArrayLike<number>): Float64Array {
  const out = new Float64Array(w.length);
  for (let k = 0; k < out.length; k++) {
    const x = w[k] as number;
    out[k] = x < NO_FLUID_BELOW ? Number.NaN : x;
  }
  return out;
}

export type CellFields = Partial<Record<ResultFieldName, Float64Array>>;

/**
 * Zellfelder aller Größen, die die Rohfelder hergeben (Gitter des Temperaturfelds `T` in K, j = 0 unten).
 * Feuchte ohne Kondensation und ohne die Markierungen der Ansicht (Tauwasser-Risiko, Übersättigung).
 */
export function cellResultFields(
  g: { nx: number; ny: number; width: number; height: number; initialTemperature: number },
  T: ArrayLike<number>,
  x: HostExtraFields,
): CellFields {
  const n = g.nx * g.ny;
  const out: CellFields = {};
  if (x.rhoCp && x.rhoCp.length === n) out.energy = energyField(x.rhoCp, T, g.initialTemperature);
  const fl = x.flow;
  if (fl && fl.u.length === (g.nx + 1) * g.ny && fl.v.length === g.nx * (g.ny + 1)) {
    out.speed = speedField(fl.u, fl.v, g.nx, g.ny);
    out.vorticity = vorticityField(fl.u, fl.v, g.nx, g.ny, g.width / g.nx, g.height / g.ny);
  }
  if (x.marker && x.marker.length === n) out.marker = scalarField(x.marker);
  const h = x.humidity;
  if (h && h.w.length === n) {
    const phi = new Float64Array(n);
    const mr = new Float64Array(n);
    const td = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const w = h.w[k] as number;
      if (w < NO_FLUID_BELOW) {
        phi[k] = mr[k] = td[k] = Number.NaN;
        continue;
      }
      const q = h.qb + w;
      phi[k] = relativeHumidity(T[k] as number, q, h.pressure);
      mr[k] = mixingRatio(q);
      td[k] = dewPoint(q, h.pressure);
    }
    out.humidity = phi;
    out.mixingRatio = mr;
    out.dewPoint = td;
  }
  return out;
}

/** Feldgrößen der Reduktion (längste Seite), gröber werdend bis das Ergebnis ins Budget passt */
export const RESULT_FIELD_STEPS: readonly number[] = [128, 96, 64, 48, 32, 24, 16];

/** Zellfelder auf längste Seite ≤ `max` gemittelt (Lücken bleiben Lücken) und kodiert, Reihenfolge fest. */
export function reduceResultFields(
  cells: CellFields,
  g: { nx: number; ny: number; width: number; height: number },
  max: number,
): ResultFields {
  const s = Math.min(1, max / Math.max(g.nx, g.ny));
  const nx = Math.max(1, Math.round(g.nx * s));
  const ny = Math.max(1, Math.round(g.ny * s));
  const out: ResultFields = {};
  for (const name of RESULT_FIELD_NAMES) {
    const c = cells[name];
    if (!c) continue;
    const r = remapMasked({ nx: g.nx, ny: g.ny, width: g.width, height: g.height, data: c }, nx, ny);
    out[name] = { nx, ny, width: g.width, height: g.height, data: encodeField(r.data) };
  }
  return out;
}
