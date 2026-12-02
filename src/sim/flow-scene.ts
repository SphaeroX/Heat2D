// Szene → Strömungsproblem (Task_13): Fluid der Szene (ρ, μ), Strömungsränder, Flächenanteile aus der
// Rasterung (Task_06). Ein Fluid je Szene: das des Hintergrunds, sonst das erste Fluid unter den Formen
// (Aufarbeitung docs/research/Task_13-stroemung-projektion.md, Abschnitt 2).

import { matchLibrary } from "../core/materials/library";
import type { SceneDocument } from "../core/scene/types";
import type { RasterFields } from "./raster/fields";
import type { FlowProblem } from "./ref/flow";
import { flowProblemFromFields } from "./ref/flow-analysis";

export class FlowSceneError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FlowSceneError";
  }
}

/** Fluid der Szene: Schlüssel, Dichte (kg/m³) und Viskosität (Pa·s). */
export function sceneFluid(doc: SceneDocument): { key: string; rho: number; mu: number } {
  const keys = [doc.background.material, ...doc.shapes.map((s) => s.material)];
  const key = keys.find((k) => doc.materials[k]?.phase === "fluid");
  if (key === undefined) throw new FlowSceneError("Strömung: kein Fluid in der Szene");
  const m = doc.materials[key];
  if (!m) throw new FlowSceneError(`Strömung: Material „${key}“ fehlt`);
  const mu = m.mu ?? matchLibrary(key, m)?.mu;
  if (mu === undefined) throw new FlowSceneError(`Strömung: Fluid „${m.name}“ hat keine Viskosität μ`);
  return { key, rho: m.rho, mu };
}

/** Strömungsproblem der Szene (null, wenn die Szene keine Strömung hat). */
export function flowProblemFromScene(doc: SceneDocument, fields: RasterFields): FlowProblem | null {
  if (!doc.flow) return null;
  const f = sceneFluid(doc);
  return flowProblemFromFields(fields, f.rho, f.mu, { ...doc.flow.boundary });
}
