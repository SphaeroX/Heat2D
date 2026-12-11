// Optimierer und Parameterstudie (Task_55): Laufzeit über die Varianten. Jeder Kandidat ist die Ausgangsvariante
// mit den Stellgrößen (Bindungen, geprüfte Kommandos), gerechnet wie `case.run` in einer Hilfsvariante mit den
// Lauf-Einstellungen des Projekts; Zielgröße und Nebenbedingungen sind Zeilen der Vergleichstabelle (`rowValue`).
// Kern ohne DOM: src/core/optimize/. Verfahren: docs/research/Task_55-optimierer.md.

import {
  applyBindings,
  type Binding,
  BindingError,
  checkBinding,
  currentValue,
  defaultResolution,
  InvalidCandidate,
  isDiscrete,
} from "../core/optimize/bindings";
import { better } from "../core/optimize/evaluator";
import { gridOf } from "../core/optimize/grid";
import { optimize, type Problem, study } from "../core/optimize/optimize";
import {
  type Cache,
  type ConstraintSpec,
  createCache,
  type Diagnosis,
  type Evaluation,
  type Level,
  type Objective,
  OptimizeCancelled,
  OptimizeError,
  type Sense,
  type StopReason,
  type VariableSpec,
} from "../core/optimize/types";
import { type CompareRow, rowMeta, rowValue } from "../core/project/compare";
import { setCaseScene } from "../core/project/project";
import { type CaseResult, type ResultLevel, runSettingsOf } from "../core/project/results";
import type { ProjectSession } from "../core/project/session";
import { sceneSensors, sensorQuantity } from "../core/scene/sensors";
import type { SceneDocument } from "../core/scene/types";
import {
  DEFAULT_UNIT,
  formatNumberLocale,
  type NumberLocale,
  type QuantityKind,
  toUnit,
} from "../core/units/units";
import { cancelCaseRun, caseRunActive, type RunContext, runCases } from "./case-results";
import { ApiError } from "./errors";
import type { ApiHost } from "./host";

export type { Binding } from "../core/optimize/bindings";

/** Herkunft der Hilfsvariante (wird nach dem Lauf entfernt; die Leiste blendet sie aus) */
export const SCRATCH_ORIGIN = "optimize-run";
/** Herkunft übernommener Punkte */
export const ADOPT_ORIGIN = "optimize";
/** so viele Ergebnisse (die besten) behält der Lauf für „Übernehmen“ */
export const KEPT_RESULTS = 16;

export interface OptimizeVariableInput {
  target: Binding;
  /** Grenzen (SI); bei Auswahllisten entfallen sie */
  lo?: number;
  hi?: number;
  /** Schrittweite des Nutzers (ersetzt die Auflösung) */
  step?: number;
  /** Startwert (Standard: aktueller Wert, auf den Bereich begrenzt) */
  start?: number;
  /** Stufen der Parameterstudie (Standard 5) */
  levels?: number;
}

export interface OptimizeInput {
  method?: "optimize" | "study";
  /** Ausgangsvariante (Standard: aktive) */
  base?: string;
  variables: OptimizeVariableInput[];
  /** Zeile der Vergleichstabelle, z. B. `field.max`, `body.<id>.mean`, `sensor.<id>` */
  objective: { key: string; sense: Sense; target?: number };
  constraints?: { key: string; op: "<=" | ">="; limit: number }[];
  budget?: number;
  restarts?: number;
  maxEvaluations?: number;
  /** rote Genauigkeitsampel trotzdem werten */
  countRed?: boolean;
  tolF?: number;
  /** mit dem Speicher des letzten Laufs fortsetzen (gleiche Aufgabe) */
  resume?: boolean;
}

export interface OptimizeVariableView {
  label: string;
  unit: string;
  kind: "continuous" | "discrete";
  lo: number;
  hi: number;
  resolution: number;
  steps: number;
  /** Auswahlliste (Materialschlüssel) */
  options?: string[];
}

