// Anzeigeeinheiten (Benutzereinstellung, nicht Teil der Szene): Temperatur °C/K/°F (Task_42), Leistung W/m oder W
// (= W/m × Szenentiefe). Intern bleibt alles SI (src/core/units/units.ts).
import { DEFAULT_UNIT, isTempUnit, type QuantityKind, type TempUnit } from "../core/units/units";

export interface DisplayUnits {
  temperature: TempUnit;
  power: "W/m" | "W";
}

export const DISPLAY_UNITS_STORAGE_KEY = "heat2d.units";
export const DEFAULT_DISPLAY_UNITS: DisplayUnits = { temperature: "°C", power: "W/m" };

export function parseDisplayUnits(text: string | null | undefined): DisplayUnits {
  try {
    const o = JSON.parse(text ?? "null") as Partial<DisplayUnits> | null;
    if (o && isTempUnit(o.temperature) && (o.power === "W/m" || o.power === "W")) {
      return { temperature: o.temperature, power: o.power };
    }
  } catch {
    // ungültige Einstellung: Standard
  }
  return { ...DEFAULT_DISPLAY_UNITS };
}

/** Anzeigeeinheit einer Größe unter Berücksichtigung der Einstellung. */
export function unitFor(kind: QuantityKind, u: DisplayUnits): string {
  if (kind === "temperature") return u.temperature;
  if (kind === "power") return u.power;
  return DEFAULT_UNIT[kind];
}
