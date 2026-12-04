// Sensorgraph als SVG-Text (Task_29) aus dem Graph-Modell der App (`buildGraph`): nur Attribute, keine Klassen,
// keine CSS-Variablen, keine externen Schriften – damit HTML, Markdown-ZIP und pdfmake (svg-to-pdfkit) dasselbe
// Bild zeigen. Serienfarbe und Strichmuster je Serie (in Graustufen lesbar).
import type { MeasureUnits } from "../core/format/measure";
import type { Sensor } from "../core/scene/types";
import { formatNumberLocale } from "../core/units/units";
import { buildGraph, formatSpan } from "../sim/sensors/graph";
import type { SensorLog } from "../sim/sensors/log";
import { REPORT_THEME } from "./theme";

export const xmlEscape = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );

const PAD = { left: 52, right: 52, top: 12, bottom: 30 };
const LEGEND = 16;
const f1 = (v: number) => Number(v.toFixed(2));

/** SVG des Verlaufs aller Sensoren; null ohne Daten. */
export function sensorGraphSvg(
  log: SensorLog,
  sensors: readonly Sensor[],
  units: MeasureUnits,
  lang: "de" | "en",
  timeLabel: string,
): { svg: string; width: number; height: number } | null {
  const { width } = REPORT_THEME.graph;
  const plotH = REPORT_THEME.graph.height;
  const rows = Math.ceil(sensors.length / 3);
  const height = plotH + rows * LEGEND + 4;
  const g = buildGraph({
    log,
    sensors,
    units,
    width,
    height: plotH,
    range: "all",
    frozen: null,
    padding: PAD,
  });
  if (g.empty) return null;
  const C = REPORT_THEME.color;
  const fs = REPORT_THEME.size.small;
  const x0 = PAD.left;
  const x1 = width - PAD.right;
  const y0 = PAD.top;
  const y1 = plotH - PAD.bottom;
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Roboto, Helvetica, Arial, sans-serif" font-size="${fs}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#FFFFFF"/>`,
    `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="none" stroke="${C.border}" stroke-width="0.75"/>`,
  ];
  const axis = (a: NonNullable<typeof g.left>, side: "left" | "right") => {
    const span = a.hi - a.lo || 1;
    for (const v of a.ticks) {
      const y = f1(y1 - ((v - a.lo) / span) * (y1 - y0));
      if (side === "left")
        out.push(`<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="${C.border}" stroke-width="0.5"/>`);
      const x = side === "left" ? x0 - 4 : x1 + 4;
      out.push(
        `<text x="${x}" y="${f1(y + fs / 3)}" fill="${C.textSecondary}" text-anchor="${side === "left" ? "end" : "start"}">${xmlEscape(formatNumberLocale(v, lang, "auto"))}</text>`,
      );
    }
    const ux = side === "left" ? 4 : width - 4;
    out.push(
      `<text x="${ux}" y="${y0 + fs}" fill="${C.textSecondary}" text-anchor="${side === "left" ? "start" : "end"}">${xmlEscape(a.unit)}</text>`,
    );
  };
  if (g.left) axis(g.left, "left");
  if (g.right) axis(g.right, "right");
  out.push(
    `<text x="${x0}" y="${y1 + 14}" fill="${C.textSecondary}" text-anchor="start">0</text>`,
    `<text x="${x1}" y="${y1 + 14}" fill="${C.textSecondary}" text-anchor="end">${xmlEscape(formatSpan(g.t1 - g.t0, lang))}</text>`,
    `<text x="${(x0 + x1) / 2}" y="${y1 + 14}" fill="${C.textSecondary}" text-anchor="middle">${xmlEscape(timeLabel)}</text>`,
  );
  g.series.forEach((s, i) => {
    if (s.points.length < 2) return;
    const color = C.series[(s.color - 1) % 6];
    const dash = REPORT_THEME.dash[i % REPORT_THEME.dash.length];
    const pts = s.points.map(([x, y]) => `${f1(x)},${f1(y)}`).join(" ");
    out.push(
      `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.25"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`,
    );
  });
  g.series.forEach((s, i) => {
    const name = sensors.find((x) => x.id === s.id)?.name ?? s.id;
    const col = i % 3;
    const row = Math.floor(i / 3);
    const lx = x0 + col * ((x1 - x0) / 3);
    const ly = plotH + 4 + row * LEGEND + LEGEND / 2;
    const color = C.series[(s.color - 1) % 6];
    const dash = REPORT_THEME.dash[i % REPORT_THEME.dash.length];
    out.push(
      `<line x1="${f1(lx)}" y1="${ly}" x2="${f1(lx + 18)}" y2="${ly}" stroke="${color}" stroke-width="1.5"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`,
      `<text x="${f1(lx + 22)}" y="${f1(ly + fs / 3)}" fill="${C.text}">${xmlEscape(name)}${s.axis === "right" ? (lang === "de" ? " (rechte Achse)" : " (right axis)") : ""}</text>`,
    );
  });
  out.push("</svg>");
  return { svg: out.join(""), width, height };
}
