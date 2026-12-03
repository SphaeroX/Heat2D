// Kommandokatalog der Kommando-API (Task_18): Name, Beschreibung, Parameter (Schema mit Einheiten), Rückgabe,
// Beispiel und Ausführung. Einzige Quelle für Prüfung, Skriptkonsole, API-Dokumentation (docs/api.md) und die
// MCP-Werkzeuge (Task_19). Bearbeitungen laufen als Kommandos der Historie (Undo/Redo), Laufzeit-Aktionen und
// Abfragen nicht.

import { assignLibraryMaterial, assignMaterialKey, type MaterialTarget } from "../core/materials/assign";
import { LIBRARY, libraryMaterial, searchMaterials } from "../core/materials/library";
import type { Command, SceneChanges, SensorChanges, ShapeChanges } from "../core/scene/commands";
import { nextShapeId, polygonFromPoints } from "../core/scene/create";
import { nextSensorId, sceneSensors, sensorQuantity } from "../core/scene/sensors";
import { parseScene, serializeScene } from "../core/scene/serialize";
import type {
  BoundarySpec,
  Geometry,
  Material,
  Role,
  SceneDocument,
  Sensor,
  SensorKind,
  Shape,
  Side,
} from "../core/scene/types";
import { summarizeBalance } from "../sim/balance";
import { accuracyOf, flowNumbers } from "../sim/metrics";
import { sensorCsv } from "../sim/sensors/csv";
import { ApiError } from "./errors";
import type { ApiHost, ApiSpeed } from "./host";
import type { SimScheduler } from "./scheduler";
import type { ParamsSpec } from "./schema";

export interface ApiContext {
  host: ApiHost;
  scheduler: SimScheduler;
  /** Zeitsprung melden (Reset, Laden): Planer setzt neu auf */
  timeReset(t: number): void;
}

export type CommandGroup = "scene" | "shape" | "material" | "sensor" | "edit" | "sim" | "query";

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
  edit: "Bearbeiten",
  sim: "Simulation",
  query: "Abfragen",
};

const SIDES = ["west", "east", "south", "north"] as const;
const SPEEDS = ["1", "10", "100", "1000", "max"] as const;

const reject = (message: string) => new ApiError("rejected", message);

/** Standardmaterial einer neuen Form wie im Editor ohne Auswahl: das der zuletzt gezeichneten Form. */
function defaultShapeMaterial(d: SceneDocument): string {
  const last = d.shapes[d.shapes.length - 1];
  if (last) return last.material;
  return Object.keys(d.materials).find((m) => m !== d.background.material) ?? d.background.material;
}

function exec(ctx: ApiContext, cmd: Command): void {
  ctx.host.execute(cmd);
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
    const q = sensorQuantity(s.kind);
    return {
      id: s.id,
      name: s.name,
      kind: s.kind,
      value: r && k >= 0 ? (r.values[k] as number) : null,
      unit: q === "temperature" ? "K" : q === "power" ? "W/m" : "m/s",
      time: r?.time ?? null,
    };
  });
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
  };
}

