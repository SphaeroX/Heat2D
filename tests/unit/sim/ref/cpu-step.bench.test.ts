// Task_71, Akzeptanz: RKL2-Superschritt des f64-Referenzlösers (mit Bilanz je Stufe, wie `RefHeatSolver.step`)
// bei 128² ≤ 2 ms und 256² ≤ 7 ms; Beispielszene „Kupferstab in PVC“, Modus Interaktiv (27·Δt_pos).
// Gegenmessung im selben Prozess gegen den unveränderten Kern vor dem Umbau (`helpers/legacy`): neu ≤ 0,6 × alt
// (maschinenunabhängig und unter Last stabil, gilt immer). Die absoluten Grenzen prüft der Test nur mit
// HEAT2D_BENCH=1 auf einer untätigen Maschine (in der vollen Suite laufen andere Testdateien parallel und
// verdoppeln die Zeiten; Runner-Leistung der CI unbekannt) – Entscheidung per Delegation, Task_71.
// Messung: `HEAT2D_BENCH=1 npx vitest run --project unit tests/unit/sim/ref/cpu-step.bench.test.ts --silent=false`.
import { describe, expect, it } from "vitest";
import kupferstab from "../../../../src/core/scene/examples/kupferstab.json?raw";
import { parseScene } from "../../../../src/core/scene/serialize";
import { CpuEngine } from "../../../../src/sim/cpu/engine";
import { MODES } from "../../../../src/sim/modes";
import { CpuRasterBackend, SceneCompiler } from "../../../../src/sim/raster/compiler";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { maxStableDt } from "../../../../src/sim/ref/explicit";
import { stepRkl2Balanced } from "../../../../src/sim/ref/rkl2";
import { planTimeStep } from "../../../../src/sim/solver";
import { stepRkl2Balanced as legacyStep } from "./helpers/legacy/rkl2";

const LIMIT_MS: Record<number, number> = { 128: 2, 256: 7 };

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
}

/** Median der Zeit je Aufruf über Wiederholungen (abwechselnd gemessen, damit Last beide gleich trifft). */
function timeBoth(a: () => void, b: () => void, reps: number): { a: number; b: number } {
  for (let k = 0; k < 5; k++) {
    a();
    b();
  }
  const ta: number[] = [];
  const tb: number[] = [];
  for (let k = 0; k < reps; k++) {
    let t0 = performance.now();
    a();
    ta.push(performance.now() - t0);
    t0 = performance.now();
    b();
    tb.push(performance.now() - t0);
  }
  return { a: median(ta), b: median(tb) };
}

describe("Kosten des RKL2-Superschritts im CPU-Modus", () => {
  for (const n of [128, 256]) {
    it(`Kupferstab ${n}², Interaktiv: ≤ ${LIMIT_MS[n]} ms und ≤ 0,6 × alter Kern`, async () => {
      const d0 = parseScene(kupferstab);
      const doc = { ...d0, grid: { nx: n, ny: n } };
      const r = await new SceneCompiler(new CpuRasterBackend()).compile(doc);
      const c = buildCoefficients(r.problem);
      const plan = planTimeStep(MODES.interactive.stepFactor * maxStableDt(c), maxStableDt(c), "auto");
      let T = Float64Array.from(r.T0);
      let L = Float64Array.from(r.T0);
      const t = timeBoth(
        () => {
          T = stepRkl2Balanced(c, T, plan.dt, plan.stages).T;
        },
        () => {
          L = legacyStep(c, L, plan.dt, plan.stages).T;
        },
        n === 128 ? 60 : 30,
      );
      console.log(
        `[RKL2] ${n}² s = ${plan.stages}: neu ${t.a.toFixed(2)} ms, alt ${t.b.toFixed(2)} ms (× ${(t.a / t.b).toFixed(2)})`,
      );
      expect(T).toEqual(L);
      expect(t.a / t.b).toBeLessThanOrEqual(0.6);
      if (process.env.HEAT2D_BENCH === "1") expect(t.a).toBeLessThanOrEqual(LIMIT_MS[n] as number);
    });
  }

  it("Bild des Rechenkerns 256² (ein Superschritt + Auswertung) – nur Ausgabe", async () => {
    const d0 = parseScene(kupferstab);
    const eng = new CpuEngine();
    await eng.setScene({ ...d0, grid: { nx: 256, ny: 256 } }, true);
    for (let k = 0; k < 5; k++) await eng.frame({ steps: 1, arrows: null });
    const total: number[] = [];
    const compute: number[] = [];
    for (let k = 0; k < 20; k++) {
      const t0 = performance.now();
      const f = await eng.frame({ steps: 1, arrows: null });
      total.push(performance.now() - t0);
      compute.push(f?.computeMs ?? Number.NaN);
    }
    console.log(
      `[CPU-Bild] 256²: gesamt ${median(total).toFixed(2)} ms, davon Rechnen ${median(compute).toFixed(2)} ms`,
    );
    expect(median(total)).toBeGreaterThan(0);
  });
});
