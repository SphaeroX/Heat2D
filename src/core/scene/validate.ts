// Prüfung und Normalisierung eines Szenendokuments aus beliebiger Eingabe (JSON oder Kommando-Ergebnis).
// Jeder Fehler nennt den Pfad des Feldes und den Grund. Feldbeschreibung: docs/scene-format.md.

import { isSimplePolygon, type Point } from "./geometry";
import {
  type BoundarySpec,
  type FlowBoundary,
  type FlowSettings,
  type Geometry,
  type Material,
  type RadiationBoundary,
  type RadiationSettings,
  type Role,
  type SceneDocument,
  type Sensor,
  type Shape,
  SIDES,
  type Side,
  type SunSettings,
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
    ["mu", "beta", "emissivity", "solarAbsorptance", "solarTransmittance"],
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
  if (o.solarTransmittance !== undefined) m.solarTransmittance = unit("solarTransmittance");
  if ((m.solarAbsorptance ?? 0) + (m.solarTransmittance ?? 0) > 1 + 1e-12)
    fail(path, "α_s + τ_s muss ≤ 1 sein");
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
    case "outlet":
      obj(v, path, ["type"]);
      return { type };
    case "inlet": {
      const o = obj(v, path, ["type", "velocity"], ["profile"]);
      const b: FlowBoundary = { type, velocity: num(o, "velocity", path, "positive") };
      if (o.profile !== undefined) {
        if (o.profile !== "uniform" && o.profile !== "parabolic")
          fail(join(path, "profile"), 'muss "uniform" oder "parabolic" sein');
        b.profile = o.profile as "uniform" | "parabolic";
      }
      return b;
    }
    default:
      return fail(join(path, "type"), 'muss "wall", "slip", "inlet" oder "outlet" sein');
  }
}

function flowSettings(v: unknown, path: string): FlowSettings {
  const o = obj(v, path, ["boundary"]);
  const bp = join(path, "boundary");
  const bo = obj(field(o, "boundary", path), bp, SIDES);
  const boundary = {} as Record<Side, FlowBoundary>;
  for (const side of SIDES) boundary[side] = flowBoundary(field(bo, side, bp), join(bp, side));
  return { boundary };
}

function boundary(v: unknown, path: string): BoundarySpec {
  if (typeof v !== "object" || v === null) fail(path, "muss ein Objekt sein");
  const type = (v as Obj).type;
  switch (type) {
    case "adiabatic":
      obj(v, path, ["type"]);
      return { type };
    case "dirichlet": {
      const o = obj(v, path, ["type", "T"]);
      return { type, T: kelvin(o, "T", path) };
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
  return fail(join(path, "kind"), 'muss "rect", "ellipse" oder "polygon" sein');
}

function role(v: unknown, path: string): Role {
  if (typeof v !== "object" || v === null) fail(path, "muss ein Objekt sein");
  const kind = (v as Obj).kind;
  switch (kind) {
    case "none":
      obj(v, path, ["kind"]);
      return { kind };
    case "heater": {
      const o = obj(v, path, ["kind", "power"], ["thermostat"]);
      const r: Role = { kind, power: num(o, "power", path) };
      if (o.thermostat !== undefined) r.thermostat = thermostat(o.thermostat, join(path, "thermostat"));
      return r;
    }
    case "fixed": {
      const o = obj(v, path, ["kind", "temperature"]);
      return { kind, temperature: kelvin(o, "temperature", path) };
    }
    case "fan": {
      const o = obj(v, path, ["kind", "speed"]);
      return { kind, speed: num(o, "speed", path) };
    }
    default:
      return fail(join(path, "kind"), 'muss "none", "heater", "fixed" oder "fan" sein');
  }
}

function shape(v: unknown, path: string, materials: Record<string, Material>, ids: Set<string>): Shape {
  const o = obj(v, path, ["id", "name", "geometry", "transform", "material", "role"], ["initialTemperature"]);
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
  if (o.initialTemperature !== undefined) s.initialTemperature = kelvin(o, "initialTemperature", path);
  return s;
}

function sensor(v: unknown, path: string, ids: Set<string>): Sensor {
  if (typeof v !== "object" || v === null || Array.isArray(v)) fail(path, "muss ein Objekt sein");
  const kind = (v as Obj).kind;
  const base = ["id", "name", "kind", "x", "y"];
  let o: Obj;
  if (kind === "thermometer" || kind === "anemometer") o = obj(v, path, base);
  else if (kind === "heatFlux") o = obj(v, path, [...base, "length", "angle"]);
  else if (kind === "areaMean") o = obj(v, path, [...base, "width", "height"]);
  else return fail(join(path, "kind"), 'muss "thermometer", "heatFlux", "areaMean" oder "anemometer" sein');
  const id = str(o, "id", path, true);
  if (ids.has(id)) fail(join(path, "id"), `ID „${id}“ ist doppelt vergeben`);
  ids.add(id);
  const common = { id, name: str(o, "name", path), x: num(o, "x", path), y: num(o, "y", path) };
  if (kind === "thermometer" || kind === "anemometer") return { ...common, kind };
  if (kind === "heatFlux") {
    return { ...common, kind, length: num(o, "length", path, "positive"), angle: num(o, "angle", path) };
  }
  return {
    ...common,
    kind,
    width: num(o, "width", path, "positive"),
    height: num(o, "height", path, "positive"),
  };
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
    ["depth", "sensors", "flow", "radiation", "sun"],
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
  if (o.flow !== undefined) doc.flow = flowSettings(o.flow, join(path, "flow"));
  if (o.radiation !== undefined) doc.radiation = radiationSettings(o.radiation, join(path, "radiation"));
  if (o.sun !== undefined) doc.sun = sun(o.sun, join(path, "sun"));
  // Thermostate: Sensor muss existieren und Temperatur messen
  doc.shapes.forEach((s, i) => {
    if (s.role.kind !== "heater" || !s.role.thermostat) return;
    const id = s.role.thermostat.sensor;
    const p = `${sp}[${i}].role.thermostat.sensor`;
    const sn = doc.sensors?.find((x) => x.id === id);
    if (!sn) fail(p, `Sensor „${id}“ gibt es nicht`);
    else if (sn.kind !== "thermometer" && sn.kind !== "areaMean")
      fail(p, `Sensor „${id}“ misst keine Temperatur`);
  });
  return doc;
}
