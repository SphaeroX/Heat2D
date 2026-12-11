// Task_55: Kern des Optimierers gegen synthetische Zielfunktionen mit bekanntem Optimum (Orakel K1–K5, M1–M8
// aus docs/research/Task_55-optimierer.md, Abschnitt 10.1): Optimum innerhalb der Toleranz mit höchstens dem dort
// begründeten Budget, Optimum auf der Grenze, unzulässige Punkte, Nebenbedingungen (eine und mehrere), diskrete
// Größen mit gestaffeltem Budget, Sollwert, Determinismus, Zwischenspeicher, Abbruch, Budget, Parameterstudie,
// Diagnose „Gitter begrenzt die Feinheit“.
import { describe, expect, it } from "vitest";
import {
  type Evaluation,
  type Objective,
  OptimizeError,
  type OptimizeOptions,
  optimize,
  type Problem,
  study,
} from "../../../../src/core/optimize/optimize";
import { createCache, type VariableSpec } from "../../../../src/core/optimize/types";

const BIG = 100_000;

/** stetige Größe auf dem Raster mit N Schritten */
const cont = (lo: number, hi: number, N: number, start?: number): VariableSpec => ({
  kind: "continuous",
  lo,
  hi,
  resolution: (hi - lo) / N,
  ...(start !== undefined ? { start } : {}),
});

const val =
  (f: (x: number[]) => number): Objective =>
  async (x) => ({ value: f([...x]) });

async function run(variables: VariableSpec[], fn: Objective, opts: Partial<Problem & OptimizeOptions> = {}) {
  const calls: string[] = [];
  const counted: Objective = async (x, k) => {
    calls.push(k.join(","));
    return fn(x, k);
  };
  const r = await optimize({ variables, objective: { sense: "min" }, constraints: [], ...opts }, counted, {
    budget: BIG,
    restarts: 0,
    ...opts,
  });
  return { ...r, calls };
}

const near = (x: readonly number[], opt: readonly number[], tol: readonly number[]) =>
  x.every((v, i) => Math.abs(v - (opt[i] as number)) <= (tol[i] as number) + 1e-12);

// --------------------------------------------------------------------------- Testfunktionen (Abschnitt 10.1)
const A = [0.3, -0.2, 0.5, -0.4, 0.1, -0.6];
const C = [1, 4, 2, 8, 3, 5];
const START = [-0.8, 0.8, -0.7, 0.6, -0.5, 0.9];
function quad(n: number) {
  return (x: number[]) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += (C[i] as number) * ((x[i] as number) - (A[i] as number)) ** 2;
    for (let i = 0; i + 1 < n; i++)
      s +=
        0.6 *
        Math.sqrt((C[i] as number) * (C[i + 1] as number)) *
        ((x[i] as number) - (A[i] as number)) *
        ((x[i + 1] as number) - (A[i + 1] as number));
    return s;
  };
}
const rosen = (x: number[]) =>
  100 * ((x[1] as number) - (x[0] as number) ** 2) ** 2 + (1 - (x[0] as number)) ** 2;
const STEP = (8 * 2) / 256;
const st = (v: number) => STEP * Math.floor(v / STEP + 0.5);
const box = (n: number, N = 256) => Array.from({ length: n }, (_, i) => cont(-1, 1, N, START[i]));

