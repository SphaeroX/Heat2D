// Projektdatei (Task_50): format "heat2d-project", Version 1. Jede Variante enthält ihre Szene im Szenenformat v1
// (gleiche Prüfung und Migration wie eine Szenendatei, Fehlerpfade `cases[1].scene.shapes[0]…`).
// Beschreibung: docs/project-format.md.

import {
  checkSceneUnits,
  type Migration,
  migrateScene,
  parseScene,
  SCENE_FORMAT,
  SCENE_UNITS,
  SCENE_VERSION,
} from "../scene/serialize";
import { decodeScene, SceneValidationError } from "../scene/validate";
import type { Direction } from "./compare";
import { CompareChoiceError, decodeCompareChoice, normalizeCompareChoice } from "./compare-choice";
import { decodeModelJson } from "./models";
import { decodeOrigin, projectFromScene } from "./project";
import { decodeCaseResult, decodeRunSettings } from "./results";
import type { CompareSettings, Project, ProjectCase } from "./types";

export const PROJECT_FORMAT = "heat2d-project";
export const PROJECT_VERSION = 1;
export const PROJECT_FILE_EXTENSION = ".heat2d-project.json";

/** Fehler beim Laden einer Projektdatei: `path` zeigt auf das fehlerhafte Feld (leer = ganze Datei). */
export class ProjectFormatError extends SceneValidationError {
  constructor(path: string, reason: string) {
    super(path, reason);
    this.name = "ProjectFormatError";
  }
}

/** Migrationen der Projektdatei je Ausgangsversion (v1 ist die erste). */
export const PROJECT_MIGRATIONS: Readonly<Record<number, Migration>> = {};

const TOP_KEYS = [
  "format",
  "version",
  "sceneVersion",
  "units",
  "name",
  "active",
  "run",
  "compare",
  "cases",
  "models",
];
const CASE_KEYS = ["id", "name", "note", "basedOn", "origin", "scene", "result"];

/** Variante mit fester Feldreihenfolge; fehlende optionale Felder werden nicht geschrieben. */
function caseJson(c: ProjectCase): Record<string, unknown> {
  const o: Record<string, unknown> = { id: c.id, name: c.name, note: c.note };
  if (c.basedOn !== undefined) o.basedOn = c.basedOn;
  if (c.origin !== undefined) o.origin = c.origin;
  o.scene = c.scene;
  if (c.result !== undefined) o.result = c.result;
  return o;
}

