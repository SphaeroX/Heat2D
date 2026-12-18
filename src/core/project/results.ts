// Ergebnisse je Variante (Task_52): festgehaltene Kennwerte, Sensorwerte, Feldbild und reduziertes Temperaturfeld
// einer Variante, Lauf-Einstellungen des Projekts und der Fingerabdruck der Szene. Rein, ohne DOM und ohne
// Laufzeit – das Sammeln aus der Laufzeit liegt in `src/api/case-results.ts`. Format: docs/project-format.md.

import { SCALED_FIELDS, type ScaledField } from "../scene/color-scales";
import type { SceneDocument, SensorKind } from "../scene/types";
import { SceneValidationError } from "../scene/validate";

/** Art des Laufs: stationär lösen oder für eine simulierte Dauer rechnen. */
export type RunKind = "steady" | "duration";
/** Genauigkeitsmodus (wie `AccuracyMode` der Simulation). */
export type RunMode = "interactive" | "accurate";

/** Lauf-Einstellungen des Projekts: gelten für alle Varianten, damit Ergebnisse vergleichbar sind. */
export interface RunSettings {
  kind: RunKind;
  /** simulierte Dauer, s (> 0; nur bei `duration`) */
  duration?: number;
  mode: RunMode;
}

export const DEFAULT_RUN_SETTINGS: Readonly<RunSettings> = Object.freeze({
  kind: "steady",
  mode: "interactive",
});

/** Minimum, Maximum, Mittel, K */
export interface ResultStats {
  min: number;
  max: number;
  mean: number;
}

/** Kennwerte eines Körpers über die Zellen, deren Mittelpunkt im Körper liegt (sonst die Zelle am Mittelpunkt). */
export interface ResultBody extends ResultStats {
  id: string;
  name: string;
  /** Zahl der Zellen (0: kleiner als eine Zelle) */
  cells: number;
}

export type SensorUnit = "K" | "W/m" | "m/s" | "m²/s" | "1" | "kg/kg";

/** Sensor im Ergebnis: Endwert, Mittel/Min/Max über den Lauf (zeitgewichtet) und heruntergetastete Zeitreihe. */
export interface ResultSensor {
  id: string;
  name: string;
  kind: SensorKind;
  unit: SensorUnit;
  value: number | null;
  mean: number | null;
  min: number | null;
  max: number | null;
  /** Zeit (s) und Wert; höchstens `SERIES_POINTS` Punkte, null = kein gültiger Wert */
  series: { t: number[]; v: (number | null)[] };
}

/** Energiebilanz: mittlere Leistungen über das Bilanzfenster (W/m), relativer Fehler (null ohne Umsatz). */
export interface ResultBalance {
  supplied: number;
  removed: number;
  stored: number;
  error: number;
  relError: number | null;
}

export type ResultLevel = "ok" | "warn" | "error" | "none";

/** Genauigkeitsampel mit ihren Kriterien (Schlüssel wie in `src/sim/balance.ts`). */
export interface ResultAccuracy {
  level: ResultLevel;
  checks: { key: string; level: ResultLevel; value: number | null }[];
}

/** Feldbild (PNG, Base64) mit Farbskala und Bereich in K. */
export interface ResultImage {
  png: string;
  width: number;
  height: number;
  colormap: string;
  minK: number;
  maxK: number;
}

/** Temperaturfeld in reduzierter Auflösung: Float32 (K) als Base64, zeilenweise j·nx + i, j = 0 unten. */
export interface ResultTemperature {
  nx: number;
  ny: number;
  /** Gebiet, m (Differenzfeld nur bei gleichem Gebiet) */
  width: number;
  height: number;
  data: string;
}

/** reduziertes Gitterfeld einer Größe (Format wie `ResultTemperature`, Werte in SI der Größe) */
export type ResultGrid = ResultTemperature;

