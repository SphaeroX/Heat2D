// Anzeige von Sensorwerten und Bilanzgrößen in den Anzeigeeinheiten (Task_09). Kein DOM.

import { type SensorLike, sensorQuantity } from "../scene/sensors";
import { formatNumberLocale, type NumberLocale, type TempUnit, toUnit } from "../units/units";

export interface MeasureUnits {
  temperature: TempUnit;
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

/** Wert eines Sensors (SI: K, W/m bzw. m/s) als Text mit Einheit; „–“ ohne Wert. Anemometer mit Richtung. */
export function formatSensorValue(
  kind: SensorLike,
  si: number,
  u: MeasureUnits,
  locale: NumberLocale,
  direction?: number,
): string {
  if (!Number.isFinite(si)) return "–";
  const q = sensorQuantity(kind);
  if (q === "velocity") {
    const digits = si >= 1 ? 2 : si >= 0.1 ? 3 : 4;
    const v = `${formatNumberLocale(si, locale, digits)}${NBSP}m/s`;
    if (direction === undefined || !Number.isFinite(direction) || si === 0) return v;
    const deg = Math.round(((direction * 180) / Math.PI + 360) % 360);
    return `${v} · ${formatNumberLocale(deg, locale, 0)}°`;
  }
  if (q === "volumeFlow") return formatVolumeFlow(si, locale);
  if (q === "fraction") return `${formatNumberLocale(toUnit(si, "fraction", "%"), locale, 1)}${NBSP}%`;
  if (q === "moisture") return `${formatNumberLocale(toUnit(si, "moisture", "g/kg"), locale, 2)}${NBSP}g/kg`;
  if (q === "temperature") {
    return `${formatNumberLocale(toUnit(si, "temperature", u.temperature), locale, 1)}${NBSP}${u.temperature}`;
  }
  return formatPower(si, u, locale);
}

/** Volumenstrom je Meter Tiefe (m²/s), drei signifikante Stellen (Task_59). */
export function formatVolumeFlow(si: number, locale: NumberLocale): string {
  if (!Number.isFinite(si)) return "–";
  const a = Math.abs(si);
  const digits = a > 0 ? Math.max(0, Math.min(5, 2 - Math.floor(Math.log10(a)))) : 1;
  return `${formatNumberLocale(si, locale, digits)}${NBSP}m²/s`;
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
