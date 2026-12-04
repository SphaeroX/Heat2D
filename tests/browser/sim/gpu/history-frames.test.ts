import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import {
  GpuHistory,
  type HeatReplayFrame,
  replayHeatFrames,
  type StateRegion,
} from "../../../../src/sim/gpu/history";
import { blockMean } from "../../../../src/sim/history/journal";
import { createProblem } from "../../../../src/sim/ref/problem";
import { requireDevice } from "../../helpers/gpu";

// Task_43, Löserebene: exakte Zwischenpositionen auf der GPU. Orakel ist der ununterbrochene Lauf derselben
// Kernel mit derselben Bildfolge (wechselnde Schrittzahl und Zeitschritt, wie beim Kürzen vor einer Grenze):
// Schlüssel sichern, weiterrechnen, dann jedes Bild k durch Zurücksetzen + `replayHeatFrames` – Rohpuffer
// byteweise gleich, Zeit und Schrittzahl gleich. Vorschaubild: Platz-Ausschnitt zurückgelesen = Blockmittel
// des Feldes (f32-Genauigkeit).

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

async function raw(regions: readonly StateRegion[]): Promise<Uint8Array> {
  const size = regions.reduce((s, r) => s + r.size, 0);
  const st = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const enc = device.createCommandEncoder();
  let o = 0;
  for (const r of regions) {
    enc.copyBufferToBuffer(r.buffer, r.offset, st, o, r.size);
    o += r.size;
  }
  device.queue.submit([enc.finish()]);
  await st.mapAsync(GPUMapMode.READ);
  const out = new Uint8Array(st.getMappedRange().slice(0));
  st.unmap();
  st.destroy();
  return out;
}

function heat() {
  const pr = createProblem({ nx: 48, ny: 32, dx: 1e-3, dy: 1e-3, k: 1, rhoCp: 1e6 });
  pr.bc.west = { type: "dirichlet", T: 360 };
  pr.bc.east = { type: "robin", h: 20, Tinf: 290 };
  const s = GpuHeatSolver.create(device, pr, { tRef: 300 });
  s.setTemperature(Float64Array.from({ length: 48 * 32 }, (_, p) => 300 + 10 * Math.sin(p * 0.37)));
  return s;
}

describe("GPU-Verlauf Stufe 2, Löserebene", () => {
  for (const dtBase of [0.2, 4]) {
    it(`Zwischenbilder bitgleich (Δt ${dtBase} s, ${dtBase > 0.3 ? "RKL2" : "explizit"}, Δt-Wechsel)`, async () => {
      const frames: HeatReplayFrame[] = [3, 2, 1, 4, 2, 5].map((steps, i) => ({
        steps,
        dt: i === 2 ? dtBase * 0.37 : dtBase,
      }));
      // Orakel: ununterbrochener Lauf, Zustand nach jedem Bild
      const a = heat();
      const want: { raw: Uint8Array; time: number; steps: number }[] = [];
      for (const f of frames) {
        replayHeatFrames(device, a, [f]);
        want.push({ raw: await raw(a.stateRegions()), time: a.time, steps: a.stepCount });
      }
      // Lauf mit Schlüssel nach Bild 0, dann alle Bilder; Zwischenpositionen durch Neuberechnung
      const b = heat();
      replayHeatFrames(device, b, frames.slice(0, 1));
      const hist = new GpuHistory(device, b.stateBytes(), 4);
      let enc = device.createCommandEncoder();
      hist.encodeCapture(enc, 0, b.stateRegions());
      device.queue.submit([enc.finish()]);
      const cpu = b.captureCpuState();
      const bal = await b.captureBalance();
      replayHeatFrames(device, b, frames.slice(1));
      for (let k = frames.length - 1; k >= 0; k--) {
        enc = device.createCommandEncoder();
        hist.encodeRestore(enc, 0, b.stateRegions());
        device.queue.submit([enc.finish()]);
        b.restoreState(cpu, bal);
        replayHeatFrames(device, b, frames.slice(1, k + 1));
        const w = want[k] as (typeof want)[number];
        expect(b.stepCount, `Bild ${k}`).toBe(w.steps);
        expect(Object.is(b.time, w.time), `Zeit ${k}`).toBe(true);
        expect(await raw(b.stateRegions()), `Bild ${k}`).toEqual(w.raw);
      }

      // Vorschaubild aus dem Platz: θ (f32) + tRef, Blockmittel wie auf der CPU
      const out = device.createBuffer({
        size: 48 * 32 * 4,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      enc = device.createCommandEncoder();
      hist.encodeCopyOut(enc, 0, 0, out, 48 * 32 * 4);
      device.queue.submit([enc.finish()]);
      await out.mapAsync(GPUMapMode.READ);
      const theta = new Float32Array(out.getMappedRange().slice(0));
      out.unmap();
      out.destroy();
      enc = device.createCommandEncoder();
      hist.encodeRestore(enc, 0, b.stateRegions());
      device.queue.submit([enc.finish()]);
      b.restoreState(cpu, bal);
      const T = await b.readTemperature();
      const th = blockMean(theta, 48, 32, 12, 300);
      const ref = blockMean(T, 48, 32, 12);
      expect(th.w).toBe(12);
      expect(th.h).toBe(8);
      for (let q = 0; q < ref.data.length; q++)
        expect(Math.abs((th.data[q] as number) - (ref.data[q] as number))).toBeLessThan(1e-3);
      expect(() => hist.encodeCopyOut(device.createCommandEncoder(), 0, 0, out, 1e9)).toThrow(RangeError);
      for (const s of [a, b]) s.destroy();
      hist.destroy();
    });
  }
});
