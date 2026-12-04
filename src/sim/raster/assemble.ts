// Gerasterte Felder → Leitungsproblem (Task_04-Schema mit Halbzellen-Leitfähigkeiten), Anfangsfeld und
// Bericht über die Wärmequellen. Läuft in f64 auf der CPU, auch wenn die Felder von der GPU kommen.

import { expandScene } from "../../core/scene/container";
import { depthLossHv, profileValue } from "../../core/scene/depth-loss";
import { shapeBounds } from "../../core/scene/geometry";
import type { BoundarySpec, SceneDocument, Shape } from "../../core/scene/types";
import {
  type BoundaryCondition,
  type ConductionProblem,
  createProblem,
  type Grid,
  type Side,
} from "../ref/problem";
import { type CellRegion, F, FIELD_COUNT, type RasterFields } from "./fields";
import { defaultHeaterSlots } from "./shapes";

/** Eine Zelle ist Dirichlet-Zelle, wenn feste Körper mindestens diesen Volumenanteil bedecken. */
export const FIXED_THRESHOLD = 0.5;

export interface HeaterReport {
  id: string;
  /** vorgegebene Leistung, W/m */
  power: number;
  /** gerasterte, sichtbare Fläche in freien Zellen, m²; 0 = Quelle wirkt nicht (verdeckt/außerhalb) */
  area: number;
  /** tatsächlich eingespeiste Leistung Σ q·V, W/m (= power, wenn area > 0) */
  injected: number;
}

export interface AssembledScene {
  problem: ConductionProblem;
  /** Anfangsfeld absolut, K (energietreu: ρc_p-gewichtet; feste Zellen T_fix) */
  T0: Float64Array;
  /** Bezugstemperatur der Differenzform = Anfangstemperatur der Szene, K */
  tRef: number;
  heaters: HeaterReport[];
  /** je Zelle der Index in `heaters`, dessen Quelle dort einspeist (−1 = keine; Thermostate, Task_17) */
  heaterCells: Int32Array;
}

/**
 * Baut das Leitungsproblem: ρc_p volumengewichtet, k je Halbzelle (Mischungsregel der Rasterung),
 * feste Zellen ab Anteil 1/2, Quellen q = P·Anteil/A_h mit der gerasterten Fläche A_h der Quelle in
 * freien Zellen (→ Σ q·V = P exakt, unabhängig von Auflösung und Lage).
 */
export function assembleProblem(
  doc: SceneDocument,
  fields: RasterFields,
  heaterSlots: Map<string, number> = defaultHeaterSlots(doc),
): AssembledScene {
  doc = expandScene(doc);
  const { nx, ny, dx, dy } = fields.grid;
  const n = nx * ny;
  const V = dx * dy;
  const d = fields.data;
  const rhoCp = new Float64Array(n);
  const k = new Float64Array(n);
  const kHalf = {
    west: new Float64Array(n),
    east: new Float64Array(n),
    south: new Float64Array(n),
    north: new Float64Array(n),
  };
  const fixed = new Uint8Array(n);
  const fixedT = new Float64Array(n);
  const q = new Float64Array(n);
  const T0 = new Float64Array(n);
  const heaterList = doc.shapes.flatMap((s) =>
    s.role.kind === "heater" ? [{ id: s.id, power: s.role.power, slot: heaterSlots.get(s.id) }] : [],
  );
  const bySlot = new Map<number, number>();
  heaterList.forEach((h, idx) => {
    if (h.slot !== undefined) bySlot.set(h.slot, idx);
  });
  const areas = new Float64Array(heaterList.length);
  for (let p = 0; p < n; p++) {
    const o = p * FIELD_COUNT;
    const rc = d[o + F.RHOCP] as number;
    rhoCp[p] = rc;
    const kw = d[o + F.K_W] as number;
    const ke = d[o + F.K_E] as number;
    const ks = d[o + F.K_S] as number;
    const kn = d[o + F.K_N] as number;
    kHalf.west[p] = kw;
    kHalf.east[p] = ke;
    kHalf.south[p] = ks;
    kHalf.north[p] = kn;
    // nur informativ (der Löser nutzt kHalf): Mittel der vier Halbzellen
    k[p] = 0.25 * (kw + ke + ks + kn);
    const ff = d[o + F.FIXED] as number;
    if (ff >= FIXED_THRESHOLD) {
      fixed[p] = 1;
      const tf = (d[o + F.FIXED_TW] as number) / ff;
      fixedT[p] = tf;
      T0[p] = tf;
    } else {
      T0[p] = (d[o + F.RC_T0] as number) / rc;
      const h = bySlot.get(d[o + F.HEAT_ID] as number);
      if (h !== undefined) areas[h] = (areas[h] as number) + (d[o + F.HEAT] as number) * V;
    }
  }
  const injected = new Float64Array(heaterList.length);
  const heaterCells = new Int32Array(n).fill(-1);
  for (let p = 0; p < n; p++) {
    if (fixed[p] === 1) continue;
    const o = p * FIELD_COUNT;
    const h = bySlot.get(d[o + F.HEAT_ID] as number);
    if (h === undefined) continue;
    const A = areas[h] as number;
    if (!(A > 0)) continue;
    const qp = ((heaterList[h]?.power ?? 0) * (d[o + F.HEAT] as number)) / A;
    q[p] = qp;
    heaterCells[p] = h;
    injected[h] = (injected[h] as number) + qp * V;
  }
  const bc = {} as Record<Side, BoundaryCondition>;
  for (const side of ["west", "east", "south", "north"] as const)
    bc[side] = boundaryCondition(doc.boundary[side], side, { nx, ny, dx, dy });
  const hv = depthLossHv(doc);
  const problem = createProblem({
    nx,
    ny,
    dx,
    dy,
    k,
    kHalf,
    rhoCp,
    q,
    fixed,
    fixedT,
    bc,
    ...(hv > 0 ? { depthLoss: { hv, Tinf: doc.depthLoss?.Tinf as number } } : {}),
  });
  return {
    problem,
    T0,
    tRef: doc.initialTemperature,
    heaterCells,
    heaters: heaterList.map((h, idx) => ({
      id: h.id,
      power: h.power,
      area: areas[idx] as number,
      injected: injected[idx] as number,
    })),
  };
}

