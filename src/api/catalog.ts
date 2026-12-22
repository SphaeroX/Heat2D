// Kommandokatalog der Kommando-API (Task_18): Name, Beschreibung, Parameter (Schema mit Einheiten), Rückgabe,
// Beispiel und Ausführung. Einzige Quelle für Prüfung, Skriptkonsole, API-Dokumentation (docs/api.md) und die
// MCP-Werkzeuge (Task_19). Bearbeitungen laufen als Kommandos der Historie (Undo/Redo), Laufzeit-Aktionen und
// Abfragen nicht.

import { CATEGORY_TEXTURE, materialAppearance } from "../core/materials/appearance";
import {
  assignLibraryMaterial,
  assignMaterialKey,
  type MaterialTarget,
  setAppearanceCommand,
} from "../core/materials/assign";
import { LIBRARY, libraryMaterial, searchMaterials } from "../core/materials/library";
import { compareCsv, compareTable, type Direction, type RowGroup } from "../core/project/compare";
import {
  CompareChoiceError,
  choiceTableFilter,
  decodeCompareChoice,
  ROW_GROUPS,
} from "../core/project/compare-choice";
import { diffScenes } from "../core/project/diff";
import { differenceField } from "../core/project/field";
import {
  decodeRunSettings,
  encodeField as encodeFieldData,
  resultField,
  resultStatus,
  runSettingsOf,
} from "../core/project/results";
import { revertShapes } from "../core/project/revert";
import { parseProjectOrScene, serializeProject } from "../core/project/serialize";
import type { ProjectSession } from "../core/project/session";
import type { Project } from "../core/project/types";
import { addAirMass, airMassFluid } from "../core/scene/air-mass";
import {
  nextAnnotationId,
  scaleImageToReference,
  sceneAnnotations,
  validImageSource,
} from "../core/scene/annotations";
import { BooleanError, type BooleanOp, booleanShapes, knifeShapes, splitShape } from "../core/scene/boolean";
import { SCALED_FIELDS, type ScaledField } from "../core/scene/color-scales";
import {
  type AnnotationChanges,
  applyCommand,
  type Command,
  type FeederChanges,
  type ParticleChanges,
  type SceneChanges,
  type SensorChanges,
  type ShapeChanges,
} from "../core/scene/commands";
import { dissolveContainer } from "../core/scene/container";
import { nextShapeId, pathFromWorldContours, polygonFromPoints } from "../core/scene/create";
import { FilletError, type FilletMode, filletGeometry } from "../core/scene/fillet";
import { GRAVITY_PRESETS, sceneGravity } from "../core/scene/gravity";
import {
  type GroupOptions,
  ImportError,
  type ImportOptions,
  type ImportOutline,
  type ImportPlan,
  type ImportSource,
  imageMatrix,
  importCommand,
  type Placement as Placement2,
  planImport,
} from "../core/scene/import/outlines";
import { readSvg, SvgError } from "../core/scene/import/svg";
import { LOCK_KINDS, lockViolation, normalizeLock, shapeLock } from "../core/scene/lock";
import { type OutlineSegment, pathFromSegments } from "../core/scene/mixed-path";
import { DEFAULT_PARTICLE, nextParticleId } from "../core/scene/particles";
import { segmentsOf, toPath, validatePath } from "../core/scene/path";
import { flipShape, type Placement, rotateAbout } from "../core/scene/rotate";
import { nextSensorId, sceneSensors, sensorQuantity } from "../core/scene/sensors";
import { parseScene, SCENE_UNITS, serializeScene } from "../core/scene/serialize";
import { newShade } from "../core/scene/shades";
import { transformAllCommand } from "../core/scene/transform-all";
import type {
  Annotation,
  BoundarySpec,
  Container,
  Geometry,
  Gravity,
  Material,
  Particle,
  ParticleFeeder,
  PathNode,
  Role,
  SceneDocument,
  Sensor,
  SensorKind,
  Shape,
  Side,
  SunShade,
  TextureId,
} from "../core/scene/types";
import { COLOR_RE, TEXTURES } from "../core/scene/types";
import { decodeScene } from "../core/scene/validate";
import {
  defaultWallThickness,
  WALL_ALIGNS,
  WALL_CAPS,
  type WallAlign,
  type WallCap,
  wallFromSegments,
  wallTolerance,
} from "../core/scene/wall";
import { SmoothError, smoothGeometry } from "../core/trace/smooth";
import { type Frame, type TraceResult, type TraceSelection, traceImage, type UV } from "../core/trace/trace";
import { TEMP_UNITS } from "../core/units/units";
import { FIELD_COLORMAP_NAMES } from "../render/colormap";
import {
  COMPARE_SECTION_IDS,
  COMPARE_TEMPLATES,
  type CompareSectionId,
  defaultCompareOptions,
  orderCompareSections,
} from "../report/compare/model";
import { SECTION_IDS, type SectionId, TEMPLATES, type TemplateId } from "../report/model";
import {
  defaultReportOptions,
  orderSections,
  REPORT_FORMATS,
  type ReportFormat,
  type ReportOptions,
} from "../report/options";
import { summarizeBalance } from "../sim/balance";
import { accuracyOf, flowNumbers } from "../sim/metrics";
import { runtimeWarnings } from "../sim/modes";
import { PARTICLE_STRIDE } from "../sim/particles/runner";
import { sensorCsv } from "../sim/sensors/csv";
import { cancelCaseRun, caseRunActive, runCases } from "./case-results";
import { ApiError } from "./errors";
import { GUIDES, readGuide } from "./guides";
import type { ApiHost, ApiSpeed } from "./host";
import {
  adoptOptimize,
  cancelOptimize,
  type OptimizeInput,
  optimizeActive,
  optimizeState,
  runOptimize,
} from "./optimize-run";
import type { SimScheduler } from "./scheduler";
import { type ParamsSpec, quantityParam } from "./schema";
import { apiView, applyScales, VIEW_FIELDS, viewPatch } from "./view";

export interface ApiContext {
  host: ApiHost;
  scheduler: SimScheduler;
  /** Zeitsprung melden (Reset, Laden): Planer setzt neu auf */
  timeReset(t: number): void;
}

export type CommandGroup =
  | "scene"
  | "shape"
  | "material"
  | "sensor"
  | "label"
  | "image"
  | "particle"
  | "edit"
  | "sim"
  | "query"
  | "project";

export interface CommandDef {
  name: string;
  group: CommandGroup;
  summary: string;
  params: ParamsSpec;
  /** Beschreibung der Rückgabe */
  returns: string;
  /** gültige Parameter (Dokumentation; im Test auf der Testszene ausgeführt) */
  example: Record<string, unknown>;
  /** Bearbeitung der Szene (ein Schritt der Historie) */
  edit?: boolean;
  // biome-ignore lint/suspicious/noExplicitAny: Parameter sind durch das Schema geprüft
  run(ctx: ApiContext, p: any): unknown;
}

export const GROUP_TITLE: Record<CommandGroup, string> = {
  scene: "Szene",
  shape: "Formen",
  material: "Materialien",
  sensor: "Sensoren",
  label: "Beschriftungen",
  image: "Bilder und Feldgraphen",
  particle: "Partikel",
  edit: "Bearbeiten",
  sim: "Simulation",
  query: "Abfragen",
  project: "Projekt und Varianten",
};

const SIDES = ["west", "east", "south", "north"] as const;
const SPEEDS = ["1", "10", "100", "1000", "max"] as const;

const reject = (message: string) => new ApiError("rejected", message);
/** relative Feuchte 0…1 (Task_61), sonst abgelehnt */
function humidity01(v: number): number {
  if (!(v >= 0 && v <= 1)) throw reject(`relative Feuchte muss zwischen 0 und 1 (0…100 %) liegen (ist ${v})`);
  return v;
}

/** Standardmaterial einer neuen Form wie im Editor ohne Auswahl: das der zuletzt gezeichneten Form. */
function defaultShapeMaterial(d: SceneDocument): string {
  const last = d.shapes[d.shapes.length - 1];
  if (last) return last.material;
  return Object.keys(d.materials).find((m) => m !== d.background.material) ?? d.background.material;
}

function exec(ctx: ApiContext, cmd: Command): void {
  ctx.host.execute(cmd);
}

/** Kommando nur ausführen, wenn das Ergebnis die Formatprüfung besteht (Fehler mit Pfad → „rejected“). */
function execChecked(ctx: ApiContext, cmd: Command): void {
  decodeScene(JSON.parse(JSON.stringify(applyCommand(ctx.host.doc(), cmd).doc)));
  exec(ctx, cmd);
}

/** Behälter aus einem json-Parameter: Längen und Temperatur auch als Text mit Einheit (Task_31). */
function containerParam(raw: unknown, ctx: ApiContext, path: string): Container {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    throw new ApiError("invalid_params", `${path}: Objekt erwartet`, path);
  const c = { ...(raw as Record<string, unknown>) };
  const depth = ctx.host.doc().depth ?? 1;
  const w = c.wallThickness;
  if (typeof w === "object" && w !== null && !Array.isArray(w)) {
    const sides: Record<string, number> = {};
    for (const [k, v] of Object.entries(w))
      sides[k] = quantityParam(v, "length", `${path}.wallThickness.${k}`, { depth });
    c.wallThickness = sides;
  } else c.wallThickness = quantityParam(w, "length", `${path}.wallThickness`, { depth });
  if (typeof c.fill === "object" && c.fill !== null) {
    const f = { ...(c.fill as Record<string, unknown>) };
    if (f.initialTemperature !== undefined)
      f.initialTemperature = quantityParam(
        f.initialTemperature,
        "temperature",
        `${path}.fill.initialTemperature`,
      );
    c.fill = f;
  }
  return c as unknown as Container;
}

function target(d: SceneDocument, t: string): MaterialTarget {
  if (t === "background") return { kind: "background" };
  if (!d.shapes.some((s) => s.id === t)) throw reject(`Form „${t}“ gibt es nicht`);
  return { kind: "shape", id: t };
}

/** Bildet den zuletzt gemeldeten Sensorwert ab (mit Name, Typ, SI-Einheit). */
function readings(host: ApiHost) {
  const d = host.doc();
  const r = host.stats()?.sensors;
  return sceneSensors(d).map((s) => {
    const k = r ? r.ids.indexOf(s.id) : -1;
    const q = sensorQuantity(s);
    return {
      id: s.id,
      name: s.name,
      kind: s.kind,
      value: r && k >= 0 ? (r.values[k] as number) : null,
      unit:
        q === "temperature"
          ? "K"
          : q === "power"
            ? "W/m"
            : q === "volumeFlow"
              ? "m²/s"
              : q === "fraction"
                ? "1"
                : "m/s",
      time: r?.time ?? null,
      ...(s.kind === "heatFlux" ? { parts: fluxParts(r?.parts, k) } : {}),
    };
  });
}

/** Anteile eines Wärmestromsensors (Task_37), W/m; null ohne Auswertung. */
function fluxParts(parts: ArrayLike<number> | undefined, k: number) {
  const c = parts && k >= 0 ? (parts[3 * k] as number) : Number.NaN;
  if (!parts || !Number.isFinite(c)) return null;
  return { conduction: c, advection: parts[3 * k + 1] as number, radiation: parts[3 * k + 2] as number };
}

function status(host: ApiHost) {
  const s = host.stats();
  return {
    backend: s?.backend ?? null,
    running: s?.running ?? false,
    simTime: s?.simTime ?? 0,
    stepCount: s?.stepCount ?? 0,
    stepsPerSecond: s?.stepsPerSecond ?? null,
    realtimeFactor: s?.realtimeFactor ?? null,
    gpuMs: s?.gpuMs !== undefined && Number.isFinite(s.gpuMs) ? s.gpuMs : null,
    mode: host.mode(),
    speed: host.speed(),
    timeMode: host.timeMode(),
    grid: s?.grid ?? null,
    gridLimit: host.gridLimit(),
    step: s?.plan ? { dt: s.plan.dt, scheme: s.plan.scheme, dtPos: s.plan.dtPos } : null,
    field: s?.field ?? null,
    flow: s?.flow ?? null,
    radiation: s?.radiation ?? null,
    sun: s?.sun ?? null,
    thermostats: s?.thermostats ?? [],
    warnings: runtimeWarnings({
      flow: !!host.doc().flow,
      unsupported: !!s?.flow?.unsupported,
      timeMode: host.timeMode(),
    }),
  };
}

const geometryOf = (
  p: Record<string, unknown>,
  d: SceneDocument,
): { geometry: Geometry; x: number; y: number; wall?: { overlap: boolean; thin: boolean } } => {
  const kind = p.kind as "rect" | "ellipse" | "polygon" | "path";
  const open = p.closed === false;
  // Wand (Task_75): offene Segmentliste mit Dicke; Wandparameter nur zusammen mit closed: false
  if (!open)
    for (const k of ["thickness", "align", "cap"])
      if (p[k] !== undefined) throw new ApiError("invalid_params", `${k}: nur mit closed: false (Wand)`, k);
  if (open) {
    if (kind !== "path" || p.segments === undefined || p.contours !== undefined)
      throw new ApiError("invalid_params", "closed: false nur mit kind path und segments (Wand)", "closed");
    const t = (p.thickness as number | undefined) ?? defaultWallThickness(d);
    if (!(t > 0) || !Number.isFinite(t))
      throw new ApiError("invalid_params", "thickness: muss > 0 sein", "thickness");
    let res: ReturnType<typeof wallFromSegments>;
    try {
      res = wallFromSegments(parseSegments(p.segments, d), {
        thickness: t,
        align: (p.align as WallAlign | undefined) ?? "center",
        cap: (p.cap as WallCap | undefined) ?? "butt",
        tolerance: wallTolerance(d),
      });
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError("invalid_params", `segments: ${(e as Error).message}`, "segments");
    }
    const pl = pathFromWorldContours(res.contours);
    const err = validatePath(pl.geometry);
    if (err) throw new ApiError("invalid_params", `segments: Wand ungültig (${err})`, "segments");
    const cell = Math.min(d.domain.width / d.grid.nx, d.domain.height / d.grid.ny);
    return {
      geometry: pl.geometry,
      x: pl.transform.x,
      y: pl.transform.y,
      wall: { overlap: res.overlap, thin: t < cell },
    };
  }
  if (kind === "path" && p.segments !== undefined) {
    if (p.contours !== undefined)
      throw new ApiError("invalid_params", "contours und segments nicht zugleich angeben", "segments");
    const pl = pathFromWorldContours([segmentsContour(p.segments, d)]);
    const err = validatePath(pl.geometry);
    if (err)
      throw new ApiError(
        "invalid_params",
        `segments: ${err.split(": ").slice(1).join(": ") || err}`,
        "segments",
      );
    return { geometry: pl.geometry, x: pl.transform.x, y: pl.transform.y };
  }
  if (kind === "path") {
    const cs = p.contours as PathNode[][] | undefined;
    if (!cs || cs.length === 0)
      throw new ApiError("invalid_params", "contours: mindestens eine Kontur", "contours");
    for (const [ci, c] of cs.entries())
      for (const [ni, n] of c.entries())
        if (n.length !== 2 && n.length !== 6)
          throw new ApiError(
            "invalid_params",
            `contours[${ci}][${ni}]: [x, y] oder [x, y, ix, iy, ox, oy] erwartet`,
            `contours[${ci}][${ni}]`,
          );
    const pl = pathFromWorldContours(cs);
    const err = validatePath(pl.geometry);
    if (err) {
      const [rel = "", msg = err] = err.split(": ");
      throw new ApiError(
        "invalid_params",
        `contours${rel.replace(/^contours/, "")}: ${msg}`,
        `contours${rel.replace(/^contours/, "").split(", ")[0]}`,
      );
    }
    return { geometry: pl.geometry, x: pl.transform.x, y: pl.transform.y };
  }
  if (kind === "polygon") {
    const pts = p.points as [number, number][] | undefined;
    if (!pts || pts.length < 3) throw new ApiError("invalid_params", "points: mindestens 3 Punkte", "points");
    for (const [i, q] of pts.entries()) {
      if (q.length !== 2)
        throw new ApiError("invalid_params", `points[${i}]: [x, y] erwartet`, `points[${i}]`);
    }
    const pl = polygonFromPoints(pts);
    return { geometry: pl.geometry, x: pl.transform.x, y: pl.transform.y };
  }
  for (const k of ["width", "height"] as const) {
    if (p[k] === undefined) throw new ApiError("invalid_params", `${k}: fehlt`, k);
    if (!((p[k] as number) > 0)) throw new ApiError("invalid_params", `${k}: muss > 0 sein`, k);
  }
  return {
    geometry: { kind, width: p.width as number, height: p.height as number },
    x: (p.x as number | undefined) ?? d.domain.width / 2,
    y: (p.y as number | undefined) ?? d.domain.height / 2,
  };
};

/** Kontur aus einer Segmentliste (Task_72/73): Linien-, Spline- und Bogen-Abschnitte, Koordinaten auch mit Einheit. */
function segmentsContour(raw: unknown, d: SceneDocument): PathNode[] {
  const segs = parseSegments(raw, d);
  try {
    return pathFromSegments(segs);
  } catch (e) {
    throw new ApiError("invalid_params", (e as Error).message, "segments");
  }
}

/** Segmentliste prüfen und in Meter umrechnen (geschlossener Umriss oder Wand). */
function parseSegments(raw: unknown, d: SceneDocument): OutlineSegment[] {
  if (!Array.isArray(raw) || raw.length === 0)
    throw new ApiError("invalid_params", "segments: nicht leere Liste von Abschnitten erwartet", "segments");
  const depth = d.depth ?? 1;
  const point = (q: unknown, pp: string): [number, number] => {
    if (!Array.isArray(q) || q.length !== 2)
      throw new ApiError("invalid_params", `${pp}: [x, y] erwartet`, pp);
    return [
      quantityParam(q[0], "length", `${pp}[0]`, { depth }),
      quantityParam(q[1], "length", `${pp}[1]`, { depth }),
    ];
  };
  const segs: OutlineSegment[] = raw.map((r, si): OutlineSegment => {
    const path = `segments[${si}]`;
    if (typeof r !== "object" || r === null || Array.isArray(r))
      throw new ApiError("invalid_params", `${path}: Objekt erwartet`, path);
    const o = r as Record<string, unknown>;
    if (o.type !== "line" && o.type !== "spline" && o.type !== "arc")
      throw new ApiError("invalid_params", `${path}.type: line, spline oder arc erwartet`, `${path}.type`);
    const keys =
      o.type === "arc" ? ["type", "through", "to", "smooth"] : ["type", "points", "smooth", "corners"];
    for (const k of Object.keys(o))
      if (!keys.includes(k)) throw new ApiError("invalid_params", `${path}.${k}: unbekannt`, `${path}.${k}`);
    if (o.smooth !== undefined && typeof o.smooth !== "boolean")
      throw new ApiError("invalid_params", `${path}.smooth: true/false erwartet`, `${path}.smooth`);
    if (o.type === "arc") {
      if (o.to === undefined)
        throw new ApiError("invalid_params", `${path}.to: Endpunkt [x, y] erwartet`, `${path}.to`);
      return {
        type: "arc",
        to: point(o.to, `${path}.to`),
        ...(o.through !== undefined ? { through: point(o.through, `${path}.through`) } : {}),
        ...(o.smooth ? { smooth: true } : {}),
      };
    }
    if (!Array.isArray(o.points) || o.points.length === 0)
      throw new ApiError("invalid_params", `${path}.points: mindestens ein Punkt`, `${path}.points`);
    const points = o.points.map((q, pi) => point(q, `${path}.points[${pi}]`));
    if (o.corners !== undefined && (!Array.isArray(o.corners) || o.corners.some((c) => !Number.isInteger(c))))
      throw new ApiError("invalid_params", `${path}.corners: Liste von Indizes erwartet`, `${path}.corners`);
    return {
      type: o.type,
      points,
      ...(o.smooth ? { smooth: true } : {}),
      ...(o.corners ? { corners: o.corners as number[] } : {}),
    };
  });
  return segs;
}

const LOCK_TEXT = { size: "Größe", position: "Lage", rotation: "Drehung" } as const;

/** Ablehnung einer gesperrten Änderung (Task_27): API-Kommandos umgehen Sperren nie stillschweigend. */
const lockedError = (s: Shape, kind: keyof typeof LOCK_TEXT) =>
  reject(`Form „${s.id}“ ist gesperrt (${LOCK_TEXT[kind]}); mit force: true trotzdem ändern`);

function findShape(d: SceneDocument, id: string): Shape {
  const s = d.shapes.find((x) => x.id === id);
  if (!s) throw reject(`Form „${id}“ gibt es nicht`);
  return s;
}

/** Neue Lage (und ggf. Geometrie) als ein Schritt; Sperren prüfen, außer mit `force`. */
function place(ctx: ApiContext, s: Shape, pl: Placement, force: boolean): void {
  if (!force) {
    const v = lockViolation(s, pl);
    if (v) throw lockedError(s, v);
  }
  const cmds: Command[] = [];
  if (pl.geometry !== s.geometry || pl.role)
    cmds.push({
      type: "updateShape",
      id: s.id,
      changes: {
        ...(pl.geometry !== s.geometry ? { geometry: pl.geometry } : {}),
        ...(pl.role ? { role: pl.role } : {}),
      },
    });
  cmds.push({ type: "transformShape", id: s.id, transform: { ...pl.transform } });
  exec(ctx, cmds.length === 1 ? (cmds[0] as Command) : { type: "batch", commands: cmds });
}

const FORCE = {
  type: "boolean",
  optional: true,
  description: "true: Sperren der Form übergehen (Task_27); ohne wird eine gesperrte Änderung abgelehnt",
} as const;

/** Boolesche Operation (Task_23); eine ID: Umwandlung in eine Pfadform. */
function combine(ctx: ApiContext, ids: string[], op: BooleanOp, force = false): { id: string } {
  const d = ctx.host.doc();
  for (const id of ids) if (!d.shapes.some((s) => s.id === id)) throw reject(`Form „${id}“ gibt es nicht`);
  if (!force)
    for (const id of ids) {
      const s = d.shapes.find((x) => x.id === id) as Shape;
      if (shapeLock(s).size) throw lockedError(s, "size");
    }
  if (ids.length === 1) {
    const s = d.shapes.find((x) => x.id === ids[0]) as Shape;
    if (s.geometry.kind !== "path")
      exec(ctx, { type: "updateShape", id: s.id, changes: { geometry: toPath(s.geometry) } });
    return { id: s.id };
  }
  let cmd: Command;
  try {
    cmd = booleanShapes(d, ids, op);
  } catch (e) {
    throw e instanceof BooleanError ? reject(e.message) : e;
  }
  exec(ctx, cmd);
  const add = cmd.type === "batch" ? cmd.commands.find((c) => c.type === "addShape") : undefined;
  return { id: add?.type === "addShape" ? add.shape.id : "" };
}

const CONTAINER_DESCRIPTION =
  "Behälter: { wallThickness (m oder Text, Rechteck auch { left, right, bottom, top }), open? (nur Rechteck, Oberseite offen), fill?: { material, level? (0…1, Standard 1, im Formkoordinatensystem), role? (none|heater|fixed), initialTemperature? }, emptyMaterial? (Leerraum, Standard Hintergrund; nicht bei open) }";

const L = (description: string, optional = false) =>
  ({ type: "number", quantity: "length", description, ...(optional ? { optional } : {}) }) as const;

// ------------------------------------------------------------------ Umrisse erkennen (Task_46)
const UV_POINT = {
  type: "array",
  items: { type: "number", min: 0, max: 1, description: "Bildanteil" },
  description: "Punkt [u, v] in Bildanteilen (u nach rechts, v nach unten, 0 … 1)",
} as const;
const UV_LIST = (description: string) =>
  ({ type: "array", optional: true, items: UV_POINT, description }) as const;
const UV_LISTS = (description: string) =>
  ({
    type: "array",
    optional: true,
    items: { type: "array", items: UV_POINT, description: "Punktfolge" },
    description,
  }) as const;

/** Punkte prüfen (je genau zwei Bildanteile) */
function uvList(v: unknown, name: string): UV[] {
  const pts = (v ?? []) as number[][];
  for (const [k, p] of pts.entries())
    if (p.length !== 2) throw new ApiError("invalid_params", `${name}[${k}]: [u, v] erwartet`, name);
  return pts as unknown as UV[];
}

