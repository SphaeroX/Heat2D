// Kommandobasierte Änderungen am Szenendokument. Kommandos sind reine Daten (serialisierbar, Grundlage
// der Kommando-API in Task_18); `applyCommand` liefert das neue Dokument und das inverse Kommando.
// Der Simulationszustand gehört nicht dazu ("Reset auf t = 0" ist eine eigene Aktion der Laufzeit).

import { sceneAnnotations } from "./annotations";
import { minWallThickness } from "./container";
import { normalizeLock } from "./lock";
import { edgeNormalAngle, isValidEdge } from "./outlet";
import { usedIds } from "./particles";
import { sceneSensors } from "./sensors";
import type {
  Annotation,
  BoundarySpec,
  ColorScales,
  Container,
  DepthLoss,
  FlowSettings,
  Geometry,
  Gravity,
  HygrometerMeasure,
  Material,
  Particle,
  ParticleFeeder,
  RadiationSettings,
  Role,
  SceneDocument,
  Sensor,
  Shape,
  ShapeLock,
  Side,
  SunSettings,
  SunShade,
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
  /** Behälter (Task_31); `null` entfernt Hohlraum und Füllung */
  container?: Container | null;
  /** Sperre (Task_27); `null` oder keine gesetzte Stufe entsperrt */
  locked?: ShapeLock | null;
  /** Heliostat-Ziel (Task_40), m; `null` entfernt */
  heliostat?: { x: number; y: number } | null;
  /** Photovoltaik (Task_40); `null` entfernt */
  photovoltaic?: { efficiency: number } | null;
  /** Markierung einer Luftmasse (Task_60); `false` entfernt */
  marked?: boolean;
  /** relative Anfangsfeuchte 0…1 (Task_61); `null` entfernt (es gilt die Umgebung) */
  initialHumidity?: number | null;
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
  /** Schwerkraft (Task_32); `null` entfernt sie (Standard Erde, −y) */
  gravity?: Gravity | null;
  /** Wärmeverlust in die Tiefe (Task_36); `null` entfernt ihn */
  depthLoss?: DepthLoss | null;
  /** Stöße der Partikel untereinander (Task_38); `null` entfernt das Feld (Standard an) */
  particleCollisions?: boolean | null;
  /** Rückwirkung der Partikel (Task_39); null entfernt */
  particleCoupling?: boolean | null;
  /** feste Farbskalen je Anzeigegröße (Task_83, ganze Liste); `null` entfernt alle (automatisch) */
  colorScales?: ColorScales | null;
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
  /** Partikel, an dem der Sensor hängt (Task_38; Thermometer, Anemometer); `null` löst ihn */
  particle?: string | null;
  /** Messgröße des Hygrometers (Task_61); `null` = Standard (rel. Feuchte) */
  measure?: HygrometerMeasure | null;
}

/** Änderbare Felder eines Partikels (Task_38); `undefined` entfernt ein optionales Feld. */
export type ParticleChanges = Partial<Omit<Particle, "id">>;
/** Änderbare Felder einer Partikelquelle (Task_38). */
export type FeederChanges = Partial<Omit<ParticleFeeder, "id">>;
/** Änderbare Felder eines Verschatters (Task_41). */
export type ShadeChanges = Partial<Omit<SunShade, "id">>;