describe("1D: Vorabtastung + Brent (K1–K5)", () => {
  it("K1 Quadrik: Optimum 0,3137 auf 1 r, ≤ 15 Auswertungen", async () => {
    const r = await run(
      [cont(-1, 1, 256, -0.8)],
      val((x) => ((x[0] as number) - 0.3137) ** 2),
    );
    expect(r.reason).toBe("resolution");
    expect(r.evaluations.length).toBeLessThanOrEqual(15);
    expect(Math.abs((r.best?.x[0] as number) - 0.3137)).toBeLessThanOrEqual(2 / 256 + 1e-12);
  });
  it("K2 Optimum auf der Grenze: exakt x = 1, ≤ 15", async () => {
    const r = await run(
      [cont(-1, 1, 256, 0)],
      val((x) => ((x[0] as number) - 1.4) ** 2),
    );
    expect(r.evaluations.length).toBeLessThanOrEqual(15);
    expect(r.best?.x[0]).toBe(1);
  });
  it("K3 Sollwert: v(d) = 30/(0,34 + 24 d) trifft 10 bei d = 0,110833 auf 1 r, ≤ 18", async () => {
    const r = await run(
      [cont(0.02, 0.25, 184, 0.05)],
      async (x) => ({ value: 30 / (0.34 + 24 * (x[0] as number)) }),
      {
        objective: { sense: "target", target: 10 },
      },
    );
    expect(r.evaluations.length).toBeLessThanOrEqual(18);
    expect(Math.abs((r.best?.x[0] as number) - 2.66 / 24)).toBeLessThanOrEqual(0.00125 + 1e-12);
    // angezeigt wird |Wert − Soll|, intern (Wert − Soll)²
    const b = r.best as Evaluation;
    expect(b.f).toBeCloseTo(((b.value as number) - 10) ** 2, 12);
  });
  it("K4 Stufen (Plateaus 8 r): im Zielplateau, ≤ 20", async () => {
    const r = await run(
      [cont(-1, 1, 256, -0.8)],
      val((x) => (st(x[0] as number) - 0.3137) ** 2),
    );
    expect(r.evaluations.length).toBeLessThanOrEqual(20);
    expect(Math.abs((r.best?.x[0] as number) - 0.3125)).toBeLessThanOrEqual(8 * (2 / 256));
  });
  it("K5 Nebenbedingung x ≤ 0,3: Ergebnis zulässig, 2 r an der Grenze, ≤ 22", async () => {
    const r = await run(
      [cont(-1, 1, 256, -0.8)],
      async (x) => ({ value: ((x[0] as number) - 0.8) ** 2, constraints: [x[0] as number] }),
      { constraints: [{ op: "<=", limit: 0.3, scale: 1 }] },
    );
    expect(r.evaluations.length).toBeLessThanOrEqual(22);
    expect(r.best?.feasible).toBe(true);
    expect(Math.abs((r.best?.x[0] as number) - 0.3)).toBeLessThanOrEqual(2 * (2 / 256));
  });
  it("Richtung max: −Zielwert wird minimiert, Wert bleibt der Zielwert", async () => {
    const r = await run(
      [cont(-1, 1, 256, -0.8)],
      val((x) => 5 - ((x[0] as number) - 0.3137) ** 2),
      {
        objective: { sense: "max" },
      },
    );
    expect(Math.abs((r.best?.x[0] as number) - 0.3137)).toBeLessThanOrEqual(2 / 256);
    expect(r.best?.value).toBeCloseTo(5, 3);
    expect(r.best?.f).toBe(-(r.best?.value as number));
  });
});

