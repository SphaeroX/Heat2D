// Prüfung und Normalisierung eines Szenendokuments aus beliebiger Eingabe (JSON oder Kommando-Ergebnis).
// Jeder Fehler nennt den Pfad des Feldes und den Grund. Feldbeschreibung: docs/scene-format.md.

import { validImageSource } from "./annotations";
import { type ColorScales, isScaledField, SCALED_FIELDS, type ScaledField } from "./color-scales";
import { hasCavity } from "./container";
import { isSimplePolygon, type Point } from "./geometry";
import { edgeCount, isValidEdge } from "./outlet";
import { type PathGeometry, validatePath } from "./path";
import {
  type Annotation,
  type BoundarySpec,
  COLOR_RE,
  type Container,
  type ContainerFill,
  type DepthLoss,
  type FanOutlet,
  type FlowBoundary,
  type FlowSettings,
  type Geometry,
  type Gravity,
  type InflowState,
  isTextureId,
  type Material,
  type Particle,
  type ParticleFeeder,
  type PathNode,
  type RadiationBoundary,
  type RadiationSettings,
  type Role,
  type SceneDocument,
  type Schedule,
  type Sensor,
  type Shape,
  type ShapeLock,
  SIDES,
  type Side,
  type SunSettings,
  type SunShade,
  TEXTURES,
  type TextureId,
  type Thermistor,
  type Thermostat,
} from "./types";

/** Höchstzahl Zellen je Richtung (Speichergrenzen der GPU, siehe docs/architecture.md). */
export const MAX_CELLS_PER_AXIS = 8192;

export class SceneValidationError extends Error {
  constructor(
    /** Pfad des fehlerhaften Feldes, z. B. `scene.shapes[2].geometry.width`; leer = ganze Datei */
    readonly path: string,
    readonly reason: string,
  ) {
    super(`${path || "Datei"}: ${reason}`);
    this.name = "SceneValidationError";
  }
}

type Obj = Record<string, unknown>;

const fail = (path: string, reason: string): never => {
  throw new SceneValidationError(path, reason);
};

const join = (path: string, key: string) => (path ? `${path}.${key}` : key);

function obj(v: unknown, path: string, keys: readonly string[], optional: readonly string[] = []): Obj {
  if (v === undefined) fail(path, "fehlt");
  if (typeof v !== "object" || v === null || Array.isArray(v)) fail(path, "muss ein Objekt sein");
  const o = v as Obj;
  for (const k of Object.keys(o)) {
    if (!keys.includes(k) && !optional.includes(k)) fail(join(path, k), "unbekanntes Feld");
  }
  return o;
}

function field(o: Obj, key: string, path: string): unknown {
  const v = o[key];
  if (v === undefined) fail(join(path, key), "fehlt");
  return v;
}

function num(o: Obj, key: string, path: string, cond: "finite" | "positive" | "nonneg" = "finite"): number {
  const p = join(path, key);
  const v = field(o, key, path);
  if (typeof v !== "number" || !Number.isFinite(v)) fail(p, "muss eine endliche Zahl sein");
  const x = v as number;
  if (cond === "positive" && !(x > 0)) fail(p, `muss eine Zahl > 0 sein (ist ${x})`);
  if (cond === "nonneg" && !(x >= 0)) fail(p, `muss eine Zahl ≥ 0 sein (ist ${x})`);
  return x;
}

/** Absolute Temperatur in K. */
function kelvin(o: Obj, key: string, path: string): number {
  const p = join(path, key);
  const v = field(o, key, path);
  if (typeof v !== "number" || !Number.isFinite(v) || !(v > 0)) {
    fail(p, `muss eine Zahl > 0 sein (absolute Temperatur in K, ist ${String(v)})`);
  }
  return v as number;
}

function str(o: Obj, key: string, path: string, nonEmpty = false): string {
  const v = field(o, key, path);
  if (typeof v !== "string") fail(join(path, key), "muss eine Zeichenkette sein");
  if (nonEmpty && (v as string).length === 0) fail(join(path, key), "darf nicht leer sein");
  return v as string;
}

function intIn(o: Obj, key: string, path: string, lo: number, hi: number): number {
  const v = field(o, key, path);
  if (typeof v !== "number" || !Number.isInteger(v) || v < lo || v > hi) {
    fail(join(path, key), `muss eine ganze Zahl zwischen ${lo} und ${hi} sein (ist ${String(v)})`);
  }
  return v as number;
}

function material(v: unknown, path: string): Material {
  const o = obj(
    v,
    path,
    ["name", "k", "rho", "cp", "phase"],
    [
      "mu",
      "beta",
      "emissivity",
      "solarAbsorptance",
      "solarTransmittance",
      "solarSpecular",
      "color",
      "texture",
      "restitution",
    ],
  );
  const phase = field(o, "phase", path);
  if (phase !== "solid" && phase !== "fluid") fail(join(path, "phase"), 'muss "solid" oder "fluid" sein');
  const m: Material = {
    name: str(o, "name", path),
    k: num(o, "k", path, "positive"),
    rho: num(o, "rho", path, "positive"),
    cp: num(o, "cp", path, "positive"),
    phase: phase as Material["phase"],
  };
  if (o.mu !== undefined) m.mu = num(o, "mu", path, "positive");
  if (o.beta !== undefined) m.beta = num(o, "beta", path, "positive");
  if (o.emissivity !== undefined) {
    const e = num(o, "emissivity", path, "nonneg");
    if (e > 1) fail(join(path, "emissivity"), `muss zwischen 0 und 1 liegen (ist ${e})`);
    m.emissivity = e;
  }
  const unit = (key: "solarAbsorptance" | "solarTransmittance") => {
    const e = num(o, key, path, "nonneg");
    if (e > 1) fail(join(path, key), `muss zwischen 0 und 1 liegen (ist ${e})`);
    return e;
  };
  if (o.solarAbsorptance !== undefined) m.solarAbsorptance = unit("solarAbsorptance");
  if (o.restitution !== undefined) m.restitution = unit01(o, "restitution", path);
  if (o.solarTransmittance !== undefined) m.solarTransmittance = unit("solarTransmittance");
  if (o.solarSpecular !== undefined) m.solarSpecular = unit01(o, "solarSpecular", path);
  if ((m.solarAbsorptance ?? 0) + (m.solarTransmittance ?? 0) > 1 + 1e-12)
    fail(path, "α_s + τ_s muss ≤ 1 sein");
  // Darstellung (Task_25): reine Anzeige, keine physikalische Bedeutung
  if (o.color !== undefined) {
    if (typeof o.color !== "string" || !COLOR_RE.test(o.color))
      fail(join(path, "color"), "muss #RRGGBB sein");
    m.color = o.color as string;
  }
  if (o.texture !== undefined) {
    if (!isTextureId(o.texture))
      fail(join(path, "texture"), `unbekannte Textur (erlaubt: ${TEXTURES.join(", ")})`);
    m.texture = o.texture as TextureId;
  }
  return m;
}

