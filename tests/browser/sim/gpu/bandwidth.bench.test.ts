// Task_70 (Speicherbandbreite ab 1024²): GPU-Zeit je V-Zyklus, je CG-Iteration (Druck, Hohlraum) und je
// Teilschritt (Hohlraum Interaktiv, gekoppelt) bei 512²/1024²/2048², dazu Teilschritte/s (8 Aufträge überlappt)
// und GPU-Zeit je RKL2-Schritt der reinen Leitung. Gibt Markdown-Zeilen aus (`--silent=false`); Tabelle in
// docs/architecture.md („Messwerte Speicherbandbreite (Task_70)“). Prüft das Akzeptanzkriterium des Tasks gegen
// die Ausgangswerte vor dem Umbau (RTX 4080 Laptop): V-Zyklus und CG-Iteration bei 1024²/2048² ≥ 15 % kleiner.
// Software-Adapter und andere GPUs: nur Ausgabe.
//   npx vitest run --project browser tests/browser/sim/gpu/bandwidth.bench.test.ts --silent=false
import { describe, expect, it } from "vitest";
import { detectWebGpu } from "../../../../src/sim/gpu/detect";
import type { GpuMultigrid } from "../../../../src/sim/gpu/multigrid";
import { beginComputePass, GpuProfiler } from "../../../../src/sim/gpu/profiler";
import { buildProfileRig, type ProfileRig } from "../../helpers/profile-scenes";

/** Ausgangswerte vor Task_70 (ms GPU, RTX 4080 Laptop, Mittel zweier Läufe dieses Tests) */
const BASELINE: Record<number, { vcycle: number; cgIter: number }> = {
  1024: { vcycle: 0.311, cgIter: 0.4 },
  2048: { vcycle: 3.151, cgIter: 3.867 },
};
const REFERENCE_GPU = /nvidia/i;

const fmt = (x: number, d = 3) => x.toFixed(d).replace(".", ",");

/** GPU-Zeit (ms) eines Passes mit `body`, gemittelt über Bilder bis ≥ minMs (erstes Bild verworfen). */
async function timePass(
  device: GPUDevice,
  profiler: GpuProfiler,
  body: (pass: GPUComputePassEncoder) => void,
  pre: ((enc: GPUCommandEncoder) => void) | null,
  minMs: number,
): Promise<number> {
  let total = 0;
  let frames = 0;
  for (let f = 0; f < 80 && (f < 6 || total < minMs); f++) {
    const enc = device.createCommandEncoder();
    pre?.(enc);
    const pass = beginComputePass(enc, "bench", profiler);
    body(pass);
    pass.end();
    profiler.endFrame(enc);
    device.queue.submit([enc.finish()]);
    const r = await profiler.read();
    if (f === 0) continue;
    total += r.totalMs;
    frames++;
  }
  return total / frames;
}

/** GPU-Zeit je Teilschritt (Profiler „total“) und Teilschritte/s (8 Aufträge überlappt). */
async function timeSteps(device: GPUDevice, rig: ProfileRig, perFrame: number, minMs: number) {
  const profiler = new GpuProfiler(device, { level: "total", capacity: 64 });
  rig.target.profiler = profiler;
  let total = 0;
  let steps = 0;
  for (let f = 0; f < 60 && (f < 6 || total < minMs); f++) {
    const enc = device.createCommandEncoder();
    rig.encode(enc, perFrame);
    profiler.endFrame(enc);
    device.queue.submit([enc.finish()]);
    const r = await profiler.read();
    if (f === 0) continue;
    total += r.totalMs;
    steps += perFrame;
  }
  rig.target.profiler = null;
  profiler.destroy();
  let wall = 0;
  let k = 0;
  for (let r = 0; r < 3; r++) {
    const t0 = performance.now();
    for (let f = 0; f < 8; f++) {
      const enc = device.createCommandEncoder();
      rig.encode(enc, perFrame);
      device.queue.submit([enc.finish()]);
    }
    await device.queue.onSubmittedWorkDone();
    wall += performance.now() - t0;
    k += 8 * perFrame;
  }
  return { msPerStep: total / steps, perSecond: (1000 * k) / wall };
}