describe("nD: Mustersuche mit quadratischem Ersatzmodell (M1–M8)", () => {
  const cases: [string, number, number][] = [
    ["M1 Q2", 2, 60],
    ["M2 Q4", 4, 110],
    ["M2b Q6", 6, 180],
  ];
  for (const [name, n, budget] of cases)
    it(`${name}: Optimum auf 2 r, ≤ ${budget}`, async () => {
      const r = await run(box(n), val(quad(n)));
      expect(r.reason).toBe("resolution");
      expect(r.evaluations.length).toBeLessThanOrEqual(budget);
      expect(near(r.best?.x as number[], A.slice(0, n), new Array(n).fill(2 * (2 / 256)))).toBe(true);
    });
  it("M3 Rosenbrock mit aktiver Grenze x ≤ 0,5: (0,5; 0,25) auf 2 r je Achse, ≤ 190", async () => {
    const r = await run([cont(-1.5, 0.5, 256, -1.2), cont(-0.5, 2, 256, 1)], val(rosen));
    expect(r.evaluations.length).toBeLessThanOrEqual(190);
    expect(near(r.best?.x as number[], [0.5, 0.25], [2 * (2 / 256), 2 * (2.5 / 256)])).toBe(true);
  });
  it("M3b Rosenbrock ohne aktive Grenze: (1; 1) auf 4 r und f ≤ 0,005, ≤ 150", async () => {
    const r = await run([cont(-1.5, 1.5, 256, -1.2), cont(-0.5, 2, 256, 1)], val(rosen));
    expect(r.evaluations.length).toBeLessThanOrEqual(150);
    expect(near(r.best?.x as number[], [1, 1], [4 * (3 / 256), 4 * (2.5 / 256)])).toBe(true);
    expect(r.best?.f).toBeLessThanOrEqual(0.005);
  });
  it("M4 Optimum auf der Grenze (1; −0,1875) auf 1 r, ≤ 45", async () => {
    const f = (x: number[]) =>
      ((x[0] as number) - 1.5) ** 2 +
      2 * ((x[1] as number) + 0.25) ** 2 +
      0.5 * ((x[0] as number) - 1.5) * ((x[1] as number) + 0.25);
    const r = await run([cont(-1, 1, 256, -0.5), cont(-1, 1, 256, 0.5)], val(f));
    expect(r.evaluations.length).toBeLessThanOrEqual(45);
    expect(near(r.best?.x as number[], [1, -0.1875], [2 / 256, 2 / 256])).toBe(true);
  });
  it("M5 Stufen Q2: im Zielplateau (8 r), ≤ 70", async () => {
    const q = quad(2);
    const r = await run(
      box(2),
      val((x) => q(x.map(st))),
    );
    expect(r.evaluations.length).toBeLessThanOrEqual(70);
    expect(near(r.best?.x as number[], [0.3125, -0.1875], [8 * (2 / 256), 8 * (2 / 256)])).toBe(true);
  });
  it("M5b Stufen Q4: im Zielplateau (8 r), ≤ 150", async () => {
    const q = quad(4);
    const r = await run(
      box(4),
      val((x) => q(x.map(st))),
    );
    expect(r.evaluations.length).toBeLessThanOrEqual(150);
    expect(near(r.best?.x as number[], A.slice(0, 4), new Array(4).fill(8 * (2 / 256)))).toBe(true);
  });
  const con: Objective = async (x) => ({
    value: ((x[0] as number) - 1) ** 2 + ((x[1] as number) - 1) ** 2,
    constraints: [(x[0] as number) + (x[1] as number)],
  });
  const xy1 = [{ op: "<=" as const, limit: 1, scale: 1 }];
  it("M6 schräge Nebenbedingung x + y ≤ 1: (0,5; 0,5) zulässig auf 2 r, ≤ 60", async () => {
    const r = await run([cont(-1, 1, 256, -0.6), cont(-1, 1, 256, 0.2)], con, { constraints: xy1 });
    expect(r.evaluations.length).toBeLessThanOrEqual(60);
    expect(r.best?.feasible).toBe(true);
    expect(near(r.best?.x as number[], [0.5, 0.5], [2 * (2 / 256), 2 * (2 / 256)])).toBe(true);
  });
  it("M6b ebenso mit unzulässigem Start (0,9; 0,8), ≤ 80", async () => {
    const r = await run([cont(-1, 1, 256, 0.9), cont(-1, 1, 256, 0.8)], con, { constraints: xy1 });
    expect(r.evaluations.length).toBeLessThanOrEqual(80);
    expect(r.best?.feasible).toBe(true);
    expect(near(r.best?.x as number[], [0.5, 0.5], [2 * (2 / 256), 2 * (2 / 256)])).toBe(true);
  });
  it("M7 ungültiger Kreis um (0,45; −0,2): Ergebnis gültig, f ≤ 0,012, ≤ 70", async () => {
    const q = quad(2);
    const r = await run(box(2), async (x) =>
      Math.hypot((x[0] as number) - 0.45, (x[1] as number) + 0.2) < 0.25
        ? { invalid: true, reason: "Loch" }
        : { value: q([...x]) },
    );
    expect(r.evaluations.length).toBeLessThanOrEqual(70);
    expect(r.best?.invalid).toBe(false);
    expect(r.best?.f).toBeLessThanOrEqual(0.012);
    expect(r.evaluations.some((e) => e.invalid && e.reason === "Loch")).toBe(true);
  });
  const two = (x: number[]) =>
    Math.min(
      ((x[0] as number) + 0.5) ** 2 + ((x[1] as number) + 0.5) ** 2 + 0.3,
      2 * (((x[0] as number) - 0.6) ** 2 + ((x[1] as number) - 0.4) ** 2),
    );
  it("M8 zwei Minima: ohne Neustart lokal (f = 0,3)", async () => {
    const r = await run([cont(-1, 1, 256, -0.5), cont(-1, 1, 256, -0.4)], val(two));
    expect(r.best?.f).toBeCloseTo(0.3, 6);
  });
  it("M8 mit einem Neustart: global (0,6; 0,4) auf 2 r, ≤ 120; zwei Läufe mit verschiedenem Ende", async () => {
    const r = await run([cont(-1, 1, 256, -0.5), cont(-1, 1, 256, -0.4)], val(two), { restarts: 1 });
    expect(r.evaluations.length).toBeLessThanOrEqual(120);
    expect(near(r.best?.x as number[], [0.6, 0.4], [2 * (2 / 256), 2 * (2 / 256)])).toBe(true);
    expect(r.runs).toHaveLength(2);
    expect(r.runs[0]?.end).not.toBe(r.runs[1]?.end);
    expect(r.evaluations.some((e) => e.phase === "restart")).toBe(true);
  });
  it("Neustart-Startpunkt: Halton-Kandidat mit größtem Abstand zu allen gerechneten Punkten", async () => {
    const r = await run([cont(-1, 1, 256, -0.5), cont(-1, 1, 256, -0.4)], val(two), { restarts: 1 });
    const start = r.evaluations.find((e) => e.phase === "restart") as Evaluation;
    const before = r.evaluations.slice(0, start.n - 1);
    const halton = (j: number, b: number) => {
      let f = 1;
      let s = 0;
      let i = j;
      while (i > 0) {
        f /= b;
        s += f * (i % b);
        i = Math.floor(i / b);
      }
      return s;
    };
    let best: number[] = [];
    let bd = -1;
    for (let j = 1; j <= 64; j++) {
      const c = [Math.round(halton(j, 2) * 256), Math.round(halton(j, 3) * 256)];
      let d = Number.POSITIVE_INFINITY;
      for (const v of before)
        d = Math.min(d, Math.max(...v.k.map((k, i) => Math.abs(k - (c[i] as number)) / 256)));
      if (d > bd) {
        bd = d;
        best = c;
      }
    }
    expect(start.k).toEqual(best);
  });
});

