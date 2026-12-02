import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { createProblem } from "../../../../src/sim/ref/problem";
import { rkl2MaxDt } from "../../../../src/sim/ref/rkl2";
import { RefHeatSolver } from "../../../../src/sim/ref-solver";
import { requireDevice } from "../../helpers/gpu";
import {
  balanceScenario,
  copperAir,
  maxDiff,
  rng,
  type Scenario,
  task04Scenarios,
} from "../../helpers/scenarios";

// GPU-Leitungslöser gegen die f64-Referenz (Task_05). Toleranzen: Aufarbeitung
// docs/research/Task_05-gpu-waermeleitung-rkl2.md, Abschnitt 5. Orakel ist immer RefHeatSolver
// (f64, selbst gegen analytische Lösungen geprüft), nie die GPU-Ausgabe.

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

async function runBoth(sc: Scenario, dt: number, steps: number, scheme: "explicit" | "rkl2") {
  const gpu = GpuHeatSolver.create(device, sc.problem, { tRef: sc.tRef });
  const ref = new RefHeatSolver(sc.problem, { tRef: sc.tRef });
  gpu.setTemperature(sc.T0);
  ref.setTemperature(sc.T0);
  const pg = gpu.setTimeStep(dt, scheme);
  const pr = ref.setTimeStep(dt, scheme);
  expect(pg).toEqual(pr);
  gpu.step(steps);
  ref.step(steps);
  const a = await gpu.readTemperature();
  const b = await ref.readTemperature();
  gpu.destroy();
  return { err: maxDiff(a, b), gpuT: a, refT: b, plan: pg };
}

describe("GpuHeatSolver: Grundfunktionen", () => {
  it("Upload und Readback ohne Schritt (absolut, f32-Rundung der Differenzform)", async () => {
    const pr = createProblem({ nx: 20, ny: 12, dx: 1e-3, dy: 1e-3, k: 1, rhoCp: 1e6 });
    const s = GpuHeatSolver.create(device, pr, { tRef: 300 });
    expect(s.backend).toBe("gpu");
    const T0 = Float64Array.from({ length: 240 }, (_, p) => 280 + p * 0.25);
    s.setTemperature(T0);
    expect(maxDiff(await s.readTemperature(), T0)).toBeLessThan(1e-5);
    s.destroy();
  });

  it("step ohne Zeitschritt ist ein Fehler; Δt_pos stimmt mit der Referenz überein", () => {
    const sc = task04Scenarios()[0] as Scenario;
    const s = GpuHeatSolver.create(device, sc.problem, { tRef: sc.tRef });
    expect(() => s.step(1)).toThrow(/Zeitschritt/);
    expect(s.dtPos).toBe(new RefHeatSolver(sc.problem).dtPos);
    s.destroy();
  });

  it("Ping-Pong und Stufenrotation: Schritte in Teilen = am Stück (bitgleich), explizit und RKL2", async () => {
    const sc = copperAir();
    for (const [scheme, f] of [
      ["explicit", 1],
      ["rkl2", 20],
    ] as const) {
      const a = GpuHeatSolver.create(device, sc.problem, { tRef: sc.tRef });
      const b = GpuHeatSolver.create(device, sc.problem, { tRef: sc.tRef });
      for (const s of [a, b]) {
        s.setTemperature(sc.T0);
        s.setTimeStep(s.dtPos * f, scheme);
      }
      a.step(7);
      b.step(3);
      b.step(1);
      b.step(3);
      expect([...(await b.readTemperature())]).toEqual([...(await a.readTemperature())]);
      expect(b.stepCount).toBe(7);
      expect(b.time).toBeCloseTo(7 * (a.plan?.dt ?? 0), 12);
      a.destroy();
      b.destroy();
    }
  });

  it("heißer Fleck verteilt sich spiegelsymmetrisch (x, y, diagonal) bis 1e-6 relativ", async () => {
    const n = 128;
    const pr = createProblem({ nx: n, ny: n, dx: 1e-3, dy: 1e-3, k: 50, rhoCp: 3.6e6 });
    const T0 = new Float64Array(n * n).fill(293.15);
    const c = (n - 1) / 2;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) if ((i - c) ** 2 + (j - c) ** 2 <= 9) T0[j * n + i] = 343.15;
    const s = GpuHeatSolver.create(device, pr, { tRef: 293.15 });
    s.setTemperature(T0);
    s.setTimeStep(rkl2MaxDt(8, s.dtPos));
    s.step(20);
    const out = await s.readTemperature();
    let peak = 0;
    let asym = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const v = (out[j * n + i] as number) - 293.15;
        peak = Math.max(peak, Math.abs(v));
        asym = Math.max(
          asym,
          Math.abs(v + 293.15 - (out[j * n + (n - 1 - i)] as number)),
          Math.abs(v + 293.15 - (out[(n - 1 - j) * n + i] as number)),
          Math.abs(v + 293.15 - (out[i * n + j] as number)),
        );
      }
    }
    expect(asym / peak).toBeLessThan(1e-6);
    s.destroy();
  });

  it("setProblem behält das Feld (gleiches Gitter) und plant den Zeitschritt neu", async () => {
    const sc = copperAir();
    const s = GpuHeatSolver.create(device, sc.problem, { tRef: sc.tRef });
    s.setTemperature(sc.T0);
    s.setTimeStep(s.dtPos * 30);
    const fixed = new Uint8Array(64 * 64);
    fixed[0] = 1;
    s.setProblem(
      createProblem({
        nx: 64,
        ny: 64,
        dx: 1e-3,
        dy: 1e-3,
        k: 0.026,
        rhoCp: 1200,
        fixed,
        fixedT: 400,
      }),
    );
    const T = await s.readTemperature();
    expect(T[0]).toBeCloseTo(400, 4);
    expect(T[1]).toBeCloseTo(343.15, 4);
    expect(s.time).toBe(0);
    expect(s.plan?.dtPos).toBe(s.dtPos);
    expect(s.plan?.stages).toBe(s.setTimeStep(s.plan?.dt ?? 0).stages);
    s.destroy();
  });
});