/** Einfügen, Löschen, Ändern in einer ID-Liste des Dokuments (Partikel, Quellen) mit Inversem. */
function listOps<T extends { id: string }>(
  doc: SceneDocument,
  key: "particles" | "particleFeeders" | "sunShades",
  what: string,
) {
  const list = ((doc as unknown as Record<string, T[] | undefined>)[key] ?? []) as T[];
  const set = (items: T[]): SceneDocument => ({ ...doc, [key]: items });
  return {
    add(item: T, index = list.length): { doc: SceneDocument; i: number } {
      if (!Number.isInteger(index) || index < 0 || index > list.length)
        throw new CommandError(`Einfügeposition ${index} liegt außerhalb 0…${list.length}`);
      if (usedIds(doc).has(item.id)) throw new CommandError(`ID „${item.id}“ ist bereits vergeben (doppelt)`);
      const items = list.slice();
      items.splice(index, 0, structuredClone(item));
      return { doc: set(items), i: index };
    },
    remove(id: string): { doc: SceneDocument; removed: T; i: number } {
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) throw new CommandError(`${what} „${id}“ gibt es nicht`);
      const items = list.slice();
      const [removed] = items.splice(i, 1);
      return { doc: set(items), removed: removed as T, i };
    },
    update(
      id: string,
      changes: Record<string, unknown>,
    ): { doc: SceneDocument; back: Record<string, unknown> } {
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) throw new CommandError(`${what} „${id}“ gibt es nicht`);
      const old = list[i] as unknown as Record<string, unknown>;
      const back: Record<string, unknown> = {};
      const next = { ...old };
      for (const [k, v] of Object.entries(changes)) {
        if (k === "id") continue;
        back[k] = old[k];
        if (v === undefined) delete next[k];
        else next[k] = structuredClone(v);
      }
      const items = list.slice();
      items[i] = next as unknown as T;
      return { doc: set(items), back };
    },
  };
}