function sun(v: unknown, path: string): SunSettings {
  if (typeof v !== "object" || v === null) fail(path, "muss ein Objekt sein");
  const kind = (v as Obj).kind;
  if (kind === "angle") {
    const o = obj(v, path, ["kind", "angle", "irradiance"]);
    const a = num(o, "angle", path);
    if (!(a > 0 && a < Math.PI)) fail(join(path, "angle"), `muss zwischen 0 und π liegen (ist ${a})`);
    return { kind, angle: a, irradiance: num(o, "irradiance", path, "nonneg") };
  }
  if (kind === "location") {
    const o = obj(v, path, ["kind", "start", "latitude", "longitude", "planeAzimuth", "dni", "dayCourse"]);
    const start = str(o, "start", path);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/.test(start) || Number.isNaN(Date.parse(start)))
      fail(join(path, "start"), "muss eine ISO-Zeit in UTC sein (z. B. 2026-06-21T10:00:00Z)");
    const lat = num(o, "latitude", path);
    if (Math.abs(lat) > Math.PI / 2) fail(join(path, "latitude"), "muss zwischen −π/2 und π/2 liegen");
    const dc = field(o, "dayCourse", path);
    if (typeof dc !== "boolean") fail(join(path, "dayCourse"), "muss true oder false sein");
    return {
      kind,
      start,
      latitude: lat,
      longitude: num(o, "longitude", path),
      planeAzimuth: num(o, "planeAzimuth", path),
      dni: num(o, "dni", path, "nonneg"),
      dayCourse: dc as boolean,
    };
  }
  return fail(join(path, "kind"), 'muss "angle" oder "location" sein');
}

function gravity(v: unknown, path: string): Gravity {
  if (typeof v !== "object" || v === null) fail(path, "muss ein Objekt sein");
  const kind = (v as Obj).kind;
  if (kind === "uniform") {
    const o = obj(v, path, ["kind", "magnitude", "angle"]);
    return { kind, magnitude: num(o, "magnitude", path, "nonneg"), angle: num(o, "angle", path) };
  }
  if (kind === "radial") {
    const o = obj(v, path, ["kind", "magnitude", "x", "y"]);
    return {
      kind,
      magnitude: num(o, "magnitude", path, "nonneg"),
      x: num(o, "x", path),
      y: num(o, "y", path),
    };
  }
  return fail(join(path, "kind"), 'muss "uniform" oder "radial" sein');
}

function thermostat(v: unknown, path: string): Thermostat {
  if (typeof v !== "object" || v === null) fail(path, "muss ein Objekt sein");
  const mode = (v as Obj).mode;
  if (mode === "onOff") {
    const o = obj(v, path, ["sensor", "mode", "setpoint", "hysteresis"]);
    return {
      sensor: str(o, "sensor", path, true),
      mode,
      setpoint: kelvin(o, "setpoint", path),
      hysteresis: num(o, "hysteresis", path, "positive"),
    };
  }
  if (mode === "pi") {
    const o = obj(v, path, ["sensor", "mode", "setpoint", "kp", "ti"]);
    return {
      sensor: str(o, "sensor", path, true),
      mode,
      setpoint: kelvin(o, "setpoint", path),
      kp: num(o, "kp", path, "positive"),
      ti: num(o, "ti", path, "positive"),
    };
  }
  return fail(join(path, "mode"), 'muss "onOff" oder "pi" sein');
}

function thermistor(v: unknown, path: string): Thermistor {
  const o = obj(v, path, ["alpha", "reference"]);
  return { alpha: num(o, "alpha", path), reference: kelvin(o, "reference", path) };
}

/** Zeitprofil (Task_35); `kelvinValues`: Werte sind absolute Temperaturen (> 0). */
function schedule(v: unknown, path: string, kelvinValues: boolean): Schedule {
  const o = obj(v, path, ["points"], ["periodic"]);
  const pp = join(path, "points");
  const raw = o.points;
  if (!Array.isArray(raw) || raw.length === 0) fail(pp, "muss eine nicht leere Liste [t, Wert] sein");
  const points: [number, number][] = [];
  (raw as unknown[]).forEach((e, i) => {
    const ep = `${pp}[${i}]`;
    if (!Array.isArray(e) || e.length !== 2) fail(ep, "muss ein Paar [t, Wert] sein");
    const [t, val] = e as unknown[];
    if (typeof t !== "number" || !Number.isFinite(t) || t < 0) fail(ep, "t muss eine Zahl ≥ 0 sein (s)");
    if (typeof val !== "number" || !Number.isFinite(val)) fail(ep, "Wert muss eine endliche Zahl sein");
    if (kelvinValues && !((val as number) > 0)) fail(ep, "Wert muss eine absolute Temperatur > 0 K sein");
    const prev = points[i - 1];
    if (prev && !((t as number) > prev[0])) fail(ep, "Zeitpunkte müssen streng steigen");
    points.push([t as number, val as number]);
  });
  const r: Schedule = { points };
  if (o.periodic !== undefined) {
    if (typeof o.periodic !== "boolean") fail(join(path, "periodic"), "muss true oder false sein");
    if (o.periodic) {
      const last = points[points.length - 1] as [number, number];
      if (points.length < 2 || !(last[0] > 0))
        fail(path, "periodisch braucht ≥ 2 Stützstellen und t_letzt > 0");
    }
    r.periodic = o.periodic as boolean;
  }
  return r;
}

