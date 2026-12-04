// Zeitprofil fester Temperaturen (Task_35): feste Zellen, deren Mittelpunkt in einer Form mit Profil liegt
// (die oberste Form gewinnt), werden je Bild um v(t) − T_nenn verschoben; Randzellen mit Mischanteil behalten
// die Mischung. Aufarbeitung: docs/research/Task_35-waermetropfer-thermistor.md, 4. Kein DOM.

import { expandScene } from "../core/scene/container";
import { containsPoint } from "../core/scene/hit";
import { scheduleValue } from "../core/scene/schedule";
import type { SceneDocument, Schedule, Shape } from "../core/scene/types";

export interface FixedScheduleMap {
  /** betroffene feste Zellen */
  cells: Int32Array;
  /** feste Temperatur der Zelle ohne Profil, K */
  base: Float64Array;
  /** Index in `entries` je Zelle */
  entry: Int32Array;
  entries: { nominal: number; schedule: Schedule }[];
}

export function fixedScheduleMap(
  doc: SceneDocument,
  grid: { nx: number; ny: number; dx: number; dy: number },
  fixed: ArrayLike<number>,
  fixedT: ArrayLike<number>,
): FixedScheduleMap | null {
  const shapes = expandScene(doc).shapes.filter((s) => s.role.kind === "fixed" && s.role.schedule);
  if (shapes.length === 0) return null;
  const entries = shapes.map((s) => {
    const r = s.role as { kind: "fixed"; temperature: number; schedule: Schedule };
    return { nominal: r.temperature, schedule: r.schedule };
  });
  const { nx, ny, dx, dy } = grid;
  const cells: number[] = [];
  const entry: number[] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (fixed[p] !== 1) continue;
      const pt: [number, number] = [(i + 0.5) * dx, (j + 0.5) * dy];
      for (let k = shapes.length - 1; k >= 0; k--)
        if (containsPoint(shapes[k] as Shape, pt)) {
          cells.push(p);
          entry.push(k);
          break;
        }
    }
  if (cells.length === 0) return null;
  return {
    cells: Int32Array.from(cells),
    base: Float64Array.from(cells, (p) => fixedT[p] as number),
    entry: Int32Array.from(entry),
    entries,
  };
}

/** Feste Temperaturen der Zellen von `m` zur Zeit t, K. */
export function fixedScheduleValues(m: FixedScheduleMap, t: number): Float64Array {
  const shift = m.entries.map((e) => scheduleValue(e.schedule, t) - e.nominal);
  return Float64Array.from(
    m.cells,
    (_p, k) => (m.base[k] as number) + (shift[m.entry[k] as number] as number),
  );
}
