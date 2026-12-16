// Graph-Modell der Sensorverläufe (Task_09), ohne DOM: Zeitfenster, runde Achsenteilung, Umrechnung in
// Anzeigeeinheiten, Downsampling auf die Pixelbreite. Temperaturen an der linken, Leistungen (Wärmestrom)
// an der rechten Achse. Darstellung: `SensorGraph.svelte`.

import { sensorQuantity } from "../../core/scene/sensors";
import type { Sensor } from "../../core/scene/types";
import { formatNumberLocale, type NumberLocale, type TempUnit, toUnit } from "../../core/units/units";
import { downsampleMinMax, type SensorLog } from "./log";

export type GraphRange = "all" | number;
export const GRAPH_RANGES: readonly GraphRange[] = ["all", 60, 300, 3600];

/** Runde Teilung 1-2-5 mit etwa `count` Abschnitten, die [min, max] einschließt. */
export function niceTicks(min: number, max: number, count = 4): { ticks: number[]; lo: number; hi: number } {
  let a = min;
  let b = max;
  if (!(b > a)) {
    const d = Math.abs(a) > 0 ? Math.abs(a) * 0.01 : 1;
    a -= d;
    b += d;
  }
  const raw = (b - a) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((f) => f * mag >= raw) ?? 10) * mag;
  const lo = Math.floor(a / step + 1e-9) * step;
  const hi = Math.ceil(b / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step * 1e-9; v += step) ticks.push(Number(v.toPrecision(12)));
  return { ticks, lo: ticks[0] as number, hi: ticks[ticks.length - 1] as number };
}

/** Sichtbarer Zeitraum: eingefroren (Zoom/Pause) oder live bis zur letzten Zeit. */
export function timeWindow(
  first: number,
  last: number,
  range: GraphRange,
  frozen: readonly [number, number] | null,
): [number, number] {
  if (frozen) return [frozen[0], frozen[1]];
  if (range === "all") return [first, last];
  return [last - range, last];
}

/** Zeitspanne kurz und lesbar: „45 s“, „5 min“, „1,5 h“, „3 d“. */
export function formatSpan(seconds: number, locale: NumberLocale): string {
  const fmt = (v: number) => formatNumberLocale(Number(v.toPrecision(3)), locale, "auto");
  const s = Math.abs(seconds);
  if (s < 120) return `${fmt(s)} s`;
  if (s < 3600) return `${fmt(s / 60)} min`;
  if (s < 2 * 86400) return `${fmt(s / 3600)} h`;
  return `${fmt(s / 86400)} d`;
}

export interface GraphAxis {
  unit: string;
  ticks: number[];
  lo: number;
  hi: number;
}

export interface GraphSeries {
  id: string;
  /** Kennfarbe --series-N (1…6) nach Listenposition */
  color: number;
  axis: "left" | "right";
  /** Bildschirmpunkte (x, y) im SVG */
  points: [number, number][];
}

export interface GraphInput {
  log: SensorLog;
  sensors: readonly Sensor[];
  units: { temperature: TempUnit; power: "W/m" | "W"; depth: number };
  width: number;
  height: number;
  range: GraphRange;
  frozen: readonly [number, number] | null;
  padding: { left: number; right: number; top: number; bottom: number };
}

export interface GraphModel {
  t0: number;
  t1: number;
  left: GraphAxis | null;
  right: GraphAxis | null;
  series: GraphSeries[];
  empty: boolean;
}

export const seriesColor = (index: number) => (index % 6) + 1;

export function buildGraph(inp: GraphInput): GraphModel {
  const { log, sensors, units, width, height, padding: pad } = inp;
  const t = log.times();
  const empty: GraphModel = { t0: 0, t1: 0, left: null, right: null, series: [], empty: true };
  if (t.length === 0) return empty;
  const [t0, t1] = timeWindow(t[0] as number, t[t.length - 1] as number, inp.range, inp.frozen);
  const span = t1 > t0 ? t1 - t0 : 1;
  const plotW = Math.max(1, width - pad.left - pad.right);
  const plotH = Math.max(1, height - pad.top - pad.bottom);
  const buckets = Math.max(2, Math.round(plotW));
  type Raw = { id: string; color: number; axis: "left" | "right"; pts: [number, number][] };
  const raw: Raw[] = [];
  const range = { left: [Infinity, -Infinity], right: [Infinity, -Infinity] };
  // rechte Achse: Leistung, sonst Geschwindigkeit (Task_15), sonst Volumenstrom (Task_59), sonst Markierungsanteil
  // in % (Task_60), sonst Wasserbeladung in g/kg (Task_61); es wird nur die erste
  // vorhandene Größe dieser Reihenfolge gezeichnet (eine rechte Achse)
  const quantities = new Set(sensors.map((s) => sensorQuantity(s)));
  const rightQ = quantities.has("power")
    ? "power"
    : quantities.has("velocity")
      ? "velocity"
      : quantities.has("volumeFlow")
        ? "volumeFlow"
        : quantities.has("fraction")
          ? "fraction"
          : "moisture";
  const rightUnit =
    rightQ === "power"
      ? units.power
      : rightQ === "velocity"
        ? "m/s"
        : rightQ === "volumeFlow"
          ? "m²/s"
          : rightQ === "fraction"
            ? "%"
            : "g/kg";
  sensors.forEach((s, i) => {
    const col = log.column(s.id);
    if (!col) return;
    const q = sensorQuantity(s);
    if (q !== "temperature" && q !== rightQ) return;
    const axis = q === "temperature" ? "left" : "right";
    const unit = q === "temperature" ? units.temperature : rightUnit;
    const pts = downsampleMinMax(t, col, t0, t1, buckets).map(([tt, v]): [number, number] => [
      tt,
      toUnit(v, q, unit, { depth: units.depth }),
    ]);
    if (pts.length === 0) return;
    const r = range[axis];
    for (const [tt, v] of pts) {
      if (tt < t0 || tt > t1) continue;
      r[0] = Math.min(r[0] as number, v);
      r[1] = Math.max(r[1] as number, v);
    }
    raw.push({ id: s.id, color: seriesColor(i), axis, pts });
  });
  if (raw.length === 0) return { ...empty, t0, t1 };
  const axisOf = (side: "left" | "right", unit: string): GraphAxis | null => {
    const [a, b] = range[side] as [number, number];
    if (!raw.some((r) => r.axis === side)) return null;
    if (!Number.isFinite(a)) return { unit, ...niceTicks(0, 1) };
    return { unit, ...niceTicks(a, b, 4) };
  };
  const left = axisOf("left", units.temperature);
  const right = axisOf("right", rightUnit);
  const x = (tt: number) => pad.left + ((tt - t0) / span) * plotW;
  const series = raw.map((r): GraphSeries => {
    const ax = (r.axis === "left" ? left : right) as GraphAxis;
    const y = (v: number) => pad.top + (1 - (v - ax.lo) / (ax.hi - ax.lo)) * plotH;
    return { id: r.id, color: r.color, axis: r.axis, points: r.pts.map(([tt, v]) => [x(tt), y(v)]) };
  });
  return { t0, t1, left, right, series, empty: false };
}