describe("Nebenbedingungen (mehrere, unzulässig)", () => {
  it("zwei Nebenbedingungen x ≤ 0,3 und y ≥ 0,6: Ecke (0,3; 0,6) zulässig auf 2 r", async () => {
    const r = await run(
      [cont(-1, 1, 256, -0.5), cont(-1, 1, 256, 0.9)],
      async (x) => ({
        value: ((x[0] as number) - 1) ** 2 + ((x[1] as number) - 0) ** 2,
        constraints: [x[0] as number, x[1] as number],
      }),
      {
        constraints: [
          { op: "<=", limit: 0.3, scale: 1 },
          { op: ">=", limit: 0.6, scale: 1 },
        ],
      },
    );
    expect(r.best?.feasible).toBe(true);
    expect(near(r.best?.x as number[], [0.3, 0.6], [2 * (2 / 256), 2 * (2 / 256)])).toBe(true);
    expect(r.best?.g).toHaveLength(2);
  });
  it("1D mit zwei Nebenbedingungen: Verletzung = Summe der skalierten Abstände", async () => {
    const r = await run(
      [cont(-1, 1, 256, 0.9)],
      async (x) => ({ value: (x[0] as number) ** 2, constraints: [x[0] as number, x[0] as number] }),
      {
        constraints: [
          { op: ">=", limit: 0.5, scale: 2 },
          { op: "<=", limit: 0.8, scale: 1 },
        ],
      },
    );
    expect(r.best?.feasible).toBe(true);
    expect(Math.abs((r.best?.x[0] as number) - 0.5)).toBeLessThanOrEqual(2 * (2 / 256));
    const e = r.evaluations.find((v) => Math.abs((v.x[0] as number) - 1) < 1e-12) as Evaluation;
    expect(e.g[0]).toBeCloseTo((0.5 - 1) / 2, 12);
    expect(e.g[1]).toBeCloseTo(1 - 0.8, 12);
    expect(e.viol).toBeCloseTo(0.2, 12);
  });
  it("kein zulässiger Punkt: Abbruchgrund infeasible, bester = kleinste Verletzung", async () => {
    const r = await run(
      [cont(-1, 1, 64, 0)],
      async (x) => ({ value: x[0] as number, constraints: [x[0] as number] }),
      { constraints: [{ op: ">=", limit: 2, scale: 1 }] },
    );
    expect(r.reason).toBe("infeasible");
    expect(r.best?.feasible).toBe(false);
    expect(r.best?.x[0]).toBe(1);
  });
  it("rote Ampel zählt standardmäßig nicht (gekennzeichnet), mit countRed doch", async () => {
    const fn: Objective = async (x) => ({
      value: ((x[0] as number) - 0.3) ** 2,
      level: Math.abs((x[0] as number) - 0.3) < 0.05 ? "red" : "ok",
    });
    const a = await run([cont(-1, 1, 256, -0.8)], fn);
    expect(Math.abs((a.best?.x[0] as number) - 0.3)).toBeGreaterThanOrEqual(0.05 - 1e-12);
    expect(a.evaluations.some((e) => e.level === "red" && e.invalid && e.value !== null)).toBe(true);
    const b = await run([cont(-1, 1, 256, -0.8)], fn, { countRed: true });
    expect(Math.abs((b.best?.x[0] as number) - 0.3)).toBeLessThanOrEqual(2 / 256);
  });
});

