// Task_64: Messmatrix der Performance-Serie – GPU-Zeit je Phase (timestamp-query) und Dispatches je Teilschritt für
// 256²/512²/1024²/2048² × Interaktiv/Genau × Leitung/Strömung/gekoppelt/mit Skalaren. Gibt Markdown-Zeilen aus
// (`--silent=false`); Tabelle in docs/architecture.md („Messwerte GPU-Zeit je Phase“). Prüft nur Plausibilität:
// Summe der Phasenzeiten innerhalb 10 % der Gesamt-GPU-Zeit. Software-Adapter: nur 128², Interaktiv.
//   npx vitest run --project browser tests/browser/sim/gpu/profile-matrix.bench.test.ts --silent=false
import { describe, expect, it } from "vitest";
import { detectWebGpu } from "../../../../src/sim/gpu/detect";
import { GpuProfiler, type ProfileLevel } from "../../../../src/sim/gpu/profiler";
import type { AccuracyMode } from "../../../../src/sim/modes";
import { buildProfileRig, type ProfileRig, type ProfileSceneKind } from "../../helpers/profile-scenes";

interface Agg {
  substeps: number;
  totalMs: number;
  phaseSumMs: number;
  dispatches: number;
  passes: number;
  phases: Map<string, { ms: number; dispatches: number }>;
}

/** Bilder zu je `perFrame` Teilschritten, bis ≥ `minMs` GPU-Zeit (mind. 5, höchstens 60 Bilder). */
async function measure(
  device: GPUDevice,
  rig: ProfileRig,
  level: ProfileLevel,
  perFrame: number,
  minMs: number,
): Promise<Agg> {
  const profiler = new GpuProfiler(device, { level, capacity: 2048 });
  rig.target.profiler = profiler;
  const agg: Agg = { substeps: 0, totalMs: 0, phaseSumMs: 0, dispatches: 0, passes: 0, phases: new Map() };
  for (let f = 0; f < 60 && (f < 6 || agg.totalMs < minMs); f++) {
    const enc = device.createCommandEncoder();
    rig.encode(enc, perFrame);
    profiler.endFrame(enc);
    device.queue.submit([enc.finish()]);
    const r = await profiler.read();
    if (f === 0) continue; // Aufwärmen (Neuaufbau, Pipeline-Caches)
    expect(r.untimed).toBe(0);
    agg.substeps += perFrame;
    agg.totalMs += r.totalMs;
    agg.phaseSumMs += r.phaseSumMs;
    agg.dispatches += r.dispatches;
    agg.passes += r.passes;
    for (const [name, s] of Object.entries(r.phases)) {
      const a = agg.phases.get(name) ?? { ms: 0, dispatches: 0 };
      a.ms += s.ms;
      a.dispatches += s.dispatches;
      agg.phases.set(name, a);
    }
  }
  rig.target.profiler = null;
  profiler.destroy();
  return agg;
}

/**
 * Profilmodus aus: CPU-Zeit für Kodieren + Übermitteln und Wanduhr bis `onSubmittedWorkDone` je Teilschritt (ein
 * Auftrag je Bild, synchron wie `flow-rate.bench`).
 */
async function measureOff(device: GPUDevice, rig: ProfileRig, perFrame: number, minMs: number) {
  let cpu = 0;
  let wall = 0;
  let k = 0;
  for (let f = 0; f < 60 && (f < 6 || wall < minMs); f++) {
    const t0 = performance.now();
    const enc = device.createCommandEncoder();
    rig.encode(enc, perFrame);
    device.queue.submit([enc.finish()]);
    const t1 = performance.now();
    await device.queue.onSubmittedWorkDone();
    const t2 = performance.now();
    if (f === 0) continue;
    cpu += t1 - t0;
    wall += t2 - t0;
    k += perFrame;
  }
  // überlappt: 8 Aufträge hintereinander übermitteln, einmal warten (Durchsatz ohne Synchronisation je Bild)
  let pipe = 0;
  let kp = 0;
  for (let r = 0; r < 3; r++) {
    const t0 = performance.now();
    for (let f = 0; f < 8; f++) {
      const enc = device.createCommandEncoder();
      rig.encode(enc, perFrame);
      device.queue.submit([enc.finish()]);
    }
    await device.queue.onSubmittedWorkDone();
    pipe += performance.now() - t0;
    kp += 8 * perFrame;
  }
  return { cpuMs: cpu / k, wallMs: wall / k, pipeMs: pipe / kp };
}

