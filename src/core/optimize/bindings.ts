// Optimierer (Task_55): Stellgrößen-Bindung – eine Stellgröße zeigt auf genau ein Feld der Szene (Lage, Größe,
// Drehung, Skalierung, Leistung, feste Temperatur, Wanddicke, Füllstand, Material, Randbedingung, Materialwert).
// Rein, ohne DOM: Kandidaten entstehen immer aus der Ausgangsszene über geprüfte Kommandos (`applyCommand`).
// Auflösung r je Stellgröße: docs/research/Task_55-optimierer.md, Abschnitt 8.1.
import { applyCommand, type Command, CommandError } from "../scene/commands";
import { minWallThickness, wallSides } from "../scene/container";
import { localBox, shapeBounds } from "../scene/geometry";
import { shapeLock } from "../scene/lock";
import type { BoundarySpec, Geometry, Material, PathNode, SceneDocument, Shape, Side } from "../scene/types";
import { OptimizeError } from "./types";

export type ShapeField =
  | "width"
  | "height"
  | "rotation"
  | "scale"
  | "power"
  | "temperature"
  | "wall"
  | "fillLevel";

export type MaterialField = "k" | "rho" | "cp" | "emissivity";

/** Ziel einer Stellgröße */
export type Binding =
  /** Lage x bzw. y; mehrere Formen: gemeinsamer Versatz, Wert = Lage der ersten Form (m) */
  | { kind: "x" | "y"; shapes: string[] }
  /** Größe (m), Drehung (rad), Skalierung (Faktor zur Ausgangsszene), Leistung (W/m), feste Temperatur (K),
   *  Wanddicke (m, einheitlich), Füllstand (0…1) */
  | { kind: ShapeField; shape: string }
  /** Auswahlliste von Materialschlüsseln; Wert = Index */
  | { kind: "material"; shapes: string[]; options: string[] }
  /** Randbedingung: h und T∞ (Robin), T (Dirichlet) */
  | { kind: "boundary"; side: Side; field: "h" | "Tinf" | "T" }
  /** Stoffwert eines Materials */
  | { kind: "materialValue"; material: string; field: MaterialField };

/** Bindung passt nicht zur Szene (vorab abgelehnt) */
export class BindingError extends OptimizeError {
  constructor(message: string) {
    super(message);
    this.name = "BindingError";
  }
}

/** Kandidat nicht baubar (wird als ungültige Auswertung protokolliert) */
export class InvalidCandidate extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidCandidate";
  }
}

/** kleinste Drehauflösung 0,25° */
export const MIN_ROTATION_STEP = (0.25 * Math.PI) / 180;
/** Raster der Werte ohne Längenmaß: (hi − lo)/256 */
export const VALUE_STEPS = 256;

export const isDiscrete = (b: Binding): b is Extract<Binding, { kind: "material" }> => b.kind === "material";

function shapeOf(doc: SceneDocument, id: string): Shape {
  const s = doc.shapes.find((x) => x.id === id);
  if (!s) throw new BindingError(`Form „${id}“ gibt es nicht`);
  return s;
}

const shapeIds = (b: Binding): string[] => ("shapes" in b ? b.shapes : "shape" in b ? [b.shape] : []);

/** Teilzelle δ = min(Δx, Δy)/4 */
export function subcell(doc: SceneDocument): number {
  return Math.min(doc.domain.width / doc.grid.nx, doc.domain.height / doc.grid.ny) / 4;
}

/** Bindung prüfen: Ziel vorhanden, passend und nicht gesperrt. Wirft `BindingError`. */
export function checkBinding(doc: SceneDocument, b: Binding): void {
  const ids = shapeIds(b);
  if ((b.kind === "x" || b.kind === "y" || b.kind === "material") && ids.length === 0)
    throw new BindingError("keine Form angegeben");
  for (const id of ids) {
    const s = shapeOf(doc, id);
    const l = shapeLock(s);
    const lock =
      (b.kind === "x" || b.kind === "y") && l.position
        ? "Lage"
        : (b.kind === "width" || b.kind === "height" || b.kind === "scale" || b.kind === "wall") && l.size
          ? "Größe"
          : b.kind === "rotation" && l.rotation
            ? "Drehung"
            : null;
    if (lock) throw new BindingError(`${lock} von „${s.name}“ ist gesperrt`);
    if (b.kind === "power" && s.role.kind !== "heater")
      throw new BindingError(`„${s.name}“ ist keine Wärmequelle`);
    if (b.kind === "temperature" && s.role.kind !== "fixed")
      throw new BindingError(`„${s.name}“ hat keine feste Temperatur`);
    if ((b.kind === "wall" || b.kind === "fillLevel") && !s.container)
      throw new BindingError(`„${s.name}“ ist kein Behälter`);
    if (b.kind === "fillLevel" && !s.container?.fill)
      throw new BindingError(`Behälter „${s.name}“ hat keine Füllung`);
  }
  if (b.kind === "material") {
    if (b.options.length === 0) throw new BindingError("Auswahlliste ist leer");
    for (const m of b.options) if (!doc.materials[m]) throw new BindingError(`Material „${m}“ gibt es nicht`);
  }
  if (b.kind === "boundary") {
    const spec = doc.boundary[b.side];
    const ok = b.field === "T" ? spec.type === "dirichlet" : spec.type === "robin";
    if (!ok)
      throw new BindingError(
        `Rand ${b.side}: ${b.field === "T" ? "keine feste Temperatur (Dirichlet)" : "kein Wärmeübergang (Robin)"}`,
      );
  }
  if (b.kind === "materialValue" && !doc.materials[b.material])
    throw new BindingError(`Material „${b.material}“ gibt es nicht`);
}

