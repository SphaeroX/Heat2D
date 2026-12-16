// Strömungsränder im Editor (Task_14): Vorgaben beim Einschalten der Strömung und beim Wechsel des Randtyps.
import type { FlowBoundary, FlowSettings, InflowState } from "../../core/scene/types";

export type FlowBoundaryType = FlowBoundary["type"];
export const FLOW_BOUNDARY_TYPES: readonly FlowBoundaryType[] = ["wall", "slip", "inlet", "outlet"];

/** Standard-Einlassgeschwindigkeit, m/s (ruhige Raumluftströmung) */
export const DEFAULT_INLET_VELOCITY = 0.1;

/** Strömung einschalten: ringsum Haftwände (geschlossener Raum, Naturkonvektion). */
export function defaultFlow(): FlowSettings {
  return {
    boundary: {
      west: { type: "wall" },
      east: { type: "wall" },
      south: { type: "wall" },
      north: { type: "wall" },
    },
  };
}

/**
 * Rand mit neuem Typ; Werte eines vorhandenen Einlasses bleiben erhalten, der Einströmzustand (Task_63) beim
 * Wechsel zwischen Einlass und Auslass ebenfalls.
 */
export function flowBoundaryWithType(type: FlowBoundaryType, old?: FlowBoundary): FlowBoundary {
  if (old?.type === type) return old;
  const keep = inflowOf(old);
  switch (type) {
    case "wall":
      return { type: "wall" };
    case "slip":
      return { type: "slip" };
    case "outlet":
      return { type: "outlet", ...keep };
    case "inlet":
      return { type: "inlet", velocity: DEFAULT_INLET_VELOCITY, ...keep };
  }
}

function inflowOf(b?: FlowBoundary): InflowState {
  if (!b || (b.type !== "inlet" && b.type !== "outlet")) return {};
  const s: InflowState = {};
  if (b.temperature !== undefined) s.temperature = b.temperature;
  if (b.humidity !== undefined) s.humidity = b.humidity;
  return s;
}

/** Hat der offene Rand einen eigenen Einströmzustand (Task_63)? */
export function hasInflowState(b: FlowBoundary): boolean {
  const s = inflowOf(b);
  return s.temperature !== undefined || s.humidity !== undefined;
}

/**
 * Schalter „eigener Zustand“ (Task_63): an = Temperatur T_b und, mit Feuchte in der Szene, die Umgebungsfeuchte
 * (Ausgangspunkt zum Ändern); aus = beides entfernen (Umgebungszustand strömt ein). Nur Einlass und Auslass.
 */
export function withInflowState(
  b: FlowBoundary,
  on: boolean,
  tb: number,
  ambient: number | null,
): FlowBoundary {
  if (b.type !== "inlet" && b.type !== "outlet") return b;
  const { temperature: _t, humidity: _h, ...rest } = b;
  if (!on) return rest;
  return { ...rest, temperature: tb, ...(ambient !== null ? { humidity: ambient } : {}) };
}
