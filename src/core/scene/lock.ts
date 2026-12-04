// Sperren von Formen (Task_27): Stufen Größe, Lage, Drehung (alle drei = „alles“). Reine Funktionen; die
// Sperre ist Teil des Dokuments (`Shape.locked`), durchgesetzt wird sie in Editor, Inspector und Kommando-API.

import type { Geometry, Shape, ShapeLock, Transform } from "./types";

export type LockKind = keyof ShapeLock;
export const LOCK_KINDS: readonly LockKind[] = ["size", "position", "rotation"];
export const LOCK_ALL: Required<ShapeLock> = { size: true, position: true, rotation: true };

/** Sperrstufen einer Form, jede als boolean. */
export function shapeLock(s: Pick<Shape, "locked">): Required<ShapeLock> {
  return {
    size: s.locked?.size === true,
    position: s.locked?.position === true,
    rotation: s.locked?.rotation === true,
  };
}

export const isLocked = (s: Pick<Shape, "locked">): boolean => LOCK_KINDS.some((k) => s.locked?.[k] === true);

/** Nur gesetzte Stufen behalten; keine → null (Feld entfällt). */
export function normalizeLock(l: ShapeLock | null | undefined): ShapeLock | null {
  if (!l) return null;
  const out: ShapeLock = {};
  for (const k of LOCK_KINDS) if (l[k] === true) out[k] = true;
  return Object.keys(out).length > 0 ? out : null;
}

/** Strg+L: gesperrt → entsperren (null), sonst Größe sperren (Standardstufe). */
export function toggleLock(s: Pick<Shape, "locked">): ShapeLock | null {
  return isLocked(s) ? null : { size: true };
}

function sameGeometry(a: Geometry, b: Geometry): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Welche gesperrte Eigenschaft würde die neue Lage verletzen? Reihenfolge der Prüfung: Größe (Geometrie),
 * Lage (Position), Drehung. `null` = erlaubt.
 */
export function lockViolation(
  s: Shape,
  next: { geometry?: Geometry; transform?: Partial<Transform> },
): LockKind | null {
  const l = shapeLock(s);
  if (l.size && next.geometry && !sameGeometry(s.geometry, next.geometry)) return "size";
  const t = next.transform;
  if (!t) return null;
  if (
    l.position &&
    ((t.x !== undefined && t.x !== s.transform.x) || (t.y !== undefined && t.y !== s.transform.y))
  )
    return "position";
  if (l.rotation && t.rotation !== undefined && t.rotation !== s.transform.rotation) return "rotation";
  return null;
}
