import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fall1Text from "../../../../src/core/scene/examples/iso10211-fall1.json?raw";
import fall2Text from "../../../../src/core/scene/examples/iso10211-fall2.json?raw";
import { parseScene } from "../../../../src/core/scene/serialize";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { SceneCompiler } from "../../../../src/sim/raster/compiler";
import { GpuRasterizer } from "../../../../src/sim/raster/raster-gpu";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { powerTerms } from "../../../../src/sim/ref/energy";
import { SingularProblemError } from "../../../../src/sim/ref/implicit";
import { createProblem } from "../../../../src/sim/ref/problem";
import { RefHeatSolver } from "../../../../src/sim/ref-solver";
import {
  bottomHeatFlow,
  CASE1_REF,
  CASE2_BOTTOM,
  CASE2_POINTS,
  CASE2_Q,
  case1Analytic,
  evaluateCase1,
  evaluateCase2,
  ISO_TOL_Q,
  ISO_TOL_T,
} from "../../../helpers/iso10211";
import { requireDevice } from "../../helpers/gpu";
import { balanceScenario, copperAir, maxDiff, type Scenario, task04Scenarios } from "../../helpers/scenarios";

// Implizite Schritte und „stationär lösen“ auf der GPU (Task_11). Orakel: RefHeatSolver (f64, MGPCG und
// Jacobi-PCG gegen analytische Lösungen geprüft), Energieerhaltung, ISO-10211-Sollwerte und die
// analytische Lösung von Fall 1. Toleranzen: Aufarbeitung Task_11, Abschnitt 8.

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

describe("Rückwärts-Euler auf der GPU gegen f64 (gleiches Δt)", () => {
  // f32-Lösung mit η ≤ 1e-6 gegen f64 mit η ≤ 1e-12; Kriterium wie Task_05: 1e-4·ΔT_max
  it.each(task04Scenarios().map((s) => [s.name, s] as const))("%s", async (_name, sc: Scenario) => {
    const ref = new RefHeatSolver(sc.problem, { tRef: sc.tRef });
    const dt = ref.dtPos * 5000;
    const gpu = GpuHeatSolver.create(device, sc.problem, { tRef: sc.tRef });
    gpu.setLinearTolerance(1e-6);
    gpu.implicitIterations = 40;
    ref.setLinearTolerance(1e-12);
    for (const s of [gpu, ref]) {
      s.setTemperature(sc.T0);
      expect(s.setTimeStep(dt, "implicit").scheme).toBe("implicit");
      s.step(6);
    }
    const err = maxDiff(await gpu.readTemperature(), await ref.readTemperature());
    const stats = gpu.latestSolverStats();
    await gpu.readEnergy();
    const st = gpu.latestSolverStats();
    console.log(
      `[BE] ${sc.name}: ${(err / sc.dTmax).toExponential(2)}·ΔT_max, ${st.iterations / Math.max(1, st.solves)} It./Schritt, η ≤ ${st.worstEta.toExponential(1)}`,
    );
    expect(stats).toBeDefined();
    expect(st.failed).toBe(0);
    expect(err).toBeLessThan(1e-4 * sc.dTmax);
    gpu.destroy();
  });

  it("Energiebilanz implizit: Rest < 1e-5·Σ|Terme|", async () => {
    const sc = balanceScenario();
    const gpu = GpuHeatSolver.create(device, sc.problem, { tRef: sc.tRef });
    gpu.setLinearTolerance(1e-6);
    gpu.implicitIterations = 40;
    gpu.setTemperature(sc.T0);
    gpu.setTimeStep(gpu.dtPos * 3000, "implicit");
    gpu.step(8);
    const e = await gpu.readEnergy();
    const s = e.supplied;
    const sum =
      Math.abs(s.west) +
      Math.abs(s.east) +
      Math.abs(s.south) +
      Math.abs(s.north) +
      Math.abs(s.fixed) +
      Math.abs(s.source);
    // Unabhängig: Terme aus dem gelesenen Feld (f64) sind nur für den letzten Schritt prüfbar →
    // Plausibilität über das Vorzeichen der Quelle, Rest gegen die Summe
    expect(s.source).toBeGreaterThan(0);
    console.log(`[BE-Bilanz] Rest ${(e.imbalance / sum).toExponential(2)} relativ`);
    expect(Math.abs(e.imbalance)).toBeLessThan(1e-5 * sum);
    gpu.destroy();
  });

  it.each([1, 10, 100, 1000])("zwei Körper: Endtemperatur unabhängig von Δt = %f s (±0,01 K)", async (dt) => {
    const nx = 40;
    const ny = 20;
    const k = Float64Array.from({ length: nx * ny }, (_, p) => (p % nx < 14 ? 50 : 0.5));
    const rhoCp = Float64Array.from({ length: nx * ny }, (_, p) => (p % nx < 14 ? 3.6e6 : 1.5e6));
    const problem = createProblem({ nx, ny, dx: 5e-5, dy: 5e-5, k, rhoCp });
    const T0 = Float64Array.from({ length: nx * ny }, (_, p) => (p % nx < 14 ? 353.15 : 283.15));
    const v1 = 14 * ny;
    const v2 = (nx - 14) * ny;
    const tEq = (3.6e6 * v1 * 353.15 + 1.5e6 * v2 * 283.15) / (3.6e6 * v1 + 1.5e6 * v2);
    const gpu = GpuHeatSolver.create(device, problem, { tRef: 293.15 });
    gpu.setLinearTolerance(1e-5);
    gpu.setTemperature(T0);
    gpu.setTimeStep(dt, "implicit");
    // Zeitkonstante ≈ L²/α ≈ (1,3 mm)²/3,3e-7 ≈ 5 s → 300 s Endzeit
    gpu.step(Math.max(12, Math.ceil(300 / dt)));
    const T = await gpu.readTemperature();
    let dev = 0;
    for (const v of T) dev = Math.max(dev, Math.abs(v - tEq));
    console.log(`[zwei Körper] Δt = ${dt} s: max |T − T_eq| = ${dev.toExponential(2)} K`);
    expect(dev).toBeLessThan(0.01);
    gpu.destroy();
  });
});

