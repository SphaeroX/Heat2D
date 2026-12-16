// Luftmassen (Task_59): getrennt angegebene Luft mit eigenem Anfangszustand. Eine Luftmasse ist eine Fluid-Form
// aus dem strömenden Fluid der Szene (sonst ruht sie nach der Fluidregel aus Task_31) und liegt unter allen
// Körpern (sonst verdeckt sie Wände). Aufarbeitung: docs/research/Task_59-luftaustausch-feuchte.md, 1.1 und 2.
// Kern, ohne DOM.

import type { Command } from "./commands";
import { expandScene } from "./container";
import { nextShapeId } from "./create";
import type { Geometry, SceneDocument, Shape, Transform } from "./types";

/**
 * Strömendes Fluid der Szene (Task_31): `flow.fluid`, sonst der Hintergrund bzw. das erste Fluid der Formliste;
 * undefined ohne Strömung.
 */
export function flowingFluid(doc: SceneDocument): string | undefined {
  if (!doc.flow) return undefined;
  if (doc.flow.fluid !== undefined) return doc.flow.fluid;
  const keys = [doc.background.material, ...expandScene(doc).shapes.map((s) => s.material)];
  return keys.find((k) => doc.materials[k]?.phase === "fluid");
}

/**
 * Material einer neuen Luftmasse: das strömende Fluid; ohne Strömung der Hintergrund bzw. das erste Fluid der
 * Formliste, sonst das erste Fluid der Materialliste; undefined, wenn die Szene kein Fluid kennt.
 */
export function airMassFluid(doc: SceneDocument): string | undefined {
  const isFluid = (k: string) => doc.materials[k]?.phase === "fluid";
  if (doc.flow) return flowingFluid(doc);
  const keys = [doc.background.material, ...doc.shapes.map((s) => s.material), ...Object.keys(doc.materials)];
  return keys.find(isFluid);
}

/** Luftmasse: Fluid-Form ohne Rolle und ohne Behälter (Darstellung als gestrichelte Kontur). */
export function isAirMass(doc: SceneDocument, s: Shape): boolean {
  return doc.materials[s.material]?.phase === "fluid" && s.role.kind === "none" && !s.container;
}

export interface AirMassSpec {
  geometry: Geometry;
  transform: Transform;
  /** Anfangstemperatur, K */
  temperature: number;
  /** relative Anfangsfeuchte 0…1 (Task_61, wirkt mit `flow.humidity`) */
  humidity?: number;
  /** markiert (Task_60) */
  marked?: boolean;
  name?: string;
  id?: string;
}

/**
 * Kommando „Luftmasse anlegen“: Form aus `airMassFluid` mit eigener Anfangstemperatur an Position 0 der
 * Formliste (unter allen Körpern). @throws Error ohne Fluid in der Szene
 */
export function addAirMass(doc: SceneDocument, spec: AirMassSpec): Command {
  const material = airMassFluid(doc);
  if (material === undefined) throw new Error("Luftmasse: die Szene hat kein Fluid");
  const id = spec.id ?? nextShapeId(doc, "L");
  const shape: Shape = {
    id,
    name: spec.name ?? id,
    geometry: structuredClone(spec.geometry),
    transform: { ...spec.transform },
    material,
    role: { kind: "none" },
    initialTemperature: spec.temperature,
    ...(spec.humidity !== undefined ? { initialHumidity: spec.humidity } : {}),
    ...(spec.marked ? { marked: true } : {}),
  };
  return { type: "addShape", shape, index: 0 };
}

/**
 * IDs der Fluid-Formen, die bei eingeschalteter Strömung ruhen, weil ihr Material nicht das strömende Fluid ist
 * (Behälterfüllungen zählen nicht: dort ist das Ruhen gewollt). Leer ohne Strömung.
 */
export function restingFluidShapes(doc: SceneDocument): string[] {
  const f = flowingFluid(doc);
  if (f === undefined) return [];
  return doc.shapes
    .filter((s) => doc.materials[s.material]?.phase === "fluid" && s.material !== f && !s.container)
    .map((s) => s.id);
}
