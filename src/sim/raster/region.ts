// Änderungserkennung: welcher Zellbereich muss nach einer Dokumentänderung neu gerastert werden?
// Eine Zelle hängt nur von Formen ab, deren (um eine Teilzelle erweitertes) Hüllrechteck sie berührt.

import { expandScene } from "../../core/scene/container";
import { type Bounds, shapeBounds } from "../../core/scene/geometry";
import type { SceneDocument, Shape } from "../../core/scene/types";
import type { CellRegion } from "./fields";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Rasterrelevante Eigenschaften einer Form (Name und Quellleistung gehören nicht dazu). */
function rasterKey(s: Shape): string {
  const role = s.role.kind === "heater" ? { kind: "heater" } : s.role;
  return JSON.stringify([s.geometry, s.transform, s.material, role, s.initialTemperature ?? null]);
}

/**
 * Bereich, der neu gerastert werden muss: `"full"` (Gitter, Gebiet, Hintergrund oder Anfangstemperatur
 * geändert bzw. kein Vorgänger), `null` (Rasterung unverändert, z. B. nur Randbedingungen, Namen oder
 * Quellleistungen) oder ein Zellbereich (Vereinigung der alten und neuen Hüllen geänderter Formen).
 */
export function changedRegion(prev: SceneDocument | null, next: SceneDocument): CellRegion | "full" | null {
  if (!prev) return "full";
  prev = expandScene(prev);
  next = expandScene(next);
  if (
    !same(prev.grid, next.grid) ||
    !same(prev.domain, next.domain) ||
    prev.background.material !== next.background.material ||
    !same(prev.materials[prev.background.material], next.materials[next.background.material]) ||
    prev.initialTemperature !== next.initialTemperature
  ) {
    return "full";
  }
  const boxes: Bounds[] = [];
  const changedMats = new Set<string>();
  for (const key of new Set([...Object.keys(prev.materials), ...Object.keys(next.materials)])) {
    if (!same(prev.materials[key], next.materials[key])) changedMats.add(key);
  }
  const prevById = new Map(prev.shapes.map((s) => [s.id, s]));
  const nextById = new Map(next.shapes.map((s) => [s.id, s]));
  for (const s of prev.shapes) {
    const t = nextById.get(s.id);
    if (!t || rasterKey(s) !== rasterKey(t) || changedMats.has(s.material)) boxes.push(shapeBounds(s));
  }
  for (const s of next.shapes) {
    const t = prevById.get(s.id);
    if (!t || rasterKey(s) !== rasterKey(t) || changedMats.has(s.material)) boxes.push(shapeBounds(s));
  }
  // Zeichenreihenfolge: Formen, deren Rang unter den gemeinsamen Formen sich geändert hat
  const commonPrev = prev.shapes.filter((s) => nextById.has(s.id));
  const commonNext = next.shapes.filter((s) => prevById.has(s.id));
  const rankNext = new Map(commonNext.map((s, r) => [s.id, r]));
  commonPrev.forEach((s, r) => {
    if (rankNext.get(s.id) !== r) {
      boxes.push(shapeBounds(s));
      const t = nextById.get(s.id);
      if (t) boxes.push(shapeBounds(t));
    }
  });
  const { nx, ny } = next.grid;
  const dx = next.domain.width / nx;
  const dy = next.domain.height / ny;
  let i0 = nx;
  let j0 = ny;
  let i1 = 0;
  let j1 = 0;
  for (const b of boxes) {
    // eine Zelle Rand: Teilzellen-Reichweite und Rundung
    const bi0 = Math.max(0, Math.floor(b.x0 / dx) - 1);
    const bj0 = Math.max(0, Math.floor(b.y0 / dy) - 1);
    const bi1 = Math.min(nx, Math.ceil(b.x1 / dx) + 1);
    const bj1 = Math.min(ny, Math.ceil(b.y1 / dy) + 1);
    if (bi0 >= bi1 || bj0 >= bj1) continue;
    i0 = Math.min(i0, bi0);
    j0 = Math.min(j0, bj0);
    i1 = Math.max(i1, bi1);
    j1 = Math.max(j1, bj1);
  }
  return i0 < i1 && j0 < j1 ? { i0, j0, i1, j1 } : null;
}
