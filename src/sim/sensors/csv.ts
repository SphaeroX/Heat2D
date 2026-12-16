// CSV-Export der Sensorzeitreihen (Task_09): Komma als Trenner, Punkt als Dezimaltrenner (maschinenlesbar,
// unabhängig von der Sprache), Kopfzeile „ID Name (Einheit)“, Werte in den Anzeigeeinheiten,
// leere Zelle = kein Wert. Wärmestromsensoren mit Enthalpiestrom oder Strahlung bekommen danach je drei
// Anteilsspalten `<ID>.conduction`, `.advection`, `.radiation` (Task_37). Felder mit Komma/Anführungszeichen nach RFC 4180 gequotet. Kein DOM.

import { sensorQuantity } from "../../core/scene/sensors";
import type { Sensor } from "../../core/scene/types";
import { type TempUnit, toUnit } from "../../core/units/units";
import type { SensorLog } from "./log";
import { FLUX_PARTS, type FluxPart, partColumn } from "./parts";

export interface CsvUnits {
  temperature: TempUnit;
  power: "W/m" | "W";
  /** Szenentiefe, m (für Leistung in W) */
  depth: number;
}

const quote = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
/** bis 10 signifikante Stellen, ohne Exponent für übliche Werte */
const num = (v: number) => (Number.isFinite(v) ? String(Number(v.toPrecision(10))) : "");

/** Spalte der CSV: Kopf, Werte (SI), Größe und Anzeigeeinheit. */
interface CsvColumn {
  head: string;
  data: Float64Array;
  q: ReturnType<typeof sensorQuantity>;
  unit: string;
}

export function sensorCsv(log: SensorLog, sensors: readonly Sensor[], units: CsvUnits): string {
  const unitOf = (s: Sensor) => {
    const q = sensorQuantity(s);
    return q === "power"
      ? units.power
      : q === "velocity"
        ? "m/s"
        : q === "volumeFlow"
          ? "m²/s"
          : q === "fraction"
            ? "1"
            : q === "moisture"
              ? "kg/kg"
              : units.temperature;
  };
  const cols: CsvColumn[] = [];
  for (const s of sensors) {
    const c = log.column(s.id);
    if (c)
      cols.push({
        head: `${s.id} ${s.name} (${unitOf(s)})`,
        data: c,
        q: sensorQuantity(s),
        unit: unitOf(s),
      });
  }
  // Anteile der Wärmestromsensoren (Task_37), nur wenn Enthalpiestrom oder Strahlung vorkommen
  for (const s of sensors) {
    if (s.kind !== "heatFlux") continue;
    const part = (p: FluxPart) => log.column(partColumn(s.id, p));
    const nonzero = (c: Float64Array | null) => !!c?.some((v) => Number.isFinite(v) && v !== 0);
    if (!nonzero(part("advection")) && !nonzero(part("radiation"))) continue;
    for (const p of FLUX_PARTS) {
      const c = part(p);
      if (c)
        cols.push({
          head: `${partColumn(s.id, p)} ${s.name} (${unitOf(s)})`,
          data: c,
          q: "power",
          unit: unitOf(s),
        });
    }
  }
  const head = ["t (s)", ...cols.map((c) => c.head)].map(quote).join(",");
  const t = log.times();
  const lines = [head];
  for (let i = 0; i < t.length; i++) {
    const row = [num(t[i] as number)];
    for (const c of cols) row.push(num(toUnit(c.data[i] as number, c.q, c.unit, { depth: units.depth })));
    lines.push(row.join(","));
  }
  return `${lines.join("\n")}\n`;
}