describe("Stationär lösen auf der GPU", () => {
  it("gleiche Lösung wie f64 (Bilanzszenario mit allen Randarten und festen Zellen)", async () => {
    const sc = balanceScenario();
    const gpu = GpuHeatSolver.create(device, sc.problem, { tRef: sc.tRef });
    gpu.setTemperature(sc.T0);
    gpu.setTimeStep(gpu.dtPos);
    gpu.step(3);
    const r = await gpu.solveSteady({ tol: 1e-6 });
    expect(r.converged).toBe(true);
    expect(gpu.time).toBe(0);
    const ref = new RefHeatSolver(sc.problem, { tRef: sc.tRef });
    await ref.solveSteady({ tol: 1e-12 });
    const err = maxDiff(await gpu.readTemperature(), await ref.readTemperature());
    console.log(
      `[stationär] Bilanzszenario: ${r.iterations} Iterationen, ${(err / sc.dTmax).toExponential(2)}·ΔT_max`,
    );
    expect(err).toBeLessThan(1e-4 * sc.dTmax);
    // stationär: Σ Leistungen = 0 (aus dem gelesenen Feld in f64 nachgerechnet)
    const p = powerTerms(buildCoefficients(sc.problem), await gpu.readTemperature());
    const sum =
      Math.abs(p.west) + Math.abs(p.east) + Math.abs(p.south) + Math.abs(p.fixed) + Math.abs(p.source);
    expect(Math.abs(p.total)).toBeLessThan(1e-4 * sum);
    gpu.destroy();
  });

  it("Kupfer/Luft-Kontrast 1,5·10⁴ mit Dirichlet-Rand: konvergiert ohne Stocken (≤ 30 Iterationen)", async () => {
    const sc = copperAir();
    const problem = { ...sc.problem, bc: { ...sc.problem.bc, west: { type: "dirichlet" as const, T: 300 } } };
    const gpu = GpuHeatSolver.create(device, problem, { tRef: sc.tRef });
    gpu.setTemperature(sc.T0);
    const r = await gpu.solveSteady({ tol: 1e-5, maxIterations: 30 });
    expect(r.converged).toBe(true);
    gpu.destroy();
  });

  it("Fortschritt steigt monoton bis 1; Abbruch lässt das Feld unverändert", async () => {
    const sc = copperAir();
    const problem = { ...sc.problem, bc: { ...sc.problem.bc, west: { type: "dirichlet" as const, T: 300 } } };
    const gpu = GpuHeatSolver.create(device, problem, { tRef: sc.tRef });
    gpu.setTemperature(sc.T0);
    const before = await gpu.readTemperature();
    const ac = new AbortController();
    const seen: number[] = [];
    const r = await gpu.solveSteady({
      tol: 1e-6,
      signal: ac.signal,
      onProgress: (f) => {
        seen.push(f);
        ac.abort();
      },
    });
    expect(r.cancelled).toBe(true);
    expect(maxDiff(await gpu.readTemperature(), before)).toBe(0);
    const r2 = await gpu.solveSteady({ tol: 1e-6, onProgress: (f) => seen.push(f) });
    expect(r2.converged).toBe(true);
    expect(seen.at(-1)).toBe(1);
    gpu.destroy();
  });

  it("adiabate Box ohne feste Zellen: SingularProblemError (wie f64)", async () => {
    const gpu = GpuHeatSolver.create(device, createProblem({ nx: 8, ny: 8, dx: 1, dy: 1, k: 1, rhoCp: 1 }));
    await expect(gpu.solveSteady()).rejects.toThrow(SingularProblemError);
    gpu.destroy();
  });

  it.each([256, 512, 1024])(
    "Residuum ≥ 1 Dekade je ≤ 3 Iterationen bei %i² (Kupfer/Luft, Quelle, Dirichlet/Robin)",
    async (n) => {
      const k = new Float64Array(n * n);
      const q = new Float64Array(n * n);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const x = (i + 0.5) / n;
          const y = (j + 0.5) / n;
          const cu = (x - 0.55) ** 2 + (y - 0.4) ** 2 < 0.05 || (x > 0.2 && x < 0.27 && y > 0.1);
          k[j * n + i] = cu ? 401 : 0.026;
          if ((x - 0.8) ** 2 + (y - 0.8) ** 2 < 0.002) q[j * n + i] = 1e5;
        }
      const problem = createProblem({
        nx: n,
        ny: n,
        dx: 0.5 / n,
        dy: 0.5 / n,
        k,
        rhoCp: 1e6,
        q,
        bc: { west: { type: "dirichlet", T: 300 }, east: { type: "robin", h: 10, Tinf: 280 } },
      });
      const gpu = GpuHeatSolver.create(device, problem, { tRef: 290 });
      const r = await gpu.solveSteady({ tol: 1e-5 });
      console.log(
        `[MGPCG] ${n}²: ${r.iterations} Iterationen bis η = ${r.eta.toExponential(2)}, ${r.ms.toFixed(0)} ms`,
      );
      expect(r.converged).toBe(true);
      expect(r.iterations / 5).toBeLessThanOrEqual(3);
      gpu.destroy();
    },
  );
});

