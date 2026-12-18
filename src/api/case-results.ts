// Ergebnisse je Variante (Task_52): Sammeln aus der Laufzeit (`collectCaseResult`) und Rechnen einer oder aller
// Varianten nacheinander (`runCases`) mit Fortschritt und Abbruch. Ohne DOM: läuft in der App und im Headless-Host.
// Kern (Typen, Fingerabdruck, Vergleich): src/core/project/.

import { reduceField } from "../core/project/field";
import {
  type CaseResult,
  encodeField,
  RESULT_BUDGET_BYTES,
  RESULT_FIELD_MAX,
  RESULT_IMAGE_MAX,
  type ResultBody,
  type ResultSensor,
  type RunSettings,
  resultBytes,
  resultStatus,
  runSettingsOf,
  SERIES_POINTS,
  sceneFingerprint,
} from "../core/project/results";
import { containsPoint } from "../core/scene/hit";
import { sceneSensors, sensorQuantity } from "../core/scene/sensors";
import type { SceneDocument } from "../core/scene/types";
import { buildLut, COLORMAPS, type ColormapName, isColormapName } from "../render/colormap";
import { encodePng } from "../render/png";
import { lutIndex } from "../render/scale";
import { summarizeBalance } from "../sim/balance";
import { accuracyOf, flowNumbers } from "../sim/metrics";
import type { SensorLog } from "../sim/sensors/log";
import { sensorStatistics } from "../sim/sensors/stats";
import type { SteadyResult } from "../sim/solver";
import { ApiError } from "./errors";
import type { ApiHost, ApiStats } from "./host";
import {
  cellResultFields,
  type HostExtraFields,
  RESULT_FIELD_STEPS,
  reduceResultFields,
} from "./result-fields";
import type { SimScheduler } from "./scheduler";

/** Temperaturfeld der Laufzeit (wie `FieldSnapshot`): T = tRef + θ, zeilenweise j·nx + i, j = 0 unten */
export interface HostField {
  nx: number;
  ny: number;
  tRef: number;
  theta: ArrayLike<number>;
}

export interface CollectInput {
  doc: SceneDocument;
  settings: RunSettings;
  steady: boolean;
  stats: ApiStats;
  log: SensorLog | null;
  field: HostField;
  mode: "interactive" | "accurate";
  colormap?: ColormapName;
  /** Task_84: Rohfelder weiterer Größen (Strömung, ρc_p, Skalare); ohne: kein `fields` */
  extra?: HostExtraFields | null;
}

/** Zeitreihe auf höchstens `n` Punkte (gleichmäßige Auswahl, erster und letzter bleiben). */
function downsample(
  t: ArrayLike<number>,
  v: ArrayLike<number>,
  n: number,
): { t: number[]; v: (number | null)[] } {
  const len = t.length;
  const idx: number[] = [];
  if (len <= n) for (let i = 0; i < len; i++) idx.push(i);
  else for (let k = 0; k < n; k++) idx.push(Math.round((k * (len - 1)) / (n - 1)));
  const fin = (x: number) => (Number.isFinite(x) ? x : null);
  return { t: idx.map((i) => t[i] as number), v: idx.map((i) => fin(v[i] as number)) };
}

const UNIT = {
  temperature: "K",
  power: "W/m",
  velocity: "m/s",
  volumeFlow: "m²/s",
  fraction: "1",
  moisture: "kg/kg",
} as const;

function bodyStats(doc: SceneDocument, T: Float64Array, nx: number, ny: number): ResultBody[] {
  const dx = doc.domain.width / nx;
  const dy = doc.domain.height / ny;
  return doc.shapes.map((s) => {
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    let sum = 0;
    let cells = 0;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        if (!containsPoint(s, [(i + 0.5) * dx, (j + 0.5) * dy])) continue;
        const v = T[j * nx + i] as number;
        sum += v;
        cells++;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    if (cells === 0) {
      // kleiner als eine Zelle: Zelle am Mittelpunkt
      const i = Math.min(nx - 1, Math.max(0, Math.floor(s.transform.x / dx)));
      const j = Math.min(ny - 1, Math.max(0, Math.floor(s.transform.y / dy)));
      const v = T[j * nx + i] as number;
      return { id: s.id, name: s.name, min: v, max: v, mean: v, cells: 0 };
    }
    return { id: s.id, name: s.name, min, max, mean: sum / cells, cells };
  });
}

