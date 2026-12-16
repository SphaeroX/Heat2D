// Feuchte (Task_61): Einstellungen und Anfangsfeld des Feuchte-Skalars. Gespeichert ist die relative Feuchte
// (Umgebung bei `scene.initialTemperature`, Luftmasse bei ihrer Anfangstemperatur); gerechnet wird in Differenzform
// w = q₀ − q_b je Zelle, fluidvolumengewichtet wie die Markierung (`fluidFraction`). Aufarbeitung Task_59, 2 und 3.

import type { SceneDocument } from "../../core/scene/types";
import { BETA_Q, P_STD, specificHumidity, VAPOUR_DIFFUSIVITY } from "../humidity";
import type { RasterFields } from "./fields";
import { fluidFraction } from "./marker";

export interface HumiditySettings {
  /** spezifische Feuchte der Umgebung (Außenluft, Einströmzustand), kg/kg */
  qb: number;
  /** Gesamtdruck, Pa */
  pressure: number;
  /** Diffusivität des Wasserdampfs, m²/s */
  diffusivity: number;
  /** Feuchteanteil im Auftrieb */
  buoyancy: boolean;
}

/** Einstellungen der Feuchte, null ohne Strömung oder ohne `flow.humidity`. */
export function humiditySettings(doc: SceneDocument): HumiditySettings | null {
  const h = doc.flow?.humidity;
  if (!h) return null;
  const pressure = h.pressure ?? P_STD;
  return {
    qb: specificHumidity(doc.initialTemperature, h.ambient, pressure),
    pressure,
    diffusivity: h.diffusivity ?? VAPOUR_DIFFUSIVITY,
    buoyancy: h.buoyancy ?? true,
  };
}

/**
 * Faktor des Feuchteanteils im Auftrieb in K je kg/kg: b = gβ[(T − T_b) + r·(q − q_b)] mit r = β_q/β (virtuelle
 * Temperatur); 0 ohne Feuchteauftrieb oder ohne β.
 */
export function humidityBuoyancyRatio(s: HumiditySettings | null, beta: number): number {
  return s?.buoyancy && beta !== 0 ? BETA_Q / beta : 0;
}

/**
 * Anfangsfeld w = q₀ − q_b (kg/kg) je Zelle; null ohne Feuchte. Formen mit `initialHumidity` tragen q₀ aus ihrer
 * relativen Feuchte bei ihrer Anfangstemperatur, alle übrigen Fluidzellen q_b; Zellen ohne Fluid 0.
 */
export function humidityField(doc: SceneDocument, fields: RasterFields): Float64Array | null {
  const st = humiditySettings(doc);
  if (!st) return null;
  const out = new Float64Array(fields.grid.nx * fields.grid.ny);
  const groups = new Map<number, Set<string>>();
  for (const s of doc.shapes) {
    if (s.initialHumidity === undefined || doc.materials[s.material]?.phase !== "fluid") continue;
    const q0 = specificHumidity(
      s.initialTemperature ?? doc.initialTemperature,
      s.initialHumidity,
      st.pressure,
    );
    const dq = q0 - st.qb;
    if (dq === 0) continue;
    const g = groups.get(dq) ?? new Set<string>();
    g.add(s.id);
    groups.set(dq, g);
  }
  for (const [dq, ids] of groups) {
    const f = fluidFraction(doc, fields, (s) => ids.has(s.id));
    for (let p = 0; p < out.length; p++) out[p] = (out[p] as number) + (f[p] as number) * dq;
  }
  return out;
}