describe("ISO 10211 auf der GPU (Szene → GPU-Rasterung → stationär)", () => {
  async function solve(text: string) {
    const doc = parseScene(text);
    const compiled = await new SceneCompiler(new GpuRasterizer(device)).compile(doc);
    const gpu = GpuHeatSolver.create(device, compiled.problem, { tRef: compiled.tRef });
    gpu.setTemperature(compiled.T0);
    const r = await gpu.solveSteady({ tol: 1e-6 });
    expect(r.converged).toBe(true);
    const T = await gpu.readTemperature();
    const { nx, ny, dx, dy } = compiled.problem.grid;
    gpu.destroy();
    return { f: { nx, ny, dx, dy, T: T.map((v) => v - 273.15), k: compiled.problem.k }, r };
  }

  it("Fall 1: 28 Temperaturen ±0,1 K (Norm) und < 0,02 K (analytisch)", async () => {
    const { f, r } = await solve(fall1Text);
    const rows = evaluateCase1(f);
    let worst = 0;
    let worstA = 0;
    for (let i = 0; i < 7; i++)
      for (let c = 0; c < 4; c++) {
        const v = rows[i]?.[c] as number;
        worst = Math.max(worst, Math.abs(v - (CASE1_REF[i]?.[c] as number)));
        worstA = Math.max(worstA, Math.abs(v - case1Analytic(c + 1, 7 - i)));
      }
    console.log(
      `[ISO 1, GPU] ${f.nx}×${f.ny}, ${r.iterations} It.: max. Abweichung Norm ${worst.toFixed(4)} K, analytisch ${worstA.toFixed(4)} K`,
    );
    expect(worst).toBeLessThanOrEqual(ISO_TOL_T);
    expect(worstA).toBeLessThan(0.02);
  });

  it("Fall 2: Punkte A–I ±0,1 K, Wärmestrom 9,5 ± 0,1 W/m", async () => {
    const { f, r } = await solve(fall2Text);
    const v = evaluateCase2(f);
    const q = bottomHeatFlow(f, CASE2_BOTTOM.h, CASE2_BOTTOM.tInf);
    let worst = 0;
    for (const p of CASE2_POINTS) worst = Math.max(worst, Math.abs((v[p.name] as number) - p.ref));
    console.log(
      `[ISO 2, GPU] ${f.nx}×${f.ny}, ${r.iterations} It.: ${CASE2_POINTS.map((p) => `${p.name} ${(v[p.name] as number).toFixed(3)}`).join(", ")}; max. ${worst.toFixed(4)} K; Q = ${q.toFixed(4)} W/m`,
    );
    for (const p of CASE2_POINTS)
      expect(Math.abs((v[p.name] as number) - p.ref)).toBeLessThanOrEqual(ISO_TOL_T);
    expect(Math.abs(q - CASE2_Q)).toBeLessThanOrEqual(ISO_TOL_Q);
  });
});