/** aktueller Wert der Stellgröße (Skalierung: 1; Material: Index der ersten Form in der Liste, sonst 0) */
export function currentValue(doc: SceneDocument, b: Binding): number {
  switch (b.kind) {
    case "x":
      return shapeOf(doc, b.shapes[0] as string).transform.x;
    case "y":
      return shapeOf(doc, b.shapes[0] as string).transform.y;
    case "width":
    case "height": {
      const box = localBox(shapeOf(doc, b.shape).geometry);
      return b.kind === "width" ? box.x1 - box.x0 : box.y1 - box.y0;
    }
    case "rotation":
      return shapeOf(doc, b.shape).transform.rotation;
    case "scale":
      return 1;
    case "power": {
      const r = shapeOf(doc, b.shape).role;
      return r.kind === "heater" ? r.power : 0;
    }
    case "temperature": {
      const r = shapeOf(doc, b.shape).role;
      return r.kind === "fixed" ? r.temperature : 0;
    }
    case "wall": {
      const c = shapeOf(doc, b.shape).container;
      return c ? minWallThickness(c) : 0;
    }
    case "fillLevel": {
      const c = shapeOf(doc, b.shape).container;
      return c?.fill ? (c.fill.level ?? 1) : 0;
    }
    case "material":
      return Math.max(0, b.options.indexOf(shapeOf(doc, b.shapes[0] as string).material));
    case "boundary": {
      const s = doc.boundary[b.side];
      if (s.type === "robin") return b.field === "h" ? s.h : s.Tinf;
      return s.type === "dirichlet" ? s.T : 0;
    }
    case "materialValue": {
      const m = doc.materials[b.material] as Material;
      return b.field === "emissivity" ? (m.emissivity ?? 0) : m[b.field];
    }
  }
}

/** größter Abstand eines Konturpunkts vom Drehpunkt (lokaler Ursprung) */
function maxRadius(g: Geometry): number {
  switch (g.kind) {
    case "rect":
      return Math.hypot(g.width / 2, g.height / 2);
    case "ellipse":
      return Math.max(g.width, g.height) / 2;
    case "polygon":
      return Math.max(...g.points.map((p) => Math.hypot(p[0], p[1])));
    case "path": {
      const b = localBox(g);
      return Math.max(
        Math.hypot(b.x0, b.y0),
        Math.hypot(b.x1, b.y0),
        Math.hypot(b.x0, b.y1),
        Math.hypot(b.x1, b.y1),
      );
    }
  }
}

/** Standard-Auflösung r (Abschnitt 8.1); lo/hi nur für Größen ohne Längenmaß */
export function defaultResolution(doc: SceneDocument, b: Binding, lo: number, hi: number): number {
  const d = subcell(doc);
  switch (b.kind) {
    case "x":
    case "y":
    case "width":
    case "height":
    case "wall":
      return d;
    case "scale": {
      const box = localBox(shapeOf(doc, b.shape).geometry);
      return d / (Math.max(box.x1 - box.x0, box.y1 - box.y0) / 2);
    }
    case "rotation":
      return Math.max(d / maxRadius(shapeOf(doc, b.shape).geometry), MIN_ROTATION_STEP);
    case "fillLevel": {
      const s = shapeOf(doc, b.shape);
      const box = localBox(s.geometry);
      const w = wallSides(s.container as NonNullable<Shape["container"]>);
      const cavity = box.y1 - box.y0 - w.bottom - (s.container?.open ? 0 : w.top);
      return cavity > 0 ? Math.min(1, d / cavity) : 1;
    }
    case "material":
      return 1;
    default:
      return (hi - lo) / VALUE_STEPS;
  }
}

function scalePoint(n: readonly number[], fx: number, fy: number): number[] {
  return n.map((v, i) => v * (i % 2 === 0 ? fx : fy));
}