describe("GPU gegen f64-Referenz (Task_04-Szenarien)", () => {
  for (const sc of task04Scenarios()) {
    it(`${sc.name}: explizit, 400 Schritte bei Δt_pos – max. Abweichung < 1e-4·ΔT_max`, async () => {
      const dtPos = new RefHeatSolver(sc.problem).dtPos;
      const { err } = await runBoth(sc, dtPos, 400, "explicit");
      expect(err).toBeLessThan(1e-4 * sc.dTmax);
    });
    it(`${sc.name}: RKL2 s = 3/10/40 an der Stabilitätsgrenze – max. Abweichung < 1e-4·ΔT_max`, async () => {
      const dtPos = new RefHeatSolver(sc.problem).dtPos;
      for (const s of [3, 10, 40]) {
        const { err, plan } = await runBoth(sc, rkl2MaxDt(s, dtPos), 60, "rkl2");
        expect(plan.stages).toBe(s);
        expect(err).toBeLessThan(1e-4 * sc.dTmax);
      }
    });
  }
});

describe("Erhaltung, Monotonie, Henning", () => {
  it("adiabate Box, heterogene Stoffwerte, 1e5 explizite Schritte: |ΔE|/Σ Cap|θ⁰| < 1e-6", async () => {
    const n = 128;
    const r = rng(5);
    const pr = createProblem({
      nx: n,
      ny: n,
      dx: 1e-3,
      dy: 1e-3,
      k: Float64Array.from({ length: n * n }, () => 10 ** (r() * 3 - 1)),
      rhoCp: Float64Array.from({ length: n * n }, () => 5e5 + r() * 3e6),
    });
    const c = buildCoefficients(pr);
    const T0 = Float64Array.from({ length: n * n }, () => 300 + r() * 10);
    const s = GpuHeatSolver.create(device, pr, { tRef: 300 });
    s.setTemperature(T0);
    s.setTimeStep(s.dtPos, "explicit");
    for (let k = 0; k < 10; k++) {
      s.step(10_000);
      await device.queue.onSubmittedWorkDone();
    }
    const T = await s.readTemperature();
    let e0 = 0;
    let e1 = 0;
    let scale = 0;
    for (let p = 0; p < n * n; p++) {
      const cap = c.cap[p] as number;
      e0 += cap * ((T0[p] as number) - 300);
      e1 += cap * ((T[p] as number) - 300);
      scale += cap * Math.abs((T0[p] as number) - 300);
    }
    expect(Math.abs(e1 - e0) / scale).toBeLessThan(1e-6);
    // ausgeglichen: Feld nahezu homogen
    expect(Math.max(...T) - Math.min(...T)).toBeLessThan(10);
    s.destroy();
  }, 600_000); // Software-Adapter (SwiftShader) braucht für 1e5 Schritte mehrere Minuten

  it("Kupfer/Luft RKL2 (s bis 40): keine neuen Extrema (Toleranz 1e-6·ΔT_max)", async () => {
    const sc = copperAir();
    const s = GpuHeatSolver.create(device, sc.problem, { tRef: sc.tRef });
    for (const st of [2, 5, 13, 40]) {
      s.setTemperature(sc.T0);
      s.setTimeStep(rkl2MaxDt(st, s.dtPos), "rkl2");
      s.step(30);
      const T = await s.readTemperature();
      expect(Math.min(...T)).toBeGreaterThanOrEqual(293.15 - 1e-6 * sc.dTmax);
      expect(Math.max(...T)).toBeLessThanOrEqual(343.15 + 1e-6 * sc.dTmax);
    }
    s.destroy();
  });

  it("Henning-Szenario (Alu-Platte 150 × 30 mm, Δt = 1 ms, 18 min): Anstieg weicht < 0,5 % von f64 ab", async () => {
    const T20 = 293.15;
    const pr = createProblem({
      nx: 75,
      ny: 15,
      dx: 2e-3,
      dy: 2e-3,
      k: 237,
      rhoCp: 2.42e6,
      bc: {
        west: { type: "neumann", qIn: 1e5 },
        east: { type: "robin", h: 10, Tinf: T20 },
        south: { type: "robin", h: 10, Tinf: T20 },
        north: { type: "robin", h: 10, Tinf: T20 },
      },
    });
    const steps = 1_080_000;
    const gpu = GpuHeatSolver.create(device, pr, { tRef: T20 });
    gpu.setTemperature(new Float64Array(75 * 15).fill(T20));
    gpu.setTimeStep(1e-3, "explicit");
    for (let k = 0; k < steps / 20_000; k++) {
      gpu.step(20_000);
      await device.queue.onSubmittedWorkDone();
    }
    const ref = new RefHeatSolver(pr, { tRef: T20 });
    ref.setTimeStep(1e-3, "explicit");
    ref.step(steps);
    const mean = (a: ArrayLike<number>) => {
      let s = 0;
      for (let p = 0; p < a.length; p++) s += a[p] as number;
      return s / a.length;
    };
    const tg = await gpu.readTemperature();
    const tr = await ref.readTemperature();
    const riseRef = mean(tr) - T20;
    expect(riseRef).toBeGreaterThan(200); // Szenario heizt tatsächlich auf ≈ 274 °C
    expect(Math.abs(mean(tg) - mean(tr)) / riseRef).toBeLessThan(5e-3);
    const east = 7 * 75 + 74;
    expect(Math.abs((tg[east] as number) - (tr[east] as number)) / ((tr[east] as number) - T20)).toBeLessThan(
      5e-3,
    );
    gpu.destroy();
  }, 600_000);
});

