// Abschnitt „Sensoren“ (Task_29): aktueller Wert wie in der Sensorliste, zeitgewichtetes Mittel, Minimum und
// Maximum über den aufgezeichneten Verlauf (`sensorStatistics`); im vollständigen Bericht zusätzlich der Graph.
import { formatSensorValue } from "../../core/format/measure";
import { formatSimTime } from "../../core/format/number";
import { sceneSensors, sensorQuantity } from "../../core/scene/sensors";
import type { Sensor } from "../../core/scene/types";
import { sensorStatistics } from "../../sim/sensors/stats";
import { sensorGraphSvg } from "../graph-svg";
import type { Block, Cell, ReportSection } from "../model";
import { cell, mm, NBSP, type SectionContext } from "./common";

/** SI-Einheit je gemessener Größe (Anteile in %, wie bisher die Markierung) */
const SI_UNIT = {
  temperature: "K",
  power: "W/m",
  velocity: "m/s",
  volumeFlow: "m²/s",
  fraction: "%",
  moisture: "kg/kg",
} as const;

/** aktueller Sensorwert (SI) aus dem Laufzeitzustand */
export function currentValue(ctx: SectionContext, id: string): number | undefined {
  const r = ctx.input.stats?.sensors;
  const k = r ? r.ids.indexOf(id) : -1;
  return r && k >= 0 ? (r.values[k] as number) : undefined;
}

export function sensorsSection(ctx: SectionContext): ReportSection {
  const { input, t, lang } = ctx;
  const sensors = sceneSensors(input.doc);
  const blocks: Block[] = [];
  if (sensors.length === 0) {
    blocks.push({ kind: "text", text: t("sensors.none") });
    return { id: "sensors", title: t("section.sensors"), blocks };
  }
  const log = input.log;
  const value = (s: Sensor, si: number | undefined): Cell =>
    si === undefined || !Number.isFinite(si)
      ? cell(t("common.none"))
      : cell(formatSensorValue(s, si, ctx.units, lang), si, SI_UNIT[sensorQuantity(s)]);
  let window: { t0: number; t1: number; n: number } | null = null;
  const rows = sensors.map((s) => {
    const st = log ? sensorStatistics(log, s.id) : null;
    if (st) window = { t0: st.t0, t1: st.t1, n: Math.max(window?.n ?? 0, st.samples) };
    const row = [
      cell(s.name),
      cell(t(`sensor.${s.kind}`)),
      cell(`${mm(s.x, lang)}; ${mm(s.y, lang)}${NBSP}mm`),
      value(s, currentValue(ctx, s.id)),
    ];
    if (!ctx.short) row.push(value(s, st?.mean), value(s, st?.min), value(s, st?.max));
    return row;
  });
  const columns = [t("sensors.name"), t("sensors.kind"), t("sensors.position"), t("sensors.current")];
  if (!ctx.short) columns.push(t("sensors.mean"), t("sensors.min"), t("sensors.max"));
  blocks.push({
    kind: "table",
    id: "sensors",
    columns,
    numeric: columns.map((_, i) => i >= 2),
    rows,
  });
  const w = window as { t0: number; t1: number; n: number } | null;
  if (!ctx.short) {
    blocks.push({
      kind: "text",
      text: w
        ? t("sensors.window", { t0: formatSimTime(w.t0, lang), t1: formatSimTime(w.t1, lang), n: w.n })
        : t("sensors.noLog"),
    });
    if (log && log.length > 1) {
      const g = sensorGraphSvg(log, sensors, ctx.units, lang, t("sensors.time"));
      if (g) blocks.push({ kind: "svg", id: "sensor-graph", ...g, caption: t("sensors.graph") });
    }
  }
  return { id: "sensors", title: t("section.sensors"), blocks };
}
