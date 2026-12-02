// Strömungsränder im Editor (Task_14): Vorgaben beim Einschalten der Strömung und beim Wechsel des Randtyps.
import type { FlowBoundary, FlowSettings } from "../../core/scene/types";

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

/** Rand mit neuem Typ; Werte eines vorhandenen Einlasses bleiben erhalten. */
export function flowBoundaryWithType(type: FlowBoundaryType, old?: FlowBoundary): FlowBoundary {
  if (old?.type === type) return old;
  switch (type) {
    case "wall":
      return { type: "wall" };
    case "slip":
      return { type: "slip" };
    case "outlet":
      return { type: "outlet" };
    case "inlet":
      return { type: "inlet", velocity: DEFAULT_INLET_VELOCITY };
  }
}