function radiationBoundary(v: unknown, path: string): RadiationBoundary {
  if (typeof v !== "object" || v === null) fail(path, "muss ein Objekt sein");
  const type = (v as Obj).type;
  switch (type) {
    case "environment": {
      const o = obj(v, path, ["type"], ["temperature"]);
      return o.temperature === undefined ? { type } : { type, temperature: kelvin(o, "temperature", path) };
    }
    case "reflective":
      obj(v, path, ["type"]);
      return { type };
    default:
      return fail(join(path, "type"), 'muss "environment" oder "reflective" sein');
  }
}

function radiationSettings(v: unknown, path: string): RadiationSettings {
  const o = obj(v, path, ["boundary"]);
  const bp = join(path, "boundary");
  const bo = obj(field(o, "boundary", path), bp, SIDES);
  const boundary = {} as Record<Side, RadiationBoundary>;
  for (const side of SIDES) boundary[side] = radiationBoundary(field(bo, side, bp), join(bp, side));
  return { boundary };
}

function flowBoundary(v: unknown, path: string): FlowBoundary {
  if (typeof v !== "object" || v === null) fail(path, "muss ein Objekt sein");
  const type = (v as Obj).type;
  switch (type) {
    case "wall": {
      const o = obj(v, path, ["type"], ["velocity"]);
      return o.velocity === undefined ? { type } : { type, velocity: num(o, "velocity", path) };
    }
    case "slip":
      obj(v, path, ["type"]);
      return { type };
    case "outlet": {
      const o = obj(v, path, ["type"], ["temperature", "humidity"]);
      return { type, ...inflowState(o, path) };
    }
    case "inlet": {
      const o = obj(v, path, ["type", "velocity"], ["profile", "temperature", "humidity"]);
      const b: FlowBoundary = { type, velocity: num(o, "velocity", path, "positive") };
      if (o.profile !== undefined) {
        if (o.profile !== "uniform" && o.profile !== "parabolic")
          fail(join(path, "profile"), 'muss "uniform" oder "parabolic" sein');
        b.profile = o.profile as "uniform" | "parabolic";
      }
      return { ...b, ...inflowState(o, path) };
    }
    default:
      return fail(join(path, "type"), 'muss "wall", "slip", "inlet" oder "outlet" sein');
  }
}

/** Einströmzustand eines offenen Rands (Task_63): Temperatur > 0 K, relative Feuchte 0…1. */
function inflowState(o: Obj, path: string): InflowState {
  const s: InflowState = {};
  if (o.temperature !== undefined) s.temperature = num(o, "temperature", path, "positive");
  if (o.humidity !== undefined) {
    const h = num(o, "humidity", path, "nonneg");
    if (h > 1) fail(join(path, "humidity"), "muss zwischen 0 und 1 liegen");
    s.humidity = h;
  }
  return s;
}

function flowSettings(v: unknown, path: string, materials: Record<string, Material>): FlowSettings {
  const o = obj(v, path, ["boundary"], ["fluid", "tracer", "humidity"]);
  const bp = join(path, "boundary");
  const bo = obj(field(o, "boundary", path), bp, SIDES);
  const boundary = {} as Record<Side, FlowBoundary>;
  for (const side of SIDES) boundary[side] = flowBoundary(field(bo, side, bp), join(bp, side));
  const f: FlowSettings = { boundary };
  if (o.fluid !== undefined) {
    const m = str(o, "fluid", path, true);
    if (materials[m]?.phase !== "fluid") fail(join(path, "fluid"), `„${m}“ ist kein Fluid der Szene`);
    f.fluid = m;
  }
  if (o.tracer !== undefined) {
    const tp = join(path, "tracer");
    const t = obj(o.tracer, tp, [], ["diffusivity"]);
    f.tracer = t.diffusivity === undefined ? {} : { diffusivity: num(t, "diffusivity", tp, "nonneg") };
  }
  if (o.humidity !== undefined) {
    const hp = join(path, "humidity");
    const h = obj(o.humidity, hp, ["ambient"], ["pressure", "diffusivity", "buoyancy"]);
    const hu: NonNullable<FlowSettings["humidity"]> = { ambient: unit01(h, "ambient", hp) };
    if (h.pressure !== undefined) hu.pressure = num(h, "pressure", hp, "positive");
    if (h.diffusivity !== undefined) hu.diffusivity = num(h, "diffusivity", hp, "nonneg");
    if (h.buoyancy !== undefined) {
      if (typeof h.buoyancy !== "boolean") fail(join(hp, "buoyancy"), "muss true oder false sein");
      hu.buoyancy = h.buoyancy as boolean;
    }
    f.humidity = hu;
  }
  return f;
}

/** Randprofil (Task_36): [s ≥ 0 in m, streng steigend; T in K > 0], mindestens ein Punkt. */
function boundaryProfile(v: unknown, path: string): [number, number][] {
  if (!Array.isArray(v) || v.length === 0) fail(path, "muss eine nicht leere Liste [s, T] sein");
  let last = Number.NEGATIVE_INFINITY;
  return (v as unknown[]).map((p, i) => {
    const pp = `${path}[${i}]`;
    if (!Array.isArray(p) || p.length !== 2) fail(pp, "muss ein Paar [s, T] sein");
    const [s, T] = p as [unknown, unknown];
    if (typeof s !== "number" || !Number.isFinite(s) || s < 0)
      fail(pp, "Position s muss endlich und ≥ 0 sein");
    if (typeof T !== "number" || !Number.isFinite(T) || T <= 0)
      fail(pp, "Temperatur muss endlich und > 0 K sein");
    if ((s as number) <= last) fail(pp, "Positionen müssen streng steigen");
    last = s as number;
    return [s as number, T as number];
  });
}

function depthLoss(v: unknown, path: string): DepthLoss {
  const o = obj(v, path, ["h", "Tinf"]);
  return { h: num(o, "h", path, "nonneg"), Tinf: kelvin(o, "Tinf", path) };
}

