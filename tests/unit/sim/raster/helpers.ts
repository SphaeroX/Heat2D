// Unabhängige Orakel und Hilfen für die Rasterungstests (ohne Import der Rasterung selbst).
import type { Material, SceneDocument, Shape } from "../../../../src/core/scene/types";

export { rng } from "../ref/helpers/oracles";

type P = [number, number];

/** Schnitt eines Polygons mit der Halbebene a·x + b·y ≤ s (Sutherland-Hodgman, eine Kante). */
export function clipHalfPlane(poly: P[], a: number, b: number, s: number): P[] {
  const out: P[] = [];
  const f = (p: P) => a * p[0] + b * p[1] - s;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i] as P;
    const q = poly[(i + 1) % poly.length] as P;
    const fp = f(p);
    const fq = f(q);
    if (fp <= 0) out.push(p);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return out;
}

export function shoelace(poly: P[]): number {
  let A = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    A += (poly[j] as P)[0] * (poly[i] as P)[1] - (poly[i] as P)[0] * (poly[j] as P)[1];
  }
  return Math.abs(A) / 2;
}

export const MAT = {
  air: { name: "Luft", k: 0.026, rho: 1.2, cp: 1005, phase: "fluid" },
  copper: { name: "Kupfer", k: 401, rho: 8960, cp: 385, phase: "solid" },
  pvc: { name: "PVC", k: 0.17, rho: 1380, cp: 900, phase: "solid" },
  steel: { name: "Stahl", k: 50, rho: 7850, cp: 490, phase: "solid" },
} satisfies Record<string, Material>;

export function scene(over: Partial<SceneDocument> & { shapes: Shape[] }): SceneDocument {
  return {
    name: "Test",
    domain: { width: 1, height: 1 },
    grid: { nx: 50, ny: 50 },
    initialTemperature: 293.15,
    background: { material: "air" },
    boundary: {
      west: { type: "adiabatic" },
      east: { type: "adiabatic" },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: { ...MAT },
    ...over,
  };
}

let nextId = 0;
export function shape(
  geometry: Shape["geometry"],
  transform: Partial<Shape["transform"]> = {},
  extra: Partial<Shape> = {},
): Shape {
  nextId++;
  return {
    id: `t${nextId}`,
    name: `t${nextId}`,
    geometry,
    transform: { x: 0.5, y: 0.5, rotation: 0, ...transform },
    material: "copper",
    role: { kind: "none" },
    ...extra,
  };
}
