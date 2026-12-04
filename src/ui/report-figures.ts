// Ergebnisbilder des Berichts (Task_29): Feld + Legende über denselben Weg wie der PNG-Export
// (`fieldPngWithLegend`), aber immer im hellen Druckstil (REPORT_THEME), unabhängig von der Ansicht.

import type { SceneDocument } from "../core/scene/types";
import type { TempUnit } from "../core/units/units";
import type { ColormapName } from "../render/colormap";
import type { MaterialLayerMode } from "../render/material-layer";
import { type ColorRange, legendModel } from "../render/scale";
import type { ReportFigure } from "../report/model";
import { REPORT_THEME } from "../report/theme";
import { fieldPngWithLegend, type LegendStyle } from "./field-image";
import type { FieldSnapshot } from "./runtime";

export const REPORT_LEGEND_STYLE: LegendStyle = {
  background: "#FFFFFF",
  text: REPORT_THEME.color.text,
  muted: REPORT_THEME.color.textMuted,
  font: "12px Roboto, Helvetica, Arial, sans-serif",
};

export async function reportFigure(
  f: FieldSnapshot,
  vis: { colormap: ColormapName; range: ColorRange; isoStepK: number | null },
  o: {
    time: number;
    unit: TempUnit;
    locale: "de" | "en";
    scaleName: string;
    materials: { doc: SceneDocument; mode: MaterialLayerMode } | null;
  },
): Promise<ReportFigure> {
  const legend = legendModel({ range: vis.range, unit: o.unit, locale: o.locale, isoStep: vis.isoStepK });
  const r = await fieldPngWithLegend(
    f,
    { colormap: vis.colormap, range: vis.range },
    legend,
    REPORT_LEGEND_STYLE,
    1024,
    o.materials,
  );
  return {
    png: new Uint8Array(await r.blob.arrayBuffer()),
    width: r.width,
    height: r.height,
    time: o.time,
    scale: o.scaleName,
    lo: vis.range.min,
    hi: vis.range.max,
  };
}