function boundary(v: unknown, path: string): BoundarySpec {
  if (typeof v !== "object" || v === null) fail(path, "muss ein Objekt sein");
  const type = (v as Obj).type;
  switch (type) {
    case "adiabatic":
      obj(v, path, ["type"]);
      return { type };
    case "dirichlet": {
      const o = obj(v, path, ["type", "T"], ["profile"]);
      const b: BoundarySpec = { type, T: kelvin(o, "T", path) };
      if (o.profile !== undefined) b.profile = boundaryProfile(o.profile, join(path, "profile"));
      return b;
    }
    case "neumann": {
      const o = obj(v, path, ["type", "qIn"]);
      return { type, qIn: num(o, "qIn", path) };
    }
    case "robin": {
      const o = obj(v, path, ["type", "h", "Tinf"]);
      return { type, h: num(o, "h", path, "nonneg"), Tinf: kelvin(o, "Tinf", path) };
    }
    default:
      return fail(join(path, "type"), 'muss "adiabatic", "dirichlet", "neumann" oder "robin" sein');
  }
}

function geometry(v: unknown, path: string): Geometry {
  if (typeof v !== "object" || v === null) fail(path, "muss ein Objekt sein");
  const kind = (v as Obj).kind;
  if (kind === "rect" || kind === "ellipse") {
    const o = obj(v, path, ["kind", "width", "height"]);
    return { kind, width: num(o, "width", path, "positive"), height: num(o, "height", path, "positive") };
  }
  if (kind === "polygon") {
    const o = obj(v, path, ["kind", "points"]);
    const pp = join(path, "points");
    const raw = field(o, "points", path);
    if (!Array.isArray(raw)) fail(pp, "muss eine Liste von Punkten [x, y] sein");
    const arr = raw as unknown[];
    if (arr.length < 3) fail(pp, `braucht mindestens 3 Punkte (hat ${arr.length})`);
    const points: Point[] = arr.map((q, i) => {
      if (
        !Array.isArray(q) ||
        q.length !== 2 ||
        !q.every((c) => typeof c === "number" && Number.isFinite(c))
      ) {
        fail(`${pp}[${i}]`, "muss ein Punkt [x, y] aus zwei endlichen Zahlen sein");
      }
      const pt = q as [number, number];
      return [pt[0], pt[1]] as const;
    });
    if (!isSimplePolygon(points)) {
      fail(pp, "Polygon überschneidet sich selbst, hat doppelte Punkte oder keine Fläche");
    }
    return { kind, points };
  }
  if (kind === "path") {
    const o = obj(v, path, ["kind", "contours"]);
    const raw = field(o, "contours", path);
    const g = { kind, contours: raw } as PathGeometry;
    const err = validatePath(g);
    if (err) {
      const at = err.indexOf(": ");
      const rel = err.slice(0, at);
      // „contours[0], contours[1]“ (zwei Konturen) → erste nennen
      fail(join(path, rel.split(", ")[0] as string), err.slice(at + 2));
    }
    const contours = (raw as unknown[][]).map((c) =>
      c.map((n) => (n as number[]).slice() as unknown as PathNode),
    );
    return { kind, contours };
  }
  return fail(join(path, "kind"), 'muss "rect", "ellipse", "polygon" oder "path" sein');
}

/** Austrittsrichtung (Task_30); die Kante prüft `shape(…)` gegen die Geometrie */
function fanOutlet(v: unknown, path: string): FanOutlet {
  const o = obj(v, path, [], ["edge", "angle"]);
  const has = (k: string) => o[k] !== undefined;
  if (has("edge") === has("angle")) fail(path, "muss genau eines der Felder edge oder angle haben");
  if (has("edge")) {
    const e = o.edge;
    if (typeof e !== "number" || !Number.isInteger(e) || e < 0)
      fail(join(path, "edge"), `muss eine ganze Zahl ≥ 0 sein (ist ${String(e)})`);
    return { edge: e as number };
  }
  return { angle: num(o, "angle", path) };
}

function role(v: unknown, path: string): Role {
  if (typeof v !== "object" || v === null) fail(path, "muss ein Objekt sein");
  const kind = (v as Obj).kind;
  switch (kind) {
    case "none":
      obj(v, path, ["kind"]);
      return { kind };
    case "heater": {
      const o = obj(v, path, ["kind", "power"], ["thermostat", "thermistor", "schedule"]);
      const r: Role = { kind, power: num(o, "power", path) };
      if (o.thermostat !== undefined) r.thermostat = thermostat(o.thermostat, join(path, "thermostat"));
      if (o.thermistor !== undefined) r.thermistor = thermistor(o.thermistor, join(path, "thermistor"));
      if (o.schedule !== undefined) r.schedule = schedule(o.schedule, join(path, "schedule"), false);
      return r;
    }
    case "fixed": {
      const o = obj(v, path, ["kind", "temperature"], ["schedule"]);
      const r: Role = { kind, temperature: kelvin(o, "temperature", path) };
      if (o.schedule !== undefined) r.schedule = schedule(o.schedule, join(path, "schedule"), true);
      return r;
    }
    case "fan": {
      const o = obj(v, path, ["kind", "speed"], ["outlet"]);
      const r: Role = { kind, speed: num(o, "speed", path) };
      if (o.outlet !== undefined) r.outlet = fanOutlet(o.outlet, join(path, "outlet"));
      return r;
    }
    default:
      return fail(join(path, "kind"), 'muss "none", "heater", "fixed" oder "fan" sein');
  }
}