describe("Ablauf: Determinismus, Zwischenspeicher, Abbruch, Budget", () => {
  it("gleiche Eingabe → identische Auswertungsfolge", async () => {
    const a = await run(box(4), val(quad(4)));
    const b = await run(box(4), val(quad(4)));
    expect(a.calls).toEqual(b.calls);
    expect(a.evaluations.map((e) => e.k)).toEqual(b.evaluations.map((e) => e.k));
  });
  it("Aufrufe = verschiedene Punkte; zweiter Lauf mit demselben Speicher ruft die Zielfunktion nie", async () => {
    const cache = createCache();
    const a = await run(box(2), val(quad(2)), { cache });
    expect(new Set(a.calls).size).toBe(a.calls.length);
    expect(a.calls.length).toBe(a.evaluations.length);
    const b = await run(box(2), val(quad(2)), { cache });
    expect(b.calls).toEqual([]);
    expect(b.evaluations).toEqual([]);
    expect(b.best?.k).toEqual(a.best?.k);
  });
  it("Abbruch nach k Auswertungen liefert den besten der ersten k", async () => {
    const ctl = new AbortController();
    let n = 0;
    const r = await run(
      box(2),
      async (x) => {
        n++;
        if (n === 7) ctl.abort();
        return { value: quad(2)([...x]) };
      },
      { signal: ctl.signal },
    );
    expect(r.reason).toBe("cancelled");
    expect(r.evaluations).toHaveLength(7);
    const min = Math.min(...r.evaluations.map((e) => e.f as number));
    expect(r.best?.f).toBe(min);
  });
  it("Abbruch während einer Auswertung (Zielfunktion wirft OptimizeCancelled): Auswertung zählt nicht", async () => {
    const { OptimizeCancelled } = await import("../../../../src/core/optimize/types");
    let n = 0;
    const r = await run(box(2), async (x) => {
      n++;
      if (n === 5) throw new OptimizeCancelled();
      return { value: quad(2)([...x]) };
    });
    expect(r.reason).toBe("cancelled");
    expect(r.evaluations).toHaveLength(4);
  });
  it("Budget 20 auf M2: genau 20 Auswertungen, bester der 20", async () => {
    const r = await run(box(4), val(quad(4)), { budget: 20 });
    expect(r.reason).toBe("budget");
    expect(r.evaluations).toHaveLength(20);
    expect(r.best?.f).toBe(Math.min(...r.evaluations.map((e) => e.f as number)));
  });
  it("Gleichstand: der zuerst gerechnete Punkt ist der beste", async () => {
    const r = await run([cont(-1, 1, 8, -1)], async () => ({ value: 1 }));
    expect(r.best?.n).toBe(1);
  });
  it("Fehler der Zielfunktion → Auswertung ungültig mit Grund, Lauf geht weiter", async () => {
    const r = await run([cont(-1, 1, 64, -0.8)], async (x) => {
      if ((x[0] as number) > 0.5) throw new Error("kaputt");
      return { value: ((x[0] as number) - 0.3) ** 2 };
    });
    expect(r.evaluations.some((e) => e.invalid && e.reason === "kaputt")).toBe(true);
    expect(Math.abs((r.best?.x[0] as number) - 0.3)).toBeLessThanOrEqual(2 / 64);
  });
  it("Protokoll: laufende Nummer, bester bisher, Phase; Rückmeldung je Auswertung", async () => {
    const seen: number[] = [];
    const r = await run(box(2), val(quad(2)), { onEvaluation: (e: Evaluation) => seen.push(e.n) });
    expect(seen).toEqual(r.evaluations.map((e) => e.n));
    expect(r.evaluations.map((e) => e.n)).toEqual(r.evaluations.map((_, i) => i + 1));
    let best = Number.POSITIVE_INFINITY;
    for (const e of r.evaluations) {
      best = Math.min(best, e.f as number);
      expect((r.evaluations[e.bestSoFar - 1] as Evaluation).f).toBe(best);
    }
    expect(new Set(r.evaluations.map((e) => e.phase))).toEqual(new Set(["start", "search", "poll"]));
  });
  it("tolF: flaches Ziel bricht mit „flat“ ab", async () => {
    const r = await run(
      box(2),
      val((x) => 1e-6 * quad(2)(x)),
      { tolF: 1 },
    );
    expect(r.reason).toBe("flat");
  });
  it("Schrittweite des Nutzers: Raster lo + k·s, obere Grenze lo + N·s", async () => {
    const r = await run(
      [{ kind: "continuous", lo: 0, hi: 1, resolution: 0.001, step: 0.3, start: 0 }],
      val((x) => ((x[0] as number) - 0.7) ** 2),
    );
    for (const e of r.evaluations)
      expect([0, 0.3, 0.6, 0.9].some((v) => Math.abs(v - (e.x[0] as number)) < 1e-12)).toBe(true);
    expect(r.best?.x[0]).toBeCloseTo(0.6, 12);
  });
  it("Ablehnung: zu viele Größen, leerer Bereich, Budget zu klein", async () => {
    await expect(run(box(7), val(quad(6)))).rejects.toThrow(OptimizeError);
    await expect(
      run(
        [cont(1, 1, 1)],
        val(() => 0),
      ),
    ).rejects.toThrow(OptimizeError);
    await expect(run(box(2), val(quad(2)), { budget: 0 })).rejects.toThrow(OptimizeError);
  });
});

