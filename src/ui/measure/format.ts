// Anzeige von Sensorwerten und Bilanzgrößen in den Anzeigeeinheiten (Task_09). Kein DOM.

import { sensorQuantity } from "../../core/scene/sensors";
import type { SensorKind } from "../../core/scene/types";
import { formatNumberLocale, type NumberLocale, toUnit } from "../../core/units/units";

export interface MeasureUnits {
  temperature: "°C" | "K";
  power: "W/m" | "W";
  depth: number;
}

const NBSP = " ";

/** Nachkommastellen für Leistungen nach Größe (3 signifikante Stellen, höchstens 3 Nachkommastellen). */
export function powerDigits(v: number): number {
  const a = Math.abs(v);
  if (!(a > 0)) return 1;
  return Math.max(0, Math.min(3, 2 - Math.floor(Math.log10(a))));
}

/** Wert eines Sensors (SI: K bzw. W/m) als Text mit Einheit; „–“ ohne Wert. */
export function formatSensorValue(
  kind: SensorKind,
  si: number,
  u: MeasureUnits,
  locale: NumberLocale,
): string {
  if (!Number.isFinite(si)) return "–";
  if (sensorQuantity(kind) === "temperature") {
    return `${formatNumberLocale(toUnit(si, "temperature", u.temperature), locale, 1)}${NBSP}${u.temperature}`;
  }
  return formatPower(si, u, locale);
}

/** Leistung je Meter Tiefe (W/m) in der Anzeigeeinheit (W/m oder W über die Tiefe). */
export function formatPower(siWm: number, u: MeasureUnits, locale: NumberLocale): string {
  if (!Number.isFinite(siWm)) return "–";
  const v = toUnit(siWm, "power", u.power, { depth: u.depth });
  return `${formatNumberLocale(v, locale, powerDigits(v))}${NBSP}${u.power}`;
}

/** Relativer Fehler als Prozent mit sinnvoller Stellenzahl („0,4 %“, „< 0,001 %“). */
export function formatPercent(rel: number, locale: NumberLocale): string {
  if (!Number.isFinite(rel)) return "–";
  const p = rel * 100;
  if (p < 0.001) return `<${NBSP}${formatNumberLocale(0.001, locale, 3)}${NBSP}%`;
  const digits = p >= 10 ? 0 : p >= 1 ? 1 : p >= 0.1 ? 2 : 3;
  return `${formatNumberLocale(p, locale, digits)}${NBSP}%`;
}
