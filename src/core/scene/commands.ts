// Kommandobasierte Änderungen am Szenendokument. Kommandos sind reine Daten (serialisierbar, Grundlage
// der Kommando-API in Task_18); `applyCommand` liefert das neue Dokument und das inverse Kommando.
// Der Simulationszustand gehört nicht dazu ("Reset auf t = 0" ist eine eigene Aktion der Laufzeit).

import { sceneSensors } from "./sensors";
import type {
  BoundarySpec,
  FlowSettings,
  Geometry,
  Material,
  RadiationSettings,
  Role,
  SceneDocument,
  Sensor,
  Shape,
  Side,
  SunSettings,
  Transform,
} from "./types";
import { decodeScene, SceneValidationError } from "./validate";

export interface ShapeChanges {
  name?: string;
  geometry?: Geometry;
  material?: string;
  role?: Role;
  /** `null` entfernt die eigene Anfangstemperatur (es gilt die der Szene) */
  initialTemperature?: number | null;
}

export interface SceneChanges {
  name?: string;
  domain?: SceneDocument["domain"];
  grid?: SceneDocument["grid"];
  initialTemperature?: number;
  /** Tiefe des 2D-Schnitts, m; `null` entfernt sie (Standard 1 m) */
  depth?: number | null;
  background?: SceneDocument["background"];
  boundary?: Partial<Record<Side, BoundarySpec>>;
  /** Strömung (Task_13/14); `null` schaltet sie aus */
  flow?: FlowSettings | null;
  /** Flächenstrahlung (Task_16); `null` schaltet sie aus */
  radiation?: RadiationSettings | null;
  /** Sonne (Task_17); `null` entfernt sie */
  sun?: SunSettings | null;
}

/** Änderbare Felder eines Sensors (nur die zum Typ passenden; das Ergebnis wird streng geprüft). */
export interface SensorChanges {
  name?: string;
  x?: number;
  y?: number;
  length?: number;
  angle?: number;
  width?: number;
  height?: number;
}

export type Command =
  /** Form einfügen (Standard: oben, d. h. am Ende der Liste) */
  | { type: "addShape"; shape: Shape; index?: number }
  | { type: "deleteShape"; id: string }
  | { type: "updateShape"; id: string; changes: ShapeChanges }
  | { type: "transformShape"; id: string; transform: Partial<Transform> }
  /** Zeichenreihenfolge ändern: neue Position in der Liste */
  | { type: "reorderShape"; id: string; index: number }
  | { type: "updateScene"; changes: SceneChanges }
  /** Material anlegen/ersetzen; `null` löscht ein unbenutztes Material */
  | { type: "setMaterial"; id: string; material: Material | null }
  /** Sensor einfügen (Standard: am Ende der Liste) */
  | { type: "addSensor"; sensor: Sensor; index?: number }
  | { type: "deleteSensor"; id: string }
  | { type: "updateSensor"; id: string; changes: SensorChanges }
  /** mehrere Kommandos als ein Schritt der Historie (z. B. Ziehen mit mehreren Formen) */
  | { type: "batch"; commands: Command[] };

export class CommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CommandError";
  }
}

export interface CommandResult {
  doc: SceneDocument;
  inverse: Command;
}

function indexOf(doc: SceneDocument, id: string): number {
  const i = doc.shapes.findIndex((s) => s.id === id);
  if (i < 0) throw new CommandError(`Form „${id}“ gibt es nicht`);
  return i;
}

function replaceAt<T>(arr: readonly T[], i: number, v: T): T[] {
  const out = arr.slice();
  out[i] = v;
  return out;
}