function scaleGeometry(g: Geometry, fx: number, fy: number): Geometry {
  switch (g.kind) {
    case "rect":
    case "ellipse":
      return { kind: g.kind, width: g.width * fx, height: g.height * fy };
    case "polygon":
      return { kind: "polygon", points: g.points.map((p) => scalePoint(p, fx, fy) as [number, number]) };
    case "path":
      return {
        kind: "path",
        contours: g.contours.map((c) => c.map((n) => scalePoint(n, fx, fy) as unknown as PathNode)),
      };
  }
}

/** Kommando einer Stellgröße mit Wert v (aus der Ausgangsszene) */
function commandFor(base: SceneDocument, b: Binding, v: number): Command {
  switch (b.kind) {
    case "x":
    case "y": {
      const d = v - currentValue(base, b);
      return {
        type: "batch",
        commands: b.shapes.map((id) => ({
          type: "transformShape" as const,
          id,
          transform: { [b.kind]: shapeOf(base, id).transform[b.kind] + d },
        })),
      };
    }
    case "width":
    case "height": {
      const s = shapeOf(base, b.shape);
      const old = currentValue(base, b);
      if (!(v > 0)) throw new InvalidCandidate(`${b.kind === "width" ? "Breite" : "Höhe"} muss > 0 sein`);
      const f = v / old;
      const geometry =
        s.geometry.kind === "rect" || s.geometry.kind === "ellipse"
          ? { ...s.geometry, [b.kind]: v }
          : scaleGeometry(s.geometry, b.kind === "width" ? f : 1, b.kind === "height" ? f : 1);
      return { type: "updateShape", id: b.shape, changes: { geometry } };
    }
    case "rotation":
      return { type: "transformShape", id: b.shape, transform: { rotation: v } };
    case "scale": {
      if (!(v > 0)) throw new InvalidCandidate("Skalierung muss > 0 sein");
      return {
        type: "updateShape",
        id: b.shape,
        changes: { geometry: scaleGeometry(shapeOf(base, b.shape).geometry, v, v) },
      };
    }
    case "power":
    case "temperature": {
      const r = shapeOf(base, b.shape).role;
      const role = b.kind === "power" ? { ...r, power: v } : { ...r, temperature: v };
      return { type: "updateShape", id: b.shape, changes: { role: role as Shape["role"] } };
    }
    case "wall":
    case "fillLevel": {
      const c = shapeOf(base, b.shape).container as NonNullable<Shape["container"]>;
      const container =
        b.kind === "wall"
          ? { ...c, wallThickness: v }
          : { ...c, fill: { ...(c.fill as NonNullable<typeof c.fill>), level: v } };
      return { type: "updateShape", id: b.shape, changes: { container } };
    }
    case "material": {
      const m = b.options[Math.round(v)];
      if (m === undefined) throw new InvalidCandidate(`Auswahl ${v} liegt außerhalb der Liste`);
      return {
        type: "batch",
        commands: b.shapes.map((id) => ({ type: "updateShape" as const, id, changes: { material: m } })),
      };
    }
    case "boundary": {
      const spec = base.boundary[b.side];
      const next = { ...spec, [b.field]: v } as BoundarySpec;
      return { type: "updateScene", changes: { boundary: { [b.side]: next } } };
    }
    case "materialValue": {
      const m = base.materials[b.material] as Material;
      return { type: "setMaterial", id: b.material, material: { ...m, [b.field]: v } };
    }
  }
}

/** Körper, deren Hüllrechteck das Rechengebiet nicht schneidet */
function outsideShapes(doc: SceneDocument, ids: readonly string[]): Shape[] {
  const out: Shape[] = [];
  for (const id of ids) {
    const s = doc.shapes.find((x) => x.id === id);
    if (!s) continue;
    const b = shapeBounds(s);
    if (b.x1 <= 0 || b.y1 <= 0 || b.x0 >= doc.domain.width || b.y0 >= doc.domain.height) out.push(s);
  }
  return out;
}

/**
 * Kandidat: Ausgangsszene mit den Werten x (je Bindung) – über geprüfte Kommandos. Wirft `InvalidCandidate`,
 * wenn das Ergebnis die Szenenprüfung nicht besteht oder ein Körper ganz außerhalb des Gebiets liegt.
 */
export function applyBindings(
  base: SceneDocument,
  bindings: readonly Binding[],
  x: readonly number[],
): SceneDocument {
  let doc = base;
  try {
    for (let i = 0; i < bindings.length; i++)
      doc = applyCommand(doc, commandFor(base, bindings[i] as Binding, x[i] as number)).doc;
  } catch (e) {
    if (e instanceof CommandError) throw new InvalidCandidate(e.message);
    throw e;
  }
  const out = outsideShapes(doc, bindings.flatMap(shapeIds));
  if (out.length > 0)
    throw new InvalidCandidate(`„${(out[0] as Shape).name}“ liegt ganz außerhalb des Gebiets`);
  return doc;
}
