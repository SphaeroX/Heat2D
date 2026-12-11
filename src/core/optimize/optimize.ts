// Optimierer (Task_55): Einstieg – Prüfen der Aufgabe, Wahl des Verfahrens (1 stetige Größe: Brent, 2–6:
// Mustersuche, nur diskrete: Aufzählen, gemischt: gestaffeltes Budget je Kombination), Neustarts, Parameterstudie
// und Diagnose. Aufarbeitung: docs/research/Task_55-optimierer.md, Abschnitte 3–9.
import { brent } from "./brent";
import { better, Evaluator, makeSub, Stop, type Sub } from "./evaluator";
import { type Grid, gridIndex, gridOf, HALTON_PRIMES, halton } from "./grid";
import { patternSearch } from "./pattern";
import {
  type Cache,
  type ComboInfo,
  type ConstraintSpec,
  createCache,
  type Diagnosis,
  type Evaluation,
  keyOf,
  type Objective,
  type ObjectiveSpec,
  OptimizeError,
  type OptimizeResult,
  type RunInfo,
  type StopReason,
  type VariableSpec,
} from "./types";

export type { Evaluation, Objective, OptimizeResult } from "./types";
export { OptimizeError } from "./types";

/** höchstens so viele Stellgrößen */
export const MAX_VARIABLES = 6;
/** höchstens so viele Kombinationen diskreter Größen */
export const MAX_COMBOS = 24;
/** Parameterstudie: höchstens 3 Größen, Stufen 2…101, Standard 5, Obergrenze Standard 200, hart 1000 */
export const STUDY_MAX_VARIABLES = 3;
export const STUDY_DEFAULT_LEVELS = 5;
export const STUDY_MAX_LEVELS = 101;
export const STUDY_DEFAULT_MAX = 200;
export const STUDY_HARD_MAX = 1000;

export interface Problem {
  variables: VariableSpec[];
  objective: ObjectiveSpec;
  constraints: ConstraintSpec[];
}

interface RunOptions {
  cache?: Cache | undefined;
  signal?: { readonly aborted: boolean } | undefined;
  onEvaluation?: ((e: Evaluation) => void) | undefined;
  /** rote Genauigkeitsampel trotzdem werten (Standard: nein) */
  countRed?: boolean | undefined;
}

export interface OptimizeOptions extends RunOptions {
  /** Budget = Zahl der Auswertungen (Standard: defaultBudget) */
  budget?: number | undefined;
  /** Zahl der Neustarts (nur 2–6 stetige Größen; Standard 0) */
  restarts?: number | undefined;
  /** Abbruch „flach“: alle Abfragepunkte weniger als tolF schlechter (Standard: aus) */
  tolF?: number | undefined;
}

export interface StudyOptions extends RunOptions {
  /** Stufen je Größe (0/fehlend: 5; diskrete Größen: alle Einträge) */
  levels?: number[] | undefined;
  /** Obergrenze der Auswertungen (Standard 200, höchstens 1000) */
  maxEvaluations?: number | undefined;
}

/** Mindestbudget je Kombination: 8 bei einer stetigen Größe, sonst 3(n + 1); 1 ohne stetige */
export function minBudget(nc: number): number {
  return nc === 0 ? 1 : nc === 1 ? 8 : 3 * (nc + 1);
}

/** Standardbudget: 1D 25; nD 20(n + 1) höchstens 400, mit Neustarts × 1,5; diskret: je Kombination */
export function defaultBudget(variables: readonly VariableSpec[], restarts = 0): number {
  const nc = variables.filter((v) => v.kind === "continuous").length;
  const M = combosOf(variables).length;
  if (nc === 0) return M;
  let b = nc === 1 ? 25 : Math.min(400, 20 * (nc + 1));
  if (nc >= 2 && restarts > 0) b = Math.round(b * 1.5);
  if (M === 1) return b;
  return Math.max(M * minBudget(nc), Math.min(400, M * b));
}

function combosOf(variables: readonly VariableSpec[]): number[][] {
  let out: number[][] = [[]];
  for (const v of variables) {
    if (v.kind !== "discrete") continue;
    const next: number[][] = [];
    for (const c of out) for (let j = 0; j < v.count; j++) next.push([...c, j]);
    out = next;
  }
  return out;
}