function applyRaw(doc: SceneDocument, cmd: Command): CommandResult {
  switch (cmd.type) {
    case "addShape": {
      if (doc.shapes.some((s) => s.id === cmd.shape.id)) {
        throw new CommandError(`ID „${cmd.shape.id}“ ist bereits vergeben (doppelt)`);
      }
      const index = cmd.index ?? doc.shapes.length;
      if (!Number.isInteger(index) || index < 0 || index > doc.shapes.length) {
        throw new CommandError(`Einfügeposition ${index} liegt außerhalb 0…${doc.shapes.length}`);
      }
      const shapes = doc.shapes.slice();
      shapes.splice(index, 0, structuredClone(cmd.shape));
      return { doc: { ...doc, shapes }, inverse: { type: "deleteShape", id: cmd.shape.id } };
    }
    case "deleteShape": {
      const i = indexOf(doc, cmd.id);
      const shapes = doc.shapes.slice();
      const [removed] = shapes.splice(i, 1);
      return {
        doc: { ...doc, shapes },
        inverse: { type: "addShape", shape: removed as Shape, index: i },
      };
    }
    case "updateShape": {
      const i = indexOf(doc, cmd.id);
      const old = doc.shapes[i] as Shape;
      const next: Shape = { ...old };
      const back: ShapeChanges = {};
      const c = structuredClone(cmd.changes);
      if (c.name !== undefined) {
        back.name = old.name;
        next.name = c.name;
      }
      if (c.geometry !== undefined) {
        back.geometry = old.geometry;
        next.geometry = c.geometry;
      }
      if (c.material !== undefined) {
        back.material = old.material;
        next.material = c.material;
      }
      if (c.role !== undefined) {
        back.role = old.role;
        next.role = c.role;
      }
      if (c.initialTemperature !== undefined) {
        back.initialTemperature = old.initialTemperature ?? null;
        if (c.initialTemperature === null) delete next.initialTemperature;
        else next.initialTemperature = c.initialTemperature;
      }
      return {
        doc: { ...doc, shapes: replaceAt(doc.shapes, i, next) },
        inverse: { type: "updateShape", id: cmd.id, changes: back },
      };
    }
    case "transformShape": {
      const i = indexOf(doc, cmd.id);
      const old = doc.shapes[i] as Shape;
      const back: Partial<Transform> = {};
      for (const key of ["x", "y", "rotation"] as const) {
        if (cmd.transform[key] !== undefined) back[key] = old.transform[key];
      }
      const next: Shape = { ...old, transform: { ...old.transform, ...cmd.transform } };
      return {
        doc: { ...doc, shapes: replaceAt(doc.shapes, i, next) },
        inverse: { type: "transformShape", id: cmd.id, transform: back },
      };
    }
    case "reorderShape": {
      const i = indexOf(doc, cmd.id);
      if (!Number.isInteger(cmd.index) || cmd.index < 0 || cmd.index >= doc.shapes.length) {
        throw new CommandError(`Position ${cmd.index} liegt außerhalb 0…${doc.shapes.length - 1}`);
      }
      const shapes = doc.shapes.slice();
      const [s] = shapes.splice(i, 1);
      shapes.splice(cmd.index, 0, s as Shape);
      return { doc: { ...doc, shapes }, inverse: { type: "reorderShape", id: cmd.id, index: i } };
    }
    case "updateScene": {
      const c = structuredClone(cmd.changes);
      const next: SceneDocument = { ...doc };
      const back: SceneChanges = {};
      if (c.name !== undefined) {
        back.name = doc.name;
        next.name = c.name;
      }
      if (c.domain !== undefined) {
        back.domain = doc.domain;
        next.domain = c.domain;
      }
      if (c.grid !== undefined) {
        back.grid = doc.grid;
        next.grid = c.grid;
      }
      if (c.initialTemperature !== undefined) {
        back.initialTemperature = doc.initialTemperature;
        next.initialTemperature = c.initialTemperature;
      }
      if (c.depth !== undefined) {
        back.depth = doc.depth ?? null;
        if (c.depth === null) delete next.depth;
        else next.depth = c.depth;
      }
      if (c.background !== undefined) {
        back.background = doc.background;
        next.background = c.background;
      }
      if (c.boundary !== undefined) {
        const b: Partial<Record<Side, BoundarySpec>> = {};
        for (const side of Object.keys(c.boundary) as Side[]) b[side] = doc.boundary[side];
        back.boundary = b;
        next.boundary = { ...doc.boundary, ...c.boundary };
      }
      if (c.flow !== undefined) {
        back.flow = doc.flow ?? null;
        if (c.flow === null) delete next.flow;
        else next.flow = c.flow;
      }
      if (c.radiation !== undefined) {
        back.radiation = doc.radiation ?? null;
        if (c.radiation === null) delete next.radiation;
        else next.radiation = c.radiation;
      }
      if (c.sun !== undefined) {
        back.sun = doc.sun ?? null;
        if (c.sun === null) delete next.sun;
        else next.sun = c.sun;
      }
      return { doc: next, inverse: { type: "updateScene", changes: back } };
    }
    case "setMaterial": {
      const old = Object.hasOwn(doc.materials, cmd.id) ? doc.materials[cmd.id] : undefined;
      const materials = { ...doc.materials };
      if (cmd.material === null) {
        if (!old) throw new CommandError(`Material „${cmd.id}“ gibt es nicht`);
        const user = doc.shapes.find((s) => s.material === cmd.id);
        if (user || doc.background.material === cmd.id) {
          throw new CommandError(
            `Material „${cmd.id}“ wird noch verwendet (${user ? `Form „${user.id}“` : "Hintergrund"})`,
          );
        }
        delete materials[cmd.id];
      } else {
        materials[cmd.id] = structuredClone(cmd.material);
      }
      return {
        doc: { ...doc, materials },
        inverse: { type: "setMaterial", id: cmd.id, material: old ?? null },
      };
    }
    case "addSensor": {
      const list = sceneSensors(doc);
      const index = cmd.index ?? list.length;
      if (!Number.isInteger(index) || index < 0 || index > list.length) {
        throw new CommandError(`Einfügeposition ${index} liegt außerhalb 0…${list.length}`);
      }
      if (list.some((s) => s.id === cmd.sensor.id) || doc.shapes.some((s) => s.id === cmd.sensor.id)) {
        throw new CommandError(`ID „${cmd.sensor.id}“ ist bereits vergeben (doppelt)`);
      }
      const sensors = list.slice();
      sensors.splice(index, 0, structuredClone(cmd.sensor));
      return { doc: { ...doc, sensors }, inverse: { type: "deleteSensor", id: cmd.sensor.id } };
    }
    case "deleteSensor": {
      const list = sceneSensors(doc);
      const i = list.findIndex((s) => s.id === cmd.id);
      if (i < 0) throw new CommandError(`Sensor „${cmd.id}“ gibt es nicht`);
      const sensors = list.slice();
      const [removed] = sensors.splice(i, 1);
      return {
        doc: { ...doc, sensors },
        inverse: { type: "addSensor", sensor: removed as Sensor, index: i },
      };
    }
    case "updateSensor": {
      const list = sceneSensors(doc);
      const i = list.findIndex((s) => s.id === cmd.id);
      if (i < 0) throw new CommandError(`Sensor „${cmd.id}“ gibt es nicht`);
      const old = list[i] as Sensor;
      const back: SensorChanges = {};
      const next = { ...old } as Record<string, unknown>;
      for (const [key, value] of Object.entries(cmd.changes) as [keyof SensorChanges, unknown][]) {
        if (value === undefined) continue;
        (back as Record<string, unknown>)[key] = (old as unknown as Record<string, unknown>)[key];
        next[key] = value;
      }
      const sensors = list.slice();
      sensors[i] = next as unknown as Sensor;
      return { doc: { ...doc, sensors }, inverse: { type: "updateSensor", id: cmd.id, changes: back } };
    }
    case "batch": {
      let cur = doc;
      const inverses: Command[] = [];
      for (const c of cmd.commands) {
        const r = applyRaw(cur, c);
        cur = r.doc;
        inverses.push(r.inverse);
      }
      return { doc: cur, inverse: { type: "batch", commands: inverses.reverse() } };
    }
  }
}

/**
 * Wendet ein Kommando an. Das Ausgangsdokument bleibt unverändert; das Ergebnis wird vollständig
 * geprüft (gleiche Regeln wie beim Laden einer Datei).
 * @throws CommandError bei unbekannter ID, ungültiger Position oder ungültigem Ergebnis
 */
export function applyCommand(doc: SceneDocument, cmd: Command): CommandResult {
  const r = applyRaw(doc, cmd);
  try {
    decodeScene(r.doc);
  } catch (e) {
    if (e instanceof SceneValidationError) throw new CommandError(`Ungültiges Ergebnis – ${e.message}`);
    throw e;
  }
  return r;
}
