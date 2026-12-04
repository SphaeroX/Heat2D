// Szene → Strömungsproblem (Task_13): Fluid der Szene (ρ, μ), Strömungsränder, Flächenanteile aus der
// Rasterung (Task_06). Ein Fluid je Szene: das des Hintergrunds, sonst das erste Fluid unter den Formen
// (Aufarbeitung docs/research/Task_13-stroemung-projektion.md, Abschnitt 2).

import { matchLibrary } from "../core/materials/library";
import { expandScene } from "../core/scene/container";
import { localBox } from "../core/scene/geometry";
import { outletLocalAngle } from "../core/scene/outlet";
import { flattenPath } from "../core/scene/path";
import type { SceneDocument } from "../core/scene/types";
import type { FanSpec } from "./gpu/convection";
import type { RasterFields } from "./raster/fields";
import { flowingFluid } from "./raster/shapes";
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
  doc = expandScene(doc);
  const keys = [doc.background.material, ...doc.shapes.map((s) => s.material)];
  const key = flowingFluid(doc) ?? keys.find((k) => doc.materials[k]?.phase === "fluid");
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
  doc = expandScene(doc);
  const out: FanSpec[] = [];
  for (const s of doc.shapes) {
    if (s.role.kind !== "fan") continue;
    const g = s.geometry;
    const box = localBox(g);
    const w = box.x1 - box.x0;
    const h = box.y1 - box.y0;
    const cx = (box.x0 + box.x1) / 2;
    const cy = (box.y0 + box.y1) / 2;
    const c = Math.cos(s.transform.rotation);
    const sn = Math.sin(s.transform.rotation);
    const spec: FanSpec = {
      x: s.transform.x + cx * c - cy * sn,
      y: s.transform.y + cx * sn + cy * c,
      length: w,
      width: h,
      angle: s.transform.rotation,
      speed: s.role.speed,
    };
    // Task_30: Richtung nur mit outlet (sonst bitgleich zum bisherigen Verhalten), Maske = echte Form
    if (s.role.outlet) spec.direction = s.transform.rotation + outletLocalAngle(g, s.role.outlet);
    if (g.kind === "ellipse") spec.region = { kind: "ellipse" };
    else if (g.kind === "polygon") {
      const r = new Float64Array(g.points.length * 2);
      g.points.forEach(([px, py], k) => {
        r[2 * k] = px - cx;
        r[2 * k + 1] = py - cy;
      });
      spec.region = { kind: "rings", rings: [r] };
    } else if (g.kind === "path") {
      const rings = flattenPath(g, Math.hypot(w, h) / 512).map((l) => {
        const r = new Float64Array(l.length);
        for (let k = 0; k < l.length; k += 2) {
          r[k] = (l[k] as number) - cx;
          r[k + 1] = (l[k + 1] as number) - cy;
        }
        return r;
      });
      spec.region = { kind: "rings", rings };
    }
    out.push(spec);
  }
  return out;
}

/** Strömungsproblem der Szene (null, wenn die Szene keine Strömung hat). */
export function flowProblemFromScene(doc: SceneDocument, fields: RasterFields): FlowProblem | null {
  if (!doc.flow) return null;
  const f = sceneFluid(doc);
  return flowProblemFromFields(fields, f.rho, f.mu, { ...doc.flow.boundary });
}
