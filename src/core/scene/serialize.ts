// Versioniertes JSON-Dateiformat für Szenen (v1). Beschreibung: docs/scene-format.md.

import type { SceneDocument } from "./types";
import { decodeScene, SceneValidationError } from "./validate";

export const SCENE_FORMAT = "heat2d-scene";
export const SCENE_VERSION = 1;
export const SCENE_FILE_EXTENSION = ".heat2d.json";

/** Feste Einheiten des Formats v1 (SI). Dateien mit anderen Einheiten werden abgelehnt. */
export const SCENE_UNITS = {
  length: "m",
  angle: "rad",
  temperature: "K",
  power: "W/m",
  conductivity: "W/(m·K)",
  density: "kg/m³",
  specificHeat: "J/(kg·K)",
  heatTransferCoefficient: "W/(m²·K)",
  heatFlux: "W/m²",
  viscosity: "Pa·s",
  velocity: "m/s",
  expansion: "1/K",
} as const;

/** Einheiten, die erst später hinzukamen (Task_13/14): dürfen in älteren Dateien fehlen. */
const UNITS_ADDED_LATER: ReadonlySet<string> = new Set(["viscosity", "velocity", "expansion"]);

/** Fehler beim Laden: `path` zeigt auf das fehlerhafte Feld (leer = ganze Datei). */
export class SceneFormatError extends SceneValidationError {
  constructor(path: string, reason: string) {
    super(path, reason);
    this.name = "SceneFormatError";
  }
}

/** Migration einer Rohdatei von Version v auf v + 1 (Version wird vom Aufrufer gesetzt). */
export type Migration = (raw: Record<string, unknown>) => Record<string, unknown>;

/** Migrationen je Ausgangsversion. v1 ist die erste Version; neue Versionen tragen hier ihre Migration ein. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

export function serializeScene(doc: SceneDocument): string {
  return `${JSON.stringify({ format: SCENE_FORMAT, version: SCENE_VERSION, units: SCENE_UNITS, scene: doc }, null, 2)}\n`;
}

/**
 * Migriert eine Roh-Szenendatei ({ format, version, units, scene }) auf die aktuelle Version (auch für die
 * Szenen der Varianten einer Projektdatei, Task_50).
 */
export function migrateScene(
  raw: Record<string, unknown>,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
): Record<string, unknown> {
  return migrate(raw, migrations);
}

/** Prüft den Einheitenkopf `units` (Pfad `path`, z. B. "units"). */
export function checkSceneUnits(units: unknown, path = "units"): void {
  if (typeof units !== "object" || units === null)
    throw new SceneFormatError(path, "fehlt oder ist kein Objekt");
  for (const [key, unit] of Object.entries(SCENE_UNITS)) {
    const got = (units as Record<string, unknown>)[key];
    if (got === undefined && UNITS_ADDED_LATER.has(key)) continue;
    if (got !== unit) {
      throw new SceneFormatError(
        `${path}.${key}`,
        `Einheit muss "${unit}" sein (ist ${JSON.stringify(got)})`,
      );
    }
  }
  for (const key of Object.keys(units)) {
    if (!Object.hasOwn(SCENE_UNITS, key)) throw new SceneFormatError(`${path}.${key}`, "unbekannte Einheit");
  }
}

function migrate(raw: Record<string, unknown>, migrations: Readonly<Record<number, Migration>>) {
  let cur = raw;
  let v = cur.version as number;
  while (v < SCENE_VERSION) {
    const m = migrations[v];
    if (!m) {
      throw new SceneFormatError("version", `keine Migration von Version ${v} auf ${v + 1} vorhanden`);
    }
    cur = { ...m(cur), version: v + 1 };
    v++;
  }
  return cur;
}

/**
 * Liest eine Szenendatei, migriert ältere Versionen und prüft alle Felder.
 * @throws SceneFormatError mit Pfad und verständlichem Grund
 */
export function parseScene(
  text: string,
  opts: { migrations?: Readonly<Record<number, Migration>> } = {},
): SceneDocument {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new SceneFormatError("", `kein gültiges JSON (${(e as Error).message})`);
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new SceneFormatError("", "muss ein JSON-Objekt sein");
  }
  let o = raw as Record<string, unknown>;
  if (o.format !== SCENE_FORMAT) {
    throw new SceneFormatError("format", `keine Heat2D-Szene (erwartet "${SCENE_FORMAT}")`);
  }
  if (o.version === undefined) throw new SceneFormatError("version", "fehlt");
  if (typeof o.version !== "number" || !Number.isInteger(o.version) || o.version < 0) {
    throw new SceneFormatError("version", "muss eine ganze Zahl ≥ 0 sein");
  }
  if (o.version > SCENE_VERSION) {
    throw new SceneFormatError(
      "version",
      `Version ${o.version} ist neuer als die unterstützte Version ${SCENE_VERSION} – bitte Heat2D aktualisieren`,
    );
  }
  o = migrate(o, opts.migrations ?? MIGRATIONS);
  for (const key of Object.keys(o)) {
    if (!["format", "version", "units", "scene"].includes(key))
      throw new SceneFormatError(key, "unbekanntes Feld");
  }
  checkSceneUnits(o.units);
  try {
    return decodeScene(o.scene, "scene");
  } catch (e) {
    if (e instanceof SceneValidationError && !(e instanceof SceneFormatError)) {
      throw new SceneFormatError(e.path, e.reason);
    }
    throw e;
  }
}
