// Randbedingungen des Gebiets im Editor (Task_08): Typwechsel mit sinnvollen Vorgaben. Kein DOM.
import type { SceneChanges } from "../../core/scene/commands";
import { type BoundarySpec, type SceneDocument, SIDES, type Side } from "../../core/scene/types";

export type BoundaryType = BoundarySpec["type"];
export const BOUNDARY_TYPES: readonly BoundaryType[] = ["adiabatic", "dirichlet", "neumann", "robin"];

/** Vorgabe für den Wärmeübergang (W/(m²·K)), etwa freie Konvektion an Luft. */
export const DEFAULT_H = 10;

/**
 * Neue Randbedingung vom Typ `type`; vorhandene Temperaturen (T bzw. T∞) werden übernommen, sonst gilt
 * `ambient` (K). Fluss startet bei 0 W/m², h bei DEFAULT_H.
 */
export function boundaryWithType(old: BoundarySpec, type: BoundaryType, ambient: number): BoundarySpec {
  if (old.type === type) return old;
  const T = old.type === "dirichlet" ? old.T : old.type === "robin" ? old.Tinf : ambient;
  switch (type) {
    case "adiabatic":
      return { type };
    case "dirichlet":
      return { type, T };
    case "neumann":
      return { type, qIn: 0 };
    case "robin":
      return { type, h: DEFAULT_H, Tinf: T };
  }
}

/**
 * „Umgebungstemperatur“ im Szenen-Tab: setzt die Anfangstemperatur der Szene (K) und zieht Ränder mit,
 * deren T bzw. T∞ auf der bisherigen Umgebungstemperatur stand. Ein Kommando (updateScene).
 */
export function ambientChanges(doc: SceneDocument, T: number): SceneChanges {
  const old = doc.initialTemperature;
  const boundary: Partial<Record<Side, BoundarySpec>> = {};
  for (const side of SIDES) {
    const b = doc.boundary[side];
    if (b.type === "dirichlet" && b.T === old) boundary[side] = { ...b, T };
    if (b.type === "robin" && b.Tinf === old) boundary[side] = { ...b, Tinf: T };
  }
  return Object.keys(boundary).length ? { initialTemperature: T, boundary } : { initialTemperature: T };
}

/** Feste Randtemperatur mit (oder ohne, `null`) Profil (Task_36); T bleibt als Anzeigewert. */
export function boundaryWithProfile(
  b: Extract<BoundarySpec, { type: "dirichlet" }>,
  profile: [number, number][] | null,
): BoundarySpec {
  const { profile: _old, ...rest } = b;
  return profile ? { ...rest, profile } : rest;
}

/** Vorgabe des Wärmeübergangs in die Tiefe, W/(m²·K) (freie Konvektion an Luft, beidseitig). */
export const DEFAULT_DEPTH_H = 10;

/**
 * Änderung des Tiefenverlusts (Task_36): true = einschalten (Vorgaben h = DEFAULT_DEPTH_H, T∞ = Umgebung),
 * false = ausschalten, Objekt = einzelne Werte ändern (eingeschaltet).
 */
export function depthLossChanges(
  doc: SceneDocument,
  change: boolean | Partial<NonNullable<SceneDocument["depthLoss"]>>,
): SceneChanges {
  if (change === false) return { depthLoss: null };
  const cur = doc.depthLoss ?? { h: DEFAULT_DEPTH_H, Tinf: doc.initialTemperature };
  if (change === true) return { depthLoss: cur };
  return { depthLoss: { ...cur, ...change } };
}
