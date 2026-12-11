// Optimierer (Task_55): Auswertung mit Zwischenspeicher, Budget, Abbruch und Protokoll; Vergleichsregel nach Deb
// (Aufarbeitung, Abschnitte 3.2 und 3.3). Alle Verfahren rechnen über eine „Teilaufgabe“ (`Sub`) auf den
// Rasterindizes der stetigen Größen; diskrete Größen sind darin fest (Kombination).
import { type Grid, gridValue } from "./grid";
import {
  type Cache,
  type ConstraintSpec,
  type Evaluation,
  keyOf,
  type Objective,
  type ObjectiveSpec,
  OptimizeCancelled,
  type Phase,
  type StopReason,
} from "./types";

/** Vergleich: zulässig vor unzulässig, dann kleineres f bzw. kleinere Verletzung (streng; Gleichstand ist kein Fortschritt). */
export interface Comparable {
  f: number | null;
  viol: number;
  feasible: boolean;
}
export function better(a: Comparable, b: Comparable): boolean {
  if (a.feasible !== b.feasible) return a.feasible;
  if (a.feasible) return (a.f as number) < (b.f as number);
  return a.viol < b.viol;
}

/** Ende eines Laufs vor der Abnahme (Budget, Abbruch); `local`: nur das Budget einer Kombination */
export class Stop extends Error {
  constructor(
    readonly reason: StopReason,
    readonly local = false,
  ) {
    super(reason);
    this.name = "Stop";
  }
}

export interface EvaluatorOptions {
  /** Grenzen je Größe (null bei diskreten) */
  grids: (Grid | null)[];
  objective: ObjectiveSpec;
  constraints: readonly ConstraintSpec[];
  fn: Objective;
  cache: Cache;
  budget: number;
  signal?: { readonly aborted: boolean } | undefined;
  onEvaluation?: ((e: Evaluation) => void) | undefined;
  countRed: boolean;
}

export class Evaluator {
  /** neue Auswertungen dieses Laufs */
  readonly log: Evaluation[] = [];
  /** alle besuchten Punkte (auch Treffer im Speicher) in Reihenfolge des ersten Besuchs */
  readonly visited: Evaluation[] = [];
  private readonly seen = new Set<string>();
  private bestN = 0;
  constructor(readonly o: EvaluatorOptions) {}

  get calls(): number {
    return this.log.length;
  }

  /** Auswertung am vollen Indexvektor (stetig: Rasterindex, diskret: Eintrag). */
  async evaluate(
    k: readonly number[],
    phase: Phase,
    run: number,
    combo: number | undefined,
    local?: { calls: number; limit: number },
  ): Promise<Evaluation> {
    const key = keyOf(k);
    const hit = this.o.cache.get(key);
    if (hit) {
      this.visit(key, hit);
      return hit;
    }
    if (this.o.signal?.aborted) throw new Stop("cancelled");
    if (this.calls >= this.o.budget) throw new Stop("budget");
    if (local && local.calls >= local.limit) throw new Stop("budget", true);
    const x = k.map((v, i) => {
      const g = this.o.grids[i];
      return g ? gridValue(g, v) : v;
    });
    let out: Awaited<ReturnType<Objective>>;
    try {
      out = await this.o.fn(x, [...k]);
    } catch (e) {
      if (e instanceof OptimizeCancelled) throw new Stop("cancelled");
      out = { invalid: true, reason: (e as Error).message };
    }
    if (local) local.calls++;
    const e = this.record(x, [...k], out, phase, run, combo);
    this.o.cache.set(key, e);
    this.visit(key, e);
    this.o.onEvaluation?.(e);
    return e;
  }