describe("Speicherbandbreite (Task_70)", () => {
  it("misst V-Zyklus, CG-Iteration und Teilschritt bei 512²/1024²/2048²", async () => {
    const det = await detectWebGpu(navigator);
    if (det.kind !== "ok") throw new Error(`Kein WebGPU-Adapter: ${det.kind}`);
    const s = det.summary;
    if (!s.features.timestampQuery) throw new Error("Adapter ohne timestamp-query");
    const device = await det.adapter.requestDevice({
      requiredFeatures: ["timestamp-query"],

      requiredLimits: {
        maxStorageBufferBindingSize: det.adapter.limits.maxStorageBufferBindingSize,
        maxBufferSize: det.adapter.limits.maxBufferSize,
      },
    });
    const adapterName = `${s.vendor} / ${s.architecture} ${s.description}`;
    console.log(`[bandbreite] Adapter: ${adapterName}${s.isFallback ? " (Software)" : ""}`);
    console.log(
      "[bandbreite] | Gitter | V-Zyklus ms | CG-Iteration ms | Teilschritt Hohlraum ms | Hohlraum TS/s | Teilschritt gekoppelt ms | gekoppelt TS/s | RKL2-Schritt Leitung ms |",
    );
    const sizes = s.isFallback ? [128] : [512, 1024, 2048];
    const results: Record<number, { vcycle: number; cgIter: number }> = {};
    for (const n of sizes) {
      const minMs = 300;
      // Druck-Mehrgitter des Hohlraums (echter Operator samt Grobebenen nach drei Teilschritten)
      const rig = buildProfileRig(device, "stroemung", n, n, "interactive");
      {
        const enc = device.createCommandEncoder();
        rig.encode(enc, 3);
        device.queue.submit([enc.finish()]);
      }
      const mg = (rig.target as unknown as { mg: GpuMultigrid }).mg;
      const profiler = new GpuProfiler(device, { level: "total", capacity: 64 });
      const reps = n >= 2048 ? 4 : 16;
      const vc =
        (await timePass(
          device,
          profiler,
          (p) => {
            for (let k = 0; k < reps; k++) mg.encodeVCycle(p, 0);
          },
          null,
          minMs,
        )) / reps;
      // CG-Iterationen ohne Abbruch (Toleranz 0), Beginn je Bild in einem eigenen, ungemessenen Pass
      mg.setParams(0, 0, 0);
      const iters = n >= 2048 ? 2 : 6;
      const cg =
        (await timePass(
          device,
          profiler,
          (p) => mg.encodeIterations(p, 0, iters),
          (enc) => {
            const pass = enc.beginComputePass();
            mg.encodeBegin(pass, 0);
            pass.end();
          },
          minMs,
        )) / iters;
      profiler.destroy();
      rig.destroy();
      // Teilschritte: Hohlraum (frischer Löser, Toleranz wie im Modus), gekoppelt, Leitung
      const perFrame = n >= 2048 ? 2 : 4;
      const cav = buildProfileRig(device, "stroemung", n, n, "interactive");
      const tc = await timeSteps(device, cav, perFrame, minMs);
      cav.destroy();
      const cpl = buildProfileRig(device, "gekoppelt", n, n, "interactive");
      const tk = await timeSteps(device, cpl, perFrame, minMs);
      cpl.destroy();
      const heat = buildProfileRig(device, "leitung", n, n, "interactive");
      const th = await timeSteps(device, heat, 20, minMs);
      heat.destroy();
      results[n] = { vcycle: vc, cgIter: cg };
      console.log(
        `[bandbreite] | ${n}² | ${fmt(vc)} | ${fmt(cg)} | ${fmt(tc.msPerStep)} | ${fmt(tc.perSecond, 0)} | ${fmt(tk.msPerStep)} | ${fmt(tk.perSecond, 0)} | ${fmt(th.msPerStep, 4)} |`,
      );
      for (const x of [vc, cg, tc.msPerStep, tk.msPerStep, th.msPerStep]) expect(x).toBeGreaterThan(0);
    }
    device.destroy();
    // Akzeptanz Task_70: nur auf der Referenz-GPU und nur, wenn die Ausgangswerte eingetragen sind
    if (s.isFallback || !REFERENCE_GPU.test(adapterName)) return;
    for (const n of [1024, 2048]) {
      const b = BASELINE[n];
      const r = results[n];
      if (!b || !r || !Number.isFinite(b.vcycle)) continue;
      expect(r.vcycle, `V-Zyklus ${n}²`).toBeLessThanOrEqual(0.85 * b.vcycle);
      expect(r.cgIter, `CG-Iteration ${n}²`).toBeLessThanOrEqual(0.85 * b.cgIter);
    }
  }, 900_000);
});