describe("Diskrete Größen: Aufzählen × stetige Suche", () => {
  const k1 = (x: number) => (x - 0.3137) ** 2;
  it("zwei „Materialien“ f_A = K1, f_B = K1 + 1 → Ergebnis A an 0,3137", async () => {
    const r = await run(
      [{ kind: "discrete", count: 2 }, cont(-1, 1, 256, -0.8)],
      val((x) => k1(x[1] as number) + (x[0] === 1 ? 1 : 0)),
      { budget: 40 },
    );
    expect(r.best?.x[0]).toBe(0);
    expect(Math.abs((r.best?.x[1] as number) - 0.3137)).toBeLessThanOrEqual(2 / 256);
  });
  it("Budget unter M·b_min wird abgelehnt (1 stetige Größe: b_min = 8)", async () => {
    await expect(
      run(
        [{ kind: "discrete", count: 2 }, cont(-1, 1, 256, -0.8)],
        val((x) => k1(x[1] as number)),
        { budget: 15 },
      ),
    ).rejects.toThrow(/16/);
  });
  it("Budgetstaffel M = 3, B = 90: Runde 0 je 10, Runde 1 je 15 für die besten 2, Rest an die beste; eigener Speicher", async () => {
    // √|x − a| braucht mit Brent 12 Auswertungen – mehr als eine Runde-0-Zuteilung von 10
    const off = [0.5, 0, 1];
    const r = await run(
      [{ kind: "discrete", count: 3 }, cont(-1, 1, 256, -0.8)],
      val((x) => Math.sqrt(Math.abs((x[1] as number) - 0.3137)) + (off[x[0] as number] as number)),
      { budget: 90 },
    );
    const per = [0, 1, 2].map((c) => r.evaluations.filter((e) => e.x[0] === c));
    expect(r.evaluations.slice(0, 10).every((e) => e.combo === 0)).toBe(true);
    expect(r.evaluations.slice(10, 20).every((e) => e.combo === 1)).toBe(true);
    expect(r.evaluations.slice(20, 30).every((e) => e.combo === 2)).toBe(true);
    expect(per[2]).toHaveLength(10); // schlechteste: nur Runde 0
    for (const c of [0, 1]) {
      expect(per[c]?.length).toBeGreaterThan(10);
      expect(per[c]?.length).toBeLessThanOrEqual(25);
    }
    expect(r.evaluations.length).toBeLessThanOrEqual(90);
    expect(r.best?.x[0]).toBe(1);
    expect(Math.abs((r.best?.x[1] as number) - 0.3137)).toBeLessThanOrEqual(2 / 256);
    // eigener Speicher: dieselbe Rasterstelle wird für jede Kombination gerechnet
    expect(per[2]?.some((e) => e.k[1] === per[0]?.[0]?.k[1])).toBe(true);
    expect(r.combos?.map((c) => c.evaluations)).toEqual(per.map((p) => p.length));
  });
  it("nur diskrete Größen: alle M Kombinationen genau einmal; M > Budget abgelehnt", async () => {
    const r = await run(
      [
        { kind: "discrete", count: 3 },
        { kind: "discrete", count: 2 },
      ],
      val((x) => Math.abs((x[0] as number) - 1) + (x[1] as number)),
      { budget: 10 },
    );
    expect(r.evaluations.map((e) => e.x)).toEqual([
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 0],
      [2, 1],
    ]);
    expect(r.best?.x).toEqual([1, 0]);
    await expect(
      run(
        [
          { kind: "discrete", count: 3 },
          { kind: "discrete", count: 2 },
        ],
        val(() => 0),
        { budget: 5 },
      ),
    ).rejects.toThrow(OptimizeError);
    await expect(
      run(
        [
          { kind: "discrete", count: 5 },
          { kind: "discrete", count: 5 },
        ],
        val(() => 0),
        { budget: 100 },
      ),
    ).rejects.toThrow(/24/);
  });
});