/** Feldbild (PNG, Base64) aus dem Temperaturfeld, längere Seite ≤ RESULT_IMAGE_MAX px, eigener Bereich. */
async function fieldImage(T: Float64Array, nx: number, ny: number, w: number, h: number, cmap: ColormapName) {
  const f = reduceField({ nx, ny, width: w, height: h, data: T }, RESULT_IMAGE_MAX);
  let minK = Number.POSITIVE_INFINITY;
  let maxK = Number.NEGATIVE_INFINITY;
  for (let k = 0; k < f.data.length; k++) {
    const v = f.data[k] as number;
    if (v < minK) minK = v;
    if (v > maxK) maxK = v;
  }
  const lut = buildLut(COLORMAPS[cmap]);
  const rgba = new Uint8Array(f.nx * f.ny * 4);
  for (let j = 0; j < f.ny; j++)
    for (let i = 0; i < f.nx; i++) {
      const k = lutIndex(f.data[j * f.nx + i] as number, minK, maxK) * 4;
      const o = ((f.ny - 1 - j) * f.nx + i) * 4; // PNG-Zeilen von oben
      rgba[o] = lut[k] as number;
      rgba[o + 1] = lut[k + 1] as number;
      rgba[o + 2] = lut[k + 2] as number;
      rgba[o + 3] = 255;
    }
  const png = await encodePng(rgba, f.nx, f.ny);
  let s = "";
  for (let i = 0; i < png.length; i += 0x8000) s += String.fromCharCode(...png.subarray(i, i + 0x8000));
  return { png: btoa(s), width: f.nx, height: f.ny, colormap: cmap, minK, maxK };
}