function shape(v: unknown, path: string, materials: Record<string, Material>, ids: Set<string>): Shape {
  const o = obj(
    v,
    path,
    ["id", "name", "geometry", "transform", "material", "role"],
    ["initialTemperature", "locked", "container", "heliostat", "photovoltaic", "marked", "initialHumidity"],
  );
  const id = str(o, "id", path, true);
  if (ids.has(id)) fail(join(path, "id"), `ID „${id}“ ist doppelt vergeben`);
  ids.add(id);
  const tp = join(path, "transform");
  const t = obj(field(o, "transform", path), tp, ["x", "y", "rotation"]);
  const mat = str(o, "material", path, true);
  if (!Object.hasOwn(materials, mat)) fail(join(path, "material"), `Material „${mat}“ ist nicht definiert`);
  const s: Shape = {
    id,
    name: str(o, "name", path),
    geometry: geometry(field(o, "geometry", path), join(path, "geometry")),
    transform: { x: num(t, "x", tp), y: num(t, "y", tp), rotation: num(t, "rotation", tp) },
    material: mat,
    role: role(field(o, "role", path), join(path, "role")),
  };
  if (s.role.kind === "fan" && s.role.outlet && "edge" in s.role.outlet) {
    const e = s.role.outlet.edge;
    const ep = join(join(join(path, "role"), "outlet"), "edge");
    if (s.geometry.kind === "ellipse") fail(ep, "Ellipsen haben keine Kanten – angle verwenden");
    if (!isValidEdge(s.geometry, e)) {
      const n = edgeCount(s.geometry);
      fail(
        ep,
        e < n
          ? `Kante ${e} ist gekrümmt – angle verwenden`
          : `muss eine Kante 0…${n - 1} der Form sein (ist ${e})`,
      );
    }
  }
  if (o.initialTemperature !== undefined) s.initialTemperature = kelvin(o, "initialTemperature", path);
  if (o.container !== undefined) s.container = container(o.container, join(path, "container"), s, materials);
  if (o.locked !== undefined) {
    const lp = join(path, "locked");
    const l = obj(o.locked, lp, [], ["size", "position", "rotation"]);
    const out: ShapeLock = {};
    for (const k of ["size", "position", "rotation"] as const) {
      if (l[k] === undefined) continue;
      if (typeof l[k] !== "boolean") fail(join(lp, k), "muss true oder false sein");
      if (l[k]) out[k] = true;
    }
    if (Object.keys(out).length > 0) s.locked = out;
  }
  if (o.initialHumidity !== undefined) s.initialHumidity = unit01(o, "initialHumidity", path);
  if (o.marked !== undefined) {
    if (typeof o.marked !== "boolean") fail(join(path, "marked"), "muss true oder false sein");
    if (o.marked) s.marked = true;
  }
  if (o.heliostat !== undefined) {
    const hp = join(path, "heliostat");
    const h = obj(o.heliostat, hp, ["x", "y"]);
    s.heliostat = { x: num(h, "x", hp), y: num(h, "y", hp) };
  }
  if (o.photovoltaic !== undefined) {
    const pp = join(path, "photovoltaic");
    const pv = obj(o.photovoltaic, pp, ["efficiency"]);
    s.photovoltaic = { efficiency: unit01(pv, "efficiency", pp) };
  }
  return s;
}

/** Behälter (Task_31, Aufarbeitung 4.1): Grenzen der Wanddicke je Formart, Füllung, Leerraum. */
function container(v: unknown, path: string, s: Shape, materials: Record<string, Material>): Container {
  const o = obj(v, path, ["wallThickness"], ["open", "fill", "emptyMaterial"]);
  if (s.role.kind === "fan") fail(path, "ein Ventilator kann kein Behälter sein");
  const g = s.geometry;
  const wp = join(path, "wallThickness");
  const raw = field(o, "wallThickness", path);
  let wall: Container["wallThickness"];
  if (typeof raw === "object" && raw !== null) {
    if (g.kind !== "rect") fail(wp, "Wanddicken je Seite gibt es nur beim Rechteck");
    const w = obj(raw, wp, ["left", "right", "bottom", "top"]);
    wall = {
      left: num(w, "left", wp, "positive"),
      right: num(w, "right", wp, "positive"),
      bottom: num(w, "bottom", wp, "positive"),
      top: num(w, "top", wp, "positive"),
    };
  } else wall = num(o, "wallThickness", path, "positive");
  const c: Container = { wallThickness: wall };
  if (o.open !== undefined) {
    if (typeof o.open !== "boolean") fail(join(path, "open"), "muss true oder false sein");
    if (o.open && g.kind !== "rect") fail(join(path, "open"), "offene Behälter gibt es nur als Rechteck");
    if (o.open) c.open = true;
  }
  const sides = typeof wall === "number" ? { left: wall, right: wall, bottom: wall, top: wall } : wall;
  if (g.kind === "rect") {
    const top = c.open ? 0 : sides.top;
    if (!(sides.left + sides.right < g.width) || !(sides.bottom + top < g.height))
      fail(wp, "Wand zu dick: kein Hohlraum übrig");
  } else if (g.kind === "ellipse") {
    const t = wall as number;
    const big = Math.max(g.width, g.height) / 2;
    const small = Math.min(g.width, g.height) / 2;
    if (!(t < (small * small) / big))
      fail(wp, `Wanddicke erreicht den kleinsten Krümmungsradius (muss < ${(small * small) / big} m sein)`);
  }
  if (o.fill !== undefined) {
    const fp = join(path, "fill");
    const f = obj(o.fill, fp, ["material"], ["level", "role", "initialTemperature"]);
    const m = str(f, "material", fp, true);
    if (!Object.hasOwn(materials, m)) fail(join(fp, "material"), `Material „${m}“ ist nicht definiert`);
    const fill: ContainerFill = { material: m };
    if (f.level !== undefined) {
      const l = num(f, "level", fp);
      if (l < 0 || l > 1) fail(join(fp, "level"), `muss zwischen 0 und 1 liegen (ist ${l})`);
      fill.level = l;
    }
    if (f.role !== undefined) {
      const r = role(f.role, join(fp, "role"));
      if (r.kind === "fan") fail(join(fp, "role"), "eine Füllung kann kein Ventilator sein");
      fill.role = r;
    }
    if (f.initialTemperature !== undefined) fill.initialTemperature = kelvin(f, "initialTemperature", fp);
    c.fill = fill;
  }
  if (o.emptyMaterial !== undefined) {
    const m = str(o, "emptyMaterial", path, true);
    if (c.open) fail(join(path, "emptyMaterial"), "ein offener Behälter hat keinen eigenen Leerraum");
    if (!Object.hasOwn(materials, m))
      fail(join(path, "emptyMaterial"), `Material „${m}“ ist nicht definiert`);
    c.emptyMaterial = m;
  }
  if ((g.kind === "polygon" || g.kind === "path") && !hasCavity({ ...s, container: c }))
    fail(wp, "Wand zu dick: kein Hohlraum übrig");
  return c;
}