const fmt = (x: number, d = 3) => x.toFixed(d).replace(".", ",");

describe("Messmatrix GPU-Zeit je Phase (Task_64)", () => {
  it("misst die Matrix und prüft Σ Phasen ≈ Gesamt", async () => {
    const det = await detectWebGpu(navigator);
    if (det.kind !== "ok") throw new Error(`Kein WebGPU-Adapter: ${det.kind}`);
    const s = det.summary;
    if (!s.features.timestampQuery) throw new Error("Adapter ohne timestamp-query: Messmatrix nicht möglich");
    const device = await det.adapter.requestDevice({
      requiredFeatures: ["timestamp-query"],
      requiredLimits: {
        maxStorageBufferBindingSize: det.adapter.limits.maxStorageBufferBindingSize,
        maxBufferSize: det.adapter.limits.maxBufferSize,
      },
    });
    console.log(
      `[profile] Adapter: ${s.vendor} / ${s.architecture} ${s.description}${s.isFallback ? " (Software)" : ""}`,
    );
    const sizes = s.isFallback ? [128] : [256, 512, 1024, 2048];
    const modes: AccuracyMode[] = s.isFallback ? ["interactive"] : ["interactive", "accurate"];
    const scenes: ProfileSceneKind[] = ["leitung", "stroemung", "gekoppelt", "skalare"];
    console.log(
      "[profile] | Szene | Gitter | Modus | Dispatches/TS | GPU ms/TS (Phasen) | GPU ms/TS (ungeteilt) | CPU ms/TS (Kodieren) | Wanduhr ms/TS (je Bild warten) | Wanduhr ms/TS (überlappt) | GPU µs/Dispatch | Grobebenen ≤ 16²: µs/Dispatch | Anteil Druck |",
    );
    for (const scene of scenes) {
      for (const n of sizes) {
        for (const mode of modes) {
          const rig = buildProfileRig(device, scene, n, n, mode);
          const heat = scene === "leitung";
          const perFrame = heat ? 20 : n >= 2048 ? 2 : 4;
          const ph = await measure(device, rig, "phases", perFrame, 400);
          const tot = await measure(device, rig, "total", perFrame, 400);
          const off = await measureOff(device, rig, perFrame, 400);
          rig.destroy();
          const k = ph.substeps;
          const msTs = ph.totalMs / k;
          const ratio = ph.phaseSumMs / ph.totalMs;
          // Grobebenen: Ebene l hat ⌈n/2^l⌉ Zellen je Seite; ≤ 16 ⇒ fast keine Arbeit, Zeit ≈ Fixkosten
          let coarseMs = 0;
          let coarseD = 0;
          let pressureMs = 0;
          for (const [name, a] of ph.phases) {
            const m = /^mg-L(\d+)$/.exec(name);
            if (m || name === "cg-vektor" || name === "reduktion") pressureMs += a.ms;
            if (m && Math.ceil(n / 2 ** Number(m[1])) <= 16) {
              coarseMs += a.ms;
              coarseD += a.dispatches;
            }
          }
          console.log(
            `[profile] | ${scene} | ${n}² | ${mode === "interactive" ? "Interaktiv" : "Genau"} | ${fmt(ph.dispatches / k, 0)} | ${fmt(msTs)} | ${fmt(tot.totalMs / tot.substeps)} | ${fmt(off.cpuMs)} | ${fmt(off.wallMs)} | ${fmt(off.pipeMs)} | ${fmt((1000 * ph.totalMs) / ph.dispatches, 2)} | ${coarseD > 0 ? fmt((1000 * coarseMs) / coarseD, 2) : "–"} | ${heat ? "–" : `${fmt((100 * pressureMs) / ph.phaseSumMs, 0)} %`} |`,
          );
          const parts = [...ph.phases]
            .sort((a, b) => b[1].ms - a[1].ms)
            .map(([name, a]) => `${name} ${fmt(a.ms / k)} ms/${fmt(a.dispatches / k, 0)}`);
          console.log(
            `[profile]   Phasen ${scene} ${n}² ${mode}: ${parts.join("; ")} (Σ/Gesamt ${fmt(ratio)})`,
          );
          expect(ratio).toBeGreaterThanOrEqual(0.9);
          expect(ratio).toBeLessThanOrEqual(1.0001);
        }
      }
    }
    device.destroy();
  }, 900_000);
});
