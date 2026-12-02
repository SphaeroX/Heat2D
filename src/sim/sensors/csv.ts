// CSV-Export der Sensorzeitreihen (Task_09): Komma als Trenner, Punkt als Dezimaltrenner (maschinenlesbar,
// unabhängig von der Sprache), Kopfzeile „ID Name (Einheit)“, Werte in den Anzeigeeinheiten,
// leere Zelle = kein Wert. Felder mit Komma/Anführungszeichen nach RFC 4180 gequotet. Kein DOM.

import { sensorQuantity } from "../../core/scene/sensors";
import type { Sensor } from "../../core/scene/types";
import { toUnit } from "../../core/units/units";
import type { SensorLog } from "./log";

export interface CsvUnits {
  temperature: "°C" | "K";
  power: "W/m" | "W";
  /** Szenentiefe, m (für Leistung in W) */
  depth: number;
}

const quote = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
/** bis 10 signifikante Stellen, ohne Exponent für übliche Werte */
const num = (v: number) => (Number.isFinite(v) ? String(Number(v.toPrecision(10))) : "");

export function sensorCsv(log: SensorLog, sensors: readonly Sensor[], units: CsvUnits): string {
  const cols = sensors.filter((s) => log.column(s.id) !== null);
  const unitOf = (s: Sensor) => {
    const q = sensorQuantity(s.kind);
    return q === "power" ? units.power : q === "velocity" ? "m/s" : units.temperature;
  };
  const head = ["t (s)", ...cols.map((s) => `${s.id} ${s.name} (${unitOf(s)})`)].map(quote).join(",");
  const t = log.times();
  const data = cols.map((s) => log.column(s.id) as Float64Array);
  const lines = [head];
  for (let i = 0; i < t.length; i++) {
    const row = [num(t[i] as number)];
    cols.forEach((s, k) => {
      const v = (data[k] as Float64Array)[i] as number;
      const q = sensorQuantity(s.kind);
      row.push(num(toUnit(v, q, unitOf(s), { depth: units.depth })));
    });
    lines.push(row.join(","));
  }
  return `${lines.join("\n")}\n`;
}
