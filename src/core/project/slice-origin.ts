// Herkunft „Schnitt eines 3D-Modells“ (Task_53): feste Felder und ihre strenge Prüfung. Getrennt von
// mesh-slices.ts, damit project.ts sie ohne Ringabhängigkeit nutzen kann. Format: docs/project-format.md.

import type { Axis } from "../mesh/read";
import { SceneValidationError } from "../scene/validate";
import type { CaseOrigin } from "./types";

export const MESH_SLICE_KIND = "mesh-slice";

/**
 * Herkunft einer Schnitt-Variante: Modell (Name + Prüfsumme), Ebene (Achse, Lage in Modelleinheiten),
 * Modelleinheit (m je Einheit), gemeinsame Abbildung Ebene (u, v) → Gebiet und die IDs der Schnittkörper.
 */
export interface MeshSliceOrigin extends CaseOrigin {
  kind: "mesh-slice";
  model: { name: string; checksum: string };
  axis: Axis;
  /** Lage der Ebene in Modelleinheiten */
  position: number;
  /** Meter je Modelleinheit */
  unit: number;
  /** Abbildung Ebene → Gebiet [a, b, c, d, e, f]: x′ = a·u + c·v + e, y′ = b·u + d·v + f (m) */
  matrix: [number, number, number, number, number, number];
  /** IDs der erzeugten Schnittkörper */
  shapes: string[];
}

const KEYS = ["kind", "model", "axis", "position", "unit", "matrix", "shapes"];
export const CHECKSUM_RE = /^[0-9a-f]{16}$/;

export function isMeshSliceOrigin(o: unknown): o is MeshSliceOrigin {
  return typeof o === "object" && o !== null && (o as CaseOrigin).kind === MESH_SLICE_KIND;
}

const fail = (path: string, reason: string): never => {
  throw new SceneValidationError(path, reason);
};
const finite = (v: unknown, path: string): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fail(path, "muss eine endliche Zahl sein");

/** Prüft die festen Felder einer Schnitt-Herkunft (unbekannte Felder werden abgelehnt). */
export function decodeMeshSliceOrigin(v: Record<string, unknown>, path: string): MeshSliceOrigin {
  for (const k of Object.keys(v)) if (!KEYS.includes(k)) fail(`${path}.${k}`, "unbekanntes Feld");
  const m = v.model;
  if (typeof m !== "object" || m === null || Array.isArray(m)) fail(`${path}.model`, "muss ein Objekt sein");
  const mo = m as Record<string, unknown>;
  for (const k of Object.keys(mo))
    if (k !== "name" && k !== "checksum") fail(`${path}.model.${k}`, "unbekanntes Feld");
  if (typeof mo.name !== "string") fail(`${path}.model.name`, "muss ein Text sein");
  if (typeof mo.checksum !== "string" || !CHECKSUM_RE.test(mo.checksum))
    fail(`${path}.model.checksum`, "muss 16 Hex-Zeichen haben");
  if (v.axis !== "x" && v.axis !== "y" && v.axis !== "z") fail(`${path}.axis`, "muss x, y oder z sein");
  const position = finite(v.position, `${path}.position`);
  const unit = finite(v.unit, `${path}.unit`);
  if (!(unit > 0)) fail(`${path}.unit`, "muss > 0 sein");
  if (!Array.isArray(v.matrix) || v.matrix.length !== 6) fail(`${path}.matrix`, "muss 6 Zahlen haben");
  const matrix = (v.matrix as unknown[]).map((x, i) => finite(x, `${path}.matrix[${i}]`));
  if (!Array.isArray(v.shapes)) fail(`${path}.shapes`, "muss eine Liste sein");
  const shapes = (v.shapes as unknown[]).map((s, i) =>
    typeof s === "string" && s !== "" ? s : fail(`${path}.shapes[${i}]`, "muss ein nicht leerer Text sein"),
  );
  return {
    kind: MESH_SLICE_KIND,
    model: { name: mo.name as string, checksum: mo.checksum as string },
    axis: v.axis as Axis,
    position,
    unit,
    matrix: matrix as MeshSliceOrigin["matrix"],
    shapes,
  };
}
