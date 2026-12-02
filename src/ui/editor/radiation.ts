// Strahlung im Editor (Task_16): Vorgaben beim Einschalten und beim Wechsel des Strahlungsrands.
import type { RadiationBoundary, RadiationSettings } from "../../core/scene/types";

export type RadiationBoundaryType = RadiationBoundary["type"];
export const RADIATION_BOUNDARY_TYPES: readonly RadiationBoundaryType[] = ["environment", "reflective"];

/** Strahlung einschalten: ringsum offene Umgebung mit der Anfangstemperatur der Szene. */
export function defaultRadiation(): RadiationSettings {
  return {
    boundary: {
      west: { type: "environment" },
      east: { type: "environment" },
      south: { type: "environment" },
      north: { type: "environment" },
    },
  };
}

/** Rand mit neuem Typ; eine vorhandene Umgebungstemperatur bleibt erhalten. */
export function radiationBoundaryWithType(
  type: RadiationBoundaryType,
  old?: RadiationBoundary,
): RadiationBoundary {
  if (old?.type === type) return old;
  return type === "environment" ? { type: "environment" } : { type: "reflective" };
}
