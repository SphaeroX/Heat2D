// Farbskala-Legende des Bildvergleichs (Task_85): Verlauf der Farbskala mit Grenzen in der Anzeigeeinheit und
// Beschriftung (Größe, Einheit, „fest“/„auto“). Nur SVG-Attribute (keine Klassen, keine CSS-Variablen) und der
// Verlauf als schmale Rechtecke statt eines Gradienten, damit HTML, Markdown-ZIP und pdfmake dasselbe zeigen.
import { formatAxisRange } from "../../core/format/number";
import type { ScaledField } from "../../core/scene/color-scales";
import type { TempUnit } from "../../core/units/units";
import { buildLut, COLORMAPS, type ColormapName, DIFF_COLORMAP, isColormapName } from "../../render/colormap";
import { scaleDisplay } from "../../render/scale-display";
import { xmlEscape } from "../graph-svg";
import { REPORT_THEME } from "../theme";

const NBSP = " ";
export const LEGEND_SIZE = { width: 360, height: 42, steps: 64 } as const;

const hex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0").toUpperCase()).join("")}`;

/** Grenzen einer Größe in der Anzeigeeinheit, gerundet wie die Achsen der App (`formatAxisRange`) */
export function legendRange(
  field: ScaledField,
  temp: TempUnit,
  min: number,
  max: number,
  lang: "de" | "en",
): { lo: string; hi: string; unit: string } {
  const d = scaleDisplay(field, temp, { min, max });
  const [lo, hi] = formatAxisRange(d.toDisplay(min), d.toDisplay(max), lang);
  return { lo: `${lo}${NBSP}${d.unit}`, hi: `${hi}${NBSP}${d.unit}`, unit: d.unit };
}

/** Legende als SVG: Beschriftung oben, Farbverlauf, Grenzen links und rechts darunter */
export function legendSvg(o: { colormap: string; label: string; lo: string; hi: string }): {
  svg: string;
  width: number;
  height: number;
} {
  const C = REPORT_THEME.color;
  const fs = REPORT_THEME.size.small;
  const { width, height, steps } = LEGEND_SIZE;
  const stops =
    o.colormap === "differenz"
      ? DIFF_COLORMAP
      : COLORMAPS[(isColormapName(o.colormap) ? o.colormap : "inferno") as ColormapName];
  const lut = buildLut(stops, steps);
  const w = width / steps;
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Roboto, Helvetica, Arial, sans-serif" font-size="${fs}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#FFFFFF"/>`,
    `<text x="0" y="${fs + 1}" fill="${C.text}">${xmlEscape(o.label)}</text>`,
  ];
  for (let i = 0; i < steps; i++)
    out.push(
      `<rect x="${(i * w).toFixed(2)}" y="14" width="${(w + 0.3).toFixed(2)}" height="12" fill="${hex(lut[4 * i] as number, lut[4 * i + 1] as number, lut[4 * i + 2] as number)}"/>`,
    );
  out.push(
    `<rect x="0" y="14" width="${width}" height="12" fill="none" stroke="${C.border}" stroke-width="0.75"/>`,
    `<text x="0" y="${height - 3}" fill="${C.textSecondary}" text-anchor="start">${xmlEscape(o.lo)}</text>`,
    `<text x="${width}" y="${height - 3}" fill="${C.textSecondary}" text-anchor="end">${xmlEscape(o.hi)}</text>`,
    "</svg>",
  );
  return { svg: out.join(""), width, height };
}
