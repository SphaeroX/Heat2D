// Szene → Strömungsproblem (Task_13): Fluid der Szene (ρ, μ), Strömungsränder, Flächenanteile aus der
// Rasterung (Task_06). Ein Fluid je Szene: das des Hintergrunds, sonst das erste Fluid unter den Formen
// (Aufarbeitung docs/research/Task_13-stroemung-projektion.md, Abschnitt 2).

import { matchLibrary } from "../core/materials/library";
import type { SceneDocument } from "../core/scene/types";
import type { FanSpec } from "./gpu/convection";
import type { RasterFields } from "./raster/fields";
import type { FlowProblem } from "./ref/flow";
import { flowProblemFromFields } from "./ref/flow-analysis";

export class FlowSceneError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FlowSceneError";
  }
}

/**
 * Fluid der Szene: Schlüssel, Dichte (kg/m³), Viskosität (Pa·s), Wärmekapazität (J/(kg·K)), Leitfähigkeit
 * (W/(m·K)) und Ausdehnungskoeffizient β (1/K; 0 = kein Auftrieb, Task_14).
 */
export function sceneFluid(doc: SceneDocument): {
  key: string;
  rho: number;
  mu: number;
  cp: number;
  k: number;
  beta: number;
} {
  const keys = [doc.background.material, ...doc.shapes.map((s) => s.material)];
  const key = keys.find((k) => doc.materials[k]?.phase === "fluid");
  if (key === undefined) throw new FlowSceneError("Strömung: kein Fluid in der Szene");
  const m = doc.materials[key];
  if (!m) throw new FlowSceneError(`Strömung: Material „${key}“ fehlt`);
  const mu = m.mu ?? matchLibrary(key, m)?.mu;
  if (mu === undefined) throw new FlowSceneError(`Strömung: Fluid „${m.name}“ hat keine Viskosität μ`);
  const beta = m.beta ?? matchLibrary(key, m)?.beta ?? 0;
  return { key, rho: m.rho, mu, cp: m.cp, k: m.k, beta };
}

/** Ventilatoren der Szene als Rechteckgebiete (Formen mit Rolle „fan“, Task_14). */
export function sceneFans(doc: SceneDocument): FanSpec[] {
  const out: FanSpec[] = [];
  for (const s of doc.shapes) {
    if (s.role.kind !== "fan") continue;
    const g = s.geometry;
    let w: number;
    let h: number;
    let cx = 0;
    let cy = 0;
    if (g.kind === "polygon") {
      const xs = g.points.map((p) => p[0]);
      const ys = g.points.map((p) => p[1]);
      w = Math.max(...xs) - Math.min(...xs);
      h = Math.max(...ys) - Math.min(...ys);
      cx = (Math.max(...xs) + Math.min(...xs)) / 2;
      cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    } else {
      w = g.width;
      h = g.height;
    }
    const c = Math.cos(s.transform.rotation);
    const sn = Math.sin(s.transform.rotation);
    out.push({
      x: s.transform.x + cx * c - cy * sn,
      y: s.transform.y + cx * sn + cy * c,
      length: w,
      width: h,
      angle: s.transform.rotation,
      speed: s.role.speed,
    });
  }
  return out;
}

/** Strömungsproblem der Szene (null, wenn die Szene keine Strömung hat). */
export function flowProblemFromScene(doc: SceneDocument, fields: RasterFields): FlowProblem | null {
  if (!doc.flow) return null;
  const f = sceneFluid(doc);
  return flowProblemFromFields(fields, f.rho, f.mu, { ...doc.flow.boundary });
}
