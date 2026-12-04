// Aufbereitung des Dokuments für die Rasterung: flache Formdatensätze in Gebietskoordinaten mit
// aufgelösten Stoffwerten (gleiches Layout für CPU und GPU). Kein DOM.

import { expandScene } from "../../core/scene/container";
import { shapeBounds } from "../../core/scene/geometry";
import { flattenPath } from "../../core/scene/path";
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
  /** Polygon: erster Punkt und Anzahl in `vertices` (lokale Koordinaten); Pfad: Kantenliste, je Kante 2 Punkte */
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

export const KIND = { rect: 0, ellipse: 1, polygon: 2, path: 3 } as const;

/** Zerlegungstoleranz der Pfadformen: ⅛ Teilzelle (Task_23, Abschnitt 3.4). */
export function pathTolerance(doc: SceneDocument): number {
  return Math.min(doc.domain.width / doc.grid.nx, doc.domain.height / doc.grid.ny) / 32;
}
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
  /** Polygonpunkte bzw. Pfadkanten (x, y) in lokalen Koordinaten */
  vertices: Float64Array;
  background: { k: number; rhoCp: number; fluid: number; t0: number };
  heaters: RasterHeater[];
}

/**
 * Strömendes Fluid (Task_31): `flow.fluid`, sonst der Hintergrund, falls Fluid, sonst das erste Fluid der
 * (zerlegten) Formliste; ohne Strömung `undefined` (dann zählen alle Fluide als Fluid, wie bisher).
 */
export function flowingFluid(doc: SceneDocument): string | undefined {
  if (!doc.flow) return undefined;
  if (doc.flow.fluid !== undefined) return doc.flow.fluid;
  const keys = [doc.background.material, ...expandScene(doc).shapes.map((s) => s.material)];
  return keys.find((k) => doc.materials[k]?.phase === "fluid");
}

/** Standard-Slots der Wärmequellen: Reihenfolge in der Formliste. */
export function defaultHeaterSlots(doc: SceneDocument): Map<string, number> {
  doc = expandScene(doc);
  const m = new Map<string, number>();
  for (const s of doc.shapes) if (s.role.kind === "heater") m.set(s.id, m.size);
  return m;
}

export function compileShapes(doc: SceneDocument, heaterSlots = defaultHeaterSlots(doc)): RasterScene {
  doc = expandScene(doc);
  const n = doc.shapes.length;
  const flowing = flowingFluid(doc);
  // mit Strömung ruhen fremde Fluide (nur Leitung, Aufarbeitung Task_31 Abschnitt 5)
  const isFluid = (key: string) =>
    doc.materials[key]?.phase === "fluid" && (flowing === undefined || key === flowing) ? 1 : 0;
  const shapes = new Float64Array(n * SHAPE_STRIDE);
  const verts: number[] = [];
  const heaters: RasterHeater[] = [];
  const delta = pathTolerance(doc);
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
    } else if (g.kind === "path") {
      // Kantenliste (P_i, P_{i−1}) je Schleife: gleiche Reihenfolge wie polygonSdf, Parität gerade-ungerade
      shapes[o + S.V_OFF] = verts.length / 2;
      let cnt = 0;
      for (const loop of flattenPath(g, delta)) {
        const m = loop.length / 2;
        for (let i = 0, j = m - 1; i < m; j = i++) {
          verts.push(
            loop[2 * i] as number,
            loop[2 * i + 1] as number,
            loop[2 * j] as number,
            loop[2 * j + 1] as number,
          );
          cnt += 2;
        }
      }
      shapes[o + S.V_CNT] = cnt;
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
    shapes[o + S.FLUID] = isFluid(sh.material);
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
      fluid: isFluid(doc.background.material),
      t0: doc.initialTemperature,
    },
    heaters,
  };
}