/**
 * Randbedingung des Problems aus der Szene; ein Randprofil (Task_36) wird an den Flächenmitten
 * s = (f + ½)·Flächenlänge ausgewertet (West/Ost: s = y, Süd/Nord: s = x).
 */
export function boundaryCondition(spec: BoundarySpec, side: Side, grid: Grid): BoundaryCondition {
  if (spec.type !== "dirichlet" || !spec.profile) {
    if (spec.type === "dirichlet") return { type: "dirichlet", T: spec.T };
    return { ...spec };
  }
  const vertical = side === "west" || side === "east";
  const len = vertical ? grid.ny : grid.nx;
  const ell = vertical ? grid.dy : grid.dx;
  const T = new Float64Array(len);
  for (let f = 0; f < len; f++) T[f] = profileValue(spec.profile, (f + 0.5) * ell);
  return { type: "dirichlet", T };
}

/** Zellbereich (halboffen) des Hüllrechtecks einer Form mit einer Zelle Rand (wie `changedRegion`). */
export function shapeCellRegion(shape: Shape, grid: Grid): CellRegion | null {
  const b = shapeBounds(shape);
  const i0 = Math.max(0, Math.floor(b.x0 / grid.dx) - 1);
  const j0 = Math.max(0, Math.floor(b.y0 / grid.dy) - 1);
  const i1 = Math.min(grid.nx, Math.ceil(b.x1 / grid.dx) + 1);
  const j1 = Math.min(grid.ny, Math.ceil(b.y1 / grid.dy) + 1);
  return i0 < i1 && j0 < j1 ? { i0, j0, i1, j1 } : null;
}

/** Vereinigung zweier Zellbereiche (null = leer). */
export function unionRegion(a: CellRegion | null, b: CellRegion | null): CellRegion | null {
  if (!a) return b;
  if (!b) return a;
  return {
    i0: Math.min(a.i0, b.i0),
    j0: Math.min(a.j0, b.j0),
    i1: Math.max(a.i1, b.i1),
    j1: Math.max(a.j1, b.j1),
  };
}

/**
 * Aktualisiert ein mit `assembleProblem` gebautes Ergebnis nach einer Neu-Rasterung von `region`
 * (null = nichts neu gerastert) an Ort und Stelle – Ergebnis bitgleich zum vollständigen Zusammenbau.
 * Voraussetzung: gleiches Gitter, gleiche Randbedingungen und Anfangstemperatur der Szene.
 * Quellen werden über das Hüllrechteck jeder Quelle bilanziert (gleiche Summationsreihenfolge wie
 * vollständig); Quellen mit geänderter Fläche oder Leistung werden auf ihrer ganzen Hülle neu verteilt.
 * @returns Bereich, in dem sich Problem oder Anfangsfeld geändert haben können (null = nirgends)
 */