function prepare(p: Problem): { grids: (Grid | null)[]; cont: number[]; disc: number[] } {
  if (p.variables.length === 0) throw new OptimizeError("keine Stellgröße angegeben");
  if (p.variables.length > MAX_VARIABLES)
    throw new OptimizeError(`höchstens ${MAX_VARIABLES} Stellgrößen (angegeben: ${p.variables.length})`);
  const grids = p.variables.map((v) => {
    if (v.kind === "continuous") return gridOf(v);
    if (!(Number.isInteger(v.count) && v.count >= 1)) throw new OptimizeError("Auswahlliste ist leer");
    return null;
  });
  if (p.objective.sense === "target" && !Number.isFinite(p.objective.target))
    throw new OptimizeError("Sollwert fehlt");
  for (const c of p.constraints)
    if (!Number.isFinite(c.limit) || !(c.scale > 0)) throw new OptimizeError("Nebenbedingung ungültig");
  const cont: number[] = [];
  const disc: number[] = [];
  p.variables.forEach((v, i) => {
    (v.kind === "continuous" ? cont : disc).push(i);
  });
  return { grids, cont, disc };
}

function evaluatorFor(
  p: Problem,
  fn: Objective,
  grids: (Grid | null)[],
  budget: number,
  o: RunOptions,
): Evaluator {
  return new Evaluator({
    grids,
    objective: p.objective,
    constraints: p.constraints,
    fn,
    cache: o.cache ?? createCache(),
    budget,
    signal: o.signal,
    onEvaluation: o.onEvaluation,
    countRed: o.countRed ?? false,
  });
}

/** Startindizes der stetigen Größen (Standard: Mitte) */
function startOf(p: Problem, grids: (Grid | null)[], cont: readonly number[]): number[] {
  return cont.map((i) => {
    const v = p.variables[i] as VariableSpec & { kind: "continuous" };
    const g = grids[i] as Grid;
    return gridIndex(g, v.start ?? (v.lo + v.hi) / 2);
  });
}

