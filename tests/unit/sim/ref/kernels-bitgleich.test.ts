// Task_71: Der umgebaute CPU-Kern (getrennte Innen-/Randschleifen, herausgezogene Zeilenoffsets,
// wiederverwendete Arbeitsfelder, gleiche Summationsreihenfolge) ist bitgleich zum Kern vor dem Umbau.
// Orakel: unveränderte Kopie des alten Kerns unter `helpers/legacy` – Vergleich im selben Prozess, keine
// gespeicherten Zahlen (V8 rechnet unter Windows und Linux nicht überall bitgleich, Task_67-Nachtrag).
// Abgedeckt: Zufallsprobleme mit allen Randarten (Zahl und Feld je Randfläche, h = 0), Halbzellen-k, festen Zellen,
// Quellen, Tiefenverlust, Strahlungsquellen, Gittern ab 1 × 1; Einzelkerne, RKL2 (s = 1 … 12) mit Bilanz,
// Trajektorien des `RefHeatSolver` (RKL2, explizit, implizit, stationär) und Bilder des `CpuEngine`.
import { describe, expect, it, vi } from "vitest";
import kupferstab from "../../../../src/core/scene/examples/kupferstab.json?raw";
import { parseScene } from "../../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { CpuEngine } from "../../../../src/sim/cpu/engine";
import { buildCoefficients, type Coefficients } from "../../../../src/sim/ref/coefficients";
import { powerTerms, storedEnergy } from "../../../../src/sim/ref/energy";
import { maxStableDt, rowStableDt, stepExplicit } from "../../../../src/sim/ref/explicit";
import { diagonal, netHeatInflow } from "../../../../src/sim/ref/operator";
import {
  type BoundaryCondition,
  type ConductionProblem,
  createProblem,
  SIDES,
  type Side,
  type SideValue,
} from "../../../../src/sim/ref/problem";
import { rkl2MaxDt, stepRkl2, stepRkl2Balanced } from "../../../../src/sim/ref/rkl2";
import { RefHeatSolver } from "../../../../src/sim/ref-solver";
import type { TimeScheme } from "../../../../src/sim/solver";
import { sampleScene } from "../../core/scene/fixtures";
import * as oldEnergy from "./helpers/legacy/energy";
import * as oldExplicit from "./helpers/legacy/explicit";
import * as oldOperator from "./helpers/legacy/operator";
import * as oldRkl2 from "./helpers/legacy/rkl2";
import { rng } from "./helpers/oracles";

/** Bitmuster eines f64-Felds (unterscheidet −0/+0 und NaN-Nutzlasten). */
function bits(a: Float64Array): bigint[] {
  return Array.from(new BigUint64Array(a.buffer, a.byteOffset, a.length));
}

/** Bitmuster aller Zahlen eines Objekts (Bilanzposten), Schlüssel sortiert. */
function numBits(o: object): [string, bigint][] {
  const f = new Float64Array(1);
  const u = new BigUint64Array(f.buffer);
  return Object.entries(o)
    .filter(([, v]) => typeof v === "number")
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => {
      f[0] = v as number;
      return [k, u[0] as bigint];
    });
}

function randomProblem(seed: number): ConductionProblem {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
  const sizes = [1, 1, 2, 3, 5, 8, 13, 17];
  const nx = pick(sizes);
  const ny = pick(sizes);
  const n = nx * ny;
  const field = (lo: number, hi: number) => Float64Array.from({ length: n }, () => lo + (hi - lo) * r());
  const side = (len: number, lo: number, hi: number, zeroShare = 0): SideValue =>
    r() < 0.4
      ? lo + (hi - lo) * r()
      : Float64Array.from({ length: len }, () => (r() < zeroShare ? 0 : lo + (hi - lo) * r()));
  const bc: Partial<Record<Side, BoundaryCondition>> = {};
  for (const s of SIDES) {
    const len = s === "west" || s === "east" ? ny : nx;
    const kind = pick(["adiabatic", "dirichlet", "neumann", "robin"] as const);
    if (kind === "dirichlet") bc[s] = { type: "dirichlet", T: side(len, 250, 350) };
    else if (kind === "neumann") bc[s] = { type: "neumann", qIn: side(len, -500, 500) };
    else if (kind === "robin") bc[s] = { type: "robin", h: side(len, 0, 50, 0.2), Tinf: side(len, 260, 320) };
  }
  const fixed = Uint8Array.from({ length: n }, () => (r() < 0.15 ? 1 : 0));
  return createProblem({
    nx,
    ny,
    dx: 0.001 + 0.01 * r(),
    dy: 0.001 + 0.01 * r(),
    k: field(0.02, 400),
    ...(r() < 0.5
      ? {
          kHalf: {
            west: field(0.02, 400),
            east: field(0.02, 400),
            south: field(0.02, 400),
            north: field(0.02, 400),
          },
        }
      : {}),
    rhoCp: field(1e3, 4e6),
    q: r() < 0.5 ? field(-1e5, 1e5) : 0,
    fixed,
    fixedT: field(270, 330),
    bc,
    ...(r() < 0.5 ? { depthLoss: { hv: r() < 0.2 ? 0 : 1e3 * r(), Tinf: 280 + 20 * r() } } : {}),
  });
}