/**
 * Größen mit eigenem Ergebnisfeld neben der Temperatur (Task_84): alle Anzeigegrößen mit Farbskala
 * (`SCALED_FIELDS`) außer `temperature`. Einheiten wie `scene.colorScales`: Energie J/m³ (ρc_p·(T − T₀)),
 * |u| m/s, ω 1/s, Markierung 0…1, relative Feuchte 0…1, Wasserbeladung kg/kg, Taupunkt K. Zellen ohne Fluid
 * (Markierung, Feuchte) tragen NaN.
 */
export const RESULT_FIELD_NAMES = SCALED_FIELDS.filter(
  (f): f is Exclude<ScaledField, "temperature"> => f !== "temperature",
);
export type ResultFieldName = (typeof RESULT_FIELD_NAMES)[number];
export type ResultFields = Partial<Record<ResultFieldName, ResultGrid>>;

export interface CaseResult {
  /** Fingerabdruck der gerechneten Szene (`sceneFingerprint`) */
  fingerprint: string;
  settings: RunSettings;
  /** simulierte Zeit am Ende, s */
  time: number;
  /** stationär gelöst (konvergiert) */
  steady: boolean;
  backend: "gpu" | "cpu";
  grid: { nx: number; ny: number };
  /** ganzes Gebiet (flächengemittelt) */
  field: ResultStats;
  bodies: ResultBody[];
  sensors: ResultSensor[];
  balance: ResultBalance | null;
  accuracy: ResultAccuracy;
  /** Kennzahlen (z. B. `Ra`, `Re`, `Pr`, `Gr`, `umax`, `Nu.<Sensor>`), soweit vorhanden */
  metrics: { name: string; value: number }[];
  image: ResultImage | null;
  temperature: ResultTemperature | null;
  /**
   * Task_84: Felder weiterer Größen, soweit die Laufzeit sie liefert (Strömung, Energie, Markierung, Feuchte);
   * fehlt bei älteren Ergebnissen. Gröber als `temperature`, wenn das Budget es verlangt.
   */
  fields?: ResultFields;
}

/** Lauf-Einstellungen eines Projekts (fehlen sie: Standard). */
export function runSettingsOf(p: { run?: RunSettings }): RunSettings {
  return p.run ?? { ...DEFAULT_RUN_SETTINGS };
}

/** Status eines Ergebnisses gegenüber der aktuellen Szene und den Lauf-Einstellungen. */
export type ResultStatus = "current" | "stale" | "missing";

/** Punkte je Sensorzeitreihe im Ergebnis */
export const SERIES_POINTS = 200;
/** längste Seite des gespeicherten Temperaturfelds, Zellen */
export const RESULT_FIELD_MAX = 128;
/** längste Seite des Feldbilds, px */
export const RESULT_IMAGE_MAX = 256;
/** Größenbudget je Variante: serialisiertes `result` höchstens so viele Byte (UTF-8) */
export const RESULT_BUDGET_BYTES = 512 * 1024;

// ------------------------------------------------------------------ Fingerabdruck

/**
 * Darstellungsfelder ohne Einfluss auf die Rechnung: Szenenname, Notizen/Feldobjekte, Namen von Formen und
 * Sensoren, Sperren, Materialname, -farbe und -muster, feste Farbskalen (Task_83).
 */
function physicsView(scene: SceneDocument): unknown {
  const { name: _n, annotations: _a, colorScales: _cs, ...rest } = scene;
  return {
    ...rest,
    shapes: scene.shapes.map(({ name: _s, locked: _l, ...s }) => s),
    ...(scene.sensors ? { sensors: scene.sensors.map(({ name: _s, ...s }) => s) } : {}),
    materials: Object.fromEntries(
      Object.entries(scene.materials).map(([k, { name: _m, color: _c, texture: _t, ...m }]) => [k, m]),
    ),
  };
}

