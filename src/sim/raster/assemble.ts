// Gerasterte Felder → Leitungsproblem (Task_04-Schema mit Halbzellen-Leitfähigkeiten), Anfangsfeld und
// Bericht über die Wärmequellen. Läuft in f64 auf der CPU, auch wenn die Felder von der GPU kommen.

import type { SceneDocument } from "../../core/scene/types";
import { type BoundaryCondition, type ConductionProblem, createProblem, type Side } from "../ref/problem";
import { F, FIELD_COUNT, type RasterFields } from "./fields";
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
  for (let p = 0; p < n; p++) {
    if (fixed[p] === 1) continue;
    const o = p * FIELD_COUNT;
    const h = bySlot.get(d[o + F.HEAT_ID] as number);
    if (h === undefined) continue;
    const A = areas[h] as number;
    if (!(A > 0)) continue;
    const qp = ((heaterList[h]?.power ?? 0) * (d[o + F.HEAT] as number)) / A;
    q[p] = qp;
    injected[h] = (injected[h] as number) + qp * V;
  }
  const bc = {} as Record<Side, BoundaryCondition>;
  for (const side of ["west", "east", "south", "north"] as const) bc[side] = { ...doc.boundary[side] };
  const problem = createProblem({ nx, ny, dx, dy, k, kHalf, rhoCp, q, fixed, fixedT, bc });
  return {
    problem,
    T0,
    tRef: doc.initialTemperature,
    heaters: heaterList.map((h, idx) => ({
      id: h.id,
      power: h.power,
      area: areas[idx] as number,
      injected: injected[idx] as number,
    })),
  };
}