// ------------------------------------------------------------------ Import (Task_44)
/** gemeinsame Parameter von shape.importSvg und shape.importOutlines */
const IMPORT_PARAMS = {
  placement: {
    type: "string",
    enum: ["fit", "trueSize", "reference"],
    optional: true,
    description:
      "Maßstab: fit = ins Gebiet einpassen (Standard, Rand margin), trueSize = wahre Größe aus der Datei, reference = ein Maß des Inhalts vorgeben",
  },
  margin: {
    type: "number",
    min: 0,
    max: 0.45,
    optional: true,
    description: "Rand beim Einpassen je Seite (Anteil, Standard 0,1)",
  },
  referenceAxis: {
    type: "string",
    enum: ["width", "height"],
    optional: true,
    description: "Bezugsmaß: Breite oder Höhe des Inhalts (Standard width)",
  },
  referenceLength: L("Bezugsmaß: wahre Länge dieser Ausdehnung", true),
  anchor: {
    type: "string",
    enum: ["center", "bottom"],
    optional: true,
    description: "Lage: Mitte des Gebiets (Standard) oder mittig auf dem Boden; x/y setzen die Mitte direkt",
  },
  x: L("Mitte des Inhalts x (statt anchor)", true),
  y: L("Mitte des Inhalts y (statt anchor)", true),
  simplify: L("Toleranz der Polygon-Vereinfachung (Standard ½ Zelle, 0 = aus); Kurven bleiben exakt", true),
  merge: {
    type: "boolean",
    optional: true,
    description: "Teile einer Gruppe zu einer Form vereinen (Standard true)",
  },
  strokeMode: {
    type: "string",
    enum: ["fill", "wall", "skip"],
    optional: true,
    description:
      "geschlossene Striche: fill = Fläche (Standard), wall = Wand der Strichbreite, skip = weglassen",
  },
  openStrokes: {
    type: "string",
    enum: ["wall", "skip"],
    optional: true,
    description: "offene Striche als Wand der Strichbreite oder weglassen (Standard)",
  },
  minArea: {
    type: "number",
    min: 0,
    optional: true,
    description: "kleinere Teile weglassen (m², Standard ¼ Zellfläche)",
  },
  groups: {
    type: "json",
    optional: true,
    description:
      "je Gruppenschlüssel (Füllfarbe #rrggbb bzw. group) { material?, role?, initialTemperature? (K oder Text), include? (false = weglassen) }; ohne Material gilt das der zuletzt gezeichneten Form",
  },
  dryRun: {
    type: "boolean",
    optional: true,
    description: "nur planen: Gruppen, Kennzahlen, Warnungen, Lage; nichts ändern",
  },
} as const satisfies ParamsSpec;

const IMPORT_RETURNS =
  "{ ids, groups: [{ key, label, outlines, material, include }], stats: { shapes, parts, holes, nodes, minWidth }, warnings: [{ code, count, detail? }], scale (m je Quelleinheit), bounds { x0, y0, x1, y1 } } (dryRun ohne ids)";

function groupsParam(raw: unknown): Record<string, GroupOptions> {
  if (raw === undefined) return {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    throw new ApiError("invalid_params", "groups: Objekt erwartet", "groups");
  const out: Record<string, GroupOptions> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v !== "object" || v === null || Array.isArray(v))
      throw new ApiError("invalid_params", `groups.${k}: Objekt erwartet`, `groups.${k}`);
    const g = v as Record<string, unknown>;
    out[k] = {
      ...(typeof g.material === "string" ? { material: g.material } : {}),
      ...(g.role !== undefined ? { role: g.role as Role } : {}),
      ...(g.initialTemperature !== undefined
        ? {
            initialTemperature: quantityParam(
              g.initialTemperature,
              "temperature",
              `groups.${k}.initialTemperature`,
            ),
          }
        : {}),
      ...(g.include === false ? { include: false } : {}),
    };
  }
  return out;
}

/** Umriss aus shape.importOutlines: Knoten wie bei Pfadformen, in Quellkoordinaten */
function outlineParam(raw: unknown, path: string): ImportOutline {
  const bad = (msg: string) => new ApiError("invalid_params", `${path}: ${msg}`, path);
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw bad("Objekt erwartet");
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.contours) || o.contours.length === 0)
    throw bad("contours: Liste von Konturen erwartet");
  const contours = o.contours.map((c, i) => {
    if (!Array.isArray(c) || c.length < 2) throw bad(`contours.${i}: mindestens 2 Knoten erwartet`);
    for (const n of c)
      if (!Array.isArray(n) || (n.length !== 2 && n.length !== 6) || !n.every((v) => Number.isFinite(v)))
        throw bad(`contours.${i}: Knoten [x, y] oder [x, y, ix, iy, ox, oy] erwartet`);
    return { cubics: segmentsOf(c as PathNode[]), closed: true };
  });
  const fillRule = o.fillRule === "nonzero" ? "nonzero" : "evenodd";
  return {
    contours,
    fillRule,
    fill: true,
    group: typeof o.group === "string" ? o.group : "a",
    ...(typeof o.name === "string" ? { name: o.name } : {}),
  };
}

// biome-ignore lint/suspicious/noExplicitAny: Parameter sind durch das Schema geprüft
function runImport(ctx: ApiContext, src: ImportSource, p: any) {
  const doc = ctx.host.doc();
  const placementMode = (p.placement as string | undefined) ?? "fit";
  let placement: Placement2;
  if (placementMode === "trueSize") placement = { mode: "trueSize" };
  else if (placementMode === "reference") {
    if (p.referenceLength === undefined)
      throw new ApiError(
        "invalid_params",
        "referenceLength: bei placement reference erforderlich",
        "referenceLength",
      );
    placement = { mode: "reference", axis: p.referenceAxis ?? "width", length: p.referenceLength };
  } else placement = { mode: "fit", margin: p.margin ?? 0.1 };
  const anchor: ImportOptions["anchor"] =
    p.x !== undefined || p.y !== undefined
      ? { x: p.x ?? doc.domain.width / 2, y: p.y ?? doc.domain.height / 2 }
      : ((p.anchor as "center" | "bottom" | undefined) ?? "center");
  let plan: ImportPlan;
  try {
    plan = planImport(doc, src, {
      placement,
      anchor,
      simplify: p.simplify ?? null,
      merge: p.merge ?? true,
      strokeMode: p.strokeMode ?? "fill",
      openStrokes: p.openStrokes ?? "skip",
      minArea: p.minArea ?? null,
      groups: groupsParam(p.groups),
    });
  } catch (e) {
    throw e instanceof ImportError ? reject(e.message) : e;
  }
  const summary = {
    groups: plan.groups.map((g) => ({
      key: g.key,
      label: g.label,
      outlines: g.outlines,
      material: g.material,
      include: g.include,
    })),
    stats: plan.stats,
    warnings: plan.warnings,
    scale: plan.scale,
    bounds: plan.bounds,
  };
  if (p.dryRun === true) return summary;
  if (plan.shapes.length === 0) throw reject("Nichts zu übernehmen: keine Flächen nach dem Import");
  const { command, ids } = importCommand(doc, plan);
  execChecked(ctx, command);
  return { ids, ...summary };
}

/** Sitzung mit Varianten (Task_50), sonst `unavailable` */
function sessionOf(host: ApiHost): ProjectSession {
  const s = host.session?.();
  if (!s) throw new ApiError("unavailable", "Varianten werden von dieser Anwendung nicht unterstützt");
  return s;
}

/** Wechsel der aktiven Variante: Feld und Zeit beginnen bei t = 0 (die Laufzeit übernimmt über `onSwitch`). */
function selectCaseApi(ctx: ApiContext, id: string): void {
  if (sessionOf(ctx.host).select(id)) ctx.timeReset(0);
}

/** Host mit Verlauf (Task_26), sonst `unavailable` */
function historyHost(host: ApiHost): Required<Pick<ApiHost, "historyInfo" | "historySeek" | "historyStep">> {
  if (!host.historyInfo || !host.historySeek || !host.historyStep)
    throw new ApiError("unavailable", "Verlauf wird von dieser Laufzeit nicht unterstützt");
  return host as Required<Pick<ApiHost, "historyInfo" | "historySeek" | "historyStep">>;
}

/** Varianten-IDs prüfen (Task_52); unbekannte → rejected */
function caseIds(s: ProjectSession, ids: unknown): string[] {
  const list = (ids as string[] | undefined) ?? s.project.cases.map((c) => c.id);
  for (const id of list)
    if (!s.project.cases.some((c) => c.id === id)) throw reject(`Variante „${id}“ gibt es nicht`);
  return list;
}

/** Ergebnis ohne große Daten (Bild, Feld, Zeitreihen), außer `full` */
function resultView(r: NonNullable<ProjectSession["project"]["cases"][number]["result"]>, full: boolean) {
  if (full) return structuredClone(r);
  const { image, temperature, fields, sensors, ...rest } = structuredClone(r);
  return {
    ...rest,
    sensors: sensors.map(({ series: _s, ...x }) => x),
    image: image
      ? {
          width: image.width,
          height: image.height,
          colormap: image.colormap,
          minK: image.minK,
          maxK: image.maxK,
        }
      : null,
    temperature: temperature
      ? { nx: temperature.nx, ny: temperature.ny, width: temperature.width, height: temperature.height }
      : null,
    // Task_84: weitere Ergebnisfelder nur mit Gitter und Gebiet (Daten mit full)
    ...(fields
      ? {
          fields: Object.fromEntries(
            Object.entries(fields).map(([k, f]) => [
              k,
              { nx: f.nx, ny: f.ny, width: f.width, height: f.height },
            ]),
          ),
        }
      : {}),
  };
}

const DIRECTIONS: readonly Direction[] = ["min", "max", "neutral"];
function directionsParam(v: unknown): Record<string, Direction> | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== "object" || v === null || Array.isArray(v))
    throw new ApiError(
      "invalid_params",
      "directions: Objekt { Zeilenschlüssel: min|max|neutral } erwartet",
      "directions",
    );
  for (const [k, d] of Object.entries(v))
    if (!(DIRECTIONS as readonly unknown[]).includes(d))
      throw new ApiError(
        "invalid_params",
        `directions.${k}: min, max oder neutral erwartet`,
        `directions.${k}`,
      );
  return { ...(v as Record<string, Direction>) };
}

/** Task_85: Auswahl prüfen (case.setCompare { choice }); Fehler mit Pfad */
function choiceParam(v: unknown) {
  try {
    return decodeCompareChoice(v, "choice");
  } catch (e) {
    if (e instanceof CompareChoiceError) throw reject(e.message);
    throw e;
  }
}

/** Task_85: Parameter groups/sensors der Vergleichstabelle */
const TABLE_FILTER_PARAMS = {
  groups: {
    type: "array",
    optional: true,
    items: { type: "string", enum: ROW_GROUPS, description: "Kennwert-Gruppe" },
    description: `Kennwert-Gruppen der Tabelle: ${ROW_GROUPS.join(", ")} (Standard: gespeicherte Auswahl, sonst alle)`,
  },
  sensors: {
    type: "array",
    optional: true,
    items: { type: "string", description: "Sensor-ID" },
    description: "Sensoren der Gruppe sensor (Standard: gespeicherte Auswahl, sonst alle)",
  },
} as const;

function compareEntries(s: ProjectSession) {
  const settings = runSettingsOf(s.project);
  return s.project.cases.map((c) => ({
    id: c.id,
    name: c.name,
    status: resultStatus(c, settings),
    ...(c.result ? { result: c.result } : {}),
  }));
}

