// Vergleich zweier Szenen (Task_51): Zuordnung über stabile IDs (Varianten behalten beim Kopieren die IDs von
// Formen, Sensoren und Objekten, Task_50). Toleranzfrei – gespeicherte Zahlen sind gleich oder nicht, keine
// Epsilon-Heuristik. Reine Funktionen ohne DOM; Grundlage für Überlagerung, Änderungsliste, Zurücksetzen,
// `case.diff` und spätere Vergleiche (Task_52–55). Format der Einträge: docs/project-format.md, „Diff“.

import type { Geometry, Role, SceneDocument, Sensor, Shape } from "../scene/types";

export type DiffStatus = "added" | "removed" | "changed";

/** Eigenschaften einer Form, die als „property“ gemeldet werden (Lage, Drehung, Geometrie, Material, Rolle haben eigene Merkmale). */
export type ShapeProperty =
  | "name"
  | "initialTemperature"
  | "container"
  | "locked"
  | "heliostat"
  | "photovoltaic"
  | (string & {});

/** Ein Merkmal der Änderung einer Form; mehrere zugleich möglich. Werte alt → neu, SI (m, rad). */
export type ShapeChange =
  /** Lage: (x, y) alt → neu, Δ = neu − alt (m) */
  | { kind: "moved"; from: [number, number]; to: [number, number]; dx: number; dy: number }
  /** Drehung (rad), Δ = neu − alt */
  | { kind: "rotated"; from: number; to: number; delta: number }
  /** Größe bzw. Umriss (Geometrie, lokal) */
  | { kind: "geometry"; from: Geometry; to: Geometry }
  /** Materialschlüssel */
  | { kind: "material"; from: string; to: string }
  /** thermische Rolle inkl. Leistung, Temperatur, Thermostat … */
  | { kind: "role"; from: Role; to: Role }
  /** Zeichenreihenfolge (spätere Formen liegen oben): Index in `shapes` alt → neu */
  | { kind: "order"; from: number; to: number }
  /** übrige Eigenschaft; `undefined` = nicht gesetzt */
  | { kind: "property"; field: ShapeProperty; from: unknown; to: unknown };

export type SensorChange =
  | { kind: "moved"; from: [number, number]; to: [number, number]; dx: number; dy: number }
  | { kind: "property"; field: string; from: unknown; to: unknown };

export interface ShapeDiff {
  id: string;
  /** Name in der Zielszene (bei entfernten: in der Ursprungsszene) */
  name: string;
  status: DiffStatus;
  /** nur bei „changed“ (nicht leer); bei neu/entfernt leer */
  changes: ShapeChange[];
}

export interface SensorDiff {
  id: string;
  name: string;
  status: DiffStatus;
  changes: SensorChange[];
}

/**
 * Geänderter Szenenwert: `field` ist `domain`, `grid`, `depth`, `initialTemperature`, `background`,
 * `boundary.<Seite>`, `materials.<Schlüssel>`, `flow`, `radiation`, `sun`, `gravity`, `depthLoss`,
 * `particleCollisions`, `particleCoupling` (bzw. ein künftiges Feld). `undefined` = nicht gesetzt (aus).
 */
export interface SceneValueChange {
  field: string;
  from: unknown;
  to: unknown;
}

/** Weitere ID-Listen der Szene (keine Formen/Sensoren). */
export type ObjectList = "annotations" | "particles" | "particleFeeders" | "sunShades";

export interface ObjectDiff {
  list: ObjectList;
  id: string;
  /** Name, wenn das Objekt einen hat, sonst die ID */
  name: string;
  status: DiffStatus;
}

/** Unterschied Ursprung (`base`) → Ziel (`target`). Leer = gleiche Szene (bis auf den Szenennamen). */
export interface SceneDiff {
  /** Formen des Ziels in dessen Reihenfolge, danach entfernte in der Reihenfolge des Ursprungs */
  shapes: ShapeDiff[];
  sensors: SensorDiff[];
  scene: SceneValueChange[];
  objects: ObjectDiff[];
}

/** Gleichheit gespeicherter Werte: Zahlen exakt, Objekte ohne Rücksicht auf die Schlüsselreihenfolge, `undefined` = fehlt. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((v, i) => sameValue(v, bb[i]));
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(ao), ...Object.keys(bo)]);
  for (const k of keys) if (!sameValue(ao[k], bo[k])) return false;
  return true;
}

const SHAPE_OWN = new Set(["id", "transform", "geometry", "material", "role"]);
const SHAPE_PROPS: readonly string[] = [
  "name",
  "initialTemperature",
  "container",
  "locked",
  "heliostat",
  "photovoltaic",
];

/** Schlüssel in fester Reihenfolge: bekannte zuerst, dann übrige von a, dann nur in b. */
function orderedKeys(known: readonly string[], a: object, b: object, skip: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const add = (k: string) => {
    if (!skip.has(k) && !out.includes(k)) out.push(k);
  };
  for (const k of known) add(k);
  for (const k of Object.keys(a)) add(k);
  for (const k of Object.keys(b)) add(k);
  return out;
}