/** Neustart-Startpunkt: Halton-Kandidat mit größtem kleinsten Abstand zu allen gerechneten Punkten */
function restartPoint(sub: Sub): number[] {
  const pts = sub.points().map((q) => q.k);
  let best: number[] = [];
  let bd = -1;
  for (let j = 1; j <= 64; j++) {
    const c = sub.N.map((Ni, i) => Math.round(halton(j, HALTON_PRIMES[i] as number) * Ni));
    let d = Number.POSITIVE_INFINITY;
    for (const k of pts) {
      let m = 0;
      for (let i = 0; i < sub.n; i++)
        m = Math.max(m, Math.abs((k[i] as number) - (c[i] as number)) / (sub.N[i] as number));
      d = Math.min(d, m);
    }
    if (d > bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

/** ein Verfahren auf einer Teilaufgabe (ohne diskrete Aufteilung) */
async function solveSub(
  sub: Sub,
  start: number[],
  o: { restarts: number; tolF?: number | undefined; constraints: number },
  runs: RunInfo[],
): Promise<"resolution" | "flat"> {
  sub.reset();
  if (sub.n === 1) {
    await brent(sub, start[0] as number);
    const b = bestOf(sub);
    runs.push({ start: keyOf(start), end: b ? keyOf(b) : keyOf(start) });
    return "resolution";
  }
  let from = start;
  let phase: "start" | "restart" = "start";
  for (let r = 0; ; r++) {
    sub.run = r;
    const out = await patternSearch(sub, from, {
      startPhase: phase,
      tolF: o.tolF,
      constraints: o.constraints,
    });
    runs.push({ start: keyOf(from), end: keyOf(sub.local(out.end)) });
    if (out.reason === "flat") return "flat";
    if (r >= o.restarts || sub.remaining() < 3 * (sub.n + 1)) return "resolution";
    from = restartPoint(sub);
    phase = "restart";
  }
}

function bestOf(sub: Sub): number[] | null {
  let b: { e: Evaluation; k: number[] } | null = null;
  for (const q of sub.points()) if (!b || better(q.e, b.e)) b = q;
  return b ? b.k : null;
}

function finish(
  ev: Evaluator,
  grids: (Grid | null)[],
  method: OptimizeResult["method"],
  reason: StopReason,
  runs: RunInfo[],
  combos?: ComboInfo[],
): OptimizeResult {
  const best = ev.best();
  // kein zulässiger Punkt gefunden: das ist die wichtigere Auskunft als Budget bzw. Raster (Abbruch bleibt Abbruch)
  if (reason !== "cancelled" && !best?.feasible) reason = "infeasible";
  const fs = ev.visited.filter((e) => e.feasible).map((e) => e.f as number);
  const epsilon = fs.length > 0 ? 1e-3 * (Math.max(...fs) - Math.min(...fs)) : 0;
  const out: OptimizeResult = {
    method,
    best,
    evaluations: [...ev.log],
    reason,
    runs,
    diagnosis: diagnose(ev, grids, best, epsilon),
    epsilon,
  };
  if (combos) out.combos = combos;
  return out;
}

/** Diagnose „Gitter begrenzt die Feinheit“ je Stellgröße aus den Nachbarn des besten Punkts (Abschnitt 8.3) */
function diagnose(ev: Evaluator, grids: (Grid | null)[], best: Evaluation | null, eps: number): Diagnosis[] {
  return grids.map((g, i) => {
    const none: Diagnosis = {
      resolution: g ? g.r : null,
      deltaF: null,
      curvature: null,
      uncertainty: null,
      gridLimited: false,
    };
    if (!g || !best?.feasible) return none;
    const at = (d: number) => {
      const k = [...best.k];
      k[i] = (k[i] as number) + d;
      const e = ev.o.cache.get(keyOf(k));
      return e?.feasible ? (e.f as number) : null;
    };
    const f0 = best.f as number;
    const fp = at(1);
    const fm = at(-1);
    const near = [fp, fm].filter((v): v is number => v !== null);
    if (near.length === 0) return none;
    const deltaF = Math.min(...near) - f0;
    const curvature = fp !== null && fm !== null ? (fp - 2 * f0 + fm) / g.r ** 2 : null;
    if (deltaF > eps) return { resolution: g.r, deltaF, curvature, uncertainty: g.r, gridLimited: false };
    const uncertainty =
      curvature !== null && curvature > 0 ? Math.max(g.r, Math.sqrt((2 * eps) / curvature)) : null;
    return { resolution: g.r, deltaF, curvature, uncertainty, gridLimited: true };
  });
}

/** Optimierung: bester Punkt auf dem Auflösungsraster innerhalb des Budgets. */
export async function optimize(p: Problem, fn: Objective, o: OptimizeOptions = {}): Promise<OptimizeResult> {
  const { grids, cont, disc } = prepare(p);
  const restarts = Math.max(0, Math.floor(o.restarts ?? 0));
  const combos = combosOf(p.variables);
  const M = combos.length;
  if (M > MAX_COMBOS)
    throw new OptimizeError(`zu viele Kombinationen diskreter Größen: ${M} (höchstens ${MAX_COMBOS})`);
  const budget = o.budget ?? defaultBudget(p.variables, restarts);
  if (!(Number.isInteger(budget) && budget >= 1))
    throw new OptimizeError("Budget muss eine ganze Zahl ≥ 1 sein");
  const nc = cont.length;
  const need = M * minBudget(nc);
  if (budget < need)
    throw new OptimizeError(
      nc === 0
        ? `Budget ${budget} reicht nicht für alle ${M} Kombinationen`
        : `Budget ${budget} zu klein: mindestens ${need} (${M} Kombination(en) × ${minBudget(nc)})`,
    );
  const ev = evaluatorFor(p, fn, grids, budget, o);
  const runs: RunInfo[] = [];
  const nConstr = p.constraints.length;

  if (nc === 0) {
    let reason: StopReason = "resolution";
    try {
      for (const c of combos) {
        const k = new Array<number>(p.variables.length).fill(0);
        disc.forEach((pos, j) => {
          k[pos] = c[j] as number;
        });
        await ev.evaluate(k, "scan", 0, undefined);
      }
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      reason = e.reason;
    }
    return finish(ev, grids, "discrete", reason, runs);
  }

  const start = startOf(p, grids, cont);
  const fixedOf = (c: readonly number[]) => {
    const f = new Array<number>(p.variables.length).fill(0);
    disc.forEach((pos, j) => {
      f[pos] = c[j] as number;
    });
    return f;
  };

  if (M === 1) {
    const sub = makeSub(ev, cont, fixedOf([]), undefined);
    let reason: StopReason;
    try {
      reason = await solveSub(sub, start, { restarts, tolF: o.tolF, constraints: nConstr }, runs);
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      reason = e.reason;
    }
    return finish(ev, grids, nc === 1 ? "brent" : "pattern", reason, runs);
  }

  // gemischt: gestaffeltes Budget (successive halving), je Kombination ein eigener Lauf
  const R = Math.ceil(Math.log2(M)) + 1;
  const state = combos.map((c, index) => ({
    index,
    values: c,
    local: { calls: 0, limit: 0 },
    done: false,
    sub: null as Sub | null,
  }));
  for (const s of state) s.sub = makeSub(ev, cont, fixedOf(s.values), s.index, s.local);
  const bestIn = (s: (typeof state)[number]): Evaluation | null => {
    let b: Evaluation | null = null;
    for (const q of (s.sub as Sub).points()) if (!b || better(q.e, b)) b = q.e;
    return b;
  };
  let alive = state;
  let reason: StopReason = "resolution";
  try {
    for (let j = 0; j < R && alive.length > 0; j++) {
      const last = j === R - 1 || alive.length === 1;
      const per = last
        ? Math.floor((budget - ev.calls) / alive.length)
        : Math.floor(budget / R / alive.length);
      for (const s of alive) {
        s.local.limit = s.local.calls + per;
        if (s.done) continue;
        try {
          await solveSub(s.sub as Sub, start, { restarts: 0, tolF: o.tolF, constraints: nConstr }, []);
          s.done = true;
        } catch (e) {
          if (!(e instanceof Stop) || !e.local) throw e;
        }
      }
      if (last) break;
      const ranked = [...alive].sort((a, b) => {
        const ea = bestIn(a);
        const eb = bestIn(b);
        if (ea && eb) return better(ea, eb) ? -1 : better(eb, ea) ? 1 : a.index - b.index;
        if (ea || eb) return ea ? -1 : 1;
        return a.index - b.index;
      });
      // die bessere Hälfte (aufgerundet) rechnet weiter, in der ursprünglichen Reihenfolge
      alive = ranked.slice(0, Math.ceil(alive.length / 2)).sort((a, b) => a.index - b.index);
    }
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    reason = e.reason;
  }
  const info: ComboInfo[] = state.map((s) => {
    const b = bestIn(s);
    return { index: s.index, values: s.values, evaluations: s.local.calls, best: b ? b.n : null };
  });
  return finish(ev, grids, "discrete", reason, runs, info);
}

/** Parameterstudie: volles Faktorraster über 1–3 Größen, lexikografisch (erste Größe langsam). */
export async function study(p: Problem, fn: Objective, o: StudyOptions = {}): Promise<OptimizeResult> {
  const { grids } = prepare(p);
  if (p.variables.length > STUDY_MAX_VARIABLES)
    throw new OptimizeError(`Parameterstudie: höchstens ${STUDY_MAX_VARIABLES} Größen`);
  const axes = p.variables.map((v, i) => {
    if (v.kind === "discrete") return Array.from({ length: v.count }, (_, j) => j);
    const L = o.levels?.[i] || STUDY_DEFAULT_LEVELS;
    if (!(Number.isInteger(L) && L >= 2 && L <= STUDY_MAX_LEVELS))
      throw new OptimizeError(`Stufen je Größe: 2 … ${STUDY_MAX_LEVELS} (angegeben: ${L})`);
    const g = grids[i] as Grid;
    return Array.from({ length: L }, (_, j) => gridIndex(g, v.lo + (j * (v.hi - v.lo)) / (L - 1)));
  });
  const total = axes.reduce((s, a) => s * a.length, 1);
  const max = Math.min(STUDY_HARD_MAX, o.maxEvaluations ?? STUDY_DEFAULT_MAX);
  if (total > max)
    throw new OptimizeError(
      `Parameterstudie: ${total} Auswertungen, höchstens ${max}${max === STUDY_HARD_MAX ? " (harte Grenze)" : ""}`,
    );
  const ev = evaluatorFor(p, fn, grids, total, o);
  let reason: StopReason = "resolution";
  try {
    const k = new Array<number>(axes.length).fill(0);
    const walk = async (i: number): Promise<void> => {
      if (i === axes.length) {
        await ev.evaluate([...k], "study", 0, undefined);
        return;
      }
      for (const v of axes[i] as number[]) {
        k[i] = v;
        await walk(i + 1);
      }
    };
    await walk(0);
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    reason = e.reason;
  }
  return finish(ev, grids, "study", reason, []);
}