/** Deterministisch: 2 Leerzeichen Einrückung, Zeilenende `\n`. */
export function serializeProject(p: Project): string {
  const file = {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    sceneVersion: SCENE_VERSION,
    units: SCENE_UNITS,
    name: p.name,
    active: p.active,
    ...(p.run !== undefined ? { run: p.run } : {}),
    ...(p.compare !== undefined ? { compare: p.compare } : {}),
    cases: p.cases.map(caseJson),
    // eingebettete 3D-Modelle (Task_53) zuletzt: große Base64-Blöcke stören das Lesen der Varianten nicht
    ...(p.models !== undefined ? { models: p.models } : {}),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

function rethrow(e: unknown): never {
  if (e instanceof SceneValidationError && !(e instanceof ProjectFormatError))
    throw new ProjectFormatError(e.path, e.reason);
  throw e;
}

function checkVersion(v: unknown, path: string, max: number): number {
  if (v === undefined) throw new ProjectFormatError(path, "fehlt");
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0)
    throw new ProjectFormatError(path, "muss eine ganze Zahl ≥ 0 sein");
  if (v > max)
    throw new ProjectFormatError(
      path,
      `Version ${v} ist neuer als die unterstützte Version ${max} – bitte Heat2D aktualisieren`,
    );
  return v;
}

export interface ParseProjectOptions {
  /** Migrationen der Szenen (Standard: die der Szenendatei) */
  sceneMigrations?: Readonly<Record<number, Migration>>;
}

function decodeCase(v: unknown, i: number, sceneVersion: number, units: unknown, opts: ParseProjectOptions) {
  const path = `cases[${i}]`;
  if (!isObj(v)) throw new ProjectFormatError(path, "muss ein Objekt sein");
  for (const k of Object.keys(v))
    if (!CASE_KEYS.includes(k)) throw new ProjectFormatError(`${path}.${k}`, "unbekanntes Feld");
  if (typeof v.id !== "string" || v.id === "")
    throw new ProjectFormatError(`${path}.id`, "muss ein nicht leerer Text sein");
  if (typeof v.name !== "string" || v.name.trim() === "")
    throw new ProjectFormatError(`${path}.name`, "muss ein nicht leerer Text sein");
  if (typeof v.note !== "string") throw new ProjectFormatError(`${path}.note`, "muss ein Text sein");
  if (v.basedOn !== undefined && (typeof v.basedOn !== "string" || v.basedOn === ""))
    throw new ProjectFormatError(`${path}.basedOn`, "muss ein nicht leerer Text sein");
  if (!isObj(v.scene)) throw new ProjectFormatError(`${path}.scene`, "fehlt oder ist kein Objekt");
  const c: ProjectCase = { id: v.id, name: v.name, note: v.note } as ProjectCase;
  if (v.basedOn !== undefined) c.basedOn = v.basedOn as string;
  if (v.origin !== undefined) c.origin = decodeOrigin(v.origin, `${path}.origin`);
  const raw = migrateScene(
    { format: SCENE_FORMAT, version: sceneVersion, units, scene: v.scene },
    opts.sceneMigrations,
  );
  c.scene = decodeScene(raw.scene, `${path}.scene`);
  if (v.result !== undefined) c.result = decodeCaseResult(v.result, `${path}.result`);
  return c;
}

const DIRECTIONS: readonly Direction[] = ["min", "max", "neutral"];

/**
 * Einstellungen der Vergleichsansicht (Task_52): `reference` Text, `directions` Schlüssel → min/max/neutral;
 * Task_85 `choice` (Auswahl, `decodeCompareChoice`).
 */
function decodeCompare(v: unknown, path = "compare"): CompareSettings {
  if (!isObj(v)) throw new ProjectFormatError(path, "muss ein Objekt sein");
  for (const k of Object.keys(v))
    if (k !== "reference" && k !== "directions" && k !== "choice")
      throw new ProjectFormatError(`${path}.${k}`, "unbekanntes Feld");
  const c: CompareSettings = {};
  if (v.reference !== undefined) {
    if (typeof v.reference !== "string" || v.reference === "")
      throw new ProjectFormatError(`${path}.reference`, "muss ein nicht leerer Text sein");
    c.reference = v.reference;
  }
  if (v.directions !== undefined) {
    if (!isObj(v.directions)) throw new ProjectFormatError(`${path}.directions`, "muss ein Objekt sein");
    const d: Record<string, Direction> = {};
    for (const [k, x] of Object.entries(v.directions)) {
      if (typeof x !== "string" || !(DIRECTIONS as readonly string[]).includes(x))
        throw new ProjectFormatError(
          `${path}.directions.${k}`,
          `muss einer von ${DIRECTIONS.join(", ")} sein`,
        );
      d[k] = x as Direction;
    }
    c.directions = d;
  }
  if (v.choice !== undefined) {
    try {
      const choice = normalizeCompareChoice(decodeCompareChoice(v.choice, `${path}.choice`));
      if (choice) c.choice = choice;
    } catch (e) {
      if (e instanceof CompareChoiceError) throw new ProjectFormatError(e.path, e.reason);
      throw e;
    }
  }
  return c;
}

/**
 * Liest eine Projektdatei, migriert die Szenen der Varianten und prüft alles streng.
 * @throws ProjectFormatError mit Pfad und Grund
 */
export function parseProject(text: string, opts: ParseProjectOptions = {}): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new ProjectFormatError("", `kein gültiges JSON (${(e as Error).message})`);
  }
  return decodeProjectFile(raw, opts);
}