function withRadiation(c: Coefficients, seed: number): Coefficients {
  const r = rng(seed ^ 0x5bd1e995);
  if (r() < 0.5) return c;
  const n = c.cap.length;
  const f = (lo: number, hi: number) => Float64Array.from({ length: n }, () => lo + (hi - lo) * r());
  c.rad = { A: f(0, 2), Tb: f(250, 350), B: f(-50, 50) };
  return c;
}

function randomField(n: number, seed: number): Float64Array {
  const r = rng(seed ^ 0x27d4eb2f);
  return Float64Array.from({ length: n }, () => 260 + 80 * r());
}

/** f64-Temperaturfeld im Rechenkern (privat; nur für den Bitvergleich). */
function f64Field(eng: object): Float64Array {
  return (eng as { solver: RefHeatSolver }).solver.field;
}

const SEEDS = Array.from({ length: 300 }, (_, k) => 1000 + k);

describe("CPU-Kern bitgleich zum Kern vor dem Umbau (Task_71)", () => {
  it("Einzelkerne: netHeatInflow, diagonal, maxStableDt, rowStableDt, powerTerms, storedEnergy", () => {
    for (const seed of SEEDS) {
      const c = withRadiation(buildCoefficients(randomProblem(seed)), seed);
      const T = randomField(c.cap.length, seed);
      expect(bits(netHeatInflow(c, T)), `seed ${seed}`).toEqual(bits(oldOperator.netHeatInflow(c, T)));
      const into = new Float64Array(T.length).fill(Number.NaN);
      expect(bits(netHeatInflow(c, T, into))).toEqual(bits(oldOperator.netHeatInflow(c, T)));
      expect(bits(diagonal(c))).toEqual(bits(oldOperator.diagonal(c)));
      expect(Object.is(maxStableDt(c), oldExplicit.maxStableDt(c)), `seed ${seed}`).toBe(true);
      for (let j = 0; j < c.grid.ny; j++)
        expect(Object.is(rowStableDt(c, j), oldExplicit.rowStableDt(c, j))).toBe(true);
      expect(numBits(powerTerms(c, T)), `seed ${seed}`).toEqual(numBits(oldEnergy.powerTerms(c, T)));
      expect(Object.is(storedEnergy(c, T, 290), oldEnergy.storedEnergy(c, T, 290))).toBe(true);
    }
  });

  it("Schritte: explizit und RKL2 (s = 1 … 12) mit und ohne Bilanz, mehrere Schritte hintereinander", () => {
    for (const seed of SEEDS) {
      const c = withRadiation(buildCoefficients(randomProblem(seed)), seed);
      const dtPos = maxStableDt(c);
      if (!Number.isFinite(dtPos)) continue;
      const r = rng(seed ^ 0x9e3779b9);
      const T0 = randomField(c.cap.length, seed);
      const dtE = dtPos * (0.3 + 0.7 * r());
      expect(bits(stepExplicit(c, T0, dtE)), `seed ${seed}`).toEqual(
        bits(oldExplicit.stepExplicit(c, T0, dtE)),
      );
      const s = 1 + Math.floor(12 * r());
      const tau = rkl2MaxDt(s, dtPos) * (0.5 + 0.5 * r());
      let a = T0;
      let b = Float64Array.from(T0);
      for (let k = 0; k < 3; k++) {
        const na = stepRkl2Balanced(c, a, tau, s);
        const nb = oldRkl2.stepRkl2Balanced(c, b, tau, s);
        expect(bits(na.T), `seed ${seed} s ${s} Schritt ${k}`).toEqual(bits(nb.T));
        expect(numBits(na.supplied), `seed ${seed} s ${s}`).toEqual(numBits(nb.supplied));
        expect(bits(stepRkl2(c, a, tau, s))).toEqual(bits(oldRkl2.stepRkl2(c, b, tau, s)));
        a = na.T;
        b = nb.T;
      }
    }
  });

  it("Stabilitätsfehler wie vorher (τ knapp über der Grenze)", () => {
    const c = buildCoefficients(randomProblem(7));
    const T = randomField(c.cap.length, 7);
    const tau = rkl2MaxDt(5, maxStableDt(c)) * 1.01;
    expect(() => stepRkl2(c, T, tau, 5)).toThrow(/explizite Grenze/);
    expect(() => oldRkl2.stepRkl2(c, T, tau, 5)).toThrow(/explizite Grenze/);
  });

  describe("über die ganze Laufzeit (alter Kern per vi.doMock eingesetzt)", () => {
    async function legacyWorld() {
      vi.resetModules();
      vi.doMock("../../../../src/sim/ref/operator", () => oldOperator);
      vi.doMock("../../../../src/sim/ref/explicit", () => oldExplicit);
      vi.doMock("../../../../src/sim/ref/energy", () => oldEnergy);
      vi.doMock("../../../../src/sim/ref/rkl2", () => oldRkl2);
      const solver = await import("../../../../src/sim/ref-solver");
      const engine = await import("../../../../src/sim/cpu/engine");
      vi.doUnmock("../../../../src/sim/ref/operator");
      vi.doUnmock("../../../../src/sim/ref/explicit");
      vi.doUnmock("../../../../src/sim/ref/energy");
      vi.doUnmock("../../../../src/sim/ref/rkl2");
      vi.resetModules();
      return { OldSolver: solver.RefHeatSolver, OldEngine: engine.CpuEngine };
    }

    it("RefHeatSolver: RKL2, explizit, implizit, stationär, Strahlungsquellen, Zustandswechsel", async () => {
      const { OldSolver } = await legacyWorld();
      expect(OldSolver).not.toBe(RefHeatSolver);
      const schemes: [number, TimeScheme][] = [
        [27, "auto"],
        [4, "auto"],
        [0.8, "explicit"],
        [500, "implicit"],
      ];
      for (const seed of SEEDS.slice(0, 80)) {
        const pr = randomProblem(seed);
        const a = new RefHeatSolver(pr, { tRef: 290 });
        const b = new OldSolver(pr, { tRef: 290 });
        if (!Number.isFinite(a.dtPos)) continue;
        const T0 = randomField(a.field.length, seed);
        a.setTemperature(T0);
        b.setTemperature(T0);
        const [f, scheme] = schemes[seed % schemes.length] as [number, TimeScheme];
        a.setTimeStep(f * a.dtPos, scheme);
        b.setTimeStep(f * b.dtPos, scheme);
        const rad = withRadiation(buildCoefficients(pr), seed).rad;
        a.setRadiationSources(rad ?? null);
        b.setRadiationSources(rad ?? null);
        a.step(4);
        b.step(4);
        expect(bits(a.field), `seed ${seed} ${scheme}`).toEqual(bits(b.field));
        expect(numBits((await a.readEnergy()).supplied)).toEqual(numBits((await b.readEnergy()).supplied));
        // stationär (nur verankerte Probleme ohne Strahlung)
        a.setRadiationSources(null);
        b.setRadiationSources(null);
        const sa = await a.solveSteady({ tol: 1e-8 }).catch((e: Error) => e.name);
        const sb = await b.solveSteady({ tol: 1e-8 }).catch((e: Error) => e.name);
        expect(typeof sa === "string" ? sa : sa.iterations).toEqual(
          typeof sb === "string" ? sb : sb.iterations,
        );
        expect(bits(a.field), `seed ${seed} stationär`).toEqual(bits(b.field));
      }
    });

    it("CpuEngine: Bilder (Feld, Bilanz, Sensoren) gleich für Probe- und Kupferstab-Szene", async () => {
      const { OldEngine } = await legacyWorld();
      const k = parseScene(kupferstab);
      const docs: SceneDocument[] = [sampleScene(), { ...k, grid: { nx: 48, ny: 48 } }];
      for (const doc of docs) {
        const a = new CpuEngine();
        const b = new OldEngine();
        await a.setScene(doc, true);
        await b.setScene(doc, true);
        for (const mode of ["interactive", "accurate"] as const) {
          a.setMode(mode);
          b.setMode(mode);
          for (let n = 0; n < 8; n++) {
            const fa = await a.frame({ steps: 5, arrows: null });
            const fb = await b.frame({ steps: 5, arrows: null });
            if (!fa || !fb) throw new Error("kein Bild");
            expect(Array.from(fa.theta), doc.name).toEqual(Array.from(fb.theta));
            // f64-Feld des Lösers (θ ist f32 und verdeckt Unterschiede im letzten Bit)
            expect(bits(f64Field(a)), doc.name).toEqual(bits(f64Field(b)));
            expect(numBits(fa.energy?.supplied ?? {})).toEqual(numBits(fb.energy?.supplied ?? {}));
            expect(Object.is(fa.energy?.stored, fb.energy?.stored)).toBe(true);
            expect(bits(fa.sensors)).toEqual(bits(fb.sensors));
          }
        }
      }
    });
  });
});
