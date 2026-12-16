// Einlass-Zustand je Seite (Task_63): Werte einströmenden Fluids an den vier Gebietsrändern. Die Löser nehmen eine
// Zahl (alle Seiten gleich, bisheriges Verhalten) oder einen Wert je Seite. Aus der Szene: `temperature` (K) und
// `humidity` (relativ bei dieser Temperatur) an Strömungsrändern vom Typ `inlet`/`outlet`.
import type { SceneDocument, Side } from "../core/scene/types";
import { specificHumidity } from "./humidity";
import type { HumiditySettings } from "./raster/humidity";

/** Wert je Gebietsseite. */
export type SideValues = Record<Side, number>;
/** Einströmwert: eine Zahl für alle Seiten oder ein Wert je Seite. */
export type Inflow = number | SideValues;

const SIDE_LIST: readonly Side[] = ["west", "east", "south", "north"];

/** Einströmwert der Seite. */
export function sideValue(v: Inflow, side: Side): number {
  return typeof v === "number" ? v : v[side];
}

/** Einströmwerte als (West, Ost, Süd, Nord), z. B. für die GPU. */
export function sideArray(v: Inflow): [number, number, number, number] {
  return [sideValue(v, "west"), sideValue(v, "east"), sideValue(v, "south"), sideValue(v, "north")];
}

/** Einströmwerte relativ zu einem Bezug (GPU rechnet mit θ = T − T_ref). */
export function shiftInflow(v: Inflow, by: number): Inflow {
  if (typeof v === "number") return v - by;
  return { west: v.west - by, east: v.east - by, south: v.south - by, north: v.north - by };
}

function openState(doc: SceneDocument, side: Side): { temperature?: number; humidity?: number } | null {
  const b = doc.flow?.boundary[side];
  return b && (b.type === "inlet" || b.type === "outlet") ? b : null;
}

/**
 * Temperatur einströmenden Fluids je Seite in K; Seiten ohne eigenen Wert tragen die Anfangstemperatur der Szene
 * T_b. null, wenn keine Seite einen eigenen Wert hat (Löser rechnen dann wie bisher mit T_b, bitgleich).
 */
export function inflowTemperature(doc: SceneDocument): SideValues | null {
  if (!doc.flow) return null;
  const tb = doc.initialTemperature;
  let any = false;
  const out = {} as SideValues;
  for (const side of SIDE_LIST) {
    const t = openState(doc, side)?.temperature;
    if (t !== undefined) any = true;
    out[side] = t ?? tb;
  }
  return any ? out : null;
}

/**
 * Feuchte einströmenden Fluids je Seite in Differenzform w = q_ein − q_b (kg/kg): q_ein aus der relativen Feuchte
 * der Seite bei ihrer Temperatur (fehlt: T_b); Seiten ohne eigene Feuchte tragen q_b (w = 0), auch wenn sie eine
 * eigene Temperatur haben. null ohne Feuchte in der Szene oder ohne Feuchtewert an einer Seite.
 */
export function inflowHumidity(doc: SceneDocument, hs: HumiditySettings | null): SideValues | null {
  if (!hs || !doc.flow) return null;
  let any = false;
  const out = {} as SideValues;
  for (const side of SIDE_LIST) {
    const st = openState(doc, side);
    if (st?.humidity === undefined) {
      out[side] = 0;
      continue;
    }
    any = true;
    out[side] = specificHumidity(st.temperature ?? doc.initialTemperature, st.humidity, hs.pressure) - hs.qb;
  }
  return any ? out : null;
}