function sensor(v: unknown, path: string, ids: Set<string>): Sensor {
  if (typeof v !== "object" || v === null || Array.isArray(v)) fail(path, "muss ein Objekt sein");
  const kind = (v as Obj).kind;
  const base = ["id", "name", "kind", "x", "y"];
  let o: Obj;
  if (kind === "thermometer" || kind === "anemometer") o = obj(v, path, base, ["particle"]);
  else if (kind === "heatFlux" || kind === "volumeFlow") o = obj(v, path, [...base, "length", "angle"]);
  else if (kind === "areaMean" || kind === "markerMean") o = obj(v, path, [...base, "width", "height"]);
  else if (kind === "hygrometer") o = obj(v, path, [...base, "width", "height"], ["measure"]);
  else
    return fail(
      join(path, "kind"),
      'muss "thermometer", "heatFlux", "areaMean", "anemometer", "volumeFlow", "markerMean" oder "hygrometer" sein',
    );
  const id = str(o, "id", path, true);
  if (ids.has(id)) fail(join(path, "id"), `ID „${id}“ ist doppelt vergeben`);
  ids.add(id);
  const common = { id, name: str(o, "name", path), x: num(o, "x", path), y: num(o, "y", path) };
  if (kind === "thermometer" || kind === "anemometer") {
    if (o.particle === undefined) return { ...common, kind };
    return { ...common, kind, particle: str(o, "particle", path, true) };
  }
  if (kind === "heatFlux" || kind === "volumeFlow") {
    return { ...common, kind, length: num(o, "length", path, "positive"), angle: num(o, "angle", path) };
  }
  if (kind === "hygrometer") {
    const h: Sensor = {
      ...common,
      kind,
      width: num(o, "width", path, "positive"),
      height: num(o, "height", path, "positive"),
    };
    if (o.measure !== undefined) {
      if (o.measure !== "relative" && o.measure !== "mixingRatio" && o.measure !== "dewPoint")
        fail(join(path, "measure"), 'muss "relative", "mixingRatio" oder "dewPoint" sein');
      if (o.measure !== "relative") h.measure = o.measure as "mixingRatio" | "dewPoint";
    }
    return h;
  }
  return {
    ...common,
    kind,
    width: num(o, "width", path, "positive"),
    height: num(o, "height", path, "positive"),
  };
}

/** Zahl zwischen 0 und 1 */
function unit01(o: Obj, key: string, path: string): number {
  const e = num(o, key, path, "nonneg");
  if (e > 1) fail(join(path, key), `muss zwischen 0 und 1 liegen (ist ${e})`);
  return e;
}

/** Partikel (Task_38). */
function particle(v: unknown, path: string, ids: Set<string>): Particle {
  const o = obj(
    v,
    path,
    ["id", "name", "x", "y", "diameter", "density"],
    ["vx", "vy", "restitution", "motion", "temperature", "specificHeat", "conductivity"],
  );
  const id = str(o, "id", path, true);
  if (ids.has(id)) fail(join(path, "id"), `ID „${id}“ ist doppelt vergeben`);
  ids.add(id);
  const p: Particle = {
    id,
    name: str(o, "name", path),
    x: num(o, "x", path),
    y: num(o, "y", path),
    diameter: num(o, "diameter", path, "positive"),
    density: num(o, "density", path, "positive"),
  };
  if (o.vx !== undefined) p.vx = num(o, "vx", path);
  if (o.vy !== undefined) p.vy = num(o, "vy", path);
  if (o.restitution !== undefined) p.restitution = unit01(o, "restitution", path);
  if (o.motion !== undefined) {
    const mp = join(path, "motion");
    if (typeof o.motion !== "object" || o.motion === null || Array.isArray(o.motion))
      fail(mp, "muss ein Objekt sein");
    const kind = (o.motion as Obj).kind;
    if (kind === "linear") {
      const m = obj(o.motion, mp, ["kind", "vx", "vy"]);
      p.motion = { kind, vx: num(m, "vx", mp), vy: num(m, "vy", mp) };
    } else if (kind === "rotation") {
      const m = obj(o.motion, mp, ["kind", "cx", "cy", "omega"]);
      p.motion = { kind, cx: num(m, "cx", mp), cy: num(m, "cy", mp), omega: num(m, "omega", mp) };
    } else fail(join(mp, "kind"), 'muss "linear" oder "rotation" sein');
  }
  thermal(o, path, p);
  return p;
}

/** Verschatter (Task_41) */
function sunShade(v: unknown, path: string, ids: Set<string>): SunShade {
  const o = obj(v, path, ["id", "name", "kind", "x", "y", "width", "height", "transmittance"], ["velocity"]);
  const id = str(o, "id", path, true);
  if (ids.has(id)) fail(join(path, "id"), `ID „${id}“ ist doppelt vergeben`);
  ids.add(id);
  const kind = o.kind;
  if (kind !== "cloud" && kind !== "tree" && kind !== "custom")
    fail(join(path, "kind"), 'muss "cloud", "tree" oder "custom" sein');
  const s: SunShade = {
    id,
    name: str(o, "name", path),
    kind: kind as SunShade["kind"],
    x: num(o, "x", path),
    y: num(o, "y", path),
    width: num(o, "width", path, "positive"),
    height: num(o, "height", path, "positive"),
    transmittance: unit01(o, "transmittance", path),
  };
  if (o.velocity !== undefined) {
    const vp = join(path, "velocity");
    const w = obj(o.velocity, vp, ["x", "y"]);
    s.velocity = { x: num(w, "x", vp), y: num(w, "y", vp) };
  }
  return s;
}

/** Temperatur, Wärmekapazität, Leitfähigkeit eines Partikels bzw. einer Quelle (Task_39), alle > 0 */
function thermal(
  o: Obj,
  path: string,
  t: { temperature?: number; specificHeat?: number; conductivity?: number },
): void {
  if (o.temperature !== undefined) t.temperature = num(o, "temperature", path, "positive");
  if (o.specificHeat !== undefined) t.specificHeat = num(o, "specificHeat", path, "positive");
  if (o.conductivity !== undefined) t.conductivity = num(o, "conductivity", path, "positive");
}

