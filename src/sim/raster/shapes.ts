// Aufbereitung des Dokuments für die Rasterung: flache Formdatensätze in Gebietskoordinaten mit
// aufgelösten Stoffwerten (gleiches Layout für CPU und GPU). Kein DOM.

import { shapeBounds } from "../../core/scene/geometry";
import type { SceneDocument } from "../../core/scene/types";

/** Werte je Form im Datensatz. */
export const SHAPE_STRIDE = 20;
export const S = {
  KIND: 0,
  CX: 1,
  CY: 2,
  COS: 3,
  SIN: 4,
  /** Rechteck: halbe Breite/Höhe; Ellipse: Halbachsen */
  P0: 5,
  P1: 6,
  /** Polygon: erster Punkt und Anzahl in `vertices` (lokale Koordinaten) */
  V_OFF: 7,
  V_CNT: 8,
  BX0: 9,
  BY0: 10,
  BX1: 11,
  BY1: 12,
  K: 13,
  RHOCP: 14,
  FLUID: 15,
  /** 0 keine, 1 Wärmequelle, 2 feste Temperatur */
  ROLE: 16,
  FIXED_T: 17,
  HEAT_SLOT: 18,
  T0: 19,
} as const;

export const KIND = { rect: 0, ellipse: 1, polygon: 2 } as const;
export const ROLE = { none: 0, heater: 1, fixed: 2, fan: 0 } as const;

export interface RasterHeater {
  id: string;
  /** W/m */
  power: number;
  slot: number;
}

export interface RasterScene {
  count: number;
  /** count·SHAPE_STRIDE Werte, Zeichenreihenfolge (letzte Form oben) */
  shapes: Float64Array;
  /** Polygonpunkte (x, y) in lokalen Koordinaten */
  vertices: Float64Array;
  background: { k: number; rhoCp: number; fluid: number; t0: number };
  heaters: RasterHeater[];
}

/** Standard-Slots der Wärmequellen: Reihenfolge in der Formliste. */
export function defaultHeaterSlots(doc: SceneDocument): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of doc.shapes) if (s.role.kind === "heater") m.set(s.id, m.size);
  return m;
}

export function compileShapes(doc: SceneDocument, heaterSlots = defaultHeaterSlots(doc)): RasterScene {
  const n = doc.shapes.length;
  const shapes = new Float64Array(n * SHAPE_STRIDE);
  const verts: number[] = [];
  const heaters: RasterHeater[] = [];
  doc.shapes.forEach((sh, idx) => {
    const o = idx * SHAPE_STRIDE;
    const m = doc.materials[sh.material];
    if (!m) throw new Error(`Material „${sh.material}“ fehlt`);
    const g = sh.geometry;
    const b = shapeBounds(sh);
    shapes[o + S.KIND] = KIND[g.kind];
    shapes[o + S.CX] = sh.transform.x;
    shapes[o + S.CY] = sh.transform.y;
    shapes[o + S.COS] = Math.cos(sh.transform.rotation);
    shapes[o + S.SIN] = Math.sin(sh.transform.rotation);
    if (g.kind === "polygon") {
      shapes[o + S.V_OFF] = verts.length / 2;
      shapes[o + S.V_CNT] = g.points.length;
      for (const [x, y] of g.points) verts.push(x, y);
    } else {
      shapes[o + S.P0] = g.width / 2;
      shapes[o + S.P1] = g.height / 2;
    }
    shapes[o + S.BX0] = b.x0;
    shapes[o + S.BY0] = b.y0;
    shapes[o + S.BX1] = b.x1;
    shapes[o + S.BY1] = b.y1;
    shapes[o + S.K] = m.k;
    shapes[o + S.RHOCP] = m.rho * m.cp;
    shapes[o + S.FLUID] = m.phase === "fluid" ? 1 : 0;
    shapes[o + S.ROLE] = ROLE[sh.role.kind];
    shapes[o + S.FIXED_T] = sh.role.kind === "fixed" ? sh.role.temperature : 0;
    shapes[o + S.HEAT_SLOT] = -1;
    if (sh.role.kind === "heater") {
      const slot = heaterSlots.get(sh.id);
      if (slot === undefined) throw new Error(`Wärmequelle „${sh.id}“ hat keinen Slot`);
      shapes[o + S.HEAT_SLOT] = slot;
      heaters.push({ id: sh.id, power: sh.role.power, slot });
    }
    shapes[o + S.T0] = sh.initialTemperature ?? doc.initialTemperature;
  });
  const bg = doc.materials[doc.background.material];
  if (!bg) throw new Error(`Hintergrundmaterial „${doc.background.material}“ fehlt`);
  return {
    count: n,
    shapes,
    vertices: Float64Array.from(verts),
    background: {
      k: bg.k,
      rhoCp: bg.rho * bg.cp,
      fluid: bg.phase === "fluid" ? 1 : 0,
      t0: doc.initialTemperature,
    },
    heaters,
  };
}