/** Wie `parseProject`, aber für ein bereits gelesenes JSON-Objekt (API `project.load`). */
export function decodeProjectFile(raw: unknown, opts: ParseProjectOptions = {}): Project {
  try {
    if (!isObj(raw)) throw new ProjectFormatError("", "muss ein JSON-Objekt sein");
    if (raw.format !== PROJECT_FORMAT)
      throw new ProjectFormatError("format", `kein Heat2D-Projekt (erwartet "${PROJECT_FORMAT}")`);
    let o: Obj = raw;
    let v = checkVersion(o.version, "version", PROJECT_VERSION);
    while (v < PROJECT_VERSION) {
      const m = PROJECT_MIGRATIONS[v];
      if (!m)
        throw new ProjectFormatError("version", `keine Migration von Version ${v} auf ${v + 1} vorhanden`);
      o = { ...m(o), version: v + 1 };
      v++;
    }
    for (const k of Object.keys(o))
      if (!TOP_KEYS.includes(k)) throw new ProjectFormatError(k, "unbekanntes Feld");
    const sceneVersion = checkVersion(o.sceneVersion, "sceneVersion", SCENE_VERSION);
    checkSceneUnits(o.units);
    if (typeof o.name !== "string") throw new ProjectFormatError("name", "muss ein Text sein");
    if (!Array.isArray(o.cases) || o.cases.length === 0)
      throw new ProjectFormatError("cases", "muss eine nicht leere Liste sein");
    const cases = o.cases.map((c, i) => decodeCase(c, i, sceneVersion, o.units, opts));
    const ids = new Map<string, number>();
    cases.forEach((c, i) => {
      if (ids.has(c.id)) throw new ProjectFormatError(`cases[${i}].id`, `doppelte ID "${c.id}"`);
      ids.set(c.id, i);
    });
    cases.forEach((c, i) => {
      if (c.basedOn === undefined) return;
      if (c.basedOn === c.id) throw new ProjectFormatError(`cases[${i}].basedOn`, "verweist auf sich selbst");
      if (!ids.has(c.basedOn))
        throw new ProjectFormatError(`cases[${i}].basedOn`, `Variante "${c.basedOn}" gibt es nicht`);
    });
    const byId = new Map(cases.map((c) => [c.id, c]));
    cases.forEach((c, i) => {
      const seen = new Set([c.id]);
      for (let b = c.basedOn; b !== undefined; b = byId.get(b)?.basedOn) {
        if (seen.has(b)) throw new ProjectFormatError(`cases[${i}].basedOn`, "Zyklus in der Abstammung");
        seen.add(b);
      }
    });
    if (typeof o.active !== "string" || !ids.has(o.active))
      throw new ProjectFormatError("active", "muss die ID einer Variante sein");
    const p: Project = { name: o.name, active: o.active } as Project;
    if (o.run !== undefined) p.run = decodeRunSettings(o.run, "run");
    if (o.compare !== undefined) p.compare = decodeCompare(o.compare);
    p.cases = cases;
    if (o.models !== undefined) {
      if (!Array.isArray(o.models)) throw new ProjectFormatError("models", "muss eine Liste sein");
      const seen = new Set<string>();
      p.models = o.models.map((m, i) => {
        const d = decodeModelJson(m, `models[${i}]`);
        if (seen.has(d.checksum))
          throw new ProjectFormatError(`models[${i}].checksum`, `doppeltes Modell "${d.checksum}"`);
        seen.add(d.checksum);
        return d;
      });
    }
    return p;
  } catch (e) {
    rethrow(e);
  }
}

/**
 * Szenendatei oder Projektdatei lesen: eine Szene wird zu einem Projekt mit einer Variante.
 * @throws SceneValidationError (Szenendatei) bzw. ProjectFormatError mit Pfad
 */
export function parseProjectOrScene(text: string, opts: ParseProjectOptions = {}): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new ProjectFormatError("", `kein gültiges JSON (${(e as Error).message})`);
  }
  if (isObj(raw) && raw.format === SCENE_FORMAT)
    return projectFromScene(parseScene(text, { migrations: opts.sceneMigrations }));
  if (isObj(raw) && raw.format === PROJECT_FORMAT) return decodeProjectFile(raw, opts);
  throw new ProjectFormatError(
    isObj(raw) ? "format" : "",
    `weder Heat2D-Szene ("${SCENE_FORMAT}") noch Heat2D-Projekt ("${PROJECT_FORMAT}")`,
  );
}