  private record(
    x: number[],
    k: number[],
    out: Awaited<ReturnType<Objective>>,
    phase: Phase,
    run: number,
    combo: number | undefined,
  ): Evaluation {
    const n = this.log.length + 1;
    const level = out.level ?? null;
    let value: number | null = null;
    let f: number | null = null;
    let constraints: number[] = [];
    let g: number[] = [];
    let viol = Number.POSITIVE_INFINITY;
    let invalid = true;
    let reason: string | undefined;
    if (out.invalid === true) reason = out.reason;
    else if (!Number.isFinite(out.value)) reason = "kein endlicher Zielwert";
    else {
      value = out.value;
      constraints = [...(out.constraints ?? [])];
      if (constraints.length !== this.o.constraints.length || constraints.some((c) => !Number.isFinite(c)))
        reason = "Kennwert einer Nebenbedingung fehlt";
      else if (level === "red" && !this.o.countRed) reason = "rote Ampel";
      else {
        const o = this.o.objective;
        f = o.sense === "min" ? value : o.sense === "max" ? -value : (value - (o.target ?? 0)) ** 2;
        g = this.o.constraints.map((c, j) =>
          c.op === "<="
            ? ((constraints[j] as number) - c.limit) / c.scale
            : (c.limit - (constraints[j] as number)) / c.scale,
        );
        viol = g.reduce((s, v) => s + Math.max(0, v), 0);
        invalid = false;
      }
    }
    const e: Evaluation = {
      n,
      x,
      k,
      value,
      f,
      constraints,
      g,
      viol,
      feasible: !invalid && viol === 0,
      invalid,
      level,
      phase,
      run,
      bestSoFar: n,
    };
    if (reason !== undefined) e.reason = reason;
    if (combo !== undefined) e.combo = combo;
    const prev = this.log[this.bestN - 1];
    if (prev && !better(e, prev)) e.bestSoFar = this.bestN;
    else this.bestN = n;
    this.log.push(e);
    return e;
  }

  private visit(key: string, e: Evaluation): void {
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.visited.push(e);
  }

  /** bester besuchter Punkt (Gleichstand: der zuerst besuchte) */
  best(filter?: (e: Evaluation) => boolean): Evaluation | null {
    let b: Evaluation | null = null;
    for (const e of this.visited) if ((!filter || filter(e)) && (!b || better(e, b))) b = e;
    return b;
  }
}

/** Teilaufgabe auf den stetigen Größen einer Kombination (Rasterindizes 0…N_i). */
export interface Sub {
  n: number;
  N: number[];
  /** Auswertung (mit Speicher) */
  E(k: readonly number[], phase: Phase): Promise<Evaluation>;
  /** stetige Rasterindizes eines Punkts dieser Teilaufgabe */
  local(e: Evaluation): number[];
  /** in diesem Lauf schon besucht? (nicht der ganze Speicher – sonst nähme ein zweiter Lauf einen anderen Weg) */
  has(k: readonly number[]): boolean;
  /** gerechneter Punkt bzw. undefined */
  get(k: readonly number[]): Evaluation | undefined;
  /**
   * alle in diesem Lauf besuchten Punkte dieser Kombination (Reihenfolge des ersten Besuchs) mit ihren stetigen
   * Indizes – nicht der ganze Speicher, damit ein zweiter Lauf mit demselben Speicher denselben Weg nimmt
   */
  points(): { e: Evaluation; k: number[] }[];
  /** übriges Budget (global bzw. der Kombination) */
  remaining(): number;
  /** Lauf-Nummer (Neustarts zählen weiter) */
  run: number;
  /** Besuchsbereich leeren (vor dem Wiederholen eines Laufs mit demselben Speicher) */
  reset(): void;
}

/**
 * Teilaufgabe: `cont` = Positionen der stetigen Größen im vollen Vektor, `fixed` = voller Vektor mit den
 * diskreten Einträgen (stetige Stellen werden überschrieben).
 */
export function makeSub(
  ev: Evaluator,
  cont: readonly number[],
  fixed: readonly number[],
  combo: number | undefined,
  local?: { calls: number; limit: number },
): Sub {
  const full = (k: readonly number[]) => {
    const v = [...fixed];
    cont.forEach((p, i) => {
      v[p] = k[i] as number;
    });
    return v;
  };
  const N = cont.map((p) => (ev.o.grids[p] as Grid).N);
  // eigener Besuchsbereich je Lauf: ein Lauf, der mit gefülltem Speicher wiederholt wird (Fortsetzen, gestaffeltes
  // Budget), nimmt so denselben Weg und kostet bis zur alten Stelle nichts
  let seen = new Set<string>();
  let order: { e: Evaluation; k: number[] }[] = [];
  const sub: Sub = {
    n: cont.length,
    N,
    run: 0,
    E: async (k, phase) => {
      const e = await ev.evaluate(full(k), phase, sub.run, combo, local);
      const key = keyOf(k);
      if (!seen.has(key)) {
        seen.add(key);
        order.push({ e, k: [...k] });
      }
      return e;
    },
    local: (e) => cont.map((p) => e.k[p] as number),
    has: (k) => seen.has(keyOf(k)),
    get: (k) => ev.o.cache.get(keyOf(full(k))),
    points: () => order,
    remaining: () => {
      const g = ev.o.budget - ev.calls;
      return local ? Math.min(g, local.limit - local.calls) : g;
    },
    reset: () => {
      seen = new Set();
      order = [];
    },
  };
  return sub;
}