export const COMMANDS: readonly CommandDef[] = [
  // ------------------------------------------------------------------ Szene
  {
    name: "scene.get",
    group: "scene",
    summary:
      "Liefert das aktuelle Szenendokument (JSON-Format v1, SI-Einheiten, siehe docs/scene-format.md).",
    params: {},
    returns: "Szenendokument",
    example: {},
    run: ({ host }) => structuredClone(host.doc()),
  },
  {
    name: "scene.load",
    group: "scene",
    summary:
      "Lädt eine Szene (prüft und migriert sie wie eine Datei), leert die Historie und setzt Feld und Zeit auf t = 0. Im CPU-Modus wird ein feines Gitter auf 128 Zellen heruntergerechnet.",
    params: {
      scene: {
        type: "json",
        description: "Szenendatei ({ format, version, scene }) oder Szenendokument (JSON-Format v1)",
      },
    },
    returns: "{ name, grid } der geladenen Szene",
    example: {
      scene: {
        name: "Leer",
        domain: { width: 0.1, height: 0.1 },
        grid: { nx: 32, ny: 32 },
        initialTemperature: 293.15,
        background: { material: "air" },
        boundary: {
          west: { type: "adiabatic" },
          east: { type: "adiabatic" },
          south: { type: "adiabatic" },
          north: { type: "adiabatic" },
        },
        materials: { air: { name: "Luft", k: 0.026, rho: 1.2, cp: 1005, phase: "fluid" } },
        shapes: [],
      },
    },
    run: (ctx, p) => {
      let doc: SceneDocument;
      try {
        // Szenendatei ({ format, version, scene }) oder bloßes Dokument
        const raw = p.scene as Record<string, unknown> | null;
        const isFile = typeof raw === "object" && raw !== null && "format" in raw;
        doc = parseScene(isFile ? JSON.stringify(raw) : serializeScene(raw as unknown as SceneDocument));
      } catch (e) {
        throw new ApiError("invalid_params", `scene: ${(e as Error).message}`, "scene");
      }
      const loaded = ctx.host.load(doc);
      ctx.timeReset(0);
      return { name: loaded.name, grid: { ...loaded.grid } };
    },
  },
  // ------------------------------------------------------------------ Projekt und Varianten (Task_50)
  {
    name: "case.list",
    group: "project",
    summary:
      "Listet die Varianten (Fälle) des Projekts in Leistenreihenfolge mit ID, Name, Notiz, Ursprungsvariante (basedOn) und Herkunft; dazu die aktive Variante. Alle übrigen Kommandos wirken auf die aktive Variante.",
    params: {},
    returns:
      "{ active, cases: [{ id, name, note, basedOn, origin, active }] } (basedOn/origin null, wenn nicht gesetzt)",
    example: {},
    run: ({ host }) => {
      const p = sessionOf(host).project;
      return {
        active: p.active,
        cases: p.cases.map((c) => ({
          id: c.id,
          name: c.name,
          note: c.note,
          basedOn: c.basedOn ?? null,
          origin: c.origin ? structuredClone(c.origin) : null,
          active: c.id === p.active,
        })),
      };
    },
  },
  {
    name: "case.add",
    group: "project",
    summary:
      "Legt eine Variante an: Kopie einer Variante (from, Standard: die aktive; behält die IDs von Formen, Sensoren und Objekten, basedOn = from) oder mit empty eine leere Szene mit deren Einstellungen (Gebiet, Gitter, Ränder, Materialien). Neue Varianten stehen am Ende der Leiste; mit select (Standard) wird sie aktiv und die Simulation beginnt für sie bei t = 0.",
    params: {
      from: { type: "string", optional: true, description: "ID der Vorlage (Standard: aktive Variante)" },
      empty: { type: "boolean", optional: true, description: "leer statt Kopie (ohne basedOn)" },
      name: {
        type: "string",
        optional: true,
        description: "Name (Standard: nächster freier Buchstabe A, B, C …)",
      },
      note: { type: "string", optional: true, description: "Notiz (Freitext)" },
      select: { type: "boolean", optional: true, description: "neue Variante aktiv setzen (Standard true)" },
    },
    returns: "{ id, name } der neuen Variante",
    example: { from: "C1", name: "dicker", note: "Wand 2 cm" },
    run: (ctx, p) => {
      const s = sessionOf(ctx.host);
      const id = s.addCase({ from: p.from, empty: p.empty === true, name: p.name, note: p.note });
      if (p.select !== false) selectCaseApi(ctx, id);
      const c = s.project.cases.find((x) => x.id === id);
      return { id, name: c?.name ?? id };
    },
  },
  {
    name: "case.select",
    group: "project",
    summary:
      "Wechselt die aktive Variante. Ihre Szene geht in die Laufzeit, Feld, Zeit, Sensorverlauf und Verlauf beginnen bei t = 0 (Undo-Historien bleiben je Variante erhalten). Keine Wirkung, wenn sie schon aktiv ist.",
    params: { id: { type: "string", description: "ID der Variante" } },
    returns: "{ id, name } der aktiven Variante",
    example: { id: "C2" },
    run: (ctx, p) => {
      selectCaseApi(ctx, p.id);
      const c = sessionOf(ctx.host).project.cases.find((x) => x.id === p.id);
      return { id: p.id, name: c?.name ?? p.id };
    },
  },
  {
    name: "case.rename",
    group: "project",
    summary: "Benennt eine Variante um (Name nicht leer).",
    params: {
      id: { type: "string", description: "ID der Variante" },
      name: { type: "string", description: "neuer Name" },
    },
    returns: "true",
    example: { id: "C2", name: "dicker" },
    run: (ctx, p) => {
      sessionOf(ctx.host).rename(p.id, p.name);
      return true;
    },
  },
  {
    name: "case.setNote",
    group: "project",
    summary: "Setzt die Notiz (Freitext) einer Variante; leerer Text entfernt sie.",
    params: {
      id: { type: "string", description: "ID der Variante" },
      note: { type: "string", description: "Notiz" },
    },
    returns: "true",
    example: { id: "C2", note: "Wand 2 cm statt 1 cm" },
    run: (ctx, p) => {
      sessionOf(ctx.host).setNote(p.id, p.note);
      return true;
    },
  },
  {
    name: "case.move",
    group: "project",
    summary: "Verschiebt eine Variante in der Leiste an die Position index (0 = vorn, wird begrenzt).",
    params: {
      id: { type: "string", description: "ID der Variante" },
      index: { type: "number", integer: true, min: 0, description: "Zielposition (0 = vorn)" },
    },
    returns: "Liste der IDs in neuer Reihenfolge",
    example: { id: "C2", index: 0 },
    run: (ctx, p) => {
      const s = sessionOf(ctx.host);
      s.move(p.id, p.index);
      return s.project.cases.map((c) => c.id);
    },
  },
  {
    name: "case.delete",
    group: "project",
    summary:
      "Löscht eine Variante (die letzte bleibt). Varianten, die auf ihr beruhen, erhalten ihre Ursprungsvariante als basedOn (bzw. keines). War sie aktiv, wird die rechte Nachbarin aktiv (sonst die linke) und beginnt bei t = 0.",
    params: { id: { type: "string", description: "ID der Variante" } },
    returns: "{ active } nach dem Löschen",
    example: { id: "C2" },
    run: (ctx, p) => {
      const s = sessionOf(ctx.host);
      const before = s.activeId;
      s.remove(p.id);
      if (s.activeId !== before) ctx.timeReset(0);
      return { active: s.activeId };
    },
  },
  {
    name: "case.diff",
    group: "project",
    summary:
      "Unterschied zweier Varianten über die stabilen IDs (Task_51): je Form neu/entfernt/geändert mit den Merkmalen verschoben (Δx, Δy in m), gedreht (Δ in rad), Geometrie, Material, Rolle, Reihenfolge und übrigen Eigenschaften (alt → neu), dazu Sensoren, Szenenwerte (Gebiet, Gitter, Ränder, Hintergrund, Materialwerte, Strömung/Strahlung/Sonne …) und weitere Objekte. Toleranzfrei: gespeicherte Zahlen gleich oder nicht. Standard: die aktive Variante gegen ihre Ursprungsvariante.",
    params: {
      from: {
        type: "string",
        optional: true,
        description: "ID der Bezugsvariante (Standard: Ursprungsvariante basedOn von to)",
      },
      to: { type: "string", optional: true, description: "ID der verglichenen Variante (Standard: aktive)" },
    },
    returns:
      "{ from: {id, name}, to: {id, name}, count, shapes: [{ id, name, status, changes }], sensors, scene: [{ field, from, to }], objects } – nicht gesetzte Werte als null; Format in docs/project-format.md, „Diff“",
    example: { from: "C1", to: "C2" },
    run: ({ host }, p) => {
      const pr = sessionOf(host).project;
      const caseOf = (id: string, what: string) => {
        const c = pr.cases.find((x) => x.id === id);
        if (!c) throw new ApiError("rejected", `Variante „${id}“ gibt es nicht`, what);
        return c;
      };
      const to = caseOf(p.to ?? pr.active, "to");
      const fromId = p.from ?? to.basedOn;
      if (!fromId) throw reject(`Variante „${to.name}“ hat keine Ursprungsvariante; from angeben`);
      const from = caseOf(fromId, "from");
      const d = diffScenes(from.scene, to.scene);
      const count = d.shapes.length + d.sensors.length + d.scene.length + d.objects.length;
      return JSON.parse(
        JSON.stringify(
          { from: { id: from.id, name: from.name }, to: { id: to.id, name: to.name }, count, ...d },
          (_k, v) => (v === undefined ? null : v),
        ),
      );
    },
  },
  {
    name: "case.revert",
    group: "project",
    edit: true,
    summary:
      "Setzt Körper der aktiven Variante auf ihren Stand in der Ursprungsvariante zurück (Task_51): Lage, Drehung und Geometrie (scope all: zusätzlich Name, Material, Rolle, Anfangstemperatur, Behälter, Sonne); dort vorhandene, hier gelöschte Körper werden an ihrer alten Stelle wiederhergestellt, fehlende Materialien kommen mit. Ein Schritt der Historie. Gesperrte Körper werden abgelehnt, außer mit force (die Sperre bleibt).",
    params: {
      ids: { type: "array", items: { type: "string", description: "ID" }, description: "IDs der Körper" },
      scope: {
        type: "string",
        enum: ["geometry", "all"],
        optional: true,
        description: "geometry = Lage, Drehung, Geometrie (Standard); all = auch Material, Rolle usw.",
      },
      from: {
        type: "string",
        optional: true,
        description: "ID der Bezugsvariante (Standard: Ursprungsvariante der aktiven)",
      },
      force: { type: "boolean", optional: true, description: "gesperrte Körper trotzdem zurücksetzen" },
    },
    returns:
      "{ reverted, restored, unchanged, notInOrigin, conflict } – IDs je Ergebnis (notInOrigin: neue Körper, conflict: ID anderweitig belegt)",
    example: { ids: ["rect-1"], from: "C2" },
    run: (ctx, p) => {
      const pr = sessionOf(ctx.host).project;
      const active = pr.cases.find((c) => c.id === pr.active);
      const fromId = (p.from as string | undefined) ?? active?.basedOn;
      if (!fromId) throw reject("Die aktive Variante hat keine Ursprungsvariante; from angeben");
      const base = pr.cases.find((c) => c.id === fromId);
      if (!base) throw new ApiError("rejected", `Variante „${fromId}“ gibt es nicht`, "from");
      const doc = ctx.host.doc();
      const ids = p.ids as string[];
      for (const id of ids)
        if (!doc.shapes.some((s) => s.id === id) && !base.scene.shapes.some((s) => s.id === id))
          throw reject(`Form „${id}“ gibt es weder in der aktiven noch in der Bezugsvariante`);
      const r = revertShapes(base.scene, doc, ids, { scope: p.scope ?? "geometry", force: p.force === true });
      const first = r.locked[0];
      if (first !== undefined) {
        const s = doc.shapes.find((x) => x.id === first) as Shape;
        const o = base.scene.shapes.find((x) => x.id === first) as Shape;
        throw lockedError(s, lockViolation(s, { geometry: o.geometry, transform: o.transform }) ?? "size");
      }
      if (r.command) execChecked(ctx, r.command);
      return {
        reverted: r.reverted,
        restored: r.restored,
        unchanged: r.unchanged,
        notInOrigin: r.notInOrigin,
        conflict: r.conflict,
      };
    },
  },
  {
    name: "case.setRunSettings",
    group: "project",
    summary:
      "Lauf-Einstellungen des Projekts (Task_52) für case.run: stationär lösen (steady) oder eine simulierte Dauer rechnen (duration), Genauigkeitsmodus. Gelten für alle Varianten; vorhandene Ergebnisse mit anderen Einstellungen gelten danach als veraltet.",
    params: {
      kind: { type: "string", enum: ["steady", "duration"], description: "Art des Laufs" },
      duration: {
        type: "number",
        quantity: "time",
        optional: true,
        description: "simulierte Dauer (nur bei duration, > 0)",
      },
      mode: {
        type: "string",
        enum: ["interactive", "accurate"],
        optional: true,
        description: "Genauigkeitsmodus (Standard interactive)",
      },
    },
    returns: "{ kind, duration?, mode }",
    example: { kind: "duration", duration: 60, mode: "interactive" },
    run: ({ host }, p) => {
      const s = sessionOf(host);
      let run: ReturnType<typeof decodeRunSettings>;
      try {
        run = decodeRunSettings({
          kind: p.kind,
          ...(p.duration !== undefined ? { duration: p.duration } : {}),
          mode: p.mode ?? "interactive",
        });
      } catch (e) {
        throw reject((e as Error).message);
      }
      s.setRunSettings(run);
      return { ...run };
    },
  },
  {
    name: "case.run",
    group: "project",
    summary:
      "Rechnet Varianten nacheinander mit den Lauf-Einstellungen (case.setRunSettings) und hält je Variante das Ergebnis fest (Kennwerte, Sensoren, Bilanz, Ampel, Feldbild, reduziertes Temperaturfeld und – soweit die Laufzeit sie liefert – reduzierte Felder weiterer Größen: Energie, |u|, ω, Markierung, Feuchte; gespeichert in der Projektdatei). Ohne ids/all: die aktive Variante. Aktuelle Ergebnisse werden übersprungen (force rechnet neu). Danach ist die vorher aktive Variante wieder aktiv (t = 0). Abgelehnt, solange ein Lauf läuft (case.cancel bricht ab).",
    params: {
      ids: {
        type: "array",
        items: { type: "string", description: "ID der Variante" },
        optional: true,
        description: "Varianten in dieser Reihenfolge",
      },
      all: { type: "boolean", optional: true, description: "alle Varianten in Leistenreihenfolge" },
      force: { type: "boolean", optional: true, description: "auch aktuelle Ergebnisse neu rechnen" },
    },
    returns: "{ cases: [{ id, status: computed|skipped|failed|cancelled, error? }], active }",
    example: { ids: ["C2"] },
    run: (ctx, p) => {
      const s = sessionOf(ctx.host);
      if (!ctx.host.readField)
        throw new ApiError(
          "unavailable",
          "Ergebnisse je Variante werden von dieser Laufzeit nicht unterstützt",
        );
      if (caseRunActive(ctx.host)) throw reject("Es läuft bereits eine Rechnung der Varianten");
      if (optimizeActive(ctx.host)) throw reject("Es läuft eine Optimierung (optimize.cancel bricht ab)");
      const ids = p.all === true ? caseIds(s, undefined) : p.ids ? caseIds(s, p.ids) : [s.project.active];
      return runCases(ctx, ids, { force: p.force === true });
    },
  },
  {
    name: "case.cancel",
    group: "project",
    summary:
      "Bricht einen laufenden case.run ab: die gerade gerechnete Variante wird nicht festgehalten, die übrigen werden übersprungen (status cancelled).",
    params: {},
    returns: "{ cancelled } (false, wenn nichts lief)",
    example: {},
    run: ({ host }) => ({ cancelled: cancelCaseRun(host) }),
  },
  {
    name: "case.results",
    group: "project",
    summary:
      "Festgehaltene Ergebnisse der Varianten mit Status current (passt zu Szene und Lauf-Einstellungen), stale (veraltet) oder missing. Ohne full ohne Feldbild, Temperaturfeld, weitere Felder (fields: nur Gitter und Gebiet) und Zeitreihen.",
    params: {
      ids: {
        type: "array",
        items: { type: "string", description: "ID der Variante" },
        optional: true,
        description: "Varianten (Standard: alle)",
      },
      full: {
        type: "boolean",
        optional: true,
        description: "mit Feldbild (PNG Base64), Temperaturfeld (Float32 Base64) und Zeitreihen",
      },
    },
    returns:
      "{ run, cases: [{ id, name, status, result }] } (result: CaseResult wie in docs/project-format.md oder null)",
    example: {},
    run: ({ host }, p) => {
      const s = sessionOf(host);
      const ids = caseIds(s, p.ids);
      const settings = runSettingsOf(s.project);
      return {
        run: { ...settings },
        cases: ids.map((id) => {
          const c = s.project.cases.find((x) => x.id === id) as (typeof s.project.cases)[number];
          return {
            id,
            name: c.name,
            status: resultStatus(c, settings),
            result: c.result ? resultView(c.result, p.full === true) : null,
          };
        }),
      };
    },
  },
  {
    name: "case.compare",
    group: "project",
    summary:
      "Vergleichstabelle der Varianten (Task_52): Zeilen = Kennwerte (Feld, Körper, Sensoren, Bilanz, Kennzahlen; Schlüssel wie field.max, body.<id>.max, sensor.<id>), Spalten = Varianten mit Wert, Δ und Δ relativ zur Bezugsvariante (Bezugswert 0 → rel null) und bestem Wert je Richtung (min/max; neutral ohne). Mit difference zusätzlich das Differenzfeld T_Variante − T_Bezug (nur bei gleichem Gebiet; verschiedene Gitter auf das gröbere gemittelt). Ohne reference/directions gelten die gespeicherten Einstellungen (case.setCompare).",
    params: {
      reference: {
        type: "string",
        optional: true,
        description: "Bezugsvariante (Standard: gespeicherte, sonst erste)",
      },
      ids: {
        type: "array",
        items: { type: "string", description: "ID der Variante" },
        optional: true,
        description: "gezeigte Varianten in dieser Reihenfolge (Standard: alle)",
      },
      directions: {
        type: "json",
        optional: true,
        description: 'Richtung je Zeilenschlüssel { "field.max": "min" } (min, max, neutral)',
      },
      ...TABLE_FILTER_PARAMS,
      difference: { type: "string", optional: true, description: "Variante für das Differenzfeld" },
      format: {
        type: "string",
        enum: ["json", "csv"],
        optional: true,
        description: "json (Standard) oder csv (SI)",
      },
    },
    returns:
      "json: { reference, cases: [{ id, name, status, accuracy, reference }], rows: [{ key, group, name, stat, quantity, direction, cells: [{ id, value, delta, rel, best }], best }], difference: { ok, nx, ny, width, height, maxAbs, data (Float32 Base64) } | { ok: false, reason } | null }; csv: Text",
    example: { reference: "C1", directions: { "field.max": "min" } },
    run: ({ host }, p) => {
      const s = sessionOf(host);
      const ids = p.ids ? caseIds(s, p.ids) : undefined;
      if (p.reference !== undefined) caseIds(s, [p.reference]);
      const stored = s.project.compare ?? {};
      const reference = (p.reference as string | undefined) ?? stored.reference;
      const directions = directionsParam(p.directions) ?? stored.directions;
      const filter = choiceTableFilter(stored.choice);
      const groups = (p.groups as RowGroup[] | undefined) ?? filter.groups;
      const sensors = (p.sensors as string[] | undefined) ?? filter.sensors;
      const t = compareTable(compareEntries(s), {
        ...(reference !== undefined ? { reference } : {}),
        ...(ids ? { ids } : {}),
        ...(directions ? { directions } : {}),
        ...(groups ? { groups } : {}),
        ...(sensors ? { sensors } : {}),
      });
      if (p.format === "csv")
        return compareCsv(t, { caseName: (id) => s.project.cases.find((c) => c.id === id)?.name ?? id });
      let difference: unknown = null;
      if (p.difference !== undefined) {
        caseIds(s, [p.difference]);
        const a = s.project.cases.find((c) => c.id === p.difference)?.result;
        const b = s.project.cases.find((c) => c.id === t.reference)?.result;
        const fa = a ? resultField(a) : null;
        const fb = b ? resultField(b) : null;
        if (!fa || !fb) difference = { ok: false, reason: "missing" };
        else {
          const d = differenceField(fa, fb);
          difference = d.ok
            ? {
                ok: true,
                nx: d.field.nx,
                ny: d.field.ny,
                width: d.field.width,
                height: d.field.height,
                maxAbs: d.maxAbs,
                data: encodeFieldData(d.field.data),
              }
            : d;
        }
      }
      return { ...t, difference };
    },
  },
  {
    name: "case.setCompare",
    group: "project",
    summary:
      "Speichert die Einstellungen der Vergleichsansicht im Projekt: Bezugsvariante, Richtung je Kennwert (min = kleiner ist besser, max = größer ist besser, neutral) und seit Task_85 die Auswahl für Vergleichsansicht und Vergleichsbericht (choice: Varianten, Bildgrößen, Sensoren, Kennwert-Gruppen). Leere Angaben entfernen sie.",
    params: {
      reference: { type: "string", optional: true, description: "Bezugsvariante" },
      directions: { type: "json", optional: true, description: "{ Zeilenschlüssel: min|max|neutral }" },
      choice: {
        type: "json",
        optional: true,
        description:
          "{ cases?: [IDs], fields?: [temperature|energy|speed|vorticity|marker|humidity|mixingRatio|dewPoint], sensors?: [IDs], groups?: [field|body|sensor|balance|metric] } – fehlende Felder = Standard (alle Varianten, Temperatur, alle Sensoren, alle Gruppen)",
      },
    },
    returns: "{ reference?, directions?, choice? }",
    example: { reference: "C1", directions: { "field.max": "min" } },
    run: ({ host }, p) => {
      const s = sessionOf(host);
      if (p.reference !== undefined) caseIds(s, [p.reference]);
      const directions = directionsParam(p.directions);
      const choice = p.choice === undefined ? undefined : choiceParam(p.choice);
      s.setCompare({
        ...(p.reference !== undefined ? { reference: p.reference as string } : {}),
        ...(directions ? { directions } : {}),
        ...(choice ? { choice } : {}),
      });
      return structuredClone(s.project.compare ?? {});
    },
  },
  {
    name: "case.applyColorScales",
    group: "project",
    summary:
      "Überträgt die festen Farbskalen (scene.colorScales, je Größe; view.set { scales }) einer Variante auf andere Varianten (Task_84): die Skalen der Ziele werden ersetzt, auch entfernt, wenn die Vorlage für eine Größe keine feste Skala hat. Je geänderter Variante ein Schritt in deren Historie (edit.undo in dieser Variante nimmt ihn zurück). Neue Varianten (case.add, auch leer, und erzeugte Schnitte) übernehmen die Skalen ihrer Vorlage ohnehin.",
    params: {
      from: { type: "string", optional: true, description: "Vorlage (Standard: aktive Variante)" },
      to: {
        type: "array",
        items: { type: "string", description: "ID der Variante" },
        optional: true,
        description: "Ziele (Standard: alle übrigen Varianten)",
      },
    },
    returns: "{ from, changed: IDs der geänderten Varianten }",
    example: { from: "C1" },
    run: ({ host }, p) => {
      const s = sessionOf(host);
      const from = (p.from as string | undefined) ?? s.activeId;
      caseIds(s, [from]);
      const to = p.to !== undefined ? caseIds(s, p.to) : undefined;
      const changed = s.applyColorScales({ from, ...(to ? { to } : {}) });
      return { from, changed };
    },
  },
  {
    name: "optimize.run",
    group: "project",
    summary:
      "Optimiert bzw. studiert eine Ausgangsvariante (Task_55): Stellgrößen (variables: { target, lo, hi, step?, start?, levels? }; target z. B. { kind: x|y, shapes }, { kind: width|height|rotation|scale|power|temperature|wall|fillLevel, shape }, { kind: material, shapes, options }, { kind: boundary, side, field: h|Tinf|T }, { kind: materialValue, material, field: k|rho|cp|emissivity }), Zielgröße als Zeile der Vergleichstabelle (objective: { key, sense: min|max|target, target? }) und Nebenbedingungen ({ key, op: <=|>=, limit }). Jeder Punkt wird wie case.run mit den Lauf-Einstellungen gerechnet (Hilfsvariante, danach entfernt). method optimize: Brent (1 Größe) bzw. Mustersuche mit Ersatzmodell (2–6), Auswahllisten aufgezählt; study: volles Raster (1–3 Größen). Wartet bis zum Ende; optimize.cancel bricht ab.",
    params: {
      method: {
        type: "string",
        enum: ["optimize", "study"],
        optional: true,
        description: "Standard optimize",
      },
      base: { type: "string", optional: true, description: "Ausgangsvariante (Standard: aktive)" },
      variables: {
        type: "array",
        items: { type: "json", description: "{ target, lo, hi, step?, start?, levels? } (SI)" },
        description: "1–6 Stellgrößen (Studie: 1–3)",
      },
      objective: { type: "json", description: "{ key, sense: min|max|target, target? }" },
      constraints: {
        type: "array",
        items: { type: "json", description: "{ key, op: <=|>=, limit }" },
        optional: true,
        description: "Nebenbedingungen",
      },
      budget: { type: "number", integer: true, min: 1, optional: true, description: "Zahl der Auswertungen" },
      restarts: {
        type: "number",
        integer: true,
        min: 0,
        optional: true,
        description: "Neustarts (2–6 Größen)",
      },
      maxEvaluations: {
        type: "number",
        integer: true,
        min: 1,
        optional: true,
        description: "Obergrenze der Studie (Standard 200, höchstens 1000)",
      },
      countRed: { type: "boolean", optional: true, description: "rote Genauigkeitsampel trotzdem werten" },
      tolF: {
        type: "number",
        min: 0,
        optional: true,
        description: "Abbruch, wenn alle Nachbarn um weniger besser sind",
      },
      resume: {
        type: "boolean",
        optional: true,
        description: "mit dem Speicher des letzten Laufs fortsetzen",
      },
    },
    returns:
      "{ running, method, base, variables: [{ label, unit, kind, lo, hi, resolution, steps, options? }], objective, constraints, budget, evaluations: [{ n, x, value, constraints, feasible, invalid, reason?, level, phase, bestSoFar, combo? }], best, reason: resolution|budget|cancelled|flat|infeasible, diagnosis: [{ resolution, deltaF, curvature, uncertainty, gridLimited }], epsilon, warnings, error }",
    example: {
      variables: [{ target: { kind: "x", shapes: ["rect-1"] }, lo: 0.03, hi: 0.17 }],
      objective: { key: "field.max", sense: "min" },
      budget: 8,
    },
    run: (ctx, p) => {
      const variables = p.variables as unknown[];
      if (variables.length === 0)
        throw new ApiError("invalid_params", "mindestens eine Stellgröße", "variables");
      variables.forEach((v, i) => {
        if (!v || typeof v !== "object" || Array.isArray(v))
          throw new ApiError("invalid_params", "Stellgröße: { target, lo, hi }", `variables[${i}]`);
        const t = (v as { target?: unknown }).target;
        if (!t || typeof t !== "object")
          throw new ApiError("invalid_params", "Ziel fehlt", `variables[${i}].target`);
        const kind = (t as { kind?: unknown }).kind;
        if (
          kind !== "material" &&
          (!Number.isFinite((v as { lo?: unknown }).lo) || !Number.isFinite((v as { hi?: unknown }).hi))
        )
          throw new ApiError("invalid_params", "Grenzen lo und hi fehlen", `variables[${i}]`);
      });
      if (!p.objective || typeof p.objective !== "object")
        throw new ApiError("invalid_params", "Zielgröße fehlt", "objective");
      return runOptimize(ctx, p as unknown as OptimizeInput);
    },
  },
  {
    name: "optimize.status",
    group: "project",
    summary:
      "Stand des laufenden bzw. letzten Optimierungslaufs mit Protokoll (je Auswertung: Stellgrößen, Wert, Nebenbedingungen, Ampel, Phase, bester bisher) und Diagnose; null ohne Lauf.",
    params: {},
    returns: "Stand wie optimize.run bzw. null",
    example: {},
    run: ({ host }) => optimizeState(host),
  },
  {
    name: "optimize.cancel",
    group: "project",
    summary:
      "Bricht eine laufende Optimierung bzw. Studie ab; die laufende Auswertung zählt nicht, das Ergebnis ist der beste der gerechneten Punkte (reason cancelled).",
    params: {},
    returns: "{ cancelled } (false, wenn nichts lief)",
    example: {},
    run: ({ host }) => ({ cancelled: cancelOptimize(host) }),
  },
  {
    name: "optimize.adopt",
    group: "project",
    summary:
      "Übernimmt Auswertungen des letzten Laufs als neue Varianten (Kopie der Ausgangsvariante mit den Stellgrößen, Name aus den Stellgrößen, Notiz mit Zielwert, Ergebnis der besten 16 Auswertungen inklusive, Herkunft optimize). Ohne evaluations/count: der beste Punkt; count: die besten N gültigen; ohne Lauf: nichts. Die aktive Variante bleibt.",
    params: {
      evaluations: {
        type: "array",
        items: { type: "number", integer: true, min: 1, description: "Nummer der Auswertung" },
        optional: true,
        description: "Nummern aus dem Protokoll",
      },
      count: { type: "number", integer: true, min: 1, optional: true, description: "die besten N gültigen" },
      name: {
        type: "string",
        optional: true,
        description: "Name (nur bei einer Variante; Standard aus den Stellgrößen)",
      },
    },
    returns: "{ cases: [{ id, name, evaluation }] }",
    example: {},
    run: ({ host }, p) =>
      adoptOptimize(host, {
        ...(p.evaluations ? { evaluations: p.evaluations as number[] } : {}),
        ...(typeof p.count === "number" ? { count: p.count } : {}),
        ...(typeof p.name === "string" ? { name: p.name } : {}),
      }),
  },
  {
    name: "project.get",
    group: "project",
    summary:
      "Liefert das Projekt als Projektdatei (format heat2d-project, Version 1, siehe docs/project-format.md) mit allen Varianten und ihren Szenen.",
    params: {},
    returns: "Projektdatei als JSON",
    example: {},
    run: ({ host }) => JSON.parse(serializeProject(sessionOf(host).project)),
  },
  {
    name: "project.load",
    group: "project",
    summary:
      "Lädt ein Projekt (Projektdatei, prüft und migriert jede Szene) oder eine Szenendatei (wird ein Projekt mit einer Variante). Ersetzt alle Varianten und Historien; die aktive Variante beginnt bei t = 0. Im CPU-Modus werden feine Gitter heruntergerechnet.",
    params: {
      project: {
        type: "json",
        description: 'Projektdatei ({ format: "heat2d-project", … }) oder Szenendatei',
      },
    },
    returns: "{ name, cases, active } (cases = Anzahl der Varianten)",
    example: {
      project: {
        format: "heat2d-scene",
        version: 1,
        units: SCENE_UNITS,
        scene: {
          name: "Leer",
          domain: { width: 0.1, height: 0.1 },
          grid: { nx: 32, ny: 32 },
          initialTemperature: 293.15,
          background: { material: "air" },
          boundary: {
            west: { type: "adiabatic" },
            east: { type: "adiabatic" },
            south: { type: "adiabatic" },
            north: { type: "adiabatic" },
          },
          materials: { air: { name: "Luft", k: 0.026, rho: 1.2, cp: 1005, phase: "fluid" } },
          shapes: [],
        },
      },
    },
    run: (ctx, p) => {
      const s = sessionOf(ctx.host);
      let project: ReturnType<typeof parseProjectOrScene>;
      try {
        project = parseProjectOrScene(JSON.stringify(p.project));
      } catch (e) {
        throw new ApiError("invalid_params", `project: ${(e as Error).message}`, "project");
      }
      let loaded: Project;
      if (ctx.host.loadProject) loaded = ctx.host.loadProject(project);
      else {
        s.loadProject(project);
        loaded = s.project;
      }
      ctx.timeReset(0);
      return { name: loaded.name, cases: loaded.cases.length, active: loaded.active };
    },
  },
  {
    name: "scene.update",
    group: "scene",
    edit: true,
    summary:
      "Ändert Eigenschaften der Szene: name, domain, grid, initialTemperature, depth, background, boundary (je Seite), flow (mit flow.tracer.diffusivity für die Markierung, flow.humidity {ambient 0…1, pressure Pa, diffusivity m²/s, buoyancy} für die Luftfeuchte und flow.boundary.<Seite>.temperature (K)/humidity (0…1) für den Zustand einströmender Luft an inlet/outlet), radiation, sun, gravity (null schaltet aus bzw. setzt gravity auf den Standard zurück). Werte in SI wie im Szenenformat.",
    params: { changes: { type: "json", description: "Änderungen (Felder wie im Szenenformat)" } },
    returns: "true",
    example: { changes: { grid: { nx: 128, ny: 64 } } },
    run: (ctx, p) => {
      if (typeof p.changes !== "object" || p.changes === null || Array.isArray(p.changes))
        throw new ApiError("invalid_params", "changes: Objekt erwartet", "changes");
      exec(ctx, { type: "updateScene", changes: p.changes as SceneChanges });
      return true;
    },
  },
  {
    name: "scene.setGravity",
    group: "scene",
    edit: true,
    summary:
      "Setzt die Schwerkraft für den Auftrieb (Task_32): gleichförmig mit Winkel (0 = nach −y, gegen den Uhrzeigersinn) oder radial zum Zentrum (x, y) mit konstantem Betrag. Betrag aus magnitude, sonst aus preset (earth 9,80665, moon 1,62, mars 3,71, zero 0 m/s²), sonst bleibt der bisherige. Gibt die neue Schwerkraft zurück.",
    params: {
      kind: {
        type: "string",
        enum: ["uniform", "radial"],
        optional: true,
        description: "Art (Standard uniform)",
      },
      preset: {
        type: "string",
        enum: GRAVITY_PRESETS.map((g) => g.id),
        optional: true,
        description: "Voreinstellung des Betrags",
      },
      magnitude: { type: "number", min: 0, optional: true, description: "Betrag |g| in m/s² (0 = aus)" },
      angle: {
        type: "number",
        quantity: "angle",
        optional: true,
        description: "Richtung (uniform), Standard 0",
      },
      x: { type: "number", quantity: "length", optional: true, description: "Zentrum x (radial, nötig)" },
      y: { type: "number", quantity: "length", optional: true, description: "Zentrum y (radial, nötig)" },
    },
    returns: "Gravity",
    example: { preset: "moon", angle: "30 deg" },
    run: (ctx, p) => {
      const magnitude =
        (p.magnitude as number | undefined) ??
        GRAVITY_PRESETS.find((g) => g.id === p.preset)?.magnitude ??
        sceneGravity(ctx.host.doc()).magnitude;
      let gravity: Gravity;
      if (p.kind === "radial") {
        for (const k of ["x", "y"])
          if (p[k] === undefined) throw new ApiError("invalid_params", `${k}: Zentrum fehlt (radial)`, k);
        gravity = { kind: "radial", magnitude, x: p.x as number, y: p.y as number };
      } else gravity = { kind: "uniform", magnitude, angle: (p.angle as number | undefined) ?? 0 };
      execChecked(ctx, { type: "updateScene", changes: { gravity } });
      return gravity;
    },
  },
  {
    name: "scene.setBoundary",
    group: "scene",
    edit: true,
    summary:
      "Setzt die Randbedingung einer Seite: adiabatic, dirichlet (T, optional profile), neumann (qIn, positiv = Heizen) oder robin (h, Tinf).",
    params: {
      side: { type: "string", enum: SIDES, description: "Seite" },
      type: { type: "string", enum: ["adiabatic", "dirichlet", "neumann", "robin"], description: "Randtyp" },
      T: {
        type: "number",
        quantity: "temperature",
        optional: true,
        description: "Wandtemperatur (dirichlet)",
      },
      profile: {
        type: "json",
        optional: true,
        description:
          "Randprofil (dirichlet, Task_36): Liste [s, T] in SI (s in m entlang der Seite – West/Ost ab unten, Süd/Nord ab links –, T in K), s streng steigend; linear dazwischen, ersetzt T",
      },
      qIn: {
        type: "number",
        quantity: "heatFlux",
        optional: true,
        description: "eintretender Wärmestrom (neumann)",
      },
      h: {
        type: "number",
        quantity: "heatTransferCoefficient",
        optional: true,
        description: "Wärmeübergangskoeffizient (robin)",
      },
      Tinf: {
        type: "number",
        quantity: "temperature",
        optional: true,
        description: "Umgebungstemperatur (robin)",
      },
    },
    returns: "true",
    example: { side: "west", type: "dirichlet", T: "80 °C" },
    run: (ctx, p) => {
      const need = (k: string) => {
        if (p[k] === undefined) throw new ApiError("invalid_params", `${k}: fehlt für Randtyp ${p.type}`, k);
        return p[k] as number;
      };
      const spec: BoundarySpec =
        p.type === "dirichlet"
          ? {
              type: "dirichlet",
              T: need("T"),
              ...(p.profile !== undefined ? { profile: p.profile as [number, number][] } : {}),
            }
          : p.type === "neumann"
            ? { type: "neumann", qIn: need("qIn") }
            : p.type === "robin"
              ? { type: "robin", h: need("h"), Tinf: need("Tinf") }
              : { type: "adiabatic" };
      execChecked(ctx, { type: "updateScene", changes: { boundary: { [p.side as Side]: spec } } });
      return true;
    },
  },
  {
    name: "scene.setDepthLoss",
    group: "scene",
    edit: true,
    summary:
      "Wärmeverlust in die Tiefe (Task_36): Vorder- und Rückseite des Schnitts geben mit h je Seite an Tinf ab (Quelle −2h(T − Tinf)/Tiefe in jeder freien Zelle). h = 0 schaltet aus; fehlt Tinf, bleibt der bisherige Wert bzw. die Umgebungstemperatur. Gilt für Bi = h·Tiefe/(2k) ≪ 1. Gibt die Einstellung oder null zurück.",
    params: {
      h: {
        type: "number",
        quantity: "heatTransferCoefficient",
        min: 0,
        description: "Wärmeübergang je Seite",
      },
      Tinf: { type: "number", quantity: "temperature", optional: true, description: "Umgebungstemperatur" },
    },
    returns: "DepthLoss | null",
    example: { h: 10, Tinf: "20 °C" },
    run: (ctx, p) => {
      const doc = ctx.host.doc();
      const h = p.h as number;
      if (h === 0) {
        exec(ctx, { type: "updateScene", changes: { depthLoss: null } });
        return null;
      }
      const depthLoss = {
        h,
        Tinf: (p.Tinf as number | undefined) ?? doc.depthLoss?.Tinf ?? doc.initialTemperature,
      };
      execChecked(ctx, { type: "updateScene", changes: { depthLoss } });
      return depthLoss;
    },
  },
  {
    name: "scene.apply",
    group: "scene",
    edit: true,
    summary:
      "Führt ein Kommando des Dokumentmodells unverändert aus (addShape, updateShape, transformShape, setMaterial, addSensor, updateScene, batch …; siehe src/core/scene/commands.ts). Ein Schritt der Historie.",
    params: { command: { type: "json", description: "Kommando-Objekt mit Feld type" } },
    returns: "true",
    example: { command: { type: "updateShape", id: "rect-1", changes: { name: "Block A" } } },
    run: (ctx, p) => {
      const c = p.command as { type?: unknown } | null;
      if (typeof c !== "object" || c === null || typeof c.type !== "string")
        throw new ApiError("invalid_params", "command: Objekt mit type erwartet", "command");
      exec(ctx, c as Command);
      return true;
    },
  },
  // ------------------------------------------------------------------ Formen
  {
    name: "shape.add",
    group: "shape",
    edit: true,
    summary:
      "Fügt eine Form hinzu (oben in der Zeichenreihenfolge): Rechteck oder Ellipse mit Mittelpunkt x, y und Breite × Höhe, Polygon aus Weltpunkten oder Pfadform (Splines, Löcher) aus Konturen bzw. aus Linien-, Spline- und Bogen-Abschnitten (segments); Polygon und Pfad liegen in der Mitte der Hülle. Ohne Material gilt das der zuletzt gezeichneten Form.",
    params: {
      kind: { type: "string", enum: ["rect", "ellipse", "polygon", "path"], description: "Formtyp" },
      x: L("Mittelpunkt x (Rechteck, Ellipse; Standard Gebietsmitte)", true),
      y: L("Mittelpunkt y", true),
      width: L("Breite (Rechteck, Ellipse)", true),
      height: L("Höhe (Rechteck, Ellipse)", true),
      points: {
        type: "array",
        optional: true,
        items: { type: "array", items: L("Koordinate"), description: "Punkt [x, y]" },
        description: "Eckpunkte des Polygons in Weltkoordinaten (≥ 3, ohne Selbstüberschneidung)",
      },
      contours: {
        type: "array",
        optional: true,
        items: {
          type: "array",
          items: {
            type: "array",
            items: L("Koordinate"),
            description: "Knoten [x, y] oder [x, y, ix, iy, ox, oy]",
          },
          description: "Kontur (geschlossen)",
        },
        description:
          "Pfadform: Konturen aus Knoten in Weltkoordinaten; Griffe (ix, iy, ox, oy) relativ zum Knoten, Kante i → i+1 ist die kubische Bézierkurve p_i, p_i + out_i, p_i+1 + in_i+1, p_i+1. Füllregel gerade-ungerade (innere Konturen = Löcher), keine Überschneidungen",
      },
      segments: {
        type: "json",
        optional: true,
        description:
          "Pfadform aus Abschnitten (Task_72/73, statt contours): [{ type: line | spline, points: [[x, y], …], smooth?, corners? } | { type: arc, through?: [x, y], to: [x, y], smooth? }]. Der erste Punkt des ersten Abschnitts ist der Start, jeder weitere Punkt hängt eine Kante des Abschnittstyps an; Spline-Abschnitte sind Kurven durch ihre Passpunkte (wie das Spline-Werkzeug), Linien Strecken. Am Übergang Linie ↔ Spline liegt standardmäßig ein Knick; smooth: true macht den Anfangspunkt des Abschnitts zu einem glatten (tangentialen) Übergang (beim ersten Abschnitt: den Startpunkt); corners = Indizes in points für Eckpunkte innerhalb eines Splines. Bogen (arc): Kreisbogen vom Ende des vorigen Abschnitts über through nach to, ohne through tangential an den vorigen Abschnitt (Radius ergibt sich); kollineare Punkte ergeben eine Strecke, Öffnungswinkel über 359° wird abgewiesen, der erste Abschnitt ist kein Bogen. Endet der letzte Abschnitt auf dem Start, schließt er den Umriss, sonst schließt eine Linie. Koordinaten in m oder mit Einheit",
      },
      closed: {
        type: "boolean",
        optional: true,
        description:
          "false: segments als offener Linienzug ohne Schließkante übernehmen und mit thickness zur Wand aufdicken (Task_75; Karosserieblech, Leitbleche) – Ergebnis ist eine geschlossene Pfadform aus Strecken, Kurven mit der Zerlegungstoleranz der Rasterung genähert, Selbstüberschneidungen vereinigt. Standard true",
      },
      thickness: L(
        "Wanddicke bei closed: false (Standard zwei Zellen, auf eine gültige Ziffer aufgerundet)",
        true,
      ),
      align: {
        type: "string",
        enum: [...WALL_ALIGNS],
        optional: true,
        description:
          "Lage der Wand zur Linie bei closed: false: center (mittig, Standard), left bzw. right (ganz links/rechts in Zeichenrichtung)",
      },
      cap: {
        type: "string",
        enum: [...WALL_CAPS],
        optional: true,
        description:
          "Enden der Wand bei closed: false: butt (stumpf, Standard) oder round (Halbkreis); Ecken mit Gehrung (Grenze 4, darüber gekappt)",
      },
      rotation: {
        type: "number",
        quantity: "angle",
        optional: true,
        description: "Drehung gegen den Uhrzeigersinn",
      },
      material: { type: "string", optional: true, description: "Schlüssel eines Szenenmaterials" },
      name: { type: "string", optional: true, description: "Anzeigename (Standard: die ID)" },
      role: {
        type: "json",
        optional: true,
        description:
          "Rolle: { kind: none } | { kind: heater, power (W/m), thermostat?, thermistor?: { alpha (1/K), reference (K) }, schedule?: { points: [[t (s), Faktor auf power]], periodic? } } | { kind: fixed, temperature (K), schedule?: { points: [[t (s), T (K)]], periodic? } } | { kind: fan, speed (m/s), outlet? }; Thermistor: P = power·max(0, 1 + alpha·(T − reference)) je Zelle; Zeitprofil linear, periodisch mit Periode = letzter Zeitpunkt; outlet = { edge: Kantenindex } (Rechteck 0 rechts, 1 oben, 2 links, 3 unten; Polygon/Pfad gerade Kanten) oder { angle: Blasrichtung relativ zur Form (rad) }; ohne outlet bläst der Ventilator entlang lokal +x",
      },
      initialTemperature: {
        type: "number",
        quantity: "temperature",
        optional: true,
        description: "eigene Anfangstemperatur",
      },
      container: {
        type: "json",
        optional: true,
        description: CONTAINER_DESCRIPTION,
      },
      id: { type: "string", optional: true, description: "eigene ID (Standard: Typ-N)" },
    },
    returns:
      "{ id }; mit closed: false zusätzlich { overlap, thin } (Selbstüberschneidung vereinigt, Wand dünner als eine Zelle)",
    example: { kind: "rect", x: "120 mm", y: "50 mm", width: "30 mm", height: "10 mm", material: "copper" },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const g = geometryOf(p, d);
      const id = (p.id as string | undefined) ?? nextShapeId(d, p.kind as string);
      const shape: Shape = {
        id,
        name: (p.name as string | undefined) ?? id,
        geometry: g.geometry,
        transform: { x: g.x, y: g.y, rotation: (p.rotation as number | undefined) ?? 0 },
        material: (p.material as string | undefined) ?? defaultShapeMaterial(d),
        role: (p.role as Role | undefined) ?? { kind: "none" },
        ...(p.initialTemperature !== undefined ? { initialTemperature: p.initialTemperature as number } : {}),
        ...(p.container !== undefined ? { container: containerParam(p.container, ctx, "container") } : {}),
      };
      execChecked(ctx, { type: "addShape", shape });
      return g.wall ? { id, ...g.wall } : { id };
    },
  },
  {
    name: "shape.addAirMass",
    group: "shape",
    edit: true,
    summary:
      "Fügt eine Luftmasse hinzu (Task_59): Form aus dem strömenden Fluid der Szene mit eigener Anfangstemperatur, ganz unten in der Zeichenreihenfolge (Körper bleiben darüber). Sie strömt mit; ohne Fluid in der Szene abgelehnt. Geometrie wie shape.add.",
    params: {
      kind: { type: "string", enum: ["rect", "ellipse", "polygon", "path"], description: "Formtyp" },
      x: L("Mittelpunkt x (Rechteck, Ellipse; Standard Gebietsmitte)", true),
      y: L("Mittelpunkt y", true),
      width: L("Breite (Rechteck, Ellipse)", true),
      height: L("Höhe (Rechteck, Ellipse)", true),
      points: {
        type: "array",
        optional: true,
        items: { type: "array", items: L("Koordinate"), description: "Punkt [x, y]" },
        description: "Eckpunkte des Polygons in Weltkoordinaten",
      },
      contours: {
        type: "array",
        optional: true,
        items: {
          type: "array",
          items: {
            type: "array",
            items: L("Koordinate"),
            description: "Knoten [x, y] oder [x, y, ix, iy, ox, oy]",
          },
          description: "Kontur (geschlossen)",
        },
        description: "Pfadform wie bei shape.add",
      },
      rotation: {
        type: "number",
        quantity: "angle",
        optional: true,
        description: "Drehung gegen den Uhrzeigersinn",
      },
      temperature: {
        type: "number",
        quantity: "temperature",
        description: "Anfangstemperatur der Luftmasse",
      },
      humidity: {
        type: "number",
        quantity: "fraction",
        optional: true,
        description:
          "relative Anfangsfeuchte bei der Anfangstemperatur (Task_61, 0…1 bzw. %; wirkt mit flow.humidity, Standard: spezifische Feuchte der Umgebung)",
      },
      marked: {
        type: "boolean",
        optional: true,
        description: "Luftmasse markieren (Task_60; Feld „Markierung“, Sensor markerMean)",
      },
      name: { type: "string", optional: true, description: "Anzeigename (Standard: die ID)" },
      id: { type: "string", optional: true, description: "eigene ID (Standard: L-N)" },
    },
    returns: "{ id }",
    example: { kind: "rect", x: "50 mm", y: "25 mm", width: "40 mm", height: "20 mm", temperature: "21 °C" },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      if (airMassFluid(d) === undefined) throw reject("Die Szene hat kein Fluid (Hintergrund oder Strömung)");
      const g = geometryOf(p, d);
      const cmd = addAirMass(d, {
        ...(p.id !== undefined ? { id: p.id as string } : {}),
        ...(p.name !== undefined ? { name: p.name as string } : {}),
        geometry: g.geometry,
        transform: { x: g.x, y: g.y, rotation: (p.rotation as number | undefined) ?? 0 },
        temperature: p.temperature as number,
        ...(p.humidity !== undefined ? { humidity: humidity01(p.humidity as number) } : {}),
        ...(p.marked === true ? { marked: true } : {}),
      });
      execChecked(ctx, cmd);
      return { id: cmd.type === "addShape" ? cmd.shape.id : "" };
    },
  },
  {
    name: "shape.importSvg",
    group: "shape",
    edit: true,
    summary:
      "Übernimmt die Flächen einer SVG-Datei als Pfadformen (Task_44): je Füllfarbe eine Gruppe mit eigenem Material, Löcher nach der Füllregel, Bögen und Kurven exakt, Polygone auf ½ Zelle vereinfacht. Text, Bilder, Verläufe und Masken werden ignoriert und gemeldet. dryRun liefert nur den Plan (Gruppen, Kennzahlen, Warnungen). Ein Schritt der Historie.",
    params: {
      svg: { type: "string", description: "SVG-Text (UTF-8, ≤ 8 Mio. Zeichen, keine DTD mit Entitäten)" },
      ...IMPORT_PARAMS,
    },
    returns: IMPORT_RETURNS,
    example: {
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="20mm" viewBox="0 0 40 20"><rect width="40" height="20" fill="#b87333"/></svg>',
      placement: "trueSize",
      groups: { "#b87333": { material: "copper" } },
    },
    run: (ctx, p) => {
      let src: ImportSource;
      try {
        src = readSvg(p.svg as string);
      } catch (e) {
        throw e instanceof SvgError ? reject(e.message) : e;
      }
      return runImport(ctx, src, p);
    },
  },
  {
    name: "shape.importOutlines",
    group: "shape",
    edit: true,
    summary:
      "Übernimmt generische Umrisse als Pfadformen – derselbe Weg wie shape.importSvg, für Skripte und die Konturerkennung: Konturen aus Knoten [x, y] oder [x, y, ix, iy, ox, oy] in Quellkoordinaten (Einheit unit, y nach oben oder mit yDown nach unten), je Umriss Gruppe und Füllregel.",
    params: {
      outlines: {
        type: "array",
        items: {
          type: "json",
          description:
            "Umriss { contours: [[Knoten …] …], group?: Text (Standard „a“), name?: Text, fillRule?: evenodd | nonzero (Standard evenodd) }; Knoten [x, y] oder [x, y, ix, iy, ox, oy] mit Griffen relativ zum Knoten",
        },
        description: "Umrisse in Quellkoordinaten",
      },
      unit: L("Länge einer Quelleinheit (für placement trueSize; Standard 1 m)", true),
      yDown: { type: "boolean", optional: true, description: "y der Quelle zeigt nach unten (Bilder, SVG)" },
      ...IMPORT_PARAMS,
    },
    returns: IMPORT_RETURNS,
    example: {
      outlines: [
        {
          contours: [
            [
              [0, 0],
              [30, 0],
              [30, 10],
              [0, 10],
            ],
          ],
          group: "a",
        },
      ],
      unit: "1 mm",
      placement: "trueSize",
      groups: { a: { material: "copper" } },
    },
    run: (ctx, p) => {
      const outlines: ImportOutline[] = (p.outlines as unknown[]).map((raw, i) =>
        outlineParam(raw, `outlines.${i}`),
      );
      const src: ImportSource = {
        outlines,
        yDown: p.yDown === true,
        unit: (p.unit as number | undefined) ?? 1,
        ignored: [],
      };
      return runImport(ctx, src, p);
    },
  },
  {
    name: "shape.update",
    group: "shape",
    edit: true,
    summary:
      "Ändert Name, Material, Rolle oder Anfangstemperatur einer Form (nicht genannte Felder bleiben).",
    params: {
      id: { type: "string", description: "ID der Form" },
      name: { type: "string", optional: true, description: "Anzeigename" },
      material: { type: "string", optional: true, description: "Schlüssel eines Szenenmaterials" },
      role: {
        type: "json",
        optional: true,
        description: "Rolle (siehe shape.add; Ventilator mit outlet = Austrittsfläche)",
      },
      initialTemperature: {
        type: "number",
        quantity: "temperature",
        optional: true,
        description: "eigene Anfangstemperatur",
      },
      clearInitialTemperature: {
        type: "boolean",
        optional: true,
        description: "true: eigene Anfangstemperatur entfernen (es gilt die der Szene)",
      },
      marked: {
        type: "boolean",
        optional: true,
        description:
          "Luftmasse markieren (Anteil 1, Feld „Markierung“ und Sensor markerMean); false hebt die Markierung auf",
      },
      initialHumidity: {
        type: "number",
        quantity: "fraction",
        optional: true,
        description:
          "relative Anfangsfeuchte einer Luftmasse (Task_61, 0…1 bzw. %, bei ihrer Anfangstemperatur)",
      },
      clearInitialHumidity: {
        type: "boolean",
        optional: true,
        description: "true: eigene Anfangsfeuchte entfernen (es gilt die spezifische Feuchte der Umgebung)",
      },
    },
    returns: "true",
    example: { id: "rect-1", role: { kind: "heater", power: 50 } },
    run: (ctx, p) => {
      const changes: ShapeChanges = {};
      if (p.name !== undefined) changes.name = p.name as string;
      if (p.material !== undefined) changes.material = p.material as string;
      if (p.role !== undefined) changes.role = p.role as Role;
      if (p.initialTemperature !== undefined) changes.initialTemperature = p.initialTemperature as number;
      if (p.clearInitialTemperature) changes.initialTemperature = null;
      if (p.marked !== undefined) changes.marked = p.marked as boolean;
      if (p.initialHumidity !== undefined) changes.initialHumidity = humidity01(p.initialHumidity as number);
      if (p.clearInitialHumidity) changes.initialHumidity = null;
      exec(ctx, { type: "updateShape", id: p.id as string, changes });
      return true;
    },
  },
  {
    name: "shape.move",
    group: "shape",
    edit: true,
    summary: "Verschiebt bzw. dreht eine Form: neue Lage des Mittelpunkts und/oder Drehung.",
    params: {
      id: { type: "string", description: "ID der Form" },
      x: L("Mittelpunkt x", true),
      y: L("Mittelpunkt y", true),
      rotation: { type: "number", quantity: "angle", optional: true, description: "Drehung" },
      force: FORCE,
    },
    returns: "true",
    example: { id: "rect-1", x: "60 mm", rotation: "30°" },
    run: (ctx, p) => {
      const s = findShape(ctx.host.doc(), p.id as string);
      const t = { ...s.transform };
      for (const k of ["x", "y", "rotation"] as const) if (p[k] !== undefined) t[k] = p[k] as number;
      place(ctx, s, { geometry: s.geometry, transform: t }, p.force === true);
      return true;
    },
  },
  {
    name: "shape.rotate",
    group: "shape",
    edit: true,
    summary:
      "Dreht eine Form um einen Punkt (Task_27; ohne Punkt um ihre eigene Lage). Positive Winkel drehen gegen den Uhrzeigersinn.",
    params: {
      id: { type: "string", description: "ID der Form" },
      angle: { type: "number", quantity: "angle", description: "Drehwinkel" },
      x: L("Drehpunkt x (Standard: Lage der Form)", true),
      y: L("Drehpunkt y (Standard: Lage der Form)", true),
      force: FORCE,
    },
    returns: "true",
    example: { id: "rect-1", angle: "90°" },
    run: (ctx, p) => {
      const s = findShape(ctx.host.doc(), p.id as string);
      const pivot: [number, number] = [
        (p.x as number | undefined) ?? s.transform.x,
        (p.y as number | undefined) ?? s.transform.y,
      ];
      place(ctx, s, rotateAbout(s, pivot, p.angle as number), p.force === true);
      return true;
    },
  },
  {
    name: "shape.flip",
    group: "shape",
    edit: true,
    summary:
      "Spiegelt eine Form an einer Achse durch ihre Lage (Task_27): „h“ links ↔ rechts, „v“ oben ↔ unten.",
    params: {
      id: { type: "string", description: "ID der Form" },
      axis: { type: "string", enum: ["h", "v"], description: "Spiegelachse" },
      force: FORCE,
    },
    returns: "true",
    example: { id: "rect-1", axis: "h" },
    run: (ctx, p) => {
      const s = findShape(ctx.host.doc(), p.id as string);
      if (!p.force && shapeLock(s).size) throw lockedError(s, "size");
      place(ctx, s, flipShape(s, p.axis as "h" | "v", [s.transform.x, s.transform.y]), p.force === true);
      return true;
    },
  },
  {
    name: "shape.fillet",
    group: "shape",
    edit: true,
    summary:
      "Rundet Ecken zwischen zwei geraden Kanten ab (Task_74): Verrundung mit Radius (Kreisbogen tangential an beide Kanten) oder Fase mit Abstand. Rechteck und Polygon werden zur Pfadform. Zu große Werte werden auf die halbe kürzere Kante begrenzt (limited), Ecken an Kurven übersprungen (skipped).",
    params: {
      id: { type: "string", description: "ID der Form" },
      radius: L("Radius (Verrundung) bzw. Abstand von der Ecke (Fase), > 0"),
      nodes: {
        type: "array",
        optional: true,
        items: { type: "number", integer: true, min: 0, description: "Knotenindex" },
        description:
          "Knotenindizes, fortlaufend über alle Konturen (Rechteck: 0 unten links, 1 unten rechts, 2 oben rechts, 3 oben links vor der Drehung; Polygon: Punktreihenfolge); ohne: alle Ecken",
      },
      mode: {
        type: "string",
        enum: ["round", "chamfer"],
        optional: true,
        description: "round = Verrundung (Standard), chamfer = Fase",
      },
      force: FORCE,
    },
    returns: "{ id, applied, skipped: [{ node, reason: curve|straight }], limited: [{ node, radius }] }",
    example: { id: "rect-1", radius: "5 mm" },
    run: (ctx, p) => {
      const s = findShape(ctx.host.doc(), p.id as string);
      if (!p.force && shapeLock(s).size) throw lockedError(s, "size");
      const size = p.radius as number;
      if (!(size > 0)) throw reject("radius muss größer als null sein");
      let res: ReturnType<typeof filletGeometry>;
      try {
        res = filletGeometry(
          s.geometry,
          (p.nodes as number[] | undefined) ?? null,
          size,
          ((p.mode as FilletMode | undefined) ?? "round") as FilletMode,
        );
      } catch (e) {
        throw e instanceof FilletError ? reject(e.message) : e;
      }
      exec(ctx, { type: "updateShape", id: s.id, changes: { geometry: res.geometry } });
      return { id: s.id, applied: res.applied, skipped: res.skipped, limited: res.limited };
    },
  },
  {
    name: "shape.smooth",
    group: "shape",
    edit: true,
    summary:
      "Glättet die Kontur einer Form (Task_80): nahezu gerade Abschnitte werden echte Strecken, Kurven wenige G1-stetige Bézier-Stücke bzw. Kreisbögen, Ecken bleiben scharf (corners: false = alles glatt). Jeder Punkt der neuen Kontur liegt etwa ≤ tolerance von der alten, die Fläche ändert sich höchstens um ≈ tolerance × Umfang. Rechteck, Polygon und Ellipse werden zur Pfadform; eine Undo-Stufe.",
    params: {
      id: { type: "string", description: "ID der Form" },
      tolerance: L("größte Abweichung von der bisherigen Kontur, > 0 (z. B. „1 mm“)"),
      corners: {
        type: "boolean",
        optional: true,
        description: "Ecken scharf erhalten (Standard true); false = überall tangential",
      },
      force: FORCE,
    },
    returns: "{ id, nodes } (Knotenzahl nach dem Glätten)",
    example: { id: "rect-1", tolerance: "1 mm" },
    run: (ctx, p) => {
      const s = findShape(ctx.host.doc(), p.id as string);
      if (!p.force && shapeLock(s).size) throw lockedError(s, "size");
      let g: ReturnType<typeof smoothGeometry>;
      try {
        g = smoothGeometry(s.geometry, p.tolerance as number, p.corners !== false);
      } catch (e) {
        throw e instanceof SmoothError ? reject(e.message) : e;
      }
      exec(ctx, { type: "updateShape", id: s.id, changes: { geometry: g } });
      return { id: s.id, nodes: g.contours.reduce((n, c) => n + c.length, 0) };
    },
  },
  {
    name: "shape.lock",
    group: "shape",
    edit: true,
    summary:
      "Sperrt oder entsperrt Größe, Lage und Drehung einer Form (Task_27; nicht genannte Sperren bleiben). Gesperrte Formen weisen Änderungen ab, außer mit force.",
    params: {
      id: { type: "string", description: "ID der Form" },
      size: {
        type: "boolean",
        optional: true,
        description: "Größe (Skalieren, Knoten, Spiegeln, boolesche Kommandos)",
      },
      position: {
        type: "boolean",
        optional: true,
        description: "Lage (Verschieben, Drehen um fremden Punkt)",
      },
      rotation: { type: "boolean", optional: true, description: "Drehung" },
    },
    returns: "{ locked }",
    example: { id: "rect-1", size: true },
    run: (ctx, p) => {
      const s = findShape(ctx.host.doc(), p.id as string);
      const next = { ...shapeLock(s) };
      for (const k of LOCK_KINDS) if (p[k] !== undefined) next[k] = p[k] as boolean;
      const locked = normalizeLock(next);
      exec(ctx, { type: "updateShape", id: s.id, changes: { locked } });
      return { locked: locked ?? {} };
    },
  },
  {
    name: "shape.setContainer",
    group: "shape",
    edit: true,
    summary:
      "Macht eine Form zum Behälter (Wand, Hohlraum, Füllung mit Füllstand) oder ändert bzw. entfernt ihn (remove: true). Ventilatoren können keine Behälter sein. Füllungen ruhen bei Strömung, außer ihr Material ist flow.fluid (scene.update).",
    params: {
      id: { type: "string", description: "ID der Form" },
      container: { type: "json", optional: true, description: CONTAINER_DESCRIPTION },
      remove: { type: "boolean", optional: true, description: "true: Behälter entfernen (Vollkörper)" },
    },
    returns: "true",
    example: { id: "rect-1", container: { wallThickness: "2 mm", fill: { material: "air", level: 0.6 } } },
    run: (ctx, p) => {
      findShape(ctx.host.doc(), p.id as string);
      if (p.remove === true) {
        exec(ctx, { type: "updateShape", id: p.id as string, changes: { container: null } });
        return true;
      }
      if (p.container === undefined) throw new ApiError("invalid_params", "container: fehlt", "container");
      execChecked(ctx, {
        type: "updateShape",
        id: p.id as string,
        changes: { container: containerParam(p.container, ctx, "container") },
      });
      return true;
    },
  },
  {
    name: "shade.add",
    group: "scene",
    edit: true,
    summary:
      "Setzt einen Verschatter (Task_41), der nur das direkte Sonnenlicht abschwächt (nicht Leitung, Strömung, Flächenstrahlung): kind cloud (Ellipse, Vorlage τ = 0,3, zieht mit 1 % der Gebietsbreite je s nach +x), tree (Ellipse als Krone, τ = 0,4, ruhend) oder custom (Rechteck, undurchsichtig). Bewegung vx, vy mit Wiedereintritt am Gebietsrand; darf außerhalb des Gebiets liegen.",
    params: {
      kind: { type: "string", enum: ["cloud", "tree", "custom"], description: "Art" },
      x: L("Mitte x (Standard der Vorlage)", true),
      y: L("Mitte y (Standard der Vorlage)", true),
      width: L("Breite", true),
      height: L("Höhe", true),
      transmittance: {
        type: "number",
        min: 0,
        max: 1,
        optional: true,
        description: "Durchlässigkeit τ für Sonnenlicht",
      },
      vx: { type: "number", quantity: "velocity", optional: true, description: "Geschwindigkeit in x" },
      vy: { type: "number", quantity: "velocity", optional: true, description: "Geschwindigkeit in y" },
      name: { type: "string", optional: true, description: "Anzeigename (Standard: die ID)" },
      id: { type: "string", optional: true, description: "eigene ID (Standard: V1, V2, …)" },
    },
    returns: "{ id }",
    example: { kind: "cloud", y: "90 mm", vx: "0.5 m/s" },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const shade: SunShade = newShade(d, p.kind as SunShade["kind"]);
      if (p.id !== undefined) shade.id = p.id as string;
      shade.name = (p.name as string | undefined) ?? shade.id;
      for (const k of ["x", "y", "width", "height", "transmittance"] as const)
        if (p[k] !== undefined) shade[k] = p[k] as number;
      if (p.vx !== undefined || p.vy !== undefined) {
        const v = {
          x: (p.vx as number | undefined) ?? shade.velocity?.x ?? 0,
          y: (p.vy as number | undefined) ?? shade.velocity?.y ?? 0,
        };
        if (v.x === 0 && v.y === 0) delete shade.velocity;
        else shade.velocity = v;
      }
      execChecked(ctx, { type: "addShade", shade });
      return { id: shade.id };
    },
  },
  {
    name: "shade.update",
    group: "scene",
    edit: true,
    summary: "Ändert einen Verschatter (Task_41); velocity = null hält ihn an.",
    params: {
      id: { type: "string", description: "ID des Verschatters" },
      name: { type: "string", optional: true, description: "Anzeigename" },
      kind: { type: "string", enum: ["cloud", "tree", "custom"], optional: true, description: "Art" },
      x: L("Mitte x", true),
      y: L("Mitte y", true),
      width: L("Breite", true),
      height: L("Höhe", true),
      transmittance: { type: "number", min: 0, max: 1, optional: true, description: "Durchlässigkeit τ" },
      vx: { type: "number", quantity: "velocity", optional: true, description: "Geschwindigkeit in x" },
      vy: { type: "number", quantity: "velocity", optional: true, description: "Geschwindigkeit in y" },
      velocity: { type: "json", optional: true, description: "null: ruhend" },
    },
    returns: "true",
    example: { id: "V1", transmittance: 0.5 },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const old = (d.sunShades ?? []).find((s) => s.id === p.id);
      if (!old) throw new ApiError("rejected", `Verschatter „${p.id as string}“ gibt es nicht`, "id");
      const changes: Record<string, unknown> = {};
      for (const k of ["name", "kind", "x", "y", "width", "height", "transmittance"] as const)
        if (p[k] !== undefined) changes[k] = p[k];
      if (p.velocity === null) changes.velocity = undefined;
      else if (p.vx !== undefined || p.vy !== undefined) {
        const v = {
          x: (p.vx as number | undefined) ?? old.velocity?.x ?? 0,
          y: (p.vy as number | undefined) ?? old.velocity?.y ?? 0,
        };
        changes.velocity = v.x === 0 && v.y === 0 ? undefined : v;
      }
      execChecked(ctx, { type: "updateShade", id: old.id, changes });
      return true;
    },
  },
  {
    name: "shade.remove",
    group: "scene",
    edit: true,
    summary: "Löscht einen Verschatter (Task_41).",
    params: { id: { type: "string", description: "ID des Verschatters" } },
    returns: "true",
    example: { id: "V1" },
    run: (ctx, p) => {
      exec(ctx, { type: "deleteShade", id: p.id as string });
      return true;
    },
  },
  {
    name: "scene.transformAll",
    group: "scene",
    edit: true,
    summary:
      "Alles verschieben/skalieren (Task_42) in einem Schritt: p' = origin + scale·(p − origin) + (dx, dy) für Formen (Lage, Größe, Wanddicke, Heliostat-Ziel), Sensoren, Feldobjekte, Partikel (Lage; Durchmesser bleibt), Partikelquellen, Verschatter und die Mitte radialer Schwerkraft. Gebiet, Gitter, Stoffwerte, Leistungen und Drehwinkel bleiben.",
    params: {
      scale: { type: "number", optional: true, description: "Maßstab (> 0, Standard 1)" },
      dx: L("Verschiebung in x", true),
      dy: L("Verschiebung in y", true),
      origin: {
        type: "json",
        optional: true,
        description: "Bezugspunkt { x, y } der Skalierung (Standard: Gebietsmitte)",
      },
    },
    returns: "true",
    example: { scale: 0.5, dx: "10 mm" },
    run: (ctx, p) => {
      const scale = (p.scale as number | undefined) ?? 1;
      if (!(scale > 0)) throw new ApiError("invalid_params", "scale: muss größer als 0 sein", "scale");
      let origin: { x: number; y: number } | undefined;
      if (p.origin !== undefined) {
        const o = p.origin as Record<string, unknown> | null;
        if (!o || typeof o !== "object" || Array.isArray(o))
          throw new ApiError("invalid_params", "origin: { x, y } erwartet", "origin");
        origin = { x: quantityParam(o.x, "length", "origin.x"), y: quantityParam(o.y, "length", "origin.y") };
      }
      const d = ctx.host.doc();
      exec(
        ctx,
        transformAllCommand(d, {
          scale,
          dx: p.dx as number | undefined,
          dy: p.dy as number | undefined,
          ...(origin ? { origin } : {}),
        }),
      );
      return true;
    },
  },
  {
    name: "shape.setSolar",
    group: "shape",
    edit: true,
    summary:
      "Sonnenfunktionen einer Form (Task_40): heliostat = Zielpunkt { x, y } (die spiegelnde Fläche wird optisch nachgeführt, sodass die Sonne den Punkt trifft; Material braucht solarSpecular), photovoltaic = Wirkungsgrad η (0…1, Anteil des absorbierten Sonnenlichts als elektrische Leistung). null entfernt das jeweilige Feld.",
    params: {
      id: { type: "string", description: "ID der Form" },
      heliostat: {
        type: "json",
        optional: true,
        description: "{ x, y } (m oder Text mit Einheit) oder null",
      },
      photovoltaic: { type: "json", optional: true, description: "Wirkungsgrad 0…1 oder null" },
    },
    returns: "true",
    example: { id: "rect-1", heliostat: { x: "0.8 m", y: "0.7 m" } },
    run: (ctx, p) => {
      findShape(ctx.host.doc(), p.id as string);
      const changes: ShapeChanges = {};
      if (p.heliostat !== undefined) {
        const h = p.heliostat;
        if (h === null) changes.heliostat = null;
        else if (typeof h === "object" && !Array.isArray(h)) {
          const o = h as Record<string, unknown>;
          const depth = ctx.host.doc().depth ?? 1;
          changes.heliostat = {
            x: quantityParam(o.x, "length", "heliostat.x", { depth }),
            y: quantityParam(o.y, "length", "heliostat.y", { depth }),
          };
        } else throw new ApiError("invalid_params", "heliostat: { x, y } oder null erwartet", "heliostat");
      }
      if (p.photovoltaic !== undefined) {
        const e = p.photovoltaic;
        if (e === null) changes.photovoltaic = null;
        else if (typeof e === "number" && e >= 0 && e <= 1) changes.photovoltaic = { efficiency: e };
        else
          throw new ApiError("invalid_params", "photovoltaic: Zahl 0…1 oder null erwartet", "photovoltaic");
      }
      execChecked(ctx, { type: "updateShape", id: p.id as string, changes });
      return true;
    },
  },
  {
    name: "shape.dissolveContainer",
    group: "shape",
    edit: true,
    summary:
      "Löst einen Behälter in eigene Formen auf (Wand behält die ID, dazu Leerraum und Füllung); ein Schritt der Historie. Bei einer Form ohne Behälter ändert sich nichts.",
    params: { id: { type: "string", description: "ID des Behälters" } },
    returns: "{ ids } der entstandenen Formen (Zeichenreihenfolge)",
    example: { id: "rect-1" },
    run: (ctx, p) => {
      const before = new Set(ctx.host.doc().shapes.map((s) => s.id));
      findShape(ctx.host.doc(), p.id as string);
      const cmd = dissolveContainer(ctx.host.doc(), p.id as string);
      // kein Behälter: nichts zu tun (idempotent), die Form selbst
      if (!cmd) return { ids: [p.id as string] };
      const after = ctx.host.execute(cmd);
      return { ids: after.shapes.filter((s) => !before.has(s.id) || s.id === p.id).map((s) => s.id) };
    },
  },
  {
    name: "shape.delete",
    group: "shape",
    edit: true,
    summary: "Löscht eine Form.",
    params: { id: { type: "string", description: "ID der Form" } },
    returns: "true",
    example: { id: "rect-1" },
    run: (ctx, p) => {
      exec(ctx, { type: "deleteShape", id: p.id as string });
      return true;
    },
  },
  {
    name: "shape.reorder",
    group: "shape",
    edit: true,
    summary: "Ändert die Zeichenreihenfolge (spätere Formen liegen oben und überdecken frühere).",
    params: {
      id: { type: "string", description: "ID der Form" },
      index: { type: "number", integer: true, min: 0, description: "neue Position in der Liste (0 = unten)" },
    },
    returns: "true",
    example: { id: "rect-1", index: 0 },
    run: (ctx, p) => {
      exec(ctx, { type: "reorderShape", id: p.id as string, index: p.index as number });
      return true;
    },
  },
  {
    name: "shape.union",
    group: "shape",
    edit: true,
    summary:
      "Vereinigt Formen zu einer Pfadform (geometrische Vereinigung, Splines bleiben erhalten). Material, Rolle, Name und Platz in der Zeichenreihenfolge kommen vom obersten Körper. Mit einer ID: Form in eine Pfadform umwandeln.",
    params: {
      ids: { type: "array", items: { type: "string", description: "ID" }, description: "IDs der Formen" },
      force: FORCE,
    },
    returns: "{ id }",
    example: { ids: ["rect-1"] },
    run: (ctx, p) => combine(ctx, p.ids as string[], "union", p.force === true),
  },
  {
    name: "shape.subtract",
    group: "shape",
    edit: true,
    summary:
      "Zieht von der untersten der Formen alle anderen ab (Ergebnis als Pfadform mit deren Eigenschaften, die abgezogenen Körper verschwinden). Mit einer ID: in eine Pfadform umwandeln.",
    params: {
      ids: { type: "array", items: { type: "string", description: "ID" }, description: "IDs der Formen" },
      force: FORCE,
    },
    returns: "{ id }",
    example: { ids: ["rect-1"] },
    run: (ctx, p) => combine(ctx, p.ids as string[], "subtract", p.force === true),
  },
  {
    name: "shape.intersect",
    group: "shape",
    edit: true,
    summary:
      "Schnittmenge der Formen als Pfadform (Eigenschaften vom obersten Körper); leeres Ergebnis wird abgelehnt. Mit einer ID: in eine Pfadform umwandeln.",
    params: {
      ids: { type: "array", items: { type: "string", description: "ID" }, description: "IDs der Formen" },
      force: FORCE,
    },
    returns: "{ id }",
    example: { ids: ["rect-1"] },
    run: (ctx, p) => combine(ctx, p.ids as string[], "intersect", p.force === true),
  },
  {
    name: "shape.split",
    group: "shape",
    edit: true,
    summary:
      "Trennt eine mehrteilige Pfadform in je einen Körper pro Außenkontur (mit ihren Löchern). Eine einteilige Form bleibt unverändert.",
    params: { id: { type: "string", description: "ID der Form" } },
    returns: "{ ids }",
    example: { id: "rect-1" },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const id = p.id as string;
      if (!d.shapes.some((s) => s.id === id)) throw reject(`Form „${id}“ gibt es nicht`);
      let cmd: Command;
      try {
        cmd = splitShape(d, id);
      } catch (e) {
        if (e instanceof BooleanError && e.code === "tooFew") return { ids: [id] };
        throw e instanceof BooleanError ? reject(e.message) : e;
      }
      exec(ctx, cmd);
      return {
        ids:
          cmd.type === "batch"
            ? cmd.commands.flatMap((c) => (c.type === "addShape" ? [c.shape.id] : []))
            : [],
      };
    },
  },
  {
    name: "shape.cut",
    group: "shape",
    edit: true,
    summary:
      "Messer (Task_48): schneidet Formen entlang eines Linienzugs (Weltkoordinaten) durch; jede durchtrennte Form wird durch ihre Teile ersetzt (Eigenschaften der Ausgangsform). Ohne ids alle Formen; Formen mit gesperrter Größe oder Lage bleiben unverändert und werden gezählt. Schnittbreite 10⁻⁶ der größeren Gebietskante.",
    params: {
      line: {
        type: "array",
        items: { type: "array", items: L("Koordinate"), description: "Punkt [x, y]" },
        description:
          "Punkte des Linienzugs in Weltkoordinaten (≥ 2); die Linie muss die Form ganz durchqueren",
      },
      ids: {
        type: "array",
        optional: true,
        items: { type: "string", description: "ID" },
        description: "nur diese Formen schneiden (Standard: alle)",
      },
    },
    returns: "{ ids, locked } – IDs der neuen Teile, Zahl übersprungener gesperrter Formen",
    example: {
      line: [
        [0.05, 0],
        [0.05, 0.1],
      ],
    },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const pts = p.line as number[][];
      if (pts.length < 2) throw reject("Der Linienzug braucht mindestens zwei Punkte");
      const ids = p.ids as string[] | undefined;
      for (const id of ids ?? [])
        if (!d.shapes.some((s) => s.id === id)) throw reject(`Form „${id}“ gibt es nicht`);
      const info = { locked: 0 };
      let cmd: Command;
      try {
        cmd = knifeShapes(
          d,
          pts.flatMap((q) => [q[0] as number, q[1] as number]),
          ids,
          info,
        );
      } catch (e) {
        throw e instanceof BooleanError ? reject(e.message) : e;
      }
      exec(ctx, cmd);
      return {
        ids:
          cmd.type === "batch"
            ? cmd.commands.flatMap((c) => (c.type === "addShape" ? [c.shape.id] : []))
            : [],
        locked: info.locked,
      };
    },
  },
  // ------------------------------------------------------------------ Materialien
  {
    name: "material.list",
    group: "material",
    summary:
      "Durchsucht die Materialbibliothek (Name DE/EN, ID); Stoffwerte in SI mit Quelle in docs/materials.md.",
    params: { query: { type: "string", optional: true, description: "Suchtext (leer = alle)" } },
    returns: "Liste { id, name, phase, k, rho, cp, emissivity, color, texture }",
    example: { query: "kupfer" },
    run: ({ host }, p) =>
      searchMaterials(LIBRARY, { query: (p.query as string | undefined) ?? "", locale: host.locale() }).map(
        (m) => ({
          id: m.id,
          name: m.name[host.locale()],
          phase: m.phase,
          k: m.k,
          rho: m.rho,
          cp: m.cp,
          emissivity: m.emissivity,
          color: m.color,
          texture: m.texture ?? CATEGORY_TEXTURE[m.category],
        }),
      ),
  },
  {
    name: "material.scene",
    group: "material",
    summary:
      "Materialien der Szene mit aufgelöster Darstellung (Farbe #RRGGBB, Textur; Quelle own = eigene Werte, library = Bibliothek, auto = automatische Farbe).",
    params: {},
    returns: "Liste { key, name, phase, color, texture, source }",
    example: {},
    run: ({ host }) => {
      const d = host.doc();
      return Object.entries(d.materials).map(([key, m]) => ({
        key,
        name: m.name,
        phase: m.phase,
        ...materialAppearance(key, m, d.materials),
      }));
    },
  },
  {
    name: "material.setAppearance",
    group: "material",
    edit: true,
    summary: `Darstellung eines Szenenmaterials (reine Anzeige, Physik unverändert): Farbe #RRGGBB und/oder Textur (${TEXTURES.join(", ")}); reset = true entfernt beide (zurück zu Bibliothek bzw. automatischer Farbe). Ein Undo-Schritt.`,
    params: {
      key: { type: "string", description: "Schlüssel des Szenenmaterials" },
      color: { type: "string", optional: true, description: "Farbe #RRGGBB" },
      texture: { type: "string", enum: [...TEXTURES], optional: true, description: "Textur" },
      reset: { type: "boolean", optional: true, description: "true = Farbe und Textur entfernen" },
    },
    returns: "aufgelöste Darstellung { color, texture, source }",
    example: { key: "copper", color: "#C87533", texture: "brushed" },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const key = p.key as string;
      if (!d.materials[key])
        throw new ApiError("invalid_params", `key: Material „${key}“ gibt es nicht`, "key");
      const color = p.color as string | undefined;
      if (color !== undefined && !COLOR_RE.test(color))
        throw new ApiError("invalid_params", "color: muss #RRGGBB sein", "color");
      const cmd = p.reset
        ? setAppearanceCommand(d, key, null)
        : setAppearanceCommand(d, key, { color, texture: p.texture as TextureId | undefined });
      const after = ctx.host.execute(cmd);
      return materialAppearance(key, after.materials[key] as Material, after.materials);
    },
  },
  {
    name: "material.assign",
    group: "material",
    edit: true,
    summary:
      "Weist einer Form oder dem Hintergrund ein Material zu: aus der Bibliothek (wird bei Bedarf in die Szene übernommen) oder ein vorhandenes Szenenmaterial.",
    params: {
      target: { type: "string", description: "ID der Form oder „background“" },
      library: {
        type: "string",
        optional: true,
        description: "ID eines Bibliotheksmaterials (material.list)",
      },
      key: { type: "string", optional: true, description: "Schlüssel eines Szenenmaterials" },
    },
    returns: "{ key } des zugewiesenen Szenenmaterials",
    example: { target: "rect-1", library: "aluminium" },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const t = target(d, p.target as string);
      if ((p.library === undefined) === (p.key === undefined))
        throw new ApiError("invalid_params", "genau eines von library oder key angeben", "library");
      let cmd: Command;
      if (p.library !== undefined) {
        const m = libraryMaterial(p.library as string);
        if (!m) throw new ApiError("invalid_params", `library: „${p.library}“ gibt es nicht`, "library");
        cmd = assignLibraryMaterial(d, t, m, ctx.host.locale());
      } else cmd = assignMaterialKey(t, p.key as string);
      const after = ctx.host.execute(cmd);
      const key =
        t.kind === "background"
          ? after.background.material
          : after.shapes.find((s) => s.id === t.id)?.material;
      return { key };
    },
  },
  {
    name: "material.set",
    group: "material",
    edit: true,
    summary:
      "Legt ein Szenenmaterial an oder ersetzt es (k, rho, cp, phase; optional mu, beta, emissivity, solarAbsorptance, solarTransmittance, solarSpecular – spiegelnder Anteil der Sonnenreflexion – SI). material = null löscht ein unbenutztes Material.",
    params: {
      key: { type: "string", description: "Schlüssel in der Szene" },
      material: { type: "json", description: "Material-Objekt oder null" },
    },
    returns: "true",
    example: { key: "eigen-1", material: { name: "Dämmung", k: 0.035, rho: 30, cp: 1400, phase: "solid" } },
    run: (ctx, p) => {
      exec(ctx, { type: "setMaterial", id: p.key as string, material: p.material as Material | null });
      return true;
    },
  },
  // ------------------------------------------------------------------ Sensoren
  {
    name: "sensor.add",
    group: "sensor",
    edit: true,
    summary:
      "Setzt einen Sensor: thermometer (Punkt), heatFlux (Linie der Länge length, Normale unter angle), areaMean (Rechteck width × height), anemometer (Punkt), volumeFlow (Linie wie heatFlux; Volumenstrom in m²/s je Meter Tiefe, Zusatzwert Q⁺), markerMean (Rechteck wie areaMean; Anteil markierter Luft 0…1) oder hygrometer (Rechteck wie areaMean; Luftfeuchte als measure = relative 0…1, mixingRatio kg/kg oder dewPoint K; nur mit flow.humidity).",
    params: {
      kind: {
        type: "string",
        enum: ["thermometer", "heatFlux", "areaMean", "anemometer", "volumeFlow", "markerMean", "hygrometer"],
        description: "Typ",
      },
      measure: {
        type: "string",
        enum: ["relative", "mixingRatio", "dewPoint"],
        optional: true,
        description: "Messgröße des Hygrometers (Standard relative)",
      },
      x: L("Mittelpunkt x"),
      y: L("Mittelpunkt y"),
      length: L("Länge der Linie (heatFlux, volumeFlow; Standard ⅕ der kürzeren Gebietsseite)", true),
      angle: {
        type: "number",
        quantity: "angle",
        optional: true,
        description: "Richtung der Normalen (heatFlux, volumeFlow; 0 = Fluss nach +x)",
      },
      width: L("Breite (areaMean, markerMean, hygrometer)", true),
      height: L("Höhe (areaMean, markerMean, hygrometer)", true),
      name: { type: "string", optional: true, description: "Anzeigename (Standard: die ID)" },
      id: { type: "string", optional: true, description: "eigene ID (Standard: T1, Q1, A1, U1, F1 …)" },
    },
    returns: "{ id }",
    example: { kind: "thermometer", x: "150 mm", y: "50 mm", name: "Rechts" },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const kind = p.kind as SensorKind;
      const id = (p.id as string | undefined) ?? nextSensorId(d, kind);
      const name = (p.name as string | undefined) ?? id;
      const size = Math.min(d.domain.width, d.domain.height) / 5;
      const x = p.x as number;
      const y = p.y as number;
      const sensor: Sensor =
        kind === "heatFlux" || kind === "volumeFlow"
          ? { id, name, kind, x, y, length: (p.length as number) ?? size, angle: (p.angle as number) ?? 0 }
          : kind === "areaMean" || kind === "markerMean" || kind === "hygrometer"
            ? {
                id,
                name,
                kind,
                x,
                y,
                width: (p.width as number) ?? size,
                height: (p.height as number) ?? size,
                ...(kind === "hygrometer" && p.measure !== undefined && p.measure !== "relative"
                  ? { measure: p.measure as "mixingRatio" | "dewPoint" }
                  : {}),
              }
            : { id, name, kind: kind as "thermometer" | "anemometer", x, y };
      exec(ctx, { type: "addSensor", sensor });
      return { id };
    },
  },
  {
    name: "sensor.update",
    group: "sensor",
    edit: true,
    summary: "Ändert Name oder Lage eines Sensors (nur die zum Typ passenden Felder).",
    params: {
      id: { type: "string", description: "ID des Sensors" },
      name: { type: "string", optional: true, description: "Anzeigename" },
      x: L("Mittelpunkt x", true),
      y: L("Mittelpunkt y", true),
      length: L("Länge (heatFlux)", true),
      angle: { type: "number", quantity: "angle", optional: true, description: "Normale (heatFlux)" },
      width: L("Breite (areaMean, markerMean, hygrometer)", true),
      height: L("Höhe (areaMean, markerMean, hygrometer)", true),
      measure: {
        type: "string",
        enum: ["relative", "mixingRatio", "dewPoint"],
        optional: true,
        description: "Messgröße des Hygrometers",
      },
    },
    returns: "true",
    example: { id: "T1", x: "80 mm" },
    run: (ctx, p) => {
      const changes: SensorChanges = {};
      for (const k of ["name", "x", "y", "length", "angle", "width", "height"] as const) {
        if (p[k] !== undefined) (changes as Record<string, unknown>)[k] = p[k];
      }
      if (p.measure !== undefined)
        changes.measure = p.measure === "relative" ? null : (p.measure as "mixingRatio" | "dewPoint");
      exec(ctx, { type: "updateSensor", id: p.id as string, changes });
      return true;
    },
  },
  {
    name: "sensor.delete",
    group: "sensor",
    edit: true,
    summary: "Löscht einen Sensor.",
    params: { id: { type: "string", description: "ID des Sensors" } },
    returns: "true",
    example: { id: "T1" },
    run: (ctx, p) => {
      exec(ctx, { type: "deleteSensor", id: p.id as string });
      return true;
    },
  },
  // ------------------------------------------------------------------ Beschriftungen (Task_34)
  {
    name: "label.add",
    group: "label",
    edit: true,
    summary:
      "Setzt ein Textfeld bei (x, y) oder – mit shape – eine Beschriftung, die dem Körper folgt; Platzhalter {name}, {T} (Mitteltemperatur), {P} (Leistung).",
    params: {
      text: { type: "string", description: "Text bzw. Vorlage der Beschriftung" },
      shape: { type: "string", optional: true, description: "ID des Körpers (Beschriftung statt Textfeld)" },
      x: L("Lage x (Textfeld; Standard Gebietsmitte)", true),
      y: L("Lage y (Textfeld; Standard Gebietsmitte)", true),
      size: L("Texthöhe (Standard 1/25 der kürzeren Gebietsseite)", true),
      align: {
        type: "string",
        enum: ["start", "middle", "end"],
        optional: true,
        description: "Ausrichtung am Punkt (Textfeld; Standard start)",
      },
      dx: L("Versatz zur Form x (Beschriftung)", true),
      dy: L("Versatz zur Form y (Beschriftung)", true),
      id: { type: "string", optional: true, description: "eigene ID (Standard: N1, N2 …)" },
    },
    returns: "{ id }",
    example: { text: "Heizung: {T}", shape: "rect-1" },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const id = (p.id as string | undefined) ?? nextAnnotationId(d);
      const size = (p.size as number | undefined) ?? Math.min(d.domain.width, d.domain.height) / 25;
      let annotation: Annotation;
      if (p.shape !== undefined) {
        if (!d.shapes.some((s) => s.id === p.shape)) throw reject(`Form „${p.shape}“ gibt es nicht`);
        annotation = {
          id,
          kind: "label",
          shape: p.shape as string,
          template: p.text as string,
          size,
          ...(p.dx !== undefined ? { dx: p.dx as number } : {}),
          ...(p.dy !== undefined ? { dy: p.dy as number } : {}),
        };
      } else {
        annotation = {
          id,
          kind: "text",
          text: p.text as string,
          x: (p.x as number | undefined) ?? d.domain.width / 2,
          y: (p.y as number | undefined) ?? d.domain.height / 2,
          size,
          ...(p.align !== undefined ? { align: p.align as "start" | "middle" | "end" } : {}),
        };
      }
      execChecked(ctx, { type: "addAnnotation", annotation });
      return { id };
    },
  },
  {
    name: "label.update",
    group: "label",
    edit: true,
    summary: "Ändert Text, Lage, Größe, Ausrichtung oder Versatz eines Textfelds bzw. einer Beschriftung.",
    params: {
      id: { type: "string", description: "ID des Textfelds bzw. der Beschriftung" },
      text: { type: "string", optional: true, description: "Text bzw. Vorlage" },
      shape: { type: "string", optional: true, description: "anderer Körper (Beschriftung)" },
      x: L("Lage x (Textfeld)", true),
      y: L("Lage y (Textfeld)", true),
      size: L("Texthöhe", true),
      align: { type: "string", enum: ["start", "middle", "end"], optional: true, description: "Ausrichtung" },
      dx: L("Versatz zur Form x (Beschriftung)", true),
      dy: L("Versatz zur Form y (Beschriftung)", true),
    },
    returns: "true",
    example: { id: "N1", text: "Probe 2", size: "6 mm" },
    run: (ctx, p) => {
      const a = sceneAnnotations(ctx.host.doc()).find((x) => x.id === p.id);
      if (!a || (a.kind !== "text" && a.kind !== "label"))
        throw reject(`Textfeld oder Beschriftung „${p.id}“ gibt es nicht`);
      const changes: AnnotationChanges = {};
      if (p.text !== undefined) changes[a.kind === "text" ? "text" : "template"] = p.text as string;
      for (const k of ["shape", "x", "y", "size", "align", "dx", "dy"] as const)
        if (p[k] !== undefined) (changes as Record<string, unknown>)[k] = p[k];
      if (changes.shape !== undefined && !ctx.host.doc().shapes.some((s) => s.id === changes.shape))
        throw reject(`Form „${changes.shape}“ gibt es nicht`);
      execChecked(ctx, { type: "updateAnnotation", id: a.id, changes });
      return true;
    },
  },
  {
    name: "label.delete",
    group: "label",
    edit: true,
    summary: "Löscht ein Textfeld oder eine Beschriftung.",
    params: { id: { type: "string", description: "ID" } },
    returns: "true",
    example: { id: "N1" },
    run: (ctx, p) => {
      const a = sceneAnnotations(ctx.host.doc()).find((x) => x.id === p.id);
      if (!a || (a.kind !== "text" && a.kind !== "label"))
        throw reject(`Textfeld oder Beschriftung „${p.id}“ gibt es nicht`);
      exec(ctx, { type: "deleteAnnotation", id: a.id });
      return true;
    },
  },
  {
    name: "label.list",
    group: "label",
    summary: "Listet Textfelder und Beschriftungen (Felder wie im Szenenformat, Längen in m).",
    params: {},
    returns: "Liste der Textfelder und Beschriftungen",
    example: {},
    run: (ctx) => sceneAnnotations(ctx.host.doc()).filter((a) => a.kind === "text" || a.kind === "label"),
  },
  // ------------------------------------------------------------------ Bilder und Feldgraphen (Task_34)
  {
    name: "image.add",
    group: "image",
    edit: true,
    summary:
      "Setzt ein Bild: mitgelieferte Clipart („clipart:sun“, cloud, house, tree, person, flame, snowflake, cup) oder ein eigenes Bild als Daten-URL (PNG, JPEG, SVG; nur in der Datei, nicht im Teilen-Link). background = über das ganze Gebiet hinter dem Feld.",
    params: {
      src: { type: "string", description: "clipart:<Name> oder data:image/…;base64,…" },
      x: L("Mittelpunkt x (Standard Gebietsmitte)", true),
      y: L("Mittelpunkt y (Standard Gebietsmitte)", true),
      width: L("Breite (Standard ¼ der kürzeren Gebietsseite)", true),
      height: L("Höhe (Standard = Breite)", true),
      opacity: { type: "number", min: 0, max: 1, optional: true, description: "Deckkraft 0…1 (Standard 1)" },
      layer: {
        type: "string",
        enum: ["front", "back"],
        optional: true,
        description: "vor oder hinter dem Feld",
      },
      background: { type: "boolean", optional: true, description: "über das ganze Gebiet hinter dem Feld" },
      locked: {
        type: "boolean",
        optional: true,
        description: "als Vorlage sperren: im Feld nicht anklickbar/verschiebbar (Nachzeichnen)",
      },
      id: { type: "string", optional: true, description: "eigene ID (Standard: N1, N2 …)" },
    },
    returns: "{ id }",
    example: { src: "clipart:house", x: "150 mm", y: "50 mm", width: "30 mm" },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const src = p.src as string;
      if (!validImageSource(src))
        throw reject("Bildquelle: nur clipart:<Name> oder eine Daten-URL (PNG, JPEG, SVG)");
      const id = (p.id as string | undefined) ?? nextAnnotationId(d);
      const bg = p.background === true;
      const width = bg
        ? d.domain.width
        : ((p.width as number | undefined) ?? Math.min(d.domain.width, d.domain.height) / 4);
      const annotation: Annotation = {
        id,
        kind: "image",
        src,
        x: bg ? d.domain.width / 2 : ((p.x as number | undefined) ?? d.domain.width / 2),
        y: bg ? d.domain.height / 2 : ((p.y as number | undefined) ?? d.domain.height / 2),
        width,
        height: bg ? d.domain.height : ((p.height as number | undefined) ?? width),
        ...(p.opacity !== undefined ? { opacity: p.opacity as number } : {}),
        ...(bg
          ? { layer: "back" as const }
          : p.layer !== undefined
            ? { layer: p.layer as "front" | "back" }
            : {}),
        ...(p.locked === true ? { locked: true } : {}),
      };
      execChecked(ctx, { type: "addAnnotation", annotation });
      return { id };
    },
  },
  {
    name: "image.graph",
    group: "image",
    edit: true,
    summary:
      "Setzt einen Graphen der Sensorwerte ins Feld (Standard: alle Sensoren, 40 % × 20 % des Gebiets, mittig). Nicht im PNG- und Videoexport.",
    params: {
      x: L("Mittelpunkt x", true),
      y: L("Mittelpunkt y", true),
      width: L("Breite", true),
      height: L("Höhe", true),
      sensors: {
        type: "array",
        items: { type: "string", description: "ID" },
        optional: true,
        description: "IDs der Sensoren",
      },
      id: { type: "string", optional: true, description: "eigene ID" },
    },
    returns: "{ id }",
    example: { sensors: ["T1"] },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const ids = p.sensors as string[] | undefined;
      const known = new Set(sceneSensors(d).map((s) => s.id));
      const missing = ids?.find((x) => !known.has(x));
      if (missing !== undefined) throw reject(`Sensor „${missing}“ gibt es nicht`);
      const id = (p.id as string | undefined) ?? nextAnnotationId(d);
      const annotation: Annotation = {
        id,
        kind: "graph",
        x: (p.x as number | undefined) ?? d.domain.width / 2,
        y: (p.y as number | undefined) ?? d.domain.height / 2,
        width: (p.width as number | undefined) ?? d.domain.width * 0.4,
        height: (p.height as number | undefined) ?? d.domain.height * 0.2,
        ...(ids ? { sensors: ids } : {}),
      };
      execChecked(ctx, { type: "addAnnotation", annotation });
      return { id };
    },
  },
  {
    name: "image.update",
    group: "image",
    edit: true,
    summary:
      "Ändert Quelle, Lage, Größe, Deckkraft, Ebene oder Sperre (Vorlage) eines Bilds bzw. Lage, Größe, Sensoren eines Feldgraphen.",
    params: {
      id: { type: "string", description: "ID des Bilds bzw. Feldgraphen" },
      src: { type: "string", optional: true, description: "neue Bildquelle (Bild)" },
      x: L("Mittelpunkt x", true),
      y: L("Mittelpunkt y", true),
      width: L("Breite", true),
      height: L("Höhe", true),
      opacity: { type: "number", min: 0, max: 1, optional: true, description: "Deckkraft (Bild)" },
      layer: { type: "string", enum: ["front", "back"], optional: true, description: "Ebene (Bild)" },
      locked: { type: "boolean", optional: true, description: "als Vorlage sperren (Bild); false entsperrt" },
      sensors: {
        type: "array",
        items: { type: "string", description: "ID" },
        optional: true,
        description: "Sensoren (Feldgraph)",
      },
    },
    returns: "true",
    example: { id: "N2", opacity: 0.5 },
    run: (ctx, p) => {
      const a = sceneAnnotations(ctx.host.doc()).find((x) => x.id === p.id);
      if (!a || (a.kind !== "image" && a.kind !== "graph"))
        throw reject(`Bild oder Feldgraph „${p.id}“ gibt es nicht`);
      if (p.src !== undefined && !validImageSource(p.src as string))
        throw reject("Bildquelle: nur clipart:<Name> oder eine Daten-URL (PNG, JPEG, SVG)");
      const changes: AnnotationChanges = {};
      for (const k of ["src", "x", "y", "width", "height", "opacity", "layer", "sensors"] as const)
        if (p[k] !== undefined) (changes as Record<string, unknown>)[k] = p[k];
      if (p.locked !== undefined) {
        if (a.kind !== "image") throw reject("Sperren als Vorlage gibt es nur für Bilder");
        changes.locked = p.locked === true ? true : undefined;
      }
      execChecked(ctx, { type: "updateAnnotation", id: a.id, changes });
      return true;
    },
  },
  {
    name: "image.scale",
    group: "image",
    edit: true,
    summary:
      "Maßstab über Bezugsmaß (Nachzeichnen): Zwei Punkte im Bild (Feldlage, z. B. Radmitte zu Radmitte) sollen die wahre Länge haben; das Bild wird um ihren Mittelpunkt skaliert, das Seitenverhältnis bleibt.",
    params: {
      id: { type: "string", description: "ID des Bilds" },
      ax: L("Bezugspunkt A, x"),
      ay: L("Bezugspunkt A, y"),
      bx: L("Bezugspunkt B, x"),
      by: L("Bezugspunkt B, y"),
      length: L("wahre Länge der Strecke A–B"),
    },
    returns: "{ x, y, width, height } des Bilds danach (m)",
    example: { id: "N2", ax: "165 mm", ay: "80 mm", bx: "175 mm", by: "80 mm", length: "2.7 m" },
    run: (ctx, p) => {
      const a = sceneAnnotations(ctx.host.doc()).find((x) => x.id === p.id);
      if (a?.kind !== "image") throw reject(`Bild „${p.id}“ gibt es nicht`);
      const c = scaleImageToReference(
        a,
        [p.ax as number, p.ay as number],
        [p.bx as number, p.by as number],
        p.length as number,
      );
      if (!c) throw reject("Bezugspunkte fallen zusammen oder die Länge ist nicht positiv");
      execChecked(ctx, { type: "updateAnnotation", id: a.id, changes: c });
      return c;
    },
  },
  {
    name: "image.delete",
    group: "image",
    edit: true,
    summary: "Löscht ein Bild oder einen Feldgraphen.",
    params: { id: { type: "string", description: "ID" } },
    returns: "true",
    example: { id: "N2" },
    run: (ctx, p) => {
      const a = sceneAnnotations(ctx.host.doc()).find((x) => x.id === p.id);
      if (!a || (a.kind !== "image" && a.kind !== "graph"))
        throw reject(`Bild oder Feldgraph „${p.id}“ gibt es nicht`);
      exec(ctx, { type: "deleteAnnotation", id: a.id });
      return true;
    },
  },
  {
    name: "image.trace",
    group: "image",
    edit: true,
    summary:
      "Erkennt die Umrisse eines Bilds im Feld und übernimmt sie als Pfadformen an der Stelle des Bilds – je Teil eine Form (merge: eine Form), ein Schritt der Historie. Verfahren (Task_45/46/78): threshold = Schwelle fest oder nach Otsu; object = Farbmodell im Rahmen mit Saaten; brush = Pinselstriche über der Kontur (innen Objekt, außen Hintergrund, Kante im Streifen; refine = Rand im Band verfeinern); path = Anker, verbunden über Kantenwege; ai = KI-Segmentierer (EdgeTAM) mit Klicks (object/background) oder Rahmen, Rand danach auf die Bildkante verfeinert – nur in der App (Modell ≈ 21 MB, beim ersten Gebrauch geladen). Auswahl per Punkt, größtes Teil, Löcher. dryRun liefert nur Kennzahlen. Läuft, wo die Laufzeit Bilder dekodieren kann (App).",
    params: {
      id: { type: "string", description: "ID des Bild-Feldobjekts" },
      mode: {
        type: "string",
        enum: ["threshold", "object", "brush", "path", "ai"],
        optional: true,
        description: "Verfahren (Standard threshold)",
      },
      frame: {
        type: "array",
        optional: true,
        items: { type: "number", min: 0, max: 1, description: "Bildanteil" },
        description:
          "Rahmen [u0, v0, u1, v1] (threshold, object, path, ai; object ohne Rahmen: Bild mit 2 % Einzug; ai: Rahmen-Prompt; ohne Klick und Rahmen Klick in die Bildmitte)",
      },
      object: UV_LIST("object: Objekt-Saaten; ai: Klicks auf das Objekt"),
      background: UV_LIST("object: Hintergrund-Saaten; ai: Klicks auf den Hintergrund"),
      tolerateLightness: {
        type: "boolean",
        optional: true,
        description: "object, brush: Helligkeit schwächer gewichten (Schatten, Glanz)",
      },
      strokes: UV_LISTS("brush: Striche als Punktfolgen; mindestens einer muss das Objekt umschließen"),
      radius: {
        type: "number",
        min: 1,
        max: 512,
        optional: true,
        description: "brush: Pinselradius in Bildpixeln (Standard 8)",
      },
      refine: {
        type: "boolean",
        optional: true,
        description: "brush: Rand im Band seitenbewusst verfeinern (Standard false; ai: immer)",
      },
      wheels: {
        type: "boolean",
        optional: true,
        description: "brush, ai: Räder als Kreise und Bodenlinie (Fahrzeug in Seitenansicht; Standard false)",
      },
      path: UV_LISTS("path: geschlossene Züge, je mindestens 3 Anker"),
      snap: {
        type: "boolean",
        optional: true,
        description: "path: Anker über Kantenwege verbinden (Standard true)",
      },
      select: UV_LIST("nur Teile, die einen dieser Punkte enthalten"),
      keep: {
        type: "string",
        enum: ["all", "largest"],
        optional: true,
        description: "Standardauswahl ohne select (Standard all; object, ai: largest)",
      },
      fillHoles: {
        type: "boolean",
        optional: true,
        description: "Löcher weglassen (Standard false; object, ai: true)",
      },
      holes: UV_LIST("Punkte in Löchern: kehren fillHoles je Loch um"),
      maxNodes: {
        type: "number",
        integer: true,
        min: 8,
        max: 2048,
        optional: true,
        description: "Knotenobergrenze über alle gewählten Teile (Toleranz wird bis 8 px erhöht)",
      },
      levelGround: {
        type: "boolean",
        optional: true,
        description: "längste untere Hüllkante waagerecht drehen (0,2° … 15°)",
      },
      smooth: {
        type: "boolean",
        optional: true,
        description:
          "Konturen glätten (Task_80): Geraden als Strecken, Kurven G1-stetig bzw. als Kreisbögen, Ecken scharf; Toleranz = detail (Dialog: 4 px). Standard false = Kurvenanpassung aus Task_45",
      },
      channel: {
        type: "string",
        enum: ["luma", "alpha", "color"],
        optional: true,
        description:
          "Kanal: luma = dunkel ist Vordergrund (Standard), alpha = deckend, color = weit weg von color",
      },
      color: {
        type: "string",
        optional: true,
        description: "Hintergrundfarbe #rrggbb für channel color (Standard #ffffff)",
      },
      threshold: {
        type: "number",
        min: 0,
        max: 1,
        optional: true,
        description: "Schwelle 0…1 auf dem Kanal (Standard: automatisch nach Otsu)",
      },
      invert: { type: "boolean", optional: true, description: "Vorder- und Hintergrund tauschen" },
      blur: {
        type: "number",
        min: 0,
        max: 4,
        optional: true,
        description: "Glättung σ in Arbeitspixeln (Standard 0,7)",
      },
      minArea: {
        type: "number",
        min: 0,
        max: 0.2,
        optional: true,
        description: "Mindestfläche je Kontur als Anteil der Bildfläche (Standard 0,001)",
      },
      detail: {
        type: "number",
        min: 0.25,
        max: 8,
        optional: true,
        description: "Toleranz der Kurvenanpassung in Arbeitspixeln (Standard 1; größer = weniger Knoten)",
      },
      maxSide: {
        type: "number",
        integer: true,
        min: 64,
        max: 4096,
        optional: true,
        description: "lange Seite der Arbeitsgröße in px (Standard 1024)",
      },
      material: {
        type: "string",
        optional: true,
        description: "Material der neuen Formen (Standard: zuletzt gezeichnete Form)",
      },
      merge: {
        type: "boolean",
        optional: true,
        description: "alle Teile zu einer Form (Standard false: je Teil eine Form)",
      },
      dryRun: {
        type: "boolean",
        optional: true,
        description: "nur erkennen: Kennzahlen, Schwelle, Warnungen; nichts ändern",
      },
    },
    returns:
      "{ ids, mode, threshold (verwendete Schwelle 0…1), detected, selected, unmatched, angle (°), detail (px), trace: { parts, holes, nodes }, stats, warnings } (dryRun ohne ids)",
    example: { id: "N2", detail: 1, dryRun: true },
    run: async (ctx, p) => {
      const d = ctx.host.doc();
      const a = sceneAnnotations(d).find((x) => x.id === p.id);
      if (a?.kind !== "image") throw reject(`Bild „${p.id}“ gibt es nicht`);
      if (!ctx.host.decodeImage)
        throw new ApiError("unavailable", "Bilder dekodieren wird von dieser Laufzeit nicht unterstützt");
      const img = await ctx.host.decodeImage(a.src);
      let color: [number, number, number] = [255, 255, 255];
      if (p.color !== undefined) {
        if (!/^#[0-9a-f]{6}$/i.test(p.color as string))
          throw new ApiError("invalid_params", "color: #rrggbb erwartet", "color");
        const h = p.color as string;
        color = [1, 3, 5].map((k) => Number.parseInt(h.slice(k, k + 2), 16)) as [number, number, number];
      }
      const mode = (p.mode as string | undefined) ?? "threshold";
      const frame = p.frame as number[] | undefined;
      if (
        frame !== undefined &&
        (frame.length !== 4 ||
          !((frame[0] as number) < (frame[2] as number) && (frame[1] as number) < (frame[3] as number)))
      )
        throw new ApiError(
          "invalid_params",
          "frame: [u0, v0, u1, v1] mit u0 < u1 und v0 < v1 erwartet",
          "frame",
        );
      const sel: Partial<TraceSelection> = {
        select: uvList(p.select, "select"),
        holes: uvList(p.holes, "holes"),
        ...(p.keep !== undefined ? { keep: p.keep as TraceSelection["keep"] } : {}),
        ...(p.fillHoles !== undefined ? { fillHoles: p.fillHoles as boolean } : {}),
        ...(p.maxNodes !== undefined ? { maxNodes: p.maxNodes as number } : {}),
        ...(p.levelGround !== undefined ? { levelGround: p.levelGround as boolean } : {}),
        ...(p.smooth !== undefined ? { smooth: p.smooth as boolean } : {}),
      };
      const common = {
        ...(frame !== undefined ? { frame: frame as unknown as Frame } : {}),
        ...(p.blur !== undefined ? { blur: p.blur as number } : {}),
        ...(p.minArea !== undefined ? { minArea: p.minArea as number } : {}),
        ...(p.detail !== undefined ? { detail: p.detail as number } : {}),
        ...(p.maxSide !== undefined ? { maxSide: p.maxSide as number } : {}),
        ...(p.tolerateLightness !== undefined ? { tolerateLightness: p.tolerateLightness as boolean } : {}),
      };
      let res: TraceResult;
      // Objekt-, Pinsel- und Pfadsuche als eigene Chunks (Task_68: nicht im Start-Chunk)
      if (mode === "object")
        res = (await import("../core/trace/object")).objectTrace(img, {
          ...common,
          object: uvList(p.object, "object"),
          background: uvList(p.background, "background"),
          ...sel,
        });
      else if (mode === "brush") {
        const strokes = ((p.strokes ?? []) as unknown[]).map((z, k) => uvList(z, `strokes[${k}]`));
        if (strokes.length === 0) throw new ApiError("invalid_params", "brush: strokes erwartet", "strokes");
        res = (await import("../core/trace/brush")).brushTrace(img, {
          ...common,
          strokes,
          ...(p.radius !== undefined ? { radius: p.radius as number } : {}),
          ...(p.refine !== undefined ? { refine: p.refine as boolean } : {}),
          ...(p.wheels !== undefined ? { wheels: p.wheels as boolean } : {}),
          ...sel,
        });
      } else if (mode === "ai") {
        if (!ctx.host.segmentImage)
          throw new ApiError(
            "unavailable",
            "KI-Segmentierung ist in dieser Laufzeit nicht verfügbar (Modell nur in der App: Bild nachzeichnen → KI)",
          );
        const pts = [
          ...uvList(p.object, "object").map(([u, v]) => ({
            x: u * img.width,
            y: v * img.height,
            label: 1 as const,
          })),
          ...uvList(p.background, "background").map(([u, v]) => ({
            x: u * img.width,
            y: v * img.height,
            label: 0 as const,
          })),
        ];
        // ohne Klick und Rahmen: Klick in die Bildmitte (Vorversuch: ganzes Bild als Rahmen greift daneben)
        if (pts.length === 0 && !frame) pts.push({ x: img.width / 2, y: img.height / 2, label: 1 });
        const f = frame;
        const box = f
          ? ([
              (f[0] as number) * img.width,
              (f[1] as number) * img.height,
              (f[2] as number) * img.width,
              (f[3] as number) * img.height,
            ] as [number, number, number, number])
          : undefined;
        const mask = await ctx.host.segmentImage(img, { points: pts, ...(box ? { box } : {}) });
        const { frame: _f, ...rest } = common as typeof common & { frame?: Frame };
        res = (await import("../core/trace/mask")).maskTrace(img, mask, {
          ...rest,
          ...(p.wheels !== undefined ? { wheels: p.wheels as boolean } : {}),
          ...sel,
        });
      } else if (mode === "path") {
        const path = ((p.path ?? []) as unknown[]).map((z, k) => uvList(z, `path[${k}]`));
        if (path.length === 0 || path.some((z) => z.length < 3))
          throw new ApiError("invalid_params", "path: je Zug mindestens 3 Anker", "path");
        res = (await import("../core/trace/livewire")).pathTrace(img, {
          ...common,
          path,
          ...(p.snap !== undefined ? { snap: p.snap as boolean } : {}),
          ...sel,
        });
      } else
        res = traceImage(img, {
          channel: p.channel ?? "luma",
          color,
          threshold: p.threshold ?? "otsu",
          invert: p.invert ?? false,
          ...common,
          ...sel,
        });
      const head = {
        mode,
        threshold: res.threshold,
        detected: res.detected,
        selected: res.selected,
        unmatched: res.unmatched,
        angle: res.angle,
        detail: res.detail,
        trace: res.stats,
      };
      if (res.source.outlines.length === 0) {
        if (p.dryRun === true) return { ...head, stats: null, warnings: [] };
        throw reject("Keine Umrisse erkannt – Schwelle, Invertieren oder Mindestfläche ändern");
      }
      const box = { x: a.x, y: a.y, width: a.width, height: a.height };
      let plan: ImportPlan;
      try {
        plan = planImport(d, res.source, {
          placement: {
            mode: "matrix",
            m: imageMatrix(res.source.viewport as NonNullable<ImportSource["viewport"]>, box),
          },
          merge: p.merge ?? false,
          groups: { trace: p.material !== undefined ? { material: p.material as string } : {} },
        });
      } catch (e) {
        throw e instanceof ImportError ? reject(e.message) : e;
      }
      if (p.dryRun === true) return { ...head, stats: plan.stats, warnings: plan.warnings };
      const { command, ids } = importCommand(d, plan);
      execChecked(ctx, command);
      return { ids, ...head, stats: plan.stats, warnings: plan.warnings };
    },
  },
  {
    name: "image.list",
    group: "image",
    summary: "Listet Bilder und Feldgraphen; eigene Bilder mit gekürzter Quelle („data:image/png;base64,…“).",
    params: {},
    returns: "Liste der Bilder und Feldgraphen",
    example: {},
    run: (ctx) =>
      sceneAnnotations(ctx.host.doc())
        .filter((a) => a.kind === "image" || a.kind === "graph")
        .map((a) =>
          a.kind === "image" && a.src.startsWith("data:")
            ? { ...a, src: `${a.src.slice(0, a.src.indexOf(",") + 1)}…` }
            : a,
        ),
  },
  // ------------------------------------------------------------------ Partikel (Task_38)
  {
    name: "particle.add",
    group: "particle",
    edit: true,
    summary:
      "Setzt ein Partikel (Kugel mit Durchmesser und Dichte) mit Anfangsgeschwindigkeit. Es bewegt sich unter Schwerkraft, Auftrieb und Widerstand im Fluid der Szene und stößt an Körper (Stoßzahl je Material) und andere Partikel. Mit `motion` folgt es einer vorgegebenen Bahn (linear: vx, vy; rotation: cx, cy, omega in rad/s) und kann Sensoren tragen (`sensor.attach`).",
    params: {
      x: L("Mittelpunkt x"),
      y: L("Mittelpunkt y"),
      diameter: L("Durchmesser (Standard 2 mm)", true),
      density: {
        type: "number",
        quantity: "density",
        optional: true,
        description: "Dichte (Standard 1000 kg/m³)",
      },
      vx: { type: "number", quantity: "velocity", optional: true, description: "Anfangsgeschwindigkeit x" },
      vy: { type: "number", quantity: "velocity", optional: true, description: "Anfangsgeschwindigkeit y" },
      restitution: { type: "number", min: 0, max: 1, optional: true, description: "Stoßzahl (Standard 0,8)" },
      motion: { type: "json", optional: true, description: "vorgegebene Bewegung wie im Szenenformat" },
      temperature: {
        type: "number",
        quantity: "temperature",
        optional: true,
        description: "Temperatur (Task_39; fehlt: ohne Wärmeaustausch)",
      },
      specificHeat: {
        type: "number",
        min: 0,
        optional: true,
        description: "spez. Wärmekapazität in J/(kg·K) (Standard 800)",
      },
      conductivity: {
        type: "number",
        min: 0,
        optional: true,
        description: "Wärmeleitfähigkeit in W/(m·K) (fehlt: keine Thermophorese)",
      },
      name: { type: "string", optional: true, description: "Anzeigename (Standard: die ID)" },
      id: { type: "string", optional: true, description: "eigene ID (Standard: P1, P2, …)" },
    },
    returns: "{ id }",
    example: { x: "50 mm", y: "90 mm", diameter: "3 mm", density: 7800 },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const id = (p.id as string | undefined) ?? nextParticleId(d, "particle");
      const particle: Particle = {
        id,
        name: (p.name as string | undefined) ?? id,
        x: p.x as number,
        y: p.y as number,
        diameter: (p.diameter as number | undefined) ?? DEFAULT_PARTICLE.diameter,
        density: (p.density as number | undefined) ?? DEFAULT_PARTICLE.density,
      };
      for (const k of [
        "vx",
        "vy",
        "restitution",
        "motion",
        "temperature",
        "specificHeat",
        "conductivity",
      ] as const)
        if (p[k] !== undefined) (particle as unknown as Record<string, unknown>)[k] = p[k];
      exec(ctx, { type: "addParticle", particle });
      return { id };
    },
  },
  {
    name: "particle.update",
    group: "particle",
    edit: true,
    summary: "Ändert Felder eines Partikels; `motion: null` entfernt die vorgegebene Bewegung.",
    params: {
      id: { type: "string", description: "ID des Partikels" },
      name: { type: "string", optional: true, description: "Anzeigename" },
      x: L("Mittelpunkt x", true),
      y: L("Mittelpunkt y", true),
      diameter: L("Durchmesser", true),
      density: { type: "number", quantity: "density", optional: true, description: "Dichte" },
      vx: { type: "number", quantity: "velocity", optional: true, description: "Anfangsgeschwindigkeit x" },
      vy: { type: "number", quantity: "velocity", optional: true, description: "Anfangsgeschwindigkeit y" },
      restitution: { type: "number", min: 0, max: 1, optional: true, description: "Stoßzahl" },
      motion: { type: "json", optional: true, description: "vorgegebene Bewegung oder null" },
      temperature: {
        type: "number",
        quantity: "temperature",
        optional: true,
        description: "Temperatur (Task_39; fehlt: ohne Wärmeaustausch)",
      },
      specificHeat: {
        type: "number",
        min: 0,
        optional: true,
        description: "spez. Wärmekapazität in J/(kg·K) (Standard 800)",
      },
      conductivity: {
        type: "number",
        min: 0,
        optional: true,
        description: "Wärmeleitfähigkeit in W/(m·K) (fehlt: keine Thermophorese)",
      },
    },
    returns: "true",
    example: { id: "P1", vx: "0.2 m/s" },
    run: (ctx, p) => {
      const changes: Record<string, unknown> = {};
      for (const k of [
        "name",
        "x",
        "y",
        "diameter",
        "density",
        "vx",
        "vy",
        "restitution",
        "motion",
        "temperature",
        "specificHeat",
        "conductivity",
      ] as const)
        if (p[k] !== undefined) changes[k] = p[k] === null ? undefined : p[k];
      if (p.motion === null) changes.motion = undefined;
      exec(ctx, { type: "updateParticle", id: p.id as string, changes: changes as ParticleChanges });
      return true;
    },
  },
  {
    name: "particle.delete",
    group: "particle",
    edit: true,
    summary: "Löscht ein Partikel.",
    params: { id: { type: "string", description: "ID des Partikels" } },
    returns: "true",
    example: { id: "P1" },
    run: (ctx, p) => {
      exec(ctx, { type: "deleteParticle", id: p.id as string });
      return true;
    },
  },
  {
    name: "feeder.add",
    group: "particle",
    edit: true,
    summary:
      "Setzt eine Partikelquelle: Strecke der Breite width um (x, y), Ausströmrichtung angle (0 = +x, −90° = nach unten), rate Partikel je s mit speed; höchstens max Partikel (Standard 500, gesamt 5000).",
    params: {
      x: L("Mittelpunkt x"),
      y: L("Mittelpunkt y"),
      width: L("Breite (Standard ⅕ der kürzeren Gebietsseite)", true),
      angle: {
        type: "number",
        quantity: "angle",
        optional: true,
        description: "Richtung (Standard −90° = nach unten)",
      },
      rate: { type: "number", min: 0, optional: true, description: "Partikel je Sekunde (Standard 10)" },
      speed: {
        type: "number",
        quantity: "velocity",
        optional: true,
        description: "Austrittsgeschwindigkeit (Standard 0)",
      },
      diameter: L("Durchmesser (Standard 2 mm)", true),
      density: {
        type: "number",
        quantity: "density",
        optional: true,
        description: "Dichte (Standard 1000 kg/m³)",
      },
      restitution: { type: "number", min: 0, max: 1, optional: true, description: "Stoßzahl (Standard 0,8)" },
      max: { type: "number", integer: true, min: 0, max: 5000, optional: true, description: "Höchstzahl" },
      temperature: {
        type: "number",
        quantity: "temperature",
        optional: true,
        description: "Temperatur der Partikel (Task_39; fehlt: ohne Wärmeaustausch)",
      },
      specificHeat: {
        type: "number",
        min: 0,
        optional: true,
        description: "spez. Wärmekapazität in J/(kg·K) (Standard 800)",
      },
      conductivity: {
        type: "number",
        min: 0,
        optional: true,
        description: "Wärmeleitfähigkeit in W/(m·K) (fehlt: keine Thermophorese)",
      },
      name: { type: "string", optional: true, description: "Anzeigename (Standard: die ID)" },
      id: { type: "string", optional: true, description: "eigene ID (Standard: F1, F2, …)" },
    },
    returns: "{ id }",
    example: { x: "50 mm", y: "95 mm", rate: 20 },
    run: (ctx, p) => {
      const d = ctx.host.doc();
      const id = (p.id as string | undefined) ?? nextParticleId(d, "feeder");
      const feeder: ParticleFeeder = {
        id,
        name: (p.name as string | undefined) ?? id,
        x: p.x as number,
        y: p.y as number,
        width: (p.width as number | undefined) ?? Math.min(d.domain.width, d.domain.height) / 5,
        angle: (p.angle as number | undefined) ?? -Math.PI / 2,
        rate: (p.rate as number | undefined) ?? 10,
        speed: (p.speed as number | undefined) ?? 0,
        diameter: (p.diameter as number | undefined) ?? DEFAULT_PARTICLE.diameter,
        density: (p.density as number | undefined) ?? DEFAULT_PARTICLE.density,
      };
      if (p.restitution !== undefined) feeder.restitution = p.restitution as number;
      if (p.max !== undefined) feeder.max = p.max as number;
      for (const k of ["temperature", "specificHeat", "conductivity"] as const)
        if (p[k] !== undefined) feeder[k] = p[k] as number;
      exec(ctx, { type: "addFeeder", feeder });
      return { id };
    },
  },
  {
    name: "feeder.update",
    group: "particle",
    edit: true,
    summary: "Ändert Felder einer Partikelquelle.",
    params: {
      id: { type: "string", description: "ID der Quelle" },
      name: { type: "string", optional: true, description: "Anzeigename" },
      x: L("Mittelpunkt x", true),
      y: L("Mittelpunkt y", true),
      width: L("Breite", true),
      angle: { type: "number", quantity: "angle", optional: true, description: "Richtung" },
      rate: { type: "number", min: 0, optional: true, description: "Partikel je Sekunde" },
      speed: {
        type: "number",
        quantity: "velocity",
        optional: true,
        description: "Austrittsgeschwindigkeit",
      },
      diameter: L("Durchmesser", true),
      density: { type: "number", quantity: "density", optional: true, description: "Dichte" },
      restitution: { type: "number", min: 0, max: 1, optional: true, description: "Stoßzahl" },
      max: { type: "number", integer: true, min: 0, max: 5000, optional: true, description: "Höchstzahl" },
      temperature: {
        type: "number",
        quantity: "temperature",
        optional: true,
        description: "Temperatur (Task_39; fehlt: ohne Wärmeaustausch)",
      },
      specificHeat: {
        type: "number",
        min: 0,
        optional: true,
        description: "spez. Wärmekapazität in J/(kg·K) (Standard 800)",
      },
      conductivity: {
        type: "number",
        min: 0,
        optional: true,
        description: "Wärmeleitfähigkeit in W/(m·K) (fehlt: keine Thermophorese)",
      },
    },
    returns: "true",
    example: { id: "F1", rate: 5 },
    run: (ctx, p) => {
      const changes: Record<string, unknown> = {};
      for (const k of [
        "name",
        "x",
        "y",
        "width",
        "angle",
        "rate",
        "speed",
        "diameter",
        "density",
        "restitution",
        "max",
        "temperature",
        "specificHeat",
        "conductivity",
      ] as const)
        if (p[k] !== undefined) changes[k] = p[k];
      exec(ctx, { type: "updateFeeder", id: p.id as string, changes: changes as FeederChanges });
      return true;
    },
  },
  {
    name: "feeder.delete",
    group: "particle",
    edit: true,
    summary: "Löscht eine Partikelquelle (ihre Partikel entfallen).",
    params: { id: { type: "string", description: "ID der Quelle" } },
    returns: "true",
    example: { id: "F1" },
    run: (ctx, p) => {
      exec(ctx, { type: "deleteFeeder", id: p.id as string });
      return true;
    },
  },
  {
    name: "particle.setCollisions",
    group: "particle",
    edit: true,
    summary: "Schaltet die Stöße der Partikel untereinander ein oder aus (Standard: ein).",
    params: { on: { type: "boolean", description: "true = Stöße untereinander" } },
    returns: "true",
    example: { on: false },
    run: (ctx, p) => {
      exec(ctx, { type: "updateScene", changes: { particleCollisions: p.on ? null : false } });
      return true;
    },
  },
  {
    name: "particle.setCoupling",
    group: "particle",
    edit: true,
    summary:
      "Schaltet die Rückwirkung der Partikel ein oder aus (Task_39, Standard: aus): Wärmeaustausch und Stoßwärme gehen ins Temperaturfeld, der Widerstand als Kraft in die Strömung (Schicht = Partikeldurchmesser). Die Partikeltemperatur folgt dem Feld auch ohne Rückwirkung.",
    params: { on: { type: "boolean", description: "true = Rückwirkung ein" } },
    returns: "true",
    example: { on: true },
    run: (ctx, p) => {
      exec(ctx, { type: "updateScene", changes: { particleCoupling: p.on ? true : null } });
      return true;
    },
  },
  {
    name: "sensor.attach",
    group: "particle",
    edit: true,
    summary:
      "Hängt ein Thermometer oder Anemometer an ein Partikel (misst dann an dessen Ort) oder löst es (particle weglassen).",
    params: {
      id: { type: "string", description: "ID des Sensors" },
      particle: { type: "string", optional: true, description: "ID des Partikels; fehlt: lösen" },
    },
    returns: "true",
    example: { id: "T1", particle: "P1" },
    run: (ctx, p) => {
      exec(ctx, {
        type: "updateSensor",
        id: p.id as string,
        changes: { particle: (p.particle as string) ?? null },
      });
      return true;
    },
  },
  {
    name: "particles.read",
    group: "query",
    summary:
      "Aktueller Zustand aller Partikel (auch der aus Quellen): Ort (m), Geschwindigkeit (m/s), Durchmesser (m), vorgegebene Bewegung, Temperatur (K, falls gesetzt; Task_39); mit der simulierten Zeit und dem Energiestand der Kopplung (J/m: innere Energie, abgegebene Wärme, Stoßwärme, offen).",
    params: {},
    returns: "{ time, particles: [{ id, x, y, vx, vy, diameter, driven, temperature? }], energy? }",
    example: {},
    run: ({ host }) => {
      const st = host.stats();
      const v = st?.particles;
      const out: {
        id: string;
        x: number;
        y: number;
        vx: number;
        vy: number;
        diameter: number;
        driven: boolean;
        temperature?: number;
      }[] = [];
      if (v)
        v.ids.forEach((id, k) => {
          const o = PARTICLE_STRIDE * k;
          out.push({
            id,
            x: v.data[o] as number,
            y: v.data[o + 1] as number,
            vx: v.data[o + 2] as number,
            vy: v.data[o + 3] as number,
            diameter: v.data[o + 4] as number,
            driven: v.data[o + 5] === 1,
            ...(v.T && Number.isFinite(v.T[k]) ? { temperature: v.T[k] as number } : {}),
          });
        });
      return {
        time: st?.simTime ?? 0,
        particles: out,
        ...(v?.energy ? { energy: v.energy } : {}),
      };
    },
  },
  // ------------------------------------------------------------------ Bearbeiten
  {
    name: "edit.undo",
    group: "edit",
    summary: "Macht die letzte Bearbeitung rückgängig (wie Strg+Z).",
    params: {},
    returns: "false, wenn es nichts rückgängig zu machen gab",
    example: {},
    run: ({ host }) => host.undo(),
  },
  {
    name: "edit.redo",
    group: "edit",
    summary: "Stellt die zuletzt rückgängig gemachte Bearbeitung wieder her (wie Strg+Y).",
    params: {},
    returns: "false, wenn es nichts wiederherzustellen gab",
    example: {},
    run: ({ host }) => host.redo(),
  },
  // ------------------------------------------------------------------ Simulation
  {
    name: "sim.play",
    group: "sim",
    summary: "Startet die Simulation.",
    params: {},
    returns: "true",
    example: {},
    run: ({ host }) => {
      host.setRunning(true);
      return true;
    },
  },
  {
    name: "sim.pause",
    group: "sim",
    summary: "Hält die Simulation an.",
    params: {},
    returns: "true",
    example: {},
    run: ({ host }) => {
      host.setRunning(false);
      return true;
    },
  },
  {
    name: "sim.step",
    group: "sim",
    summary: "Rechnet ein Bild weiter (wie der Knopf „Einzelschritt“; nur angehalten wirksam).",
    params: {},
    returns: "true",
    example: {},
    run: ({ host }) => {
      host.step();
      return true;
    },
  },
  {
    name: "sim.reset",
    group: "sim",
    summary:
      "Setzt Feld und Zeit auf t = 0 (Anfangstemperaturen der Szene). Geplante Aufgaben setzen neu auf.",
    params: {},
    returns: "true",
    example: {},
    run: (ctx) => {
      ctx.host.reset();
      ctx.timeReset(0);
      return true;
    },
  },
  {
    name: "sim.heatBrush",
    group: "sim",
    summary:
      "Wärmetropfer (wie Werkzeug „Wärme“): heizt (power > 0) bzw. kühlt (power < 0) eine Kreisfläche, solange er gesetzt ist und die Simulation läuft; eigener Bilanzposten, nicht in der Historie. Ohne x/y: aus.",
    params: {
      x: { type: "number", quantity: "length", optional: true, description: "Mittelpunkt x" },
      y: { type: "number", quantity: "length", optional: true, description: "Mittelpunkt y" },
      radius: {
        type: "number",
        quantity: "length",
        optional: true,
        description: "Radius (Standard 5 % der kürzeren Gebietsseite)",
      },
      power: {
        type: "number",
        quantity: "power",
        optional: true,
        description: "Leistung je Meter Tiefe, negativ = kühlen (Standard 200 W/m)",
      },
    },
    returns: "{ x, y, radius, power } oder null (aus)",
    example: { x: "50 mm", y: "30 mm", radius: "5 mm", power: 100 },
    run: ({ host }, p) => {
      if (!host.setBrush)
        throw new ApiError("unavailable", "Wärmetropfer wird von dieser Laufzeit nicht unterstützt");
      if (p.x === undefined && p.y === undefined) {
        host.setBrush(null);
        return null;
      }
      if (p.x === undefined || p.y === undefined)
        throw new ApiError("invalid_params", "x und y gemeinsam angeben (oder beide weglassen = aus)");
      const d = host.doc().domain;
      const radius = (p.radius as number | undefined) ?? 0.05 * Math.min(d.width, d.height);
      if (!(radius > 0)) throw new ApiError("invalid_params", "radius muss > 0 sein", "radius");
      const b = { x: p.x as number, y: p.y as number, radius, power: (p.power as number | undefined) ?? 200 };
      host.setBrush(b);
      return b;
    },
  },
  {
    name: "sim.setMode",
    group: "sim",
    summary:
      "Genauigkeitsmodus: interactive (große Schritte, schnell) oder accurate (kleine Schritte, Benchmarks).",
    params: { mode: { type: "string", enum: ["interactive", "accurate"], description: "Modus" } },
    returns: "true",
    example: { mode: "accurate" },
    run: ({ host }, p) => {
      host.setMode(p.mode as "interactive" | "accurate");
      return true;
    },
  },
  {
    name: "sim.setSpeed",
    group: "sim",
    summary: "Zeitraffer: Ziel-Echtzeitfaktor 1, 10, 100, 1000 oder max.",
    params: { speed: { type: "string", enum: SPEEDS, description: "Faktor" } },
    returns: "true",
    example: { speed: "100" },
    run: ({ host }, p) => {
      host.setSpeed((p.speed === "max" ? "max" : Number(p.speed)) as ApiSpeed);
      return true;
    },
  },
  {
    name: "sim.setTimeMode",
    group: "sim",
    summary:
      "Zeit-Betriebsart: transient (gemeinsame Uhr, Strömung gekoppelt) oder conduction (Leitungs-Zeitraffer, Strömung angehalten).",
    params: { mode: { type: "string", enum: ["transient", "conduction"], description: "Betriebsart" } },
    returns: "true",
    example: { mode: "conduction" },
    run: ({ host }, p) => {
      host.setTimeMode(p.mode as "transient" | "conduction");
      return true;
    },
  },
  {
    name: "sim.solveSteady",
    group: "sim",
    summary:
      "Löst den stationären Zustand direkt (Mehrgitter-CG). Nicht mit Strömung, Strahlung, Sonne oder Thermostat; Fehler bei Szenen ohne feste Temperatur.",
    params: {},
    returns: "{ converged, iterations, eta, ms }",
    example: {},
    run: async ({ host }) => {
      let r: Awaited<ReturnType<ApiHost["solveSteady"]>>;
      try {
        r = await host.solveSteady();
      } catch (e) {
        throw reject((e as Error).message);
      }
      if (!r)
        throw new ApiError(
          "unavailable",
          "„Stationär lösen“ ist gerade nicht möglich (Laufzeit, Szene oder Rechnung)",
        );
      return {
        converged: r.converged,
        cancelled: r.cancelled,
        iterations: r.iterations,
        eta: r.eta,
        ms: r.ms,
      };
    },
  },
  {
    name: "sim.runFor",
    group: "sim",
    summary:
      "Startet die Simulation und hält sie nach der angegebenen simulierten Dauer genau an (letzter Schritt verkürzt). Antwortet, wenn die Zeit erreicht ist.",
    params: { duration: { type: "number", quantity: "time", min: 0, description: "simulierte Dauer" } },
    returns: "{ time } beim Anhalten",
    example: { duration: 0 },
    run: (ctx, p) => {
      // Planerzeit (nach Reset/Laden sofort aktuell), sonst der Laufzeitstand
      const now = ctx.scheduler.time ?? ctx.host.stats()?.simTime ?? 0;
      const d = p.duration as number;
      if (!(d > 0)) {
        ctx.host.setRunning(false);
        return { time: now };
      }
      return new Promise((resolve) => {
        ctx.scheduler.at(now + d, (t) => {
          ctx.host.setRunning(false);
          resolve({ time: t });
        });
        ctx.host.setRunning(true);
      });
    },
  },
  {
    name: "history.list",
    group: "sim",
    summary:
      "Verlauf (Task_26): gespeicherte Zustände im Ringpuffer mit simulierter Zeit, gewählter Eintrag (`cursor`, null = Gegenwart), Spanne und Speicher. `supported: false` mit `reason` (off, budget, unavailable), wenn der Verlauf aus ist.",
    params: {},
    returns:
      "{ supported, reason?, entries: [{ id, time, stepCount, jump? }], cursor, span, usedBytes, budgetBytes }",
    example: {},
    run: ({ host }) => {
      const h = historyHost(host);
      const i = h.historyInfo();
      return {
        supported: i.supported,
        ...(i.reason ? { reason: i.reason } : {}),
        entries: i.entries.map((e) => ({ ...e })),
        cursor: i.cursor,
        span: i.span,
        usedBytes: i.usedBytes,
        budgetBytes: i.budgetBytes,
      };
    },
  },
  {
    name: "history.seek",
    group: "sim",
    summary:
      "Spult im Pausenzustand auf einen gespeicherten Zustand (`entry`) oder den nächstgelegenen zu einer Zeit (`time`, rastet ein). Danach liefern sim.status, sensors.read, balance.get und view.image diesen Zeitpunkt; sim.start rechnet von dort weiter und verwirft die spätere Zukunft.",
    params: {
      time: {
        type: "number",
        quantity: "time",
        min: 0,
        optional: true,
        description: "Zielzeit (rastet ein)",
      },
      entry: {
        type: "number",
        integer: true,
        min: 1,
        optional: true,
        description: "Eintrag (id aus history.list)",
      },
    },
    returns: "{ id, time, stepCount, jump? }",
    example: { time: 0 },
    run: async ({ host }, p) => {
      const h = historyHost(host);
      if (p.time === undefined && p.entry === undefined)
        throw new ApiError("invalid_params", "time oder entry angeben");
      if (host.stats()?.running) throw new ApiError("unavailable", "Spulen nur angehalten (sim.pause)");
      const target = p.entry !== undefined ? { entry: p.entry as number } : { time: p.time as number };
      const e = await h.historySeek(target);
      if (!e) throw reject("Kein passender Eintrag im Verlauf");
      return { ...e };
    },
  },
  {
    name: "history.step",
    group: "sim",
    summary:
      "Im Pausenzustand einen Eintrag zurück (-1) oder vor (1); `big` springt zehn Einträge (begrenzt auf Anfang/Ende).",
    params: {
      direction: { type: "number", integer: true, min: -1, max: 1, description: "-1 zurück, 1 vor" },
      big: { type: "boolean", optional: true, description: "großer Sprung (zehn Einträge)" },
    },
    returns: "{ id, time, stepCount, jump? }",
    example: { direction: -1 },
    run: async ({ host }, p) => {
      const h = historyHost(host);
      const d = p.direction as number;
      if (d !== -1 && d !== 1) throw new ApiError("invalid_params", "direction ist -1 oder 1", "direction");
      if (host.stats()?.running) throw new ApiError("unavailable", "Spulen nur angehalten (sim.pause)");
      const e = await h.historyStep(d, !!p.big);
      if (!e) throw reject("Rand des Verlaufs erreicht (kein weiterer Eintrag)");
      return { ...e };
    },
  },
  {
    name: "sim.status",
    group: "query",
    summary:
      "Laufzeitzustand: Rechenwerk (gpu/cpu, Gittergrenze), läuft, simulierte Zeit, Schritte, GPU-Zeit des letzten Rechen-Batches (`gpuMs`, ms, Entwicklerhilfe; null im CPU-Modus bzw. ohne Messung), Modus, Zeitraffer, Gitter, Schrittweite, Feldspanne, Strömung, Strahlung, Sonne, Thermostate. `warnings` listet Einschränkungen des Ergebnisses: „convectionOff“ = Leitungs-Zeitraffer bei eingeschalteter Strömung, Konvektion wird nicht gerechnet (für Konvektion `sim.setTimeMode` „transient“).",
    params: {},
    returns: "Statusobjekt (SI) mit `warnings: string[]`",
    example: {},
    run: ({ host }) => status(host),
  },
  // ------------------------------------------------------------------ Abfragen
  {
    name: "sensors.read",
    group: "query",
    summary:
      "Letzte Messwerte aller Sensoren (K, W/m bzw. m/s) mit der simulierten Zeit der Auswertung. Wärmestromsensoren messen die Summe aus Leitung, Enthalpiestrom der Strömung ρc_p·u·(T − T_ref) und Strahlung; `parts` nennt die Anteile (W/m).",
    params: {},
    returns: "Liste { id, name, kind, value, unit, time, parts? { conduction, advection, radiation } }",
    example: {},
    run: ({ host }) => readings(host),
  },
  {
    name: "sensors.log",
    group: "query",
    summary: "Verlauf der Sensorwerte: json (SI) oder csv (Anzeigeeinheiten, wie der CSV-Export).",
    params: {
      format: {
        type: "string",
        enum: ["json", "csv"],
        optional: true,
        description: "Format (Standard json)",
      },
    },
    returns:
      "json: { time: [...], series: { id: [...] } } (Wärmestromsensoren zusätzlich `<id>.conduction`, `<id>.advection`, `<id>.radiation`); csv: Text",
    example: { format: "json" },
    run: ({ host }, p) => {
      const log = host.log();
      if (!log) throw new ApiError("unavailable", "kein Sensorverlauf (keine Laufzeit)");
      const d = host.doc();
      if (p.format === "csv")
        return sensorCsv(log, sceneSensors(d), { ...host.csvUnits(), depth: d.depth ?? 1 });
      const series: Record<string, (number | null)[]> = {};
      for (const id of log.columns) {
        const c = log.column(id);
        if (c) series[id] = Array.from(c, (v) => (Number.isFinite(v) ? v : null));
      }
      return { time: Array.from(log.times()), series };
    },
  },
  {
    name: "balance.get",
    group: "query",
    summary:
      "Energiebilanz seit dem letzten Reset bzw. der letzten Szenenänderung (J je Meter Tiefe) und Genauigkeitsampel.",
    params: {},
    returns: "{ stored, supplied, imbalance, relError, …, accuracy: { level, checks } }",
    example: {},
    run: ({ host }) => {
      const s = host.stats();
      const e = s?.energy;
      const b = e && e.time > 0 ? summarizeBalance(e) : null;
      const verdict = s ? accuracyOf(host.doc(), s, b, host.mode()) : null;
      return { ...(b ?? {}), energy: e ?? null, accuracy: verdict };
    },
  },
  {
    name: "metrics.get",
    group: "query",
    summary:
      "Kennzahlen der gekoppelten Strömung (Pr, Ra, Re, Gr, Regime, Grenzschicht in Zellen, Boussinesq-Warnung; Nu je Wärmestrom-Sensor). null ohne gekoppelte Strömung.",
    params: {},
    returns: "{ regime, nu } oder null",
    example: {},
    run: ({ host }) => {
      const s = host.stats();
      if (!s) return null;
      const r = s.sensors;
      return flowNumbers(host.doc(), s, (id) => {
        const k = r ? r.ids.indexOf(id) : -1;
        return r && k >= 0 ? (r.values[k] as number) : undefined;
      });
    },
  },
  {
    name: "view.setMaterials",
    group: "sim",
    summary:
      "Materialdarstellung auf dem Feld ein- oder ausschalten (Saum in Materialfarbe + Muster; Browser-Einstellung, nicht in der Szene).",
    params: { visible: { type: "boolean", description: "true = anzeigen (Standard der App)" } },
    returns: "{ visible }",
    example: { visible: true },
    run: ({ host }, p) => {
      if (!host.setMaterialsVisible)
        throw new ApiError("unavailable", "Materialdarstellung wird von dieser Anwendung nicht unterstützt");
      host.setMaterialsVisible(p.visible as boolean);
      return { visible: host.materialsVisible?.() ?? (p.visible as boolean) };
    },
  },
  {
    name: "view.get",
    group: "sim",
    summary:
      'Ansicht der App (Task_42): dargestelltes Feld, Farbskala, Bereich der angezeigten Größe ("auto" oder { min, max } in SI der Größe, Temperatur in K), scales = alle festen Farbskalen der Szene je Größe (Task_83), Isothermen und Abstand, Wärmestrompfeile, Overlays (Schalter über dem Feld) und Temperatureinheit. Feste Skalen gehören zur Szene, alles andere ist Browser-Einstellung.',
    params: {},
    returns: "{ field, colormap, range, scales, isotherms, isoStep, arrows, arrowMode, overlays, unit }",
    example: {},
    run: ({ host }) => {
      if (!host.viewSettings)
        throw new ApiError("unavailable", "Ansicht wird von dieser Anwendung nicht unterstützt");
      return apiView(host.viewSettings(), host.csvUnits().temperature, host.doc().colorScales);
    },
  },
  {
    name: "view.set",
    group: "sim",
    summary:
      'Ansicht ändern (Task_42, wie die Ansichtsbefehle von Skripten): nur die genannten Teile. range = "auto" oder { min, max } für die angezeigte Größe (nach einem Feldwechsel im selben Aufruf; SI der Größe, Temperatur und Geschwindigkeit auch als Text mit Einheit); scales = { Größe: "auto" | { min, max } } für temperature, energy (J/m³), speed (m/s), vorticity (1/s), marker (0…1), humidity (0…1), mixingRatio (kg/kg), dewPoint (K). Feste Skalen werden in der Szene gespeichert (ein Schritt der Historie, Task_83); overlays = { Name: true|false } für materials, tracers, streamlines, fluxLines, velocityArrows, rulers, grid, viewFactors, sunRays; unit = Temperatureinheit der Anzeige (°C, K, °F). Liefert die neue Ansicht.',
    params: {
      field: { type: "string", enum: VIEW_FIELDS, optional: true, description: "dargestelltes Feld" },
      colormap: { type: "string", enum: FIELD_COLORMAP_NAMES, optional: true, description: "Farbskala" },
      range: { type: "json", optional: true, description: '"auto" oder { min, max } der angezeigten Größe' },
      scales: {
        type: "json",
        optional: true,
        description: 'feste Farbskalen je Größe: { temperature: { min, max } | "auto", speed: …, … }',
      },
      isotherms: { type: "boolean", optional: true, description: "Isothermen zeigen" },
      isoStep: {
        type: "json",
        optional: true,
        description: '"auto" oder 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50',
      },
      arrows: { type: "boolean", optional: true, description: "Wärmestrompfeile zeigen" },
      arrowMode: { type: "string", enum: ["linear", "log"], optional: true, description: "Pfeillänge" },
      overlays: { type: "json", optional: true, description: "Schalter über dem Feld" },
      unit: {
        type: "string",
        enum: TEMP_UNITS,
        optional: true,
        description: "Temperatureinheit der Anzeige",
      },
    },
    returns: "wie view.get",
    example: { colormap: "graustufen", range: { min: "20 °C", max: "80 °C" }, overlays: { grid: true } },
    run: (ctx, p) => {
      const { host } = ctx;
      if (!host.viewSettings || !host.setViewSettings)
        throw new ApiError("unavailable", "Ansicht wird von dieser Anwendung nicht unterstützt");
      const patch = viewPatch(p, host.viewSettings().field);
      if (patch.unit) {
        if (!host.setTemperatureUnit)
          throw new ApiError("unavailable", "Temperatureinheit ist hier nicht änderbar");
        host.setTemperatureUnit(patch.unit);
      }
      host.setViewSettings(patch.settings);
      if (patch.scales) {
        const cur = host.doc().colorScales;
        const next = applyScales(cur, patch.scales);
        if (JSON.stringify(next ?? null) !== JSON.stringify(cur ?? null))
          execChecked(ctx, { type: "updateScene", changes: { colorScales: next ?? null } });
      }
      return apiView(host.viewSettings(), host.csvUnits().temperature, host.doc().colorScales);
    },
  },
  {
    name: "report.create",
    group: "query",
    summary:
      "Bericht der aktuellen Momentaufnahme (Szene, Körper, Materialien mit Quellen, Sensoren mit Mittel/Extremwerten, Energiebilanz, Genauigkeitsampel, Annahmen, Anhang mit Szene und CSV). Für KI-Clients: format markdown (Text in text) oder json (Modell); pdf/html/markdown liefern die Datei als Base64.",
    params: {
      format: {
        type: "string",
        enum: REPORT_FORMATS,
        description: "pdf, html, markdown (ZIP mit Bildern) oder json",
      },
      language: {
        type: "string",
        enum: ["de", "en"],
        optional: true,
        description: "Sprache (Standard: die der App)",
      },
      template: {
        type: "string",
        enum: ["short", "full"],
        optional: true,
        description: "Vorlage: short = Kurzbericht, full = vollständig (Standard)",
      },
      sections: {
        type: "array",
        optional: true,
        items: { type: "string", enum: SECTION_IDS, description: "Abschnitt" },
        description: `Abschnitte (statt der Vorlage): ${SECTION_IDS.join(", ")}`,
      },
      title: { type: "string", optional: true, description: "Titel (Standard: Simulationsbericht)" },
      author: { type: "string", optional: true, description: "Autor" },
      notes: { type: "string", optional: true, description: "Notizen/Fazit (reiner Text)" },
      paper: {
        type: "string",
        enum: ["A4", "Letter"],
        optional: true,
        description: "Papierformat (Standard A4)",
      },
      download: {
        type: "boolean",
        optional: true,
        description: "zusätzlich in der App herunterladen (Download-Ordner); nicht für json",
      },
    },
    returns:
      "json: Berichtsmodell; sonst { fileName, mimeType, data (Base64), bytes, text? (markdown: bericht.md) }",
    example: { format: "json", template: "short" },
    run: async ({ host }, p) => {
      const language = (p.language as "de" | "en" | undefined) ?? host.locale();
      const template = (p.template as TemplateId | undefined) ?? "full";
      const o: ReportOptions = {
        ...defaultReportOptions(language),
        template,
        sections: p.sections ? orderSections(p.sections as SectionId[]) : TEMPLATES[template],
        title: (p.title as string | undefined) ?? "",
        author: (p.author as string | undefined) ?? "",
        notes: (p.notes as string | undefined) ?? "",
        paper: (p.paper as "A4" | "Letter" | undefined) ?? "A4",
      };
      // Berichtserzeugung als eigener Chunk (Task_68: nicht im Start-Chunk)
      const { createReport } = await import("./report");
      return createReport(host, o, p.format as ReportFormat, !!p.download && p.format !== "json");
    },
  },
  {
    name: "report.compare",
    group: "query",
    summary:
      "Vergleichsbericht über mehrere Varianten (Task_54): Kopf mit Projekt und Lauf-Einstellungen, Übersicht (Rangfolge nach der Zielgröße, Vergleichstabelle mit Δ zur Bezugsvariante, bester Wert markiert), je Variante Notiz, Herkunft, Änderungen, Feldbild (gemeinsame Farbskala), Kennwerte, Bilanz und Genauigkeitsampel, Differenzfelder, Sensorgraphen über alle Varianten, Annahmen, Anhang (Projektdatei und Vergleichs-CSV). Werte = case.compare. Veraltete oder nicht gerechnete Varianten werden markiert (vorher case.run).",
    params: {
      format: {
        type: "string",
        enum: REPORT_FORMATS,
        description: "pdf, html, markdown (ZIP mit Bildern) oder json",
      },
      ids: {
        type: "array",
        items: { type: "string", description: "ID der Variante" },
        optional: true,
        description:
          "Varianten in dieser Reihenfolge (mindestens zwei; Standard: gespeicherte Auswahl, sonst alle)",
      },
      reference: {
        type: "string",
        optional: true,
        description: "Bezugsvariante (Standard: gespeicherte, wenn gewählt, sonst die erste)",
      },
      fields: {
        type: "array",
        optional: true,
        items: { type: "string", enum: SCALED_FIELDS, description: "Größe" },
        description:
          "Task_85: Größen für den Bildvergleich und die Differenzbilder (Standard: gespeicherte Auswahl, sonst temperature; leer = keine Bilder). Größen ohne Ergebnisfeld erscheinen als Hinweis.",
      },
      ...TABLE_FILTER_PARAMS,
      target: {
        type: "string",
        optional: true,
        description:
          "Zielgröße für die Rangfolge: Zeilenschlüssel wie bei case.compare (field.max, sensor.<id>, …)",
      },
      direction: {
        type: "string",
        enum: ["min", "max"],
        optional: true,
        description: "Richtung der Zielgröße: min = kleiner besser (Standard), max = größer besser",
      },
      language: {
        type: "string",
        enum: ["de", "en"],
        optional: true,
        description: "Sprache (Standard: die der App)",
      },
      template: {
        type: "string",
        enum: ["short", "full"],
        optional: true,
        description: "short = nur Übersicht, full = vollständig (Standard)",
      },
      sections: {
        type: "array",
        optional: true,
        items: { type: "string", enum: COMPARE_SECTION_IDS, description: "Abschnitt" },
        description: `Abschnitte (statt der Vorlage): ${COMPARE_SECTION_IDS.join(", ")}`,
      },
      title: { type: "string", optional: true, description: "Titel (Standard: Variantenvergleich)" },
      author: { type: "string", optional: true, description: "Autor" },
      notes: { type: "string", optional: true, description: "Notizen/Fazit (reiner Text)" },
      paper: {
        type: "string",
        enum: ["A4", "Letter"],
        optional: true,
        description: "Papierformat (Standard A4)",
      },
      download: {
        type: "boolean",
        optional: true,
        description: "zusätzlich in der App herunterladen (Download-Ordner); nicht für json",
      },
    },
    returns:
      "json: Berichtsmodell (kind compare); sonst { fileName, mimeType, data (Base64), bytes, text? (markdown: bericht.md) }",
    example: { format: "markdown", target: "field.max", direction: "min", template: "short" },
    run: async ({ host }, p) => {
      const language = (p.language as "de" | "en" | undefined) ?? host.locale();
      const template = (p.template as TemplateId | undefined) ?? "full";
      const target =
        p.target !== undefined
          ? { key: p.target as string, direction: (p.direction as "min" | "max" | undefined) ?? "min" }
          : null;
      const { createCompareReport } = await import("./report-compare");
      return createCompareReport(
        host,
        {
          ...(p.ids !== undefined ? { ids: p.ids as string[] } : {}),
          ...(p.reference !== undefined ? { reference: p.reference as string } : {}),
          target,
          choice: {
            ...(p.fields !== undefined ? { fields: p.fields as ScaledField[] } : {}),
            ...(p.sensors !== undefined ? { sensors: p.sensors as string[] } : {}),
            ...(p.groups !== undefined ? { groups: p.groups as RowGroup[] } : {}),
          },
        },
        {
          ...defaultCompareOptions(language),
          template,
          sections: p.sections
            ? orderCompareSections(p.sections as CompareSectionId[])
            : COMPARE_TEMPLATES[template],
          title: (p.title as string | undefined) ?? "",
          author: (p.author as string | undefined) ?? "",
          notes: (p.notes as string | undefined) ?? "",
          paper: (p.paper as "A4" | "Letter" | undefined) ?? "A4",
        },
        p.format as ReportFormat,
        !!p.download && p.format !== "json",
      );
    },
  },
  {
    name: "view.image",
    group: "query",
    summary:
      "Bild (PNG) des aktuellen Temperaturfelds mit der eingestellten Farbskala; ein Pixel je Zelle, bei großen Gittern verkleinert. Dazu Farbskala und Temperaturbereich (K).",
    params: {
      maxSize: {
        type: "number",
        integer: true,
        min: 16,
        max: 2048,
        optional: true,
        description: "längste Bildseite in px (Standard 512)",
      },
    },
    returns: "{ mimeType, data (Base64), width, height, colormap, range }",
    example: { maxSize: 256 },
    run: async ({ host }, p) => {
      if (!host.image)
        throw new ApiError("unavailable", "Bildexport wird von dieser Anwendung nicht unterstützt");
      const img = await host.image((p.maxSize as number | undefined) ?? 512);
      if (!img) throw new ApiError("unavailable", "kein Feld vorhanden (Laufzeit startet noch?)");
      return img;
    },
  },
  {
    name: "guide.read",
    group: "query",
    summary:
      "Anleitungen für KI-Modelle: Arbeitsablauf, Urteil und Fallstricke, die in den Beschreibungen der Kommandos fehlen. " +
      "Vor dem ersten Schritt einer Aufgabe die passende Anleitung ganz lesen. " +
      `Anleitungen: ${GUIDES.map((g) => `${g.id} – ${g.when}`).join("; ")}. ` +
      "Ohne topic: Übersicht mit Abschnitten und ungefähren Kosten in Token. Abschnitte, die erst später gebraucht werden, nennt later mit dem Zeitpunkt; dann einzeln mit section lesen.",
    params: {
      topic: {
        type: "string",
        optional: true,
        description: `Anleitung: ${GUIDES.map((g) => g.id).join(", ")}; ohne: Übersicht`,
      },
      section: {
        type: "string",
        optional: true,
        description:
          "ein Abschnitt der Anleitung nach seiner Überschrift (auch ohne Nummer oder ein eindeutiger Teil davon); nur mit topic",
      },
    },
    returns:
      "ohne topic { guides: [{ topic, title, when, tokens, sections }] }, sonst { topic, title, section?, tokens, text (Markdown), later?, note? }",
    example: {},
    run: (_ctx, p) => readGuide(p),
  },
  {
    name: "commands.list",
    group: "query",
    summary: "Katalog aller Kommandos mit Beschreibung und Parameterschema (JSON-Schema).",
    params: {},
    returns: "Liste { name, group, summary, params, returns, edit }",
    example: {},
    run: () => {
      throw new Error("wird von HeatApi beantwortet");
    },
  },
];