/** Merkmale der Änderung einer Form (ohne Reihenfolge). */
export function shapeChanges(a: Shape, b: Shape): ShapeChange[] {
  const out: ShapeChange[] = [];
  const ta = a.transform;
  const tb = b.transform;
  if (ta.x !== tb.x || ta.y !== tb.y)
    out.push({ kind: "moved", from: [ta.x, ta.y], to: [tb.x, tb.y], dx: tb.x - ta.x, dy: tb.y - ta.y });
  if (ta.rotation !== tb.rotation)
    out.push({ kind: "rotated", from: ta.rotation, to: tb.rotation, delta: tb.rotation - ta.rotation });
  if (!sameValue(a.geometry, b.geometry))
    out.push({ kind: "geometry", from: structuredClone(a.geometry), to: structuredClone(b.geometry) });
  if (a.material !== b.material) out.push({ kind: "material", from: a.material, to: b.material });
  if (!sameValue(a.role, b.role))
    out.push({ kind: "role", from: structuredClone(a.role), to: structuredClone(b.role) });
  const ar = a as unknown as Record<string, unknown>;
  const br = b as unknown as Record<string, unknown>;
  for (const k of orderedKeys(SHAPE_PROPS, a, b, SHAPE_OWN))
    if (!sameValue(ar[k], br[k]))
      out.push({ kind: "property", field: k, from: structuredClone(ar[k]), to: structuredClone(br[k]) });
  return out;
}

/**
 * Indizes (in `seq`) einer längsten streng steigenden Teilfolge. Die übrigen Elemente haben ihre relative
 * Reihenfolge geändert – so meldet der Diff möglichst wenige Formen mit „Reihenfolge“.
 */
function longestIncreasing(seq: readonly number[]): Set<number> {
  const tails: number[] = []; // Index in seq des kleinsten Endes je Länge
  const prev = new Array<number>(seq.length).fill(-1);
  for (let i = 0; i < seq.length; i++) {
    const v = seq[i] as number;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if ((seq[tails[m] as number] as number) < v) lo = m + 1;
      else hi = m;
    }
    if (lo > 0) prev[i] = tails[lo - 1] as number;
    tails[lo] = i;
  }
  const keep = new Set<number>();
  let k = tails.length > 0 ? (tails[tails.length - 1] as number) : -1;
  while (k >= 0) {
    keep.add(k);
    k = prev[k] as number;
  }
  return keep;
}

function diffShapes(base: SceneDocument, target: SceneDocument): ShapeDiff[] {
  const baseIdx = new Map(base.shapes.map((s, i) => [s.id, i]));
  const targetIds = new Set(target.shapes.map((s) => s.id));
  // Reihenfolge: gemeinsame Formen in Zielreihenfolge, Wert = Index im Ursprung
  const common = target.shapes.filter((s) => baseIdx.has(s.id));
  const keep = longestIncreasing(common.map((s) => baseIdx.get(s.id) as number));
  const reordered = new Set(common.filter((_, i) => !keep.has(i)).map((s) => s.id));
  const out: ShapeDiff[] = [];
  target.shapes.forEach((s, i) => {
    const bi = baseIdx.get(s.id);
    if (bi === undefined) {
      out.push({ id: s.id, name: s.name, status: "added", changes: [] });
      return;
    }
    const changes = shapeChanges(base.shapes[bi] as Shape, s);
    if (reordered.has(s.id)) {
      const at = changes.findIndex((c) => c.kind === "property");
      changes.splice(at < 0 ? changes.length : at, 0, { kind: "order", from: bi, to: i });
    }
    if (changes.length > 0) out.push({ id: s.id, name: s.name, status: "changed", changes });
  });
  for (const s of base.shapes)
    if (!targetIds.has(s.id)) out.push({ id: s.id, name: s.name, status: "removed", changes: [] });
  return out;
}

const SENSOR_OWN = new Set(["id", "x", "y"]);

