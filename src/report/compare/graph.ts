// Sensorgraph des Vergleichsberichts (Task_54): ein Bild je Sensor mit einer Linie je Variante (Kurven aus
// `sensorCurves`, wie in der Vergleichsansicht). Nur SVG-Attribute (keine Klassen, keine CSS-Variablen), damit
// HTML, Markdown-ZIP und pdfmake dasselbe Bild zeigen; Serienfarbe + Strichmuster je Variante (Graustufen lesbar).
import { formatNumberLocale, type TempUnit, toUnit } from "../../core/units/units";
import { xmlEscape } from "../graph-svg";
import { REPORT_THEME } from "../theme";
import type { SensorCurves } from "./view";

const PAD = { left: 56, right: 12, top: 10, bottom: 28 };
const LEGEND = 16;
const f2 = (v: number) => Number(v.toFixed(2));

/** Achsenwert in der Anzeigeeinheit */
export function axisValue(unit: string, temp: TempUnit, v: number, lang: "de" | "en"): string {
  const x = unit === "K" ? toUnit(v, "temperature", temp) : v;
  return formatNumberLocale(Number(x.toPrecision(4)), lang, "auto");
}

/** Größe des Diagrammbereichs (Kurven aus `sensorCurves` mit diesem Rechteck rechnen) */
export const COMPARE_PLOT = {
  width: REPORT_THEME.graph.width - PAD.left - PAD.right,
  height: REPORT_THEME.graph.height - PAD.top - PAD.bottom,
} as const;

export function compareSensorSvg(
  c: SensorCurves,
  temp: TempUnit,
  lang: "de" | "en",
  timeLabel: string,
): { svg: string; width: number; height: number } {
  const C = REPORT_THEME.color;
  const fs = REPORT_THEME.size.small;
  const { width } = REPORT_THEME.graph;
  const plotH = REPORT_THEME.graph.height;
  const rows = Math.ceil(c.lines.length / 3);
  const height = plotH + rows * LEGEND + 4;
  const x0 = PAD.left;
  const y0 = PAD.top;
  const x1 = x0 + COMPARE_PLOT.width;
  const y1 = y0 + COMPARE_PLOT.height;
  const unit = c.unit === "K" ? temp : c.unit;
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Roboto, Helvetica, Arial, sans-serif" font-size="${fs}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#FFFFFF"/>`,
    `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="none" stroke="${C.border}" stroke-width="0.75"/>`,
    `<text x="${x0 - 4}" y="${f2(y0 + fs / 3)}" fill="${C.textSecondary}" text-anchor="end">${xmlEscape(axisValue(c.unit, temp, c.y[1], lang))}</text>`,
    `<text x="${x0 - 4}" y="${f2(y1 + fs / 3)}" fill="${C.textSecondary}" text-anchor="end">${xmlEscape(axisValue(c.unit, temp, c.y[0], lang))}</text>`,
    `<text x="4" y="${f2((y0 + y1) / 2 + fs / 3)}" fill="${C.textSecondary}" text-anchor="start">${xmlEscape(unit)}</text>`,
    `<text x="${x0}" y="${y1 + 14}" fill="${C.textSecondary}" text-anchor="start">${xmlEscape(formatNumberLocale(Number(c.t[0].toPrecision(4)), lang, "auto"))} s</text>`,
    `<text x="${x1}" y="${y1 + 14}" fill="${C.textSecondary}" text-anchor="end">${xmlEscape(formatNumberLocale(Number(c.t[1].toPrecision(4)), lang, "auto"))} s</text>`,
    `<text x="${(x0 + x1) / 2}" y="${y1 + 14}" fill="${C.textSecondary}" text-anchor="middle">${xmlEscape(timeLabel)}</text>`,
  ];
  for (const l of c.lines) {
    if (!l.d) continue;
    const color = C.series[(l.series - 1) % 6];
    out.push(
      `<path transform="translate(${x0} ${y0})" d="${l.d}" fill="none" stroke="${color}" stroke-width="1.25"${l.dash ? ` stroke-dasharray="${l.dash}"` : ""}/>`,
    );
  }
  c.lines.forEach((l, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const lx = x0 + col * ((x1 - x0) / 3);
    const ly = plotH + 4 + row * LEGEND + LEGEND / 2;
    const color = C.series[(l.series - 1) % 6];
    out.push(
      `<line x1="${f2(lx)}" y1="${ly}" x2="${f2(lx + 18)}" y2="${ly}" stroke="${color}" stroke-width="1.5"${l.dash ? ` stroke-dasharray="${l.dash}"` : ""}/>`,
      `<text x="${f2(lx + 22)}" y="${f2(ly + fs / 3)}" fill="${C.text}">${xmlEscape(l.name)}</text>`,
    );
  });
  out.push("</svg>");
  return { svg: out.join(""), width, height };
}