/** Ergebnis aus dem aktuellen Zustand der Laufzeit (Szene, Kennwerte, Sensorverlauf, Feld). */
export async function collectCaseResult(o: CollectInput): Promise<CaseResult> {
  const { doc, stats, field } = o;
  const n = field.nx * field.ny;
  const T = new Float64Array(n);
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let sum = 0;
  for (let k = 0; k < n; k++) {
    const v = field.tRef + (field.theta[k] as number);
    T[k] = v;
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const r = stats.sensors;
  const sensorValue = (id: string) => {
    const k = r ? r.ids.indexOf(id) : -1;
    const v = r && k >= 0 ? (r.values[k] as number) : Number.NaN;
    return Number.isFinite(v) ? v : null;
  };
  const sensors: ResultSensor[] = sceneSensors(doc).map((s) => {
    const value = sensorValue(s.id);
    const st = o.log ? sensorStatistics(o.log, s.id) : null;
    const col = o.log?.column(s.id);
    const series =
      col && o.log && o.log.length > 0
        ? downsample(o.log.times(), col, SERIES_POINTS)
        : { t: [stats.simTime], v: [value] };
    return {
      id: s.id,
      name: s.name,
      kind: s.kind,
      unit: UNIT[sensorQuantity(s)],
      value,
      mean: st ? st.mean : value,
      min: st ? st.min : value,
      max: st ? st.max : value,
      series,
    };
  });
  const e = stats.energy;
  const b = e && e.time > 0 ? summarizeBalance(e) : null;
  const verdict = accuracyOf(doc, stats, b, o.mode);
  const fin = (x: number) => (Number.isFinite(x) ? x : null);
  const metrics: { name: string; value: number }[] = [];
  const fn = flowNumbers(doc, stats, (id) => sensorValue(id) ?? undefined);
  if (fn) {
    for (const [name, v] of [
      ["Pr", fn.regime.pr],
      ["Ra", fn.regime.ra],
      ["Re", fn.regime.re],
      ["Gr", fn.regime.gr],
    ] as const)
      if (Number.isFinite(v)) metrics.push({ name, value: v });
    for (const nu of fn.nu)
      if (Number.isFinite(nu.value)) metrics.push({ name: `Nu.${nu.id}`, value: nu.value });
  }
  if (stats.flow?.coupled && Number.isFinite(stats.flow.maxSpeed))
    metrics.push({ name: "umax", value: stats.flow.maxSpeed });
  const reduced = reduceField(
    { nx: field.nx, ny: field.ny, width: doc.domain.width, height: doc.domain.height, data: T },
    RESULT_FIELD_MAX,
  );
  const result: CaseResult = {
    fingerprint: sceneFingerprint(doc),
    settings: { ...o.settings },
    time: stats.simTime,
    steady: o.steady,
    backend: stats.backend,
    grid: { nx: field.nx, ny: field.ny },
    field: { min, max, mean: sum / n },
    bodies: bodyStats(doc, T, field.nx, field.ny),
    sensors,
    balance: b
      ? {
          supplied: b.suppliedPower,
          removed: b.removedPower,
          stored: b.storedPower,
          error: b.errorPower,
          relError: fin(b.relError),
        }
      : null,
    accuracy: {
      level: verdict.level,
      checks: verdict.checks.map((c) => ({ key: c.key, level: c.level, value: fin(c.value) })),
    },
    metrics,
    image: await fieldImage(
      T,
      field.nx,
      field.ny,
      doc.domain.width,
      doc.domain.height,
      o.colormap ?? "inferno",
    ),
    temperature: {
      nx: reduced.nx,
      ny: reduced.ny,
      width: doc.domain.width,
      height: doc.domain.height,
      data: encodeField(reduced.data),
    },
  };
  if (o.extra) fitResultFields(result, T, field.nx, field.ny, doc, o.extra);
  return result;
}

/**
 * Task_84: weitere Ergebnisfelder anhängen – so fein wie die Temperatur (`RESULT_FIELD_MAX`), gröber, wenn
 * das Ergebnis sonst das Budget `RESULT_BUDGET_BYTES` überschreitet; passt keine Stufe, entfallen sie.
 */
function fitResultFields(
  result: CaseResult,
  T: Float64Array,
  nx: number,
  ny: number,
  doc: SceneDocument,
  extra: HostExtraFields,
): void {
  const g = { nx, ny, width: doc.domain.width, height: doc.domain.height };
  const cells = cellResultFields({ ...g, initialTemperature: doc.initialTemperature }, T, extra);
  if (Object.keys(cells).length === 0) return;
  for (const max of RESULT_FIELD_STEPS) {
    if (max > RESULT_FIELD_MAX) continue;
    result.fields = reduceResultFields(cells, g, max);
    if (resultBytes(result) <= RESULT_BUDGET_BYTES) return;
  }
  delete result.fields;
}

// ------------------------------------------------------------------ Lauf

export type CaseRunStatus = "computed" | "skipped" | "failed" | "cancelled";

/** Fortschritt eines Laufs (für die Oberfläche): Varianten in Reihenfolge, aktuelle, Anteil 0…1 der aktuellen */
export interface CaseRunState {
  running: boolean;
  ids: string[];
  current: string | null;
  done: { id: string; status: CaseRunStatus; error?: string }[];
}

interface RunEntry {
  state: CaseRunState;
  cancel: (() => void) | null;
  cancelled: boolean;
}

const runs = new WeakMap<ApiHost, RunEntry>();
const listeners = new WeakMap<ApiHost, Set<(s: CaseRunState) => void>>();

/** Fortschritt der Läufe eines Hosts beobachten; liefert die Abmeldung. */
export function onCaseRun(host: ApiHost, fn: (s: CaseRunState) => void): () => void {
  let set = listeners.get(host);
  if (!set) {
    set = new Set();
    listeners.set(host, set);
  }
  set.add(fn);
  return () => set?.delete(fn);
}

function emit(host: ApiHost, s: CaseRunState): void {
  for (const fn of listeners.get(host) ?? []) fn({ ...s, ids: [...s.ids], done: [...s.done] });
}

/** läuft gerade ein Variantenlauf auf diesem Host? */
export function caseRunActive(host: ApiHost): boolean {
  return runs.get(host)?.state.running === true;
}

/** laufenden Variantenlauf abbrechen (die aktuelle Variante wird nicht festgehalten). */
export function cancelCaseRun(host: ApiHost): boolean {
  const r = runs.get(host);
  if (!r?.state.running || r.cancelled) return false;
  r.cancelled = true;
  r.cancel?.();
  return true;
}

export interface RunContext {
  host: ApiHost;
  scheduler: SimScheduler;
  timeReset(t: number): void;
}

/**
 * Rechnet die Varianten `ids` nacheinander mit den Lauf-Einstellungen des Projekts und hält je Variante das
 * Ergebnis fest. Aktuelle Ergebnisse werden übersprungen (außer `force`). Danach ist die vorher aktive Variante
 * wieder aktiv (bei t = 0) und der vorherige Genauigkeitsmodus gesetzt.
 */
export async function runCases(
  ctx: RunContext,
  ids: readonly string[],
  opts: { force?: boolean } = {},
): Promise<{ cases: { id: string; status: CaseRunStatus; error?: string }[]; active: string }> {
  const { host } = ctx;
  const session = host.session?.();
  if (!session) throw new ApiError("unavailable", "Varianten werden von dieser Anwendung nicht unterstützt");
  if (caseRunActive(host)) throw new ApiError("rejected", "Es läuft bereits eine Rechnung der Varianten");
  for (const id of ids)
    if (!session.project.cases.some((c) => c.id === id))
      throw new ApiError("rejected", `Variante „${id}“ gibt es nicht`);
  const entry: RunEntry = {
    state: { running: true, ids: [...ids], current: null, done: [] },
    cancel: null,
    cancelled: false,
  };
  runs.set(host, entry);
  const prevActive = session.project.active;
  const prevMode = host.mode();
  host.setRunning(false);
  const settings = runSettingsOf(session.project);
  emit(host, entry.state);
  try {
    for (const id of ids) {
      if (entry.cancelled) {
        entry.state.done.push({ id, status: "cancelled" });
        continue;
      }
      const c = session.project.cases.find((x) => x.id === id);
      if (!c) {
        entry.state.done.push({ id, status: "failed", error: "Variante fehlt" });
        continue;
      }
      if (!opts.force && resultStatus(c, settings) === "current") {
        entry.state.done.push({ id, status: "skipped" });
        emit(host, entry.state);
        continue;
      }
      entry.state.current = id;
      emit(host, entry.state);
      try {
        const status = await runOne(ctx, entry, id, settings);
        entry.state.done.push({ id, status });
      } catch (e) {
        entry.state.done.push({ id, status: "failed", error: (e as Error).message });
      }
      entry.state.current = null;
      emit(host, entry.state);
    }
  } finally {
    host.setRunning(false);
    host.setTimeLimit(Number.POSITIVE_INFINITY);
    if (session.project.active !== prevActive && session.project.cases.some((c) => c.id === prevActive))
      session.select(prevActive);
    host.reset();
    ctx.timeReset(0);
    host.setMode(prevMode);
    entry.state.running = false;
    entry.state.current = null;
    emit(host, entry.state);
  }
  return { cases: entry.state.done.map((d) => ({ ...d })), active: session.project.active };
}

async function runOne(
  ctx: RunContext,
  entry: RunEntry,
  id: string,
  settings: RunSettings,
): Promise<CaseRunStatus> {
  const { host } = ctx;
  const session = host.session?.();
  if (!session) throw new Error("keine Sitzung");
  session.select(id);
  host.setMode(settings.mode);
  host.reset();
  ctx.timeReset(0);
  await host.settle?.();
  let steady = false;
  if (settings.kind === "steady") {
    let r: SteadyResult | null;
    try {
      r = await host.solveSteady();
    } catch (e) {
      throw new Error((e as Error).message);
    }
    if (entry.cancelled) return "cancelled";
    if (!r) throw new Error("„Stationär lösen“ ist für diese Variante nicht möglich");
    if (r.cancelled) return "cancelled";
    steady = r.converged;
  } else {
    const d = settings.duration ?? 0;
    await new Promise<void>((resolve) => {
      const task = ctx.scheduler.at(d, () => {
        host.setRunning(false);
        resolve();
      });
      entry.cancel = () => {
        ctx.scheduler.cancel(task);
        host.setRunning(false);
        resolve();
      };
      host.setRunning(true);
    });
    entry.cancel = null;
    if (entry.cancelled) return "cancelled";
  }
  await host.settle?.();
  const stats = host.stats();
  const field = await host.readField?.();
  if (!stats || !field) throw new Error("kein Feld der Laufzeit");
  const extra = (await host.readResultFields?.()) ?? null;
  const doc = session.project.cases.find((c) => c.id === id)?.scene ?? host.doc();
  const view = host.viewSettings?.();
  const result = await collectCaseResult({
    doc,
    settings,
    steady,
    stats,
    log: host.log(),
    field,
    mode: settings.mode,
    extra,
    ...(view && isColormapName(view.colormap) ? { colormap: view.colormap } : {}),
  });
  session.setResult(id, result);
  return "computed";
}