function diffSensors(base: SceneDocument, target: SceneDocument): SensorDiff[] {
  const a = base.sensors ?? [];
  const b = target.sensors ?? [];
  const byId = new Map(a.map((s) => [s.id, s]));
  const ids = new Set(b.map((s) => s.id));
  const out: SensorDiff[] = [];
  for (const s of b) {
    const o = byId.get(s.id);
    if (!o) {
      out.push({ id: s.id, name: s.name, status: "added", changes: [] });
      continue;
    }
    const changes: SensorChange[] = [];
    if (o.x !== s.x || o.y !== s.y)
      changes.push({ kind: "moved", from: [o.x, o.y], to: [s.x, s.y], dx: s.x - o.x, dy: s.y - o.y });
    const or = o as unknown as Record<string, unknown>;
    const sr = s as unknown as Record<string, unknown>;
    for (const k of orderedKeys(["name", "kind"], o, s, SENSOR_OWN))
      if (!sameValue(or[k], sr[k])) changes.push({ kind: "property", field: k, from: or[k], to: sr[k] });
    if (changes.length > 0) out.push({ id: s.id, name: s.name, status: "changed", changes });
  }
  for (const s of a as Sensor[])
    if (!ids.has(s.id)) out.push({ id: s.id, name: s.name, status: "removed", changes: [] });
  return out;
}

/** Feste Reihenfolge der Szenenwerte; Formen, Sensoren, Objektlisten und der Szenenname sind ausgenommen. */
const SCENE_FIELDS: readonly string[] = [
  "domain",
  "grid",
  "depth",
  "initialTemperature",
  "background",
  "boundary",
  "materials",
  "flow",
  "radiation",
  "sun",
  "gravity",
  "depthLoss",
  "particleCollisions",
  "particleCoupling",
];
const OBJECT_LISTS: readonly ObjectList[] = ["annotations", "particles", "particleFeeders", "sunShades"];
// feste Farbskalen (Task_83) sind Darstellung, kein Unterschied des Modells
const SCENE_SKIP = new Set<string>(["name", "shapes", "sensors", "colorScales", ...OBJECT_LISTS]);

function diffSceneValues(base: SceneDocument, target: SceneDocument): SceneValueChange[] {
  const out: SceneValueChange[] = [];
  const a = base as unknown as Record<string, unknown>;
  const b = target as unknown as Record<string, unknown>;
  for (const k of orderedKeys(SCENE_FIELDS, base, target, SCENE_SKIP)) {
    if (k === "boundary" || k === "materials") {
      // je Seite bzw. je Material ein Eintrag
      const ao = (a[k] ?? {}) as Record<string, unknown>;
      const bo = (b[k] ?? {}) as Record<string, unknown>;
      const known = k === "boundary" ? ["west", "east", "south", "north"] : [];
      for (const s of orderedKeys(known, ao, bo, new Set()))
        if (!sameValue(ao[s], bo[s]))
          out.push({ field: `${k}.${s}`, from: structuredClone(ao[s]), to: structuredClone(bo[s]) });
      continue;
    }
    if (!sameValue(a[k], b[k]))
      out.push({ field: k, from: structuredClone(a[k]), to: structuredClone(b[k]) });
  }
  return out;
}

function diffObjects(base: SceneDocument, target: SceneDocument): ObjectDiff[] {
  const out: ObjectDiff[] = [];
  for (const list of OBJECT_LISTS) {
    type Item = { id: string; name?: string };
    const a = ((base as unknown as Record<string, Item[] | undefined>)[list] ?? []) as Item[];
    const b = ((target as unknown as Record<string, Item[] | undefined>)[list] ?? []) as Item[];
    const byId = new Map(a.map((x) => [x.id, x]));
    const ids = new Set(b.map((x) => x.id));
    for (const x of b) {
      const o = byId.get(x.id);
      const name = typeof x.name === "string" ? x.name : x.id;
      if (!o) out.push({ list, id: x.id, name, status: "added" });
      else if (!sameValue(o, x)) out.push({ list, id: x.id, name, status: "changed" });
    }
    for (const x of a)
      if (!ids.has(x.id))
        out.push({ list, id: x.id, name: typeof x.name === "string" ? x.name : x.id, status: "removed" });
  }
  return out;
}

/** Unterschied von `base` (Ursprung) nach `target` (Variante). */
export function diffScenes(base: SceneDocument, target: SceneDocument): SceneDiff {
  return {
    shapes: diffShapes(base, target),
    sensors: diffSensors(base, target),
    scene: diffSceneValues(base, target),
    objects: diffObjects(base, target),
  };
}

/** Zahl der Einträge (Zähler in der Variantenleiste). */
export function diffCount(d: SceneDiff): number {
  return d.shapes.length + d.sensors.length + d.scene.length + d.objects.length;
}

export const isEmptyDiff = (d: SceneDiff): boolean => diffCount(d) === 0;

/** IDs der Ursprungsformen, die im Ziel geändert oder entfernt sind (Überlagerung „nur geänderte“). */
export function changedShapeIds(d: SceneDiff): string[] {
  return d.shapes.filter((s) => s.status !== "added").map((s) => s.id);
}