/** Partikelquelle (Task_38). */
function feeder(v: unknown, path: string, ids: Set<string>): ParticleFeeder {
  const o = obj(
    v,
    path,
    ["id", "name", "x", "y", "width", "angle", "rate", "speed", "diameter", "density"],
    ["restitution", "max", "temperature", "specificHeat", "conductivity"],
  );
  const id = str(o, "id", path, true);
  if (ids.has(id)) fail(join(path, "id"), `ID „${id}“ ist doppelt vergeben`);
  ids.add(id);
  const f: ParticleFeeder = {
    id,
    name: str(o, "name", path),
    x: num(o, "x", path),
    y: num(o, "y", path),
    width: num(o, "width", path, "nonneg"),
    angle: num(o, "angle", path),
    rate: num(o, "rate", path, "nonneg"),
    speed: num(o, "speed", path, "nonneg"),
    diameter: num(o, "diameter", path, "positive"),
    density: num(o, "density", path, "positive"),
  };
  if (o.restitution !== undefined) f.restitution = unit01(o, "restitution", path);
  if (o.max !== undefined) f.max = intIn(o, "max", path, 0, 5000);
  thermal(o, path, f);
  return f;
}

const ALIGNS = ["start", "middle", "end"] as const;

/** Beschriftung, Bild oder Feldgraph (Task_34). */
function annotation(v: unknown, path: string, ids: Set<string>): Annotation {
  if (typeof v !== "object" || v === null || Array.isArray(v)) fail(path, "muss ein Objekt sein");
  const kind = (v as Obj).kind;
  let o: Obj;
  if (kind === "text") o = obj(v, path, ["id", "kind", "text", "x", "y", "size"], ["align"]);
  else if (kind === "label") o = obj(v, path, ["id", "kind", "shape", "template", "size"], ["dx", "dy"]);
  else if (kind === "image")
    o = obj(v, path, ["id", "kind", "src", "x", "y", "width", "height"], ["opacity", "layer", "locked"]);
  else if (kind === "graph") o = obj(v, path, ["id", "kind", "x", "y", "width", "height"], ["sensors"]);
  else return fail(join(path, "kind"), 'muss "text", "label", "image" oder "graph" sein');
  const id = str(o, "id", path, true);
  if (ids.has(id)) fail(join(path, "id"), `ID „${id}“ ist doppelt vergeben`);
  ids.add(id);
  if (kind === "text") {
    const a: Annotation = {
      id,
      kind,
      text: str(o, "text", path, true),
      x: num(o, "x", path),
      y: num(o, "y", path),
      size: num(o, "size", path, "positive"),
    };
    if (o.align !== undefined) {
      if (!ALIGNS.includes(o.align as (typeof ALIGNS)[number]))
        fail(join(path, "align"), 'muss "start", "middle" oder "end" sein');
      a.align = o.align as (typeof ALIGNS)[number];
    }
    return a;
  }
  if (kind === "label") {
    const a: Annotation = {
      id,
      kind,
      shape: str(o, "shape", path, true),
      template: str(o, "template", path, true),
      size: num(o, "size", path, "positive"),
    };
    if (o.dx !== undefined) a.dx = num(o, "dx", path);
    if (o.dy !== undefined) a.dy = num(o, "dy", path);
    return a;
  }
  const box = {
    x: num(o, "x", path),
    y: num(o, "y", path),
    width: num(o, "width", path, "positive"),
    height: num(o, "height", path, "positive"),
  };
  if (kind === "image") {
    const src = str(o, "src", path, true);
    if (!validImageSource(src))
      fail(
        join(path, "src"),
        "muss ein eingebettetes PNG/JPEG/SVG (data:image/…;base64) oder clipart:<Name> sein",
      );
    const a: Annotation = { id, kind, src, ...box };
    if (o.opacity !== undefined) {
      const op = num(o, "opacity", path, "nonneg");
      if (op > 1) fail(join(path, "opacity"), `muss zwischen 0 und 1 liegen (ist ${op})`);
      a.opacity = op;
    }
    if (o.layer !== undefined) {
      if (o.layer !== "front" && o.layer !== "back")
        fail(join(path, "layer"), 'muss "front" oder "back" sein');
      a.layer = o.layer as "front" | "back";
    }
    if (o.locked !== undefined) {
      if (typeof o.locked !== "boolean") fail(join(path, "locked"), "muss true oder false sein");
      a.locked = o.locked as boolean;
    }
    return a;
  }
  const a: Annotation = { id, kind: "graph", ...box };
  if (o.sensors !== undefined) {
    const sp = join(path, "sensors");
    if (!Array.isArray(o.sensors) || !o.sensors.every((x) => typeof x === "string" && x.length > 0))
      fail(sp, "muss eine Liste von Sensor-IDs sein");
    a.sensors = [...(o.sensors as string[])];
  }
  return a;
}

/** Feste Farbskalen je Anzeigegröße (Task_83): nur bekannte Größen, je { min, max } endlich mit max > min. */
function colorScales(v: unknown, path: string): ColorScales {
  if (typeof v !== "object" || v === null || Array.isArray(v)) fail(path, "muss ein Objekt sein");
  const o = v as Obj;
  const out: ColorScales = {};
  for (const key of Object.keys(o)) {
    const kp = join(path, key);
    if (!isScaledField(key)) fail(kp, `unbekannte Größe (erlaubt: ${SCALED_FIELDS.join(", ")})`);
    const s = obj(o[key], kp, ["min", "max"]);
    const min = num(s, "min", kp);
    const max = num(s, "max", kp);
    if (!(max > min)) fail(kp, "max muss größer als min sein");
    out[key as ScaledField] = { min, max };
  }
  return out;
}

/**
 * Prüft `v` als Szenendokument und gibt eine normalisierte Kopie zurück (nur bekannte Felder).
 * @throws SceneValidationError mit Pfad (Präfix `path`) und Grund
 */