const geometryOf = (
  p: Record<string, unknown>,
  d: SceneDocument,
): { geometry: Geometry; x: number; y: number } => {
  const kind = p.kind as "rect" | "ellipse" | "polygon";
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

const L = (description: string, optional = false) =>
  ({ type: "number", quantity: "length", description, ...(optional ? { optional } : {}) }) as const;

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
  {
    name: "scene.update",
    group: "scene",
    edit: true,
    summary:
      "Ändert Eigenschaften der Szene: name, domain, grid, initialTemperature, depth, background, boundary (je Seite), flow, radiation, sun (null schaltet aus). Werte in SI wie im Szenenformat.",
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
    name: "scene.setBoundary",
    group: "scene",
    edit: true,
    summary:
      "Setzt die Randbedingung einer Seite: adiabatic, dirichlet (T), neumann (qIn, positiv = Heizen) oder robin (h, Tinf).",
    params: {
      side: { type: "string", enum: SIDES, description: "Seite" },
      type: { type: "string", enum: ["adiabatic", "dirichlet", "neumann", "robin"], description: "Randtyp" },
      T: {
        type: "number",
        quantity: "temperature",
        optional: true,
        description: "Wandtemperatur (dirichlet)",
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
          ? { type: "dirichlet", T: need("T") }
          : p.type === "neumann"
            ? { type: "neumann", qIn: need("qIn") }
            : p.type === "robin"
              ? { type: "robin", h: need("h"), Tinf: need("Tinf") }
              : { type: "adiabatic" };
      exec(ctx, { type: "updateScene", changes: { boundary: { [p.side as Side]: spec } } });
      return true;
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
      "Fügt eine Form hinzu (oben in der Zeichenreihenfolge): Rechteck oder Ellipse mit Mittelpunkt x, y und Breite × Höhe, oder Polygon aus Weltpunkten (Lage in der Mitte der Hülle). Ohne Material gilt das der zuletzt gezeichneten Form.",
    params: {
      kind: { type: "string", enum: ["rect", "ellipse", "polygon"], description: "Formtyp" },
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
          "Rolle: { kind: none } | { kind: heater, power (W/m), thermostat? } | { kind: fixed, temperature (K) } | { kind: fan, speed (m/s) }",
      },
      initialTemperature: {
        type: "number",
        quantity: "temperature",
        optional: true,
        description: "eigene Anfangstemperatur",
      },
      id: { type: "string", optional: true, description: "eigene ID (Standard: Typ-N)" },
    },
    returns: "{ id }",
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
      };
      exec(ctx, { type: "addShape", shape });
      return { id };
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
      role: { type: "json", optional: true, description: "Rolle (siehe shape.add)" },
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
    },
    returns: "true",
    example: { id: "rect-1", x: "60 mm", rotation: "30°" },
    run: (ctx, p) => {
      const t: { x?: number; y?: number; rotation?: number } = {};
      for (const k of ["x", "y", "rotation"] as const) if (p[k] !== undefined) t[k] = p[k] as number;
      exec(ctx, { type: "transformShape", id: p.id as string, transform: t });
      return true;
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
  // ------------------------------------------------------------------ Materialien
  {
    name: "material.list",
    group: "material",
    summary:
      "Durchsucht die Materialbibliothek (Name DE/EN, ID); Stoffwerte in SI mit Quelle in docs/materials.md.",
    params: { query: { type: "string", optional: true, description: "Suchtext (leer = alle)" } },
    returns: "Liste { id, name, phase, k, rho, cp, emissivity }",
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
        }),
      ),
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
      "Legt ein Szenenmaterial an oder ersetzt es (k, rho, cp, phase; optional mu, beta, emissivity, solarAbsorptance, solarTransmittance – SI). material = null löscht ein unbenutztes Material.",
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
      "Setzt einen Sensor: thermometer (Punkt), heatFlux (Linie der Länge length, Normale unter angle), areaMean (Rechteck width × height) oder anemometer (Punkt).",
    params: {
      kind: {
        type: "string",
        enum: ["thermometer", "heatFlux", "areaMean", "anemometer"],
        description: "Typ",
      },
      x: L("Mittelpunkt x"),
      y: L("Mittelpunkt y"),
      length: L("Länge der Linie (heatFlux; Standard ⅕ der kürzeren Gebietsseite)", true),
      angle: {
        type: "number",
        quantity: "angle",
        optional: true,
        description: "Richtung der Normalen (heatFlux; 0 = Fluss nach +x)",
      },
      width: L("Breite (areaMean)", true),
      height: L("Höhe (areaMean)", true),
      name: { type: "string", optional: true, description: "Anzeigename (Standard: die ID)" },
      id: { type: "string", optional: true, description: "eigene ID (Standard: T1, Q1, A1, U1 …)" },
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
        kind === "heatFlux"
          ? { id, name, kind, x, y, length: (p.length as number) ?? size, angle: (p.angle as number) ?? 0 }
          : kind === "areaMean"
            ? {
                id,
                name,
                kind,
                x,
                y,
                width: (p.width as number) ?? size,
                height: (p.height as number) ?? size,
              }
            : { id, name, kind, x, y };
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
      width: L("Breite (areaMean)", true),
      height: L("Höhe (areaMean)", true),
    },
    returns: "true",
    example: { id: "T1", x: "80 mm" },
    run: (ctx, p) => {
      const changes: SensorChanges = {};
      for (const k of ["name", "x", "y", "length", "angle", "width", "height"] as const) {
        if (p[k] !== undefined) (changes as Record<string, unknown>)[k] = p[k];
      }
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
    name: "sim.status",
    group: "query",
    summary:
      "Laufzeitzustand: Rechenwerk (gpu/cpu, Gittergrenze), läuft, simulierte Zeit, Schritte, Modus, Zeitraffer, Gitter, Schrittweite, Feldspanne, Strömung, Strahlung, Sonne, Thermostate.",
    params: {},
    returns: "Statusobjekt (SI)",
    example: {},
    run: ({ host }) => status(host),
  },
  // ------------------------------------------------------------------ Abfragen
  {
    name: "sensors.read",
    group: "query",
    summary: "Letzte Messwerte aller Sensoren (K, W/m bzw. m/s) mit der simulierten Zeit der Auswertung.",
    params: {},
    returns: "Liste { id, name, kind, value, unit, time }",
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
    returns: "json: { time: [...], series: { id: [...] } }; csv: Text",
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