describe("Parameterstudie: volles Faktorraster", () => {
  it("drei Größen (2 stetig, 1 diskret): jede Kombination genau einmal, lexikografisch", async () => {
    const calls: number[][] = [];
    const r = await study(
      {
        variables: [cont(0, 1, 256), { kind: "discrete", count: 2 }, cont(-1, 1, 256)],
        objective: { sense: "min" },
        constraints: [],
      },
      async (x) => {
        calls.push([...x]);
        return { value: (x[0] as number) + (x[2] as number) };
      },
      { levels: [3, 0, 2] },
    );
    expect(calls).toHaveLength(3 * 2 * 2);
    expect(calls.map((c) => c.join(";"))).toEqual(
      [0, 0.5, 1].flatMap((a) => [0, 1].flatMap((b) => [-1, 1].map((c) => `${a};${b};${c}`))),
    );
    expect(r.reason).toBe("resolution");
    expect(r.best?.x).toEqual([0, 0, -1]);
    expect(r.evaluations.every((e) => e.phase === "study")).toBe(true);
  });
  it("Standard 5 Stufen; Stufen liegen auf dem Auflösungsraster (gleicher Speicher wie der Optimierer)", async () => {
    const cache = createCache();
    const r = await study(
      { variables: [cont(-1, 1, 256)], objective: { sense: "min" }, constraints: [] },
      val((x) => ((x[0] as number) - 0.3137) ** 2),
      { cache },
    );
    expect(r.evaluations.map((e) => e.k[0])).toEqual([0, 64, 128, 192, 256]);
    const o = await run(
      [cont(-1, 1, 256, -1)],
      val((x) => ((x[0] as number) - 0.3137) ** 2),
      { cache },
    );
    // die Vorabtastung (gleiche fünf Punkte) kostet nichts mehr
    expect(o.calls.some((c) => ["0", "64", "128", "192", "256"].includes(c))).toBe(false);
  });
  it("Obergrenzen: Standard 200, hart 1000, Stufen 2…101, höchstens 3 Größen", async () => {
    const p = (n: number): Problem => ({
      variables: Array.from({ length: n }, () => cont(0, 1, 256)),
      objective: { sense: "min" },
      constraints: [],
    });
    await expect(
      study(
        p(2),
        val(() => 0),
        { levels: [15, 15] },
      ),
    ).rejects.toThrow(/200/);
    await expect(
      study(
        p(2),
        val(() => 0),
        { levels: [40, 40], maxEvaluations: 2000 },
      ),
    ).rejects.toThrow(/1000/);
    await expect(
      study(
        p(1),
        val(() => 0),
        { levels: [1] },
      ),
    ).rejects.toThrow(OptimizeError);
    await expect(
      study(
        p(1),
        val(() => 0),
        { levels: [102] },
      ),
    ).rejects.toThrow(OptimizeError);
    await expect(
      study(
        p(4),
        val(() => 0),
        {},
      ),
    ).rejects.toThrow(OptimizeError);
    const ok = await study(
      p(2),
      val(() => 0),
      { levels: [15, 15], maxEvaluations: 300 },
    );
    expect(ok.evaluations).toHaveLength(225);
  });
  it("Abbruch der Studie: bester der gerechneten Punkte", async () => {
    const ctl = new AbortController();
    let n = 0;
    const r = await study(
      { variables: [cont(0, 1, 256)], objective: { sense: "min" }, constraints: [] },
      async (x) => {
        n++;
        if (n === 3) ctl.abort();
        return { value: -(x[0] as number) };
      },
      { signal: ctl.signal },
    );
    expect(r.reason).toBe("cancelled");
    expect(r.evaluations).toHaveLength(3);
    expect(r.best?.x[0]).toBe(0.5);
  });
});

