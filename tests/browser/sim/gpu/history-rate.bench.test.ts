import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { summarizeAdapter } from "../../../../src/sim/gpu/detect";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { GpuHistory, replayHeatFrames } from "../../../../src/sim/gpu/history";
import { keyInterval } from "../../../../src/sim/history/ring";
import { rkl2MaxDt } from "../../../../src/sim/ref/rkl2";
import { twoMaterialScene } from "../../../../src/sim/scenes";
import { requireDevice } from "../../helpers/gpu";

// Task_26, Messung (Research 6.1): Kosten der Aufzeichnung (Schrittrate mit/ohne Sicherung im Abstand des
// Budgets) und Spullatenz (Zurücksetzen bis onSubmittedWorkDone) für die Leitung bei 1024², RKL2 s = 10.
// Werte mit --silent=false ausgeben; festgehalten in docs/architecture.md („Verlaufspuffer“).

let device: GPUDevice;
let adapter: GPUAdapter;
beforeAll(async () => {
  ({ device, adapter } = await requireDevice());
});
afterAll(() => device?.destroy());

const STEPS_PER_FRAME = 10;
const FRAMES = 240;

async function run(solver: GpuHeatSolver, hist: GpuHistory | null, every: number): Promise<number> {
  const slots = 8;
  const t0 = performance.now();
  for (let f = 1; f <= FRAMES; f++) {
    solver.step(STEPS_PER_FRAME);
    if (hist && f % every === 0) {
      const enc = device.createCommandEncoder();
      hist.encodeCapture(enc, (f / every) % slots, solver.stateRegions());
      device.queue.submit([enc.finish()]);
    }
    if (f % 8 === 0) await device.queue.onSubmittedWorkDone();
  }
  await device.queue.onSubmittedWorkDone();
  return (FRAMES * STEPS_PER_FRAME) / ((performance.now() - t0) / 1000);
}

describe("Verlaufspuffer: Aufzeichnungskosten und Spullatenz", () => {
  it("1024² RKL2: Rate mit Aufzeichnung, Zurücksetzen < 50 ms", async () => {
    const s = summarizeAdapter(adapter);
    const n = s.isFallback ? 256 : 1024;
    const scene = twoMaterialScene(n);
    const solver = GpuHeatSolver.create(device, scene.problem, { tRef: scene.tRef });
    solver.setTemperature(scene.T0);
    solver.setTimeStep(rkl2MaxDt(10, solver.dtPos), "rkl2");
    const slotBytes = solver.stateBytes();
    const slots = Math.floor((256 * 2 ** 20) / slotBytes);
    // Abstand wie in der App: Zielspanne 60 s bei 60 Bildern/s
    const every = keyInterval(slots, 1 / 60);
    const hist = new GpuHistory(device, slotBytes, 8);
    await run(solver, hist, every); // Aufwärmen, Plätze anlegen
    const rates: [number, number][] = [];
    for (let k = 0; k < 3; k++) rates.push([await run(solver, null, every), await run(solver, hist, every)]);
    const off = Math.max(...rates.map((r) => r[0]));
    const on = Math.max(...rates.map((r) => r[1]));

    for (let i = 0; i < 8; i++) {
      const enc = device.createCommandEncoder();
      hist.encodeCapture(enc, i, solver.stateRegions());
      device.queue.submit([enc.finish()]);
    }
    const lat: number[] = [];
    for (let k = 0; k < 10; k++) {
      const cpu = solver.captureCpuState();
      const bal = await solver.captureBalance();
      const t0 = performance.now();
      const enc = device.createCommandEncoder();
      hist.encodeRestore(enc, k % 8, solver.stateRegions());
      device.queue.submit([enc.finish()]);
      solver.restoreState(cpu, bal);
      await device.queue.onSubmittedWorkDone();
      lat.push(performance.now() - t0);
    }
    lat.sort((a, b) => a - b);
    console.log(
      `[history-rate] ${s.description}${s.isFallback ? " (Software)" : ""} ${n}²: Platz ${(slotBytes / 2 ** 20).toFixed(1)} MiB, ${slots} Plätze bei 256 MiB, Abstand ${every} Bilder; ohne ${Math.round(off)} Schritte/s, mit ${Math.round(on)} Schritte/s (${((100 * on) / off).toFixed(1)} %); Zurücksetzen Median ${lat[5]?.toFixed(2)} ms, max ${lat[9]?.toFixed(2)} ms`,
    );
    expect(on / off).toBeGreaterThanOrEqual(0.98);
    expect(lat[5]).toBeLessThan(50);
    solver.destroy();
    hist.destroy();
  }, 300_000);

  it("Task_43: Wartezeit der exakten Zwischenposition bei 1024² (Neuberechnung von bis zu K Bildern)", async () => {
    const s = summarizeAdapter(adapter);
    const n = s.isFallback ? 256 : 1024;
    const scene = twoMaterialScene(n);
    const solver = GpuHeatSolver.create(device, scene.problem, { tRef: scene.tRef });
    solver.setTemperature(scene.T0);
    const dt = rkl2MaxDt(10, solver.dtPos);
    solver.setTimeStep(dt, "rkl2");
    const slots = Math.floor((256 * 2 ** 20) / solver.stateBytes());
    const K = keyInterval(slots, 1 / 60);
    // Schritte je Bild aus dem Bildbudget (12 ms): Rate messen, dann so viele Schritte wie in 12 ms passen
    solver.step(20);
    await device.queue.onSubmittedWorkDone();
    const t0 = performance.now();
    solver.step(40);
    await device.queue.onSubmittedWorkDone();
    const msPerStep = (performance.now() - t0) / 40;
    const steps = Math.max(1, Math.floor(12 / msPerStep));
    const frames = Array.from({ length: K }, () => ({ steps, dt: solver.plan?.dt as number }));
    const waits: number[] = [];
    for (const k of [1, Math.ceil(K / 2), K]) {
      const t1 = performance.now();
      replayHeatFrames(device, solver, frames.slice(0, k));
      await device.queue.onSubmittedWorkDone();
      waits.push(performance.now() - t1);
    }
    console.log(
      `[history-replay] ${s.description}${s.isFallback ? " (Software)" : ""} ${n}²: K = ${K} Bilder, ${steps} Schritte je Bild (${msPerStep.toFixed(2)} ms/Schritt); Wartezeit 1 Bild ${waits[0]?.toFixed(1)} ms, K/2 ${waits[1]?.toFixed(1)} ms, K ${waits[2]?.toFixed(1)} ms`,
    );
    // Neuberechnung kostet nicht mehr als der Lauf selbst (≤ 2 × Bildbudget je Bild, großzügig)
    expect(waits[2]).toBeLessThan(K * 24 + 100);
    solver.destroy();
  }, 300_000);
});