export function decodeScene(v: unknown, path = "scene"): SceneDocument {
  const o = obj(
    v,
    path,
    ["name", "domain", "grid", "initialTemperature", "background", "boundary", "materials", "shapes"],
    [
      "depth",
      "sensors",
      "flow",
      "radiation",
      "sun",
      "gravity",
      "annotations",
      "depthLoss",
      "particles",
      "particleFeeders",
      "particleCollisions",
      "particleCoupling",
      "sunShades",
      "colorScales",
    ],
  );
  const dp = join(path, "domain");
  const d = obj(field(o, "domain", path), dp, ["width", "height"]);
  const gp = join(path, "grid");
  const g = obj(field(o, "grid", path), gp, ["nx", "ny"]);
  const mp = join(path, "materials");
  const mo = obj(field(o, "materials", path), mp, Object.keys((o.materials as Obj | undefined) ?? {}));
  const materials: Record<string, Material> = {};
  for (const [key, m] of Object.entries(mo)) {
    if (key.length === 0) fail(mp, "Materialschlüssel darf nicht leer sein");
    materials[key] = material(m, join(mp, key));
  }
  const bgp = join(path, "background");
  const bg = obj(field(o, "background", path), bgp, ["material"]);
  const bgMat = str(bg, "material", bgp, true);
  if (!Object.hasOwn(materials, bgMat))
    fail(join(bgp, "material"), `Material „${bgMat}“ ist nicht definiert`);
  const bp = join(path, "boundary");
  const bo = obj(field(o, "boundary", path), bp, SIDES);
  const bnd = {} as Record<Side, BoundarySpec>;
  for (const side of SIDES) bnd[side] = boundary(field(bo, side, bp), join(bp, side));
  const sp = join(path, "shapes");
  const rawShapes = field(o, "shapes", path);
  if (!Array.isArray(rawShapes)) fail(sp, "muss eine Liste sein");
  const ids = new Set<string>();
  const shapes = (rawShapes as unknown[]).map((s, i) => shape(s, `${sp}[${i}]`, materials, ids));
  // abgeleitete IDs der Behälterteile (Task_31) gehören zum gemeinsamen ID-Raum
  shapes.forEach((s, i) => {
    if (!s.container) return;
    for (const suffix of ["#fill", "#empty"]) {
      const id = s.id + suffix;
      if (ids.has(id)) fail(`${sp}[${i}].container`, `abgeleitete ID „${id}“ ist schon vergeben`);
      ids.add(id);
    }
  });
  const doc: SceneDocument = {
    name: str(o, "name", path),
    domain: { width: num(d, "width", dp, "positive"), height: num(d, "height", dp, "positive") },
    grid: { nx: intIn(g, "nx", gp, 1, MAX_CELLS_PER_AXIS), ny: intIn(g, "ny", gp, 1, MAX_CELLS_PER_AXIS) },
    initialTemperature: kelvin(o, "initialTemperature", path),
    background: { material: bgMat },
    boundary: bnd,
    materials,
    shapes,
  };
  if (o.depth !== undefined) doc.depth = num(o, "depth", path, "positive");
  if (o.sensors !== undefined) {
    const snp = join(path, "sensors");
    if (!Array.isArray(o.sensors)) fail(snp, "muss eine Liste sein");
    // ein gemeinsamer ID-Raum für Formen und Sensoren
    doc.sensors = (o.sensors as unknown[]).map((s, i) => sensor(s, `${snp}[${i}]`, ids));
  }
  if (o.flow !== undefined) doc.flow = flowSettings(o.flow, join(path, "flow"), materials);
  if (o.radiation !== undefined) doc.radiation = radiationSettings(o.radiation, join(path, "radiation"));
  if (o.sun !== undefined) doc.sun = sun(o.sun, join(path, "sun"));
  if (o.gravity !== undefined) doc.gravity = gravity(o.gravity, join(path, "gravity"));
  if (o.depthLoss !== undefined) doc.depthLoss = depthLoss(o.depthLoss, join(path, "depthLoss"));
  if (o.annotations !== undefined) {
    const ap = join(path, "annotations");
    if (!Array.isArray(o.annotations)) fail(ap, "muss eine Liste sein");
    doc.annotations = (o.annotations as unknown[]).map((a, i) => annotation(a, `${ap}[${i}]`, ids));
  }
  // Partikel und Quellen (Task_38)
  const list = (key: "particles" | "particleFeeders") => {
    const lp = join(path, key);
    if (!Array.isArray(o[key])) fail(lp, "muss eine Liste sein");
    return { lp, items: o[key] as unknown[] };
  };
  if (o.particles !== undefined) {
    const { lp, items } = list("particles");
    doc.particles = items.map((p, i) => particle(p, `${lp}[${i}]`, ids));
  }
  if (o.particleFeeders !== undefined) {
    const { lp, items } = list("particleFeeders");
    doc.particleFeeders = items.map((f, i) => feeder(f, `${lp}[${i}]`, ids));
  }
  if (o.particleCollisions !== undefined) {
    if (typeof o.particleCollisions !== "boolean")
      fail(join(path, "particleCollisions"), "muss true oder false sein");
    doc.particleCollisions = o.particleCollisions as boolean;
  }
  if (o.particleCoupling !== undefined) {
    if (typeof o.particleCoupling !== "boolean")
      fail(join(path, "particleCoupling"), "muss true oder false sein");
    doc.particleCoupling = o.particleCoupling as boolean;
  }
  if (o.sunShades !== undefined) {
    const sp = join(path, "sunShades");
    if (!Array.isArray(o.sunShades)) fail(sp, "muss eine Liste sein");
    doc.sunShades = (o.sunShades as unknown[]).map((v, i) => sunShade(v, `${sp}[${i}]`, ids));
  }
  if (o.colorScales !== undefined) doc.colorScales = colorScales(o.colorScales, join(path, "colorScales"));
  // Sensoren an Partikeln: Partikel muss existieren
  doc.sensors?.forEach((s, i) => {
    if ((s.kind === "thermometer" || s.kind === "anemometer") && s.particle !== undefined) {
      if (!doc.particles?.some((p) => p.id === s.particle))
        fail(`${join(path, "sensors")}[${i}].particle`, `Partikel „${s.particle}“ gibt es nicht`);
    }
  });
  // Thermostate: Sensor muss existieren und Temperatur messen
  doc.shapes.forEach((s, i) => {
    const fr = s.container?.fill?.role;
    const r =
      s.role.kind === "heater" && s.role.thermostat
        ? s.role
        : fr?.kind === "heater" && fr.thermostat
          ? fr
          : null;
    if (r?.kind !== "heater" || !r.thermostat) return;
    const id = r.thermostat.sensor;
    const p =
      r === s.role
        ? `${sp}[${i}].role.thermostat.sensor`
        : `${sp}[${i}].container.fill.role.thermostat.sensor`;
    const sn = doc.sensors?.find((x) => x.id === id);
    if (!sn) fail(p, `Sensor „${id}“ gibt es nicht`);
    else if (sn.kind !== "thermometer" && sn.kind !== "areaMean")
      fail(p, `Sensor „${id}“ misst keine Temperatur`);
  });
  return doc;
}