/** JSON mit sortierten Schlüsseln (Reihenfolge der Schlüssel ohne Bedeutung, Listen in ihrer Reihenfolge). */
function canonical(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
    .join(",")}}`;
}

/** FNV-1a über zwei 32-Bit-Bahnen (unterschiedliche Startwerte) → 16 Hex-Zeichen. Kein Kryptohash. */
function hash64(s: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 15);
  }
  const hex = (x: number) => (x >>> 0).toString(16).padStart(8, "0");
  return hex(a) + hex(b);
}

/** Fingerabdruck der Szene ohne reine Darstellungsfelder: ändert sich die Physik, ändert er sich. */
export function sceneFingerprint(scene: SceneDocument): string {
  return hash64(canonical(physicsView(scene)));
}

export function sameRunSettings(a: RunSettings, b: RunSettings): boolean {
  return (
    a.kind === b.kind && a.mode === b.mode && (a.kind === "steady" || (a.duration ?? 0) === (b.duration ?? 0))
  );
}

/** aktuell, veraltet (Szene oder Lauf-Einstellungen geändert) oder fehlend */
export function resultStatus(
  c: { scene: SceneDocument; result?: CaseResult },
  settings: RunSettings,
): ResultStatus {
  const r = c.result;
  if (!r) return "missing";
  return r.fingerprint === sceneFingerprint(c.scene) && sameRunSettings(r.settings, settings)
    ? "current"
    : "stale";
}

// ------------------------------------------------------------------ Feldkodierung

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Werte als Float32 (Little Endian) in Base64. */
export function encodeField(values: ArrayLike<number>): string {
  const f = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) f[i] = values[i] as number;
  const bytes = new Uint8Array(f.length * 4);
  const dv = new DataView(bytes.buffer);
  for (let i = 0; i < f.length; i++) dv.setFloat32(4 * i, f[i] as number, true);
  return toBase64(bytes);
}

/** Gegenstück zu `encodeField`; wirft bei falscher Länge. */
export function decodeField(data: string, length: number): Float64Array {
  let bytes: Uint8Array;
  try {
    bytes = fromBase64(data);
  } catch {
    throw new Error("Feld: kein gültiges Base64");
  }
  if (bytes.length !== 4 * length) throw new Error(`Feld: Länge ${bytes.length / 4} statt ${length}`);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float64Array(length);
  for (let i = 0; i < length; i++) out[i] = dv.getFloat32(4 * i, true);
  return out;
}

/** Temperaturfeld eines Ergebnisses als Gitterfeld (K); null ohne Feld. */
export function resultField(
  r: CaseResult,
): { nx: number; ny: number; width: number; height: number; data: Float64Array } | null {
  const t = r.temperature;
  if (!t) return null;
  return { nx: t.nx, ny: t.ny, width: t.width, height: t.height, data: decodeField(t.data, t.nx * t.ny) };
}

/** Feld einer Anzeigegröße (Temperatur oder `fields`) als Gitterfeld in SI; null ohne Feld. */
export function resultGrid(
  r: CaseResult,
  field: ScaledField,
): { nx: number; ny: number; width: number; height: number; data: Float64Array } | null {
  if (field === "temperature") return resultField(r);
  const g = r.fields?.[field];
  return g
    ? { nx: g.nx, ny: g.ny, width: g.width, height: g.height, data: decodeField(g.data, g.nx * g.ny) }
    : null;
}

/** Größe des serialisierten Ergebnisses in Byte (UTF-8, wie in der Projektdatei ohne Einrückung). */
export function resultBytes(r: CaseResult): number {
  return new TextEncoder().encode(JSON.stringify(r)).length;
}

// ------------------------------------------------------------------ Prüfung

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const fail = (path: string, reason: string): never => {
  throw new SceneValidationError(path, reason);
};

function obj(v: unknown, path: string, keys: readonly string[], optional: readonly string[] = []): Obj {
  if (!isObj(v)) fail(path, "muss ein Objekt sein");
  const o = v as Obj;
  for (const k of Object.keys(o)) if (!keys.includes(k)) fail(`${path}.${k}`, "unbekanntes Feld");
  for (const k of keys) if (!optional.includes(k) && !(k in o)) fail(`${path}.${k}`, "fehlt");
  return o;
}
function num(v: unknown, path: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) fail(path, "muss eine endliche Zahl sein");
  return v as number;
}
function numOrNull(v: unknown, path: string): number | null {
  return v === null ? null : num(v, path);
}
function str(v: unknown, path: string): string {
  if (typeof v !== "string") fail(path, "muss ein Text sein");
  return v as string;
}
function int(v: unknown, path: string, min: number): number {
  const n = num(v, path);
  if (!Number.isInteger(n) || n < min) fail(path, `muss eine ganze Zahl ≥ ${min} sein`);
  return n;
}
function oneOf<T extends string>(v: unknown, path: string, values: readonly T[]): T {
  if (typeof v !== "string" || !(values as readonly string[]).includes(v))
    fail(path, `muss einer von ${values.join(", ")} sein`);
  return v as T;
}
function list<T>(v: unknown, path: string, f: (x: unknown, p: string) => T): T[] {
  if (!Array.isArray(v)) fail(path, "muss eine Liste sein");
  return (v as unknown[]).map((x, i) => f(x, `${path}[${i}]`));
}

const LEVELS: readonly ResultLevel[] = ["ok", "warn", "error", "none"];
const SENSOR_KINDS: readonly SensorKind[] = [
  "thermometer",
  "heatFlux",
  "areaMean",
  "anemometer",
  "volumeFlow",
  "markerMean",
  "hygrometer",
];

/**
 * Prüft Lauf-Einstellungen (strikt, Pfad im Fehler) und liefert eine Kopie.
 * @throws SceneValidationError
 */
export function decodeRunSettings(v: unknown, path = "run"): RunSettings {
  const o = obj(v, path, ["kind", "duration", "mode"], ["duration"]);
  const kind = oneOf(o.kind, `${path}.kind`, ["steady", "duration"] as const);
  const mode = oneOf(o.mode, `${path}.mode`, ["interactive", "accurate"] as const);
  if (kind === "steady") {
    if (o.duration !== undefined) fail(`${path}.duration`, "nur bei kind „duration“");
    return { kind, mode };
  }
  if (o.duration === undefined) fail(`${path}.duration`, "fehlt");
  const d = num(o.duration, `${path}.duration`);
  if (!(d > 0)) fail(`${path}.duration`, "muss > 0 sein");
  return { kind, duration: d, mode };
}

function stats(v: unknown, path: string, extra: readonly string[] = []): Obj {
  const o = obj(v, path, ["min", "max", "mean", ...extra]);
  num(o.min, `${path}.min`);
  num(o.max, `${path}.max`);
  num(o.mean, `${path}.mean`);
  return o;
}

/** reduziertes Gitterfeld (Temperatur bzw. weitere Größe) prüfen */
function gridField(v: unknown, p: string): void {
  const t = obj(v, p, ["nx", "ny", "width", "height", "data"]);
  const nx = int(t.nx, `${p}.nx`, 1);
  const ny = int(t.ny, `${p}.ny`, 1);
  if (!(num(t.width, `${p}.width`) > 0)) fail(`${p}.width`, "muss > 0 sein");
  if (!(num(t.height, `${p}.height`) > 0)) fail(`${p}.height`, "muss > 0 sein");
  try {
    decodeField(str(t.data, `${p}.data`), nx * ny);
  } catch (e) {
    if (e instanceof SceneValidationError) throw e;
    fail(`${p}.data`, (e as Error).message);
  }
}

/**
 * Prüft ein gespeichertes Ergebnis (Projektdatei, Feld `cases[i].result`) und liefert eine tiefe Kopie.
 * @throws SceneValidationError mit Pfad
 */
export function decodeCaseResult(v: unknown, path = "result"): CaseResult {
  const o = obj(
    v,
    path,
    [
      "fingerprint",
      "settings",
      "time",
      "steady",
      "backend",
      "grid",
      "field",
      "bodies",
      "sensors",
      "balance",
      "accuracy",
      "metrics",
      "image",
      "temperature",
      "fields",
    ],
    ["fields"],
  );
  str(o.fingerprint, `${path}.fingerprint`);
  decodeRunSettings(o.settings, `${path}.settings`);
  num(o.time, `${path}.time`);
  if (typeof o.steady !== "boolean") fail(`${path}.steady`, "muss wahr oder falsch sein");
  oneOf(o.backend, `${path}.backend`, ["gpu", "cpu"] as const);
  const g = obj(o.grid, `${path}.grid`, ["nx", "ny"]);
  int(g.nx, `${path}.grid.nx`, 1);
  int(g.ny, `${path}.grid.ny`, 1);
  stats(o.field, `${path}.field`);
  list(o.bodies, `${path}.bodies`, (b, p) => {
    const x = stats(b, p, ["id", "name", "cells"]);
    str(x.id, `${p}.id`);
    str(x.name, `${p}.name`);
    int(x.cells, `${p}.cells`, 0);
  });
  list(o.sensors, `${path}.sensors`, (s, p) => {
    const x = obj(s, p, ["id", "name", "kind", "unit", "value", "mean", "min", "max", "series"]);
    str(x.id, `${p}.id`);
    str(x.name, `${p}.name`);
    oneOf(x.kind, `${p}.kind`, SENSOR_KINDS);
    oneOf(x.unit, `${p}.unit`, ["K", "W/m", "m/s", "m²/s", "1", "kg/kg"] as const);
    for (const k of ["value", "mean", "min", "max"]) numOrNull(x[k], `${p}.${k}`);
    const se = obj(x.series, `${p}.series`, ["t", "v"]);
    const t = list(se.t, `${p}.series.t`, num);
    const vs = list(se.v, `${p}.series.v`, numOrNull);
    if (t.length !== vs.length) fail(`${p}.series`, "t und v müssen gleich lang sein");
  });
  if (o.balance !== null) {
    const b = obj(o.balance, `${path}.balance`, ["supplied", "removed", "stored", "error", "relError"]);
    for (const k of ["supplied", "removed", "stored", "error"]) num(b[k], `${path}.balance.${k}`);
    numOrNull(b.relError, `${path}.balance.relError`);
  }
  const a = obj(o.accuracy, `${path}.accuracy`, ["level", "checks"]);
  oneOf(a.level, `${path}.accuracy.level`, LEVELS);
  list(a.checks, `${path}.accuracy.checks`, (c, p) => {
    const x = obj(c, p, ["key", "level", "value"]);
    str(x.key, `${p}.key`);
    oneOf(x.level, `${p}.level`, LEVELS);
    numOrNull(x.value, `${p}.value`);
  });
  list(o.metrics, `${path}.metrics`, (m, p) => {
    const x = obj(m, p, ["name", "value"]);
    str(x.name, `${p}.name`);
    num(x.value, `${p}.value`);
  });
  if (o.image !== null) {
    const p = `${path}.image`;
    const im = obj(o.image, p, ["png", "width", "height", "colormap", "minK", "maxK"]);
    str(im.png, `${p}.png`);
    int(im.width, `${p}.width`, 1);
    int(im.height, `${p}.height`, 1);
    str(im.colormap, `${p}.colormap`);
    num(im.minK, `${p}.minK`);
    num(im.maxK, `${p}.maxK`);
  }
  if (o.temperature !== null) gridField(o.temperature, `${path}.temperature`);
  if (o.fields !== undefined) {
    const f = obj(o.fields, `${path}.fields`, RESULT_FIELD_NAMES, RESULT_FIELD_NAMES);
    for (const k of RESULT_FIELD_NAMES) if (f[k] !== undefined) gridField(f[k], `${path}.fields.${k}`);
  }
  return structuredClone(o) as unknown as CaseResult;
}