/** Änderbare Felder eines Feldobjekts (Task_34; nur die zur Art passenden, das Ergebnis wird streng geprüft). */
export interface AnnotationChanges {
  text?: string;
  template?: string;
  shape?: string;
  src?: string;
  x?: number;
  y?: number;
  dx?: number;
  dy?: number;
  size?: number;
  width?: number;
  height?: number;
  align?: "start" | "middle" | "end";
  opacity?: number;
  layer?: "front" | "back";
  locked?: boolean;
  sensors?: string[];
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
  /** Beschriftung, Bild oder Feldgraph einfügen (Task_34; Standard: am Ende, d. h. oben) */
  | { type: "addAnnotation"; annotation: Annotation; index?: number }
  | { type: "deleteAnnotation"; id: string }
  | { type: "updateAnnotation"; id: string; changes: AnnotationChanges }
  /** Partikel und Partikelquellen (Task_38; Standard: am Ende) */
  | { type: "addParticle"; particle: Particle; index?: number }
  | { type: "deleteParticle"; id: string }
  | { type: "updateParticle"; id: string; changes: ParticleChanges }
  | { type: "addFeeder"; feeder: ParticleFeeder; index?: number }
  | { type: "deleteFeeder"; id: string }
  | { type: "updateFeeder"; id: string; changes: FeederChanges }
  /** Verschatter (Task_41; Standard: am Ende) */
  | { type: "addShade"; shade: SunShade; index?: number }
  | { type: "deleteShade"; id: string }
  | { type: "updateShade"; id: string; changes: ShadeChanges }
  /** mehrere Kommandos als ein Schritt der Historie (z. B. Ziehen mit mehreren Formen) */
  /** ganze Szene ersetzen (Task_43: Szenenstand aus dem Verlauf übernehmen) */
  | { type: "replaceScene"; doc: SceneDocument }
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
        // Task_30: eine ungültig werdende Austrittskante wird zur Richtung (Aufarbeitung 2.3)
        const r = old.role;
        if (c.role === undefined && r.kind === "fan" && r.outlet && "edge" in r.outlet) {
          const e = r.outlet.edge;
          if (c.geometry.kind !== old.geometry.kind || !isValidEdge(c.geometry, e)) {
            back.role = r;
            next.role = { ...r, outlet: { angle: edgeNormalAngle(old.geometry, e) } };
          }
        }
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
      if (c.container !== undefined) {
        back.container = old.container ?? null;
        if (c.container === null) delete next.container;
        else next.container = c.container;
      } else if (c.geometry !== undefined && old.container && c.geometry.kind !== "rect") {
        // Task_31: Seiten-Wanddicken und offene Oberseite gibt es nur beim Rechteck
        const oc = old.container;
        if (typeof oc.wallThickness !== "number" || oc.open) {
          const { open: _o, ...rest } = oc;
          back.container = oc;
          next.container = { ...rest, wallThickness: minWallThickness(oc) };
        }
      }
      // Task_40: Heliostat-Ziel und Photovoltaik
      if (c.heliostat !== undefined) {
        back.heliostat = old.heliostat ? { ...old.heliostat } : null;
        if (c.heliostat === null) delete next.heliostat;
        else next.heliostat = { ...c.heliostat };
      }
      if (c.photovoltaic !== undefined) {
        back.photovoltaic = old.photovoltaic ? { ...old.photovoltaic } : null;
        if (c.photovoltaic === null) delete next.photovoltaic;
        else next.photovoltaic = { ...c.photovoltaic };
      }
      if (c.initialHumidity !== undefined) {
        back.initialHumidity = old.initialHumidity ?? null;
        if (c.initialHumidity === null) delete next.initialHumidity;
        else next.initialHumidity = c.initialHumidity;
      }
      if (c.marked !== undefined) {
        back.marked = old.marked === true;
        if (c.marked) next.marked = true;
        else delete next.marked;
      }
      if (c.locked !== undefined) {
        back.locked = old.locked ? { ...old.locked } : null;
        const l = normalizeLock(c.locked);
        if (l) next.locked = l;
        else delete next.locked;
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
      if (c.gravity !== undefined) {
        back.gravity = doc.gravity ?? null;
        if (c.gravity === null) delete next.gravity;
        else next.gravity = c.gravity;
      }
      if (c.depthLoss !== undefined) {
        back.depthLoss = doc.depthLoss ?? null;
        if (c.depthLoss === null) delete next.depthLoss;
        else next.depthLoss = c.depthLoss;
      }
      if (c.particleCollisions !== undefined) {
        back.particleCollisions = doc.particleCollisions ?? null;
        if (c.particleCollisions === null) delete next.particleCollisions;
        else next.particleCollisions = c.particleCollisions;
      }
      if (c.particleCoupling !== undefined) {
        back.particleCoupling = doc.particleCoupling ?? null;
        if (c.particleCoupling === null) delete next.particleCoupling;
        else next.particleCoupling = c.particleCoupling;
      }
      if (c.colorScales !== undefined) {
        back.colorScales = doc.colorScales ?? null;
        if (c.colorScales === null) delete next.colorScales;
        else next.colorScales = c.colorScales;
      }
      return { doc: next, inverse: { type: "updateScene", changes: back } };
    }
    case "setMaterial": {
      const old = Object.hasOwn(doc.materials, cmd.id) ? doc.materials[cmd.id] : undefined;
      const materials = { ...doc.materials };
      if (cmd.material === null) {
        if (!old) throw new CommandError(`Material „${cmd.id}“ gibt es nicht`);
        const user = doc.shapes.find(
          (s) =>
            s.material === cmd.id ||
            s.container?.fill?.material === cmd.id ||
            s.container?.emptyMaterial === cmd.id,
        );
        if (user || doc.background.material === cmd.id || doc.flow?.fluid === cmd.id) {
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
        // `null` entfernt ein optionales Feld (Task_38: Partikel); fehlte es vorher, entfernt es das Inverse
        (back as Record<string, unknown>)[key] = (old as unknown as Record<string, unknown>)[key] ?? null;
        if (value === null) delete next[key];
        else next[key] = value;
      }
      const sensors = list.slice();
      sensors[i] = next as unknown as Sensor;
      return { doc: { ...doc, sensors }, inverse: { type: "updateSensor", id: cmd.id, changes: back } };
    }
    case "addAnnotation": {
      const list = sceneAnnotations(doc);
      const index = cmd.index ?? list.length;
      if (!Number.isInteger(index) || index < 0 || index > list.length) {
        throw new CommandError(`Einfügeposition ${index} liegt außerhalb 0…${list.length}`);
      }
      const id = cmd.annotation.id;
      if (
        list.some((a) => a.id === id) ||
        doc.shapes.some((s) => s.id === id) ||
        sceneSensors(doc).some((s) => s.id === id)
      ) {
        throw new CommandError(`ID „${id}“ ist bereits vergeben (doppelt)`);
      }
      const annotations = list.slice();
      annotations.splice(index, 0, structuredClone(cmd.annotation));
      return { doc: { ...doc, annotations }, inverse: { type: "deleteAnnotation", id } };
    }
    case "deleteAnnotation": {
      const list = sceneAnnotations(doc);
      const i = list.findIndex((a) => a.id === cmd.id);
      if (i < 0) throw new CommandError(`Feldobjekt „${cmd.id}“ gibt es nicht`);
      const annotations = list.slice();
      const [removed] = annotations.splice(i, 1);
      return {
        doc: { ...doc, annotations },
        inverse: { type: "addAnnotation", annotation: removed as Annotation, index: i },
      };
    }
    case "updateAnnotation": {
      const list = sceneAnnotations(doc);
      const i = list.findIndex((a) => a.id === cmd.id);
      if (i < 0) throw new CommandError(`Feldobjekt „${cmd.id}“ gibt es nicht`);
      const old = list[i] as Annotation;
      const back: Record<string, unknown> = {};
      const next = { ...old } as Record<string, unknown>;
      // `undefined` entfernt ein (optionales) Feld; Felder, die vorher fehlten, nimmt das Inverse so wieder heraus
      for (const [key, value] of Object.entries(cmd.changes)) {
        back[key] = (old as unknown as Record<string, unknown>)[key];
        if (value === undefined) delete next[key];
        else next[key] = value;
      }
      const annotations = list.slice();
      annotations[i] = next as unknown as Annotation;
      return {
        doc: { ...doc, annotations },
        inverse: { type: "updateAnnotation", id: cmd.id, changes: back as AnnotationChanges },
      };
    }
    case "addParticle": {
      const r = listOps<Particle>(doc, "particles", "Partikel").add(cmd.particle, cmd.index);
      return { doc: r.doc, inverse: { type: "deleteParticle", id: cmd.particle.id } };
    }
    case "deleteParticle": {
      const r = listOps<Particle>(doc, "particles", "Partikel").remove(cmd.id);
      return { doc: r.doc, inverse: { type: "addParticle", particle: r.removed, index: r.i } };
    }
    case "updateParticle": {
      const r = listOps<Particle>(doc, "particles", "Partikel").update(cmd.id, cmd.changes);
      return {
        doc: r.doc,
        inverse: { type: "updateParticle", id: cmd.id, changes: r.back as ParticleChanges },
      };
    }
    case "addFeeder": {
      const r = listOps<ParticleFeeder>(doc, "particleFeeders", "Partikelquelle").add(cmd.feeder, cmd.index);
      return { doc: r.doc, inverse: { type: "deleteFeeder", id: cmd.feeder.id } };
    }
    case "deleteFeeder": {
      const r = listOps<ParticleFeeder>(doc, "particleFeeders", "Partikelquelle").remove(cmd.id);
      return { doc: r.doc, inverse: { type: "addFeeder", feeder: r.removed, index: r.i } };
    }
    case "updateFeeder": {
      const r = listOps<ParticleFeeder>(doc, "particleFeeders", "Partikelquelle").update(cmd.id, cmd.changes);
      return { doc: r.doc, inverse: { type: "updateFeeder", id: cmd.id, changes: r.back as FeederChanges } };
    }
    case "addShade": {
      const r = listOps<SunShade>(doc, "sunShades", "Verschatter").add(cmd.shade, cmd.index);
      return { doc: r.doc, inverse: { type: "deleteShade", id: cmd.shade.id } };
    }
    case "deleteShade": {
      const r = listOps<SunShade>(doc, "sunShades", "Verschatter").remove(cmd.id);
      return { doc: r.doc, inverse: { type: "addShade", shade: r.removed, index: r.i } };
    }
    case "updateShade": {
      const r = listOps<SunShade>(doc, "sunShades", "Verschatter").update(cmd.id, cmd.changes);
      return { doc: r.doc, inverse: { type: "updateShade", id: cmd.id, changes: r.back as ShadeChanges } };
    }
    case "replaceScene":
      return { doc: cmd.doc, inverse: { type: "replaceScene", doc } };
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