export interface OptimizeEntry {
  n: number;
  x: number[];
  value: number | null;
  constraints: number[];
  feasible: boolean;
  invalid: boolean;
  reason?: string;
  /** Genauigkeitsampel: ok, warn, red; null ohne Lauf */
  level: Level | null;
  phase: string;
  bestSoFar: number;
  combo?: number;
}

export interface OptimizeState {
  running: boolean;
  method: "optimize" | "study";
  base: string;
  variables: OptimizeVariableView[];
  objective: { key: string; sense: Sense; target?: number };
  constraints: { key: string; op: "<=" | ">="; limit: number }[];
  budget: number;
  evaluations: OptimizeEntry[];
  /** Nummer der besten Auswertung */
  best: number | null;
  reason: StopReason | null;
  diagnosis: Diagnosis[];
  epsilon: number;
  warnings: string[];
  /** Grund eines abgebrochenen Starts bzw. Fehler während des Laufs */
  error: string | null;
  /** Zeile der Zielgröße (Beschriftung, Größe); null bis zum ersten Ergebnis */
  objectiveRow: Pick<CompareRow, "key" | "group" | "name" | "stat" | "quantity"> | null;
}

interface Entry {
  state: OptimizeState;
  cancelled: boolean;
  signature: string;
  cache: Cache;
  baseScene: SceneDocument;
  bindings: Binding[];
  results: Map<number, CaseResult>;
  /** Auswertung je Nummer (auch Treffer im Speicher aus früheren Läufen) */
  byN: Map<number, Evaluation>;
}

const entries = new WeakMap<ApiHost, Entry>();
const listeners = new WeakMap<ApiHost, Set<(s: OptimizeState) => void>>();

/** Stand des letzten bzw. laufenden Optimierungslaufs (null: noch keiner) */
export function optimizeState(host: ApiHost): OptimizeState | null {
  const e = entries.get(host);
  return e ? snapshot(e.state) : null;
}

export function optimizeActive(host: ApiHost): boolean {
  return entries.get(host)?.state.running === true;
}

/** Fortschritt beobachten (je Auswertung und am Ende); liefert die Abmeldung. */
export function onOptimize(host: ApiHost, fn: (s: OptimizeState) => void): () => void {
  let set = listeners.get(host);
  if (!set) {
    set = new Set();
    listeners.set(host, set);
  }
  set.add(fn);
  return () => set?.delete(fn);
}

const snapshot = (s: OptimizeState): OptimizeState => structuredClone(s);

function emit(host: ApiHost, s: OptimizeState): void {
  const set = listeners.get(host);
  if (!set || set.size === 0) return;
  const snap = snapshot(s);
  for (const fn of set) fn(snap);
}

/** laufende Optimierung abbrechen (die laufende Auswertung zählt nicht) */
export function cancelOptimize(host: ApiHost): boolean {
  const e = entries.get(host);
  if (!e?.state.running || e.cancelled) return false;
  e.cancelled = true;
  cancelCaseRun(host);
  return true;
}

const invalidParams = (message: string, path?: string) => new ApiError("invalid_params", message, path);
const rejected = (message: string) => new ApiError("rejected", message);

const ROW_RE =
  /^(field\.(max|mean|min)|body\.[^.]+\.(max|mean)|sensor\..+|balance\.(supplied|removed|relError)|metric\..+)$/;