export function assembleRegion(
  doc: SceneDocument,
  fields: RasterFields,
  heaterSlots: Map<string, number>,
  target: AssembledScene,
  region: CellRegion | null,
): CellRegion | null {
  doc = expandScene(doc);
  const grid = fields.grid;
  const { nx } = grid;
  const V = grid.dx * grid.dy;
  const d = fields.data;
  const pr = target.problem;
  const kh = pr.kHalf as NonNullable<ConductionProblem["kHalf"]>;
  const { rhoCp, k, fixed, fixedT, q } = pr;
  const T0 = target.T0;
  const heaterShapes = doc.shapes.filter((s) => s.role.kind === "heater");
  const slotOf = (id: string) => heaterSlots.get(id) ?? -2;
  const bySlot = new Map<number, number>();
  heaterShapes.forEach((s, idx) => {
    const slot = heaterSlots.get(s.id);
    if (slot !== undefined) bySlot.set(slot, idx);
  });
  if (region) {
    for (let j = region.j0; j < region.j1; j++) {
      for (let i = region.i0; i < region.i1; i++) {
        const p = j * nx + i;
        const o = p * FIELD_COUNT;
        const rc = d[o + F.RHOCP] as number;
        rhoCp[p] = rc;
        const kw = d[o + F.K_W] as number;
        const ke = d[o + F.K_E] as number;
        const ks = d[o + F.K_S] as number;
        const kn = d[o + F.K_N] as number;
        kh.west[p] = kw;
        kh.east[p] = ke;
        kh.south[p] = ks;
        kh.north[p] = kn;
        k[p] = 0.25 * (kw + ke + ks + kn);
        const ff = d[o + F.FIXED] as number;
        q[p] = 0;
        if (ff >= FIXED_THRESHOLD) {
          fixed[p] = 1;
          const tf = (d[o + F.FIXED_TW] as number) / ff;
          fixedT[p] = tf;
          T0[p] = tf;
        } else {
          fixed[p] = 0;
          fixedT[p] = 0;
          T0[p] = (d[o + F.RC_T0] as number) / rc;
        }
      }
    }
  }
  // Flächen der Quellen über ihre Hüllen (gleiche Reihenfolge wie der vollständige Zusammenbau)
  const boxes = heaterShapes.map((s) => shapeCellRegion(s, grid));
  const areas = heaterShapes.map((s, idx) => {
    const box = boxes[idx];
    const slot = slotOf(s.id);
    let a = 0;
    if (!box) return a;
    for (let j = box.j0; j < box.j1; j++) {
      for (let i = box.i0; i < box.i1; i++) {
        const p = j * nx + i;
        if (fixed[p] === 1) continue;
        const o = p * FIELD_COUNT;
        if ((d[o + F.HEAT_ID] as number) === slot) a += (d[o + F.HEAT] as number) * V;
      }
    }
    return a;
  });
  const qAt = (p: number, h: number): number => {
    const A = areas[h] as number;
    const s = heaterShapes[h] as Shape;
    const P = s.role.kind === "heater" ? s.role.power : 0;
    return A > 0 ? (P * (d[p * FIELD_COUNT + F.HEAT] as number)) / A : 0;
  };
  if (region) {
    for (let j = region.j0; j < region.j1; j++) {
      for (let i = region.i0; i < region.i1; i++) {
        const p = j * nx + i;
        if (fixed[p] === 1) continue;
        const h = bySlot.get(d[p * FIELD_COUNT + F.HEAT_ID] as number);
        if (h !== undefined) q[p] = qAt(p, h);
      }
    }
  }
  const prev = new Map(target.heaters.map((h) => [h.id, h]));
  let dirty = region;
  heaterShapes.forEach((s, h) => {
    const old = prev.get(s.id);
    const P = s.role.kind === "heater" ? s.role.power : 0;
    const box = boxes[h];
    if (!box || (old && old.area === areas[h] && old.power === P)) return;
    dirty = unionRegion(dirty, box);
    const slot = slotOf(s.id);
    for (let j = box.j0; j < box.j1; j++) {
      for (let i = box.i0; i < box.i1; i++) {
        const p = j * nx + i;
        if (fixed[p] !== 1 && (d[p * FIELD_COUNT + F.HEAT_ID] as number) === slot) q[p] = qAt(p, h);
      }
    }
  });
  target.heaters = heaterShapes.map((s, h) => {
    const box = boxes[h];
    const slot = slotOf(s.id);
    let injected = 0;
    if (box) {
      for (let j = box.j0; j < box.j1; j++) {
        for (let i = box.i0; i < box.i1; i++) {
          const p = j * nx + i;
          if (fixed[p] !== 1 && (d[p * FIELD_COUNT + F.HEAT_ID] as number) === slot) {
            injected += (q[p] as number) * V;
          }
        }
      }
    }
    return {
      id: s.id,
      power: s.role.kind === "heater" ? s.role.power : 0,
      area: areas[h] as number,
      injected,
    };
  });
  // Zellzuordnung der Quellen (Thermostate) vollständig neu: Indizes verschieben sich mit der Formliste
  const hc = target.heaterCells;
  for (let p = 0; p < hc.length; p++) {
    const h = fixed[p] === 1 ? undefined : bySlot.get(d[p * FIELD_COUNT + F.HEAT_ID] as number);
    hc[p] = h !== undefined && (q[p] as number) !== 0 ? h : -1;
  }
  return dirty;
}