describe("GPU-Energiebilanz (Reduktion + Flussakkumulatoren, Endbilanz f64)", () => {
  for (const [label, factor] of [
    ["explizit", 1],
    ["RKL2", 45],
  ] as const) {
    it(`${label}: Terme stimmen mit der f64-Referenz, Bilanz schließt (< 1e-5 · Σ|Terme|)`, async () => {
      const sc = balanceScenario();
      const gpu = GpuHeatSolver.create(device, sc.problem, { tRef: sc.tRef });
      const ref = new RefHeatSolver(sc.problem, { tRef: sc.tRef });
      for (const s of [gpu, ref]) {
        s.setTemperature(sc.T0);
        s.setTimeStep(s.dtPos * factor);
      }
      // mehrere Ausleserunden: Akkumulatoren werden zwischendurch genullt, die CPU summiert in f64
      for (let k = 0; k < 4; k++) {
        gpu.step(25);
        ref.step(25);
        await gpu.readEnergy();
      }
      const eg = await gpu.readEnergy();
      const er = await ref.readEnergy();
      expect(eg.steps).toBe(100);
      expect(eg.time).toBeCloseTo(er.time, 12);
      const terms = ["west", "east", "south", "north", "source", "fixed"] as const;
      let scale = 0;
      for (const t of terms) scale += Math.abs(er.supplied[t]);
      for (const t of terms) expect(Math.abs(eg.supplied[t] - er.supplied[t])).toBeLessThan(1e-5 * scale);
      expect(Math.abs(eg.storedChange - er.storedChange)).toBeLessThan(1e-5 * scale);
      expect(Math.abs(eg.imbalance)).toBeLessThan(1e-5 * scale);
      gpu.destroy();
    });
  }
});