/** Zeile prüfen (Form und Bezug auf die Ausgangsszene); liefert, ob sie eine Temperatur ist */
function checkRow(doc: SceneDocument, key: unknown, path: string): boolean {
  if (typeof key !== "string" || !ROW_RE.test(key))
    throw invalidParams(
      "Kennwert: field.max|mean|min, body.<id>.max|mean, sensor.<id>, balance.supplied|removed|relError oder metric.<Name>",
      path,
    );
  if (key.startsWith("body.")) {
    const id = key.slice(5, key.lastIndexOf("."));
    if (!doc.shapes.some((s) => s.id === id)) throw rejected(`Körper „${id}“ gibt es nicht`);
    return true;
  }
  if (key.startsWith("sensor.")) {
    const s = sceneSensors(doc).find((x) => x.id === key.slice(7));
    if (!s) throw rejected(`Sensor „${key.slice(7)}“ gibt es nicht`);
    return sensorQuantity(s.kind) === "temperature";
  }
  return key.startsWith("field.");
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const MATERIAL_UNITS: Record<string, string> = {
  k: "W/(m·K)",
  rho: "kg/m³",
  cp: "J/(kg·K)",
  emissivity: "1",
};

function unitOf(b: Binding): string {
  switch (b.kind) {
    case "x":
    case "y":
    case "width":
    case "height":
    case "wall":
      return "m";
    case "rotation":
      return "rad";
    case "power":
      return "W/m";
    case "temperature":
      return "K";
    case "boundary":
      return b.field === "h" ? "W/(m²·K)" : "K";
    case "materialValue":
      return MATERIAL_UNITS[b.field] ?? "1";
    default:
      return "1";
  }
}

function labelOf(doc: SceneDocument, b: Binding): string {
  const name = (id: string) => doc.shapes.find((s) => s.id === id)?.name ?? id;
  switch (b.kind) {
    case "x":
    case "y":
      return `${b.kind}(${b.shapes.map(name).join(", ")})`;
    case "material":
      return `material(${b.shapes.map(name).join(", ")})`;
    case "boundary":
      return `${b.field}(${b.side})`;
    case "materialValue":
      return `${b.field}(${doc.materials[b.material]?.name ?? b.material})`;
    default:
      return `${b.kind}(${name(b.shape)})`;
  }
}

function levelOf(l: ResultLevel): Level {
  return l === "error" ? "red" : l === "warn" ? "warn" : "ok";
}

function entryOf(e: Evaluation): OptimizeEntry {
  const o: OptimizeEntry = {
    n: e.n,
    x: [...e.x],
    value: e.value,
    constraints: [...e.constraints],
    feasible: e.feasible,
    invalid: e.invalid,
    level: e.level,
    phase: e.phase,
    bestSoFar: e.bestSoFar,
  };
  if (e.reason !== undefined) o.reason = e.reason;
  if (e.combo !== undefined) o.combo = e.combo;
  return o;
}

interface Prepared {
  method: "optimize" | "study";
  base: string;
  baseScene: SceneDocument;
  bindings: Binding[];
  problem: Problem;
  views: OptimizeVariableView[];
  levels: number[];
  warnings: string[];
  objective: OptimizeState["objective"];
  constraints: OptimizeState["constraints"];
}

function prepare(session: ProjectSession, input: OptimizeInput): Prepared {
  const method = input.method ?? "optimize";
  if (method !== "optimize" && method !== "study")
    throw invalidParams("method: optimize oder study", "method");
  const base = input.base ?? session.project.active;
  const baseCase = session.project.cases.find((c) => c.id === base);
  if (!baseCase) throw rejected(`Variante „${base}“ gibt es nicht`);
  const doc = baseCase.scene;
  if (!Array.isArray(input.variables) || input.variables.length === 0)
    throw invalidParams("mindestens eine Stellgröße", "variables");
  const o = input.objective as OptimizeInput["objective"] | undefined;
  if (!o || typeof o !== "object") throw invalidParams("Zielgröße fehlt", "objective");
  checkRow(doc, o.key, "objective.key");
  if (o.sense !== "min" && o.sense !== "max" && o.sense !== "target")
    throw invalidParams("objective.sense: min, max oder target", "objective.sense");
  if (o.sense === "target" && !finite(o.target)) throw invalidParams("Sollwert fehlt", "objective.target");
  const constraints = input.constraints ?? [];
  const cspecs: ConstraintSpec[] = constraints.map((c, j) => {
    const path = `constraints[${j}]`;
    if (!c || typeof c !== "object") throw invalidParams("Nebenbedingung: { key, op, limit }", path);
    const temp = checkRow(doc, c.key, `${path}.key`);
    if (c.op !== "<=" && c.op !== ">=") throw invalidParams("op: <= oder >=", `${path}.op`);
    if (!finite(c.limit)) throw invalidParams("Grenze fehlt", `${path}.limit`);
    return { op: c.op, limit: c.limit, scale: temp ? 1 : Math.max(Math.abs(c.limit), 1e-12) };
  });
  const bindings: Binding[] = [];
  const specs: VariableSpec[] = [];
  const views: OptimizeVariableView[] = [];
  const levels: number[] = [];
  const warnings: string[] = [];
  input.variables.forEach((v, i) => {
    const path = `variables[${i}]`;
    if (!v || typeof v !== "object" || !v.target || typeof v.target !== "object")
      throw invalidParams("Stellgröße: { target, lo, hi }", path);
    const b = v.target;
    try {
      checkBinding(doc, b);
    } catch (e) {
      if (e instanceof BindingError) throw rejected(e.message);
      throw invalidParams(`Ziel der Stellgröße ungültig: ${(e as Error).message}`, `${path}.target`);
    }
    bindings.push(b);
    levels.push(v.levels ?? 0);
    if (isDiscrete(b)) {
      specs.push({ kind: "discrete", count: b.options.length });
      views.push({
        label: labelOf(doc, b),
        unit: "1",
        kind: "discrete",
        lo: 0,
        hi: b.options.length - 1,
        resolution: 1,
        steps: b.options.length - 1,
        options: [...b.options],
      });
      return;
    }
    if (!finite(v.lo) || !finite(v.hi)) throw invalidParams("Grenzen lo und hi fehlen", path);
    if (!(v.hi > v.lo)) throw rejected(`${labelOf(doc, b)}: untere Grenze muss kleiner als die obere sein`);
    const resolution = defaultResolution(doc, b, v.lo, v.hi);
    const cur = currentValue(doc, b);
    const start = finite(v.start) ? v.start : Math.min(v.hi, Math.max(v.lo, cur));
    const spec: VariableSpec = { kind: "continuous", lo: v.lo, hi: v.hi, resolution, start };
    if (v.step !== undefined) {
      if (!finite(v.step) || v.step <= 0) throw invalidParams("Schrittweite muss > 0 sein", `${path}.step`);
      spec.step = v.step;
    }
    let g: ReturnType<typeof gridOf>;
    try {
      g = gridOf(spec);
    } catch (e) {
      throw rejected((e as Error).message);
    }
    if ((v.hi - v.lo) / resolution < 4)
      warnings.push(
        `${labelOf(doc, b)}: Bereich liegt unter der Auflösung des Gitters (weniger als 4 Rasterschritte)`,
      );
    specs.push(spec);
    views.push({
      label: labelOf(doc, b),
      unit: unitOf(b),
      kind: "continuous",
      lo: g.lo,
      hi: g.hi,
      resolution: g.r,
      steps: g.N,
    });
  });
  const objective: OptimizeState["objective"] = { key: o.key, sense: o.sense };
  if (o.sense === "target") objective.target = o.target as number;
  return {
    method,
    base,
    baseScene: doc,
    bindings,
    problem: {
      variables: specs,
      objective: { sense: o.sense, ...(o.sense === "target" ? { target: o.target } : {}) },
      constraints: cspecs,
    },
    views,
    levels,
    warnings,
    objective,
    constraints: constraints.map((c) => ({ key: c.key, op: c.op, limit: c.limit })),
  };
}

/** Optimierung bzw. Parameterstudie rechnen (wartet bis zum Ende). */
export async function runOptimize(ctx: RunContext, input: OptimizeInput): Promise<OptimizeState> {
  const { host } = ctx;
  const session = host.session?.();
  if (!session) throw new ApiError("unavailable", "Varianten werden von dieser Anwendung nicht unterstützt");
  if (!host.readField)
    throw new ApiError("unavailable", "Ergebnisse je Variante werden von dieser Laufzeit nicht unterstützt");
  if (optimizeActive(host)) throw rejected("Es läuft bereits eine Optimierung");
  if (caseRunActive(host)) throw rejected("Es läuft bereits eine Rechnung der Varianten");
  const p = prepare(session, input);
  const settings = runSettingsOf(session.project);
  const signature = JSON.stringify([
    p.method,
    p.base,
    p.baseScene,
    p.bindings,
    p.problem,
    p.objective,
    p.constraints,
    settings,
    input.countRed === true,
  ]);
  const prev = entries.get(host);
  if (input.resume && (!prev || prev.signature !== signature))
    throw rejected(
      "Fortsetzen nur mit derselben Aufgabe (Stellgrößen, Zielgröße, Ausgangsvariante, Lauf-Einstellungen)",
    );
  const cache = input.resume && prev ? prev.cache : createCache();
  const entry: Entry = {
    state: {
      running: true,
      method: p.method,
      base: p.base,
      variables: p.views,
      objective: p.objective,
      constraints: p.constraints,
      budget: 0,
      evaluations: [],
      best: null,
      reason: null,
      diagnosis: [],
      epsilon: 0,
      warnings: p.warnings,
      error: null,
      objectiveRow: input.resume && prev ? prev.state.objectiveRow : null,
    },
    cancelled: false,
    signature,
    cache,
    baseScene: p.baseScene,
    bindings: p.bindings,
    results: input.resume && prev ? prev.results : new Map(),
    byN: input.resume && prev ? prev.byN : new Map(),
  };
  // Nummern fortgesetzter Läufe zählen weiter
  const offset = input.resume && prev ? Math.max(0, ...prev.byN.keys()) : 0;
  entries.set(host, entry);

  // Hilfsvariante: Kopie der Ausgangsvariante, nach dem Lauf entfernt
  const scratch = session.addCase({
    from: p.base,
    name: "Optimierung (Hilfsvariante)",
    origin: { kind: SCRATCH_ORIGIN },
  });
  const keyRows = [p.objective.key, ...p.constraints.map((c) => c.key)];
  const lastResults = new Map<string, CaseResult>();
  const fn: Objective = async (x, k) => {
    if (entry.cancelled) throw new OptimizeCancelled();
    let scene: SceneDocument;
    try {
      scene = applyBindings(p.baseScene, p.bindings, x);
    } catch (e) {
      if (e instanceof InvalidCandidate) return { invalid: true, reason: e.message };
      throw e;
    }
    session.replaceProject(setCaseScene(session.project, scratch, scene));
    const r = await runCases(ctx, [scratch], { force: true });
    const st = r.cases[0];
    if (entry.cancelled || st?.status === "cancelled") throw new OptimizeCancelled();
    if (!st || st.status === "failed") return { invalid: true, reason: st?.error ?? "Lauf fehlgeschlagen" };
    const res = session.project.cases.find((c) => c.id === scratch)?.result;
    if (!res) return { invalid: true, reason: "kein Ergebnis" };
    const level = levelOf(res.accuracy.level);
    if (settings.kind === "steady" && !res.steady)
      return { invalid: true, reason: "stationäre Lösung nicht konvergiert", level };
    const vals = keyRows.map((key) => rowValue(res, key)?.value ?? null);
    const miss = vals.findIndex((v) => v === null || !Number.isFinite(v));
    if (miss >= 0) return { invalid: true, reason: `Kennwert ${keyRows[miss]} fehlt im Ergebnis`, level };
    lastResults.set(k.join(","), res);
    if (!entry.state.objectiveRow) entry.state.objectiveRow = rowMeta(res, p.objective.key);
    return { value: vals[0] as number, constraints: vals.slice(1) as number[], level };
  };
  const onEvaluation = (e: Evaluation) => {
    const n = e.n + offset;
    const shifted = { ...e, n, bestSoFar: e.bestSoFar + offset };
    entry.byN.set(n, shifted);
    const res = lastResults.get(e.k.join(","));
    lastResults.clear();
    if (res) keepResult(entry, n, res);
    entry.state.evaluations.push(entryOf(shifted));
    entry.state.best = shifted.bestSoFar;
    emit(host, entry.state);
  };
  emit(host, entry.state);
  try {
    const signal = {
      get aborted() {
        return entry.cancelled;
      },
    };
    const opts = { cache, signal, onEvaluation, countRed: input.countRed === true };
    let result: Awaited<ReturnType<typeof optimize>>;
    try {
      if (p.method === "study") {
        const levels = p.levels.map((l, i) => (p.problem.variables[i]?.kind === "discrete" ? 0 : l));
        result = await study(p.problem, fn, { ...opts, levels, maxEvaluations: input.maxEvaluations });
      } else
        result = await optimize(p.problem, fn, {
          ...opts,
          budget: input.budget,
          restarts: input.restarts,
          tolF: input.tolF,
        });
    } catch (e) {
      if (e instanceof OptimizeError) throw rejected(e.message);
      throw e;
    }
    const all = entry.state.evaluations;
    if (input.countRed !== true && all.length > 0 && all.every((e) => e.level === "red"))
      entry.state.warnings.push(
        "Alle Auswertungen haben eine rote Genauigkeitsampel und zählen nicht: Gitter verfeinern oder „trotzdem werten“",
      );
    entry.state.budget =
      p.method === "study" ? result.evaluations.length : (input.budget ?? result.evaluations.length);
    entry.state.reason = result.reason;
    entry.state.diagnosis = result.diagnosis;
    entry.state.epsilon = result.epsilon;
    // bester Punkt (auch ein Treffer im Speicher eines früheren Laufs)
    const best = result.best;
    if (best) {
      let n: number | null = null;
      for (const [m, e] of entry.byN) if (e.k.join(",") === best.k.join(",")) n = m;
      entry.state.best = n;
    } else entry.state.best = null;
  } catch (e) {
    entry.state.error = (e as Error).message;
    throw e;
  } finally {
    if (session.project.cases.some((c) => c.id === scratch)) session.remove(scratch);
    entry.state.running = false;
    emit(host, entry.state);
  }
  return snapshot(entry.state);
}

/** behält die Ergebnisse der KEPT_RESULTS besten Auswertungen (für „Übernehmen“) */
function keepResult(entry: Entry, n: number, res: CaseResult): void {
  entry.results.set(n, res);
  if (entry.results.size <= KEPT_RESULTS) return;
  const ranked = [...entry.results.keys()].sort((a, b) => {
    const ea = entry.byN.get(a) as Evaluation;
    const eb = entry.byN.get(b) as Evaluation;
    const fa = ea.feasible ? 0 : 1;
    const fb = eb.feasible ? 0 : 1;
    if (fa !== fb) return fa - fb;
    if (fa === 0) return (ea.f as number) - (eb.f as number) || a - b;
    return ea.viol - eb.viol || a - b;
  });
  for (const m of ranked.slice(KEPT_RESULTS)) entry.results.delete(m);
}

/** Anzeigegröße einer Stellgröße (Standard-Anzeigeeinheit: mm, °, °C …); null = dimensionslos */
export function bindingQuantity(b: Binding): QuantityKind | null {
  switch (b.kind) {
    case "x":
    case "y":
    case "width":
    case "height":
    case "wall":
      return "length";
    case "rotation":
      return "angle";
    case "power":
      return "power";
    case "temperature":
      return "temperature";
    case "boundary":
      return b.field === "h" ? "heatTransferCoefficient" : "temperature";
    case "materialValue":
      return b.field === "k"
        ? "conductivity"
        : b.field === "rho"
          ? "density"
          : b.field === "cp"
            ? "specificHeat"
            : null;
    default:
      return null;
  }
}

const sig = (v: number, locale: NumberLocale) => formatNumberLocale(+v.toPrecision(4), locale, "auto");

/** „x(Heizer) = 75 mm, material(Block) = Kupfer“ – Name einer übernommenen Variante */
export function adoptName(
  doc: SceneDocument,
  bindings: readonly Binding[],
  x: readonly number[],
  locale: NumberLocale,
): string {
  return bindings
    .map((b, i) => {
      const v = x[i] as number;
      if (isDiscrete(b)) {
        const key = b.options[Math.round(v)] ?? "";
        return `${labelOf(doc, b)} = ${doc.materials[key]?.name ?? key}`;
      }
      const q = bindingQuantity(b);
      if (!q) return `${labelOf(doc, b)} = ${sig(v, locale)}`;
      const unit = DEFAULT_UNIT[q];
      return `${labelOf(doc, b)} = ${sig(toUnit(v, q, unit), locale)} ${unit}`;
    })
    .join(", ");
}

/**
 * Übernimmt Auswertungen des letzten Laufs als neue Varianten (Kopie der Ausgangsvariante mit den Stellgrößen;
 * Ergebnis, soweit behalten). Ohne Angabe: der beste Punkt; `count`: die besten N gültigen (beste zuerst).
 * Ohne Lauf: nichts.
 */
export function adoptOptimize(
  host: ApiHost,
  opts: { evaluations?: number[]; count?: number; name?: string } = {},
): { cases: { id: string; name: string; evaluation: number }[] } {
  const session = host.session?.();
  if (!session) throw new ApiError("unavailable", "Varianten werden von dieser Anwendung nicht unterstützt");
  if (opts.evaluations && opts.count !== undefined)
    throw invalidParams("entweder evaluations oder count", "count");
  const entry = entries.get(host);
  if (!entry) return { cases: [] };
  if (entry.state.running) throw rejected("Die Optimierung läuft noch");
  if (!session.project.cases.some((c) => c.id === entry.state.base))
    throw rejected(`Ausgangsvariante „${entry.state.base}“ gibt es nicht mehr`);
  const ns =
    opts.evaluations ??
    (opts.count !== undefined
      ? ranked(entry).slice(0, opts.count)
      : entry.state.best !== null
        ? [entry.state.best]
        : []);
  for (const n of ns) {
    const e = entry.byN.get(n);
    if (!e) throw rejected(`Auswertung ${n} gibt es nicht`);
    if (e.invalid) throw rejected(`Auswertung ${n} ist ungültig (${e.reason ?? "ohne Wert"})`);
  }
  const locale = host.locale?.() ?? "de";
  const out: { id: string; name: string; evaluation: number }[] = [];
  for (const n of ns) {
    const e = entry.byN.get(n) as Evaluation;
    const scene = applyBindings(entry.baseScene, entry.bindings, e.x);
    const name =
      opts.name && ns.length === 1
        ? opts.name
        : adoptName(entry.baseScene, entry.bindings, e.x, locale) || `#${n}`;
    const o = entry.state.objective;
    const value = e.value === null ? "–" : formatNumberLocale(+e.value.toPrecision(6), locale, "auto");
    const id = session.addCase({
      from: entry.state.base,
      scene,
      name,
      note: `${o.key} = ${value} (${locale === "de" ? "Optimierung, Auswertung" : "optimization, evaluation"} ${n})`,
      origin: { kind: ADOPT_ORIGIN, evaluation: n, objective: o.key, value: e.value, x: [...e.x] },
    });
    const res = entry.results.get(n);
    if (res) session.setResult(id, res);
    out.push({ id, name, evaluation: n });
  }
  return { cases: out };
}

/** gültige Auswertungen, beste zuerst (zulässig vor unzulässig, Gleichstand: frühere) */
function ranked(entry: Entry): number[] {
  return [...entry.byN.entries()]
    .filter(([, e]) => !e.invalid)
    .sort(([a, ea], [b, eb]) => (better(ea, eb) ? -1 : better(eb, ea) ? 1 : a - b))
    .map(([n]) => n);
}