describe("Diagnose: Gitter begrenzt die Feinheit (Abschnitt 8.3)", () => {
  it("flaches Optimum: δf ≤ ε → Hinweis, u = max(r, √(2ε/h)) aus den Nachbarwerten", async () => {
    const r = await run(
      [cont(-1, 1, 256, -0.8)],
      val((x) => ((x[0] as number) - 0.3137) ** 2),
    );
    const d = r.diagnosis[0];
    const b = r.best as Evaluation;
    const at = (k: number) => r.evaluations.find((e) => e.k[0] === k) as Evaluation;
    const fp = at((b.k[0] as number) + 1).f as number;
    const fm = at((b.k[0] as number) - 1).f as number;
    const f0 = b.f as number;
    const fs = r.evaluations.map((e) => e.f as number);
    const eps = 1e-3 * (Math.max(...fs) - Math.min(...fs));
    const rr = 2 / 256;
    const h = (fp - 2 * f0 + fm) / rr ** 2;
    expect(Math.min(fp, fm) - f0).toBeLessThanOrEqual(eps);
    expect(d?.gridLimited).toBe(true);
    expect(d?.uncertainty).toBeCloseTo(Math.max(rr, Math.sqrt((2 * eps) / h)), 12);
    expect(d?.resolution).toBeCloseTo(rr, 15);
  });
  it("steiles Optimum: u = r, kein Hinweis", async () => {
    const r = await run(
      [cont(-1, 1, 256, -0.8)],
      val((x) => 100 * Math.abs((x[0] as number) - 0.3137)),
    );
    expect(r.diagnosis[0]?.gridLimited).toBe(false);
    expect(r.diagnosis[0]?.uncertainty).toBeCloseTo(2 / 256, 15);
  });
  it("Optimum auf der Grenze ohne Krümmung: nicht bestimmbar (null), wenn flach", async () => {
    const r = await run(
      [cont(-1, 1, 256, 0)],
      val((x) => ((x[0] as number) + 1) ** 2),
    );
    expect(r.best?.x[0]).toBe(-1);
    expect(r.diagnosis[0]?.uncertainty).toBeNull();
    expect(r.diagnosis[0]?.gridLimited).toBe(true);
  });
  it("nD: je Stellgröße eine Diagnose aus der letzten Abfrage", async () => {
    const r = await run(box(2), val(quad(2)));
    expect(r.diagnosis).toHaveLength(2);
    for (const d of r.diagnosis)
      expect(d.uncertainty === null || d.uncertainty >= (d.resolution as number)).toBe(true);
  });
});
