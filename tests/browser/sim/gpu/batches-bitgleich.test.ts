// Task_66: Die Bildschleife rechnet in Batches unabhängig vom Bild (bis zu zwei Aufträge unterwegs, Profiler-Stufe
// „total“ als Reglergröße). Orakel: N Teilschritte in einem Auftrag ohne Profiler. Dieselben N Teilschritte in
// k Aufträgen ungleicher Größe, nacheinander übermittelt, ohne auf die GPU zu warten (zwei unterwegs) und mit
// Profiler „total“ am Löser, müssen bitgleich sein – Leitung (RKL2, implizit), Strömung, gekoppelt, gekoppelt mit
// Skalaren, Einlass/Auslass mit Auftrieb. Software-Adapter: Beträge < 10⁻¹² zählen als 0 (SwiftShader rechnet den
// Skalarpass bei Werten um 10⁻¹⁶ nicht reproduzierbar, Task_64).
import { describe, expect, it } from "vitest";
import { summarizeAdapter } from "../../../../src/sim/gpu/detect";
import { GpuProfiler } from "../../../../src/sim/gpu/profiler";
import type { AccuracyMode } from "../../../../src/sim/modes";
import { requireDevice } from "../../helpers/gpu";
import { BITGLEICH_SCENES, buildProfileRig, type ProfileSceneKind } from "../../helpers/profile-scenes";

const NX = 80;
const NY = 64;
/** ungleiche Batches, Summe 40 */
const BATCHES = [7, 13, 1, 19];

const SCENES: [ProfileSceneKind, AccuracyMode][] = [...BITGLEICH_SCENES, ["zuluft", "interactive"]];

describe("N Teilschritte in einem Auftrag = N Teilschritte in k Batches (Task_66)", () => {
  for (const [kind, mode] of SCENES) {
    it(`${kind} (${mode})`, async () => {
      const { device, adapter } = await requireDevice();
      const floor = summarizeAdapter(adapter).isFallback ? 1e-12 : 0;
      const N = BATCHES.reduce((a, b) => a + b, 0);
      // Orakel: ein Auftrag, kein Profiler
      const ref = buildProfileRig(device, kind, NX, NY, mode);
      const enc = device.createCommandEncoder();
      ref.encode(enc, N);
      device.queue.submit([enc.finish()]);
      const a = await ref.read();
      ref.destroy();
      // Batches: Profiler „total“ nur während des Kodierens am Löser (wie die Laufzeit), zwei Aufträge unterwegs
      const rig = buildProfileRig(device, kind, NX, NY, mode);
      const prof = new GpuProfiler(device, { level: "total" });
      const done: Promise<unknown>[] = [];
      for (const n of BATCHES) {
        if (done.length >= 2) await done.shift();
        const e = device.createCommandEncoder();
        rig.target.profiler = prof;
        rig.encode(e, n);
        rig.target.profiler = null;
        prof.endFrame(e);
        device.queue.submit([e.finish()]);
        done.push(prof.read());
      }
      await Promise.all(done);
      const b = await rig.read();
      rig.destroy();
      prof.destroy();
      expect(b.length).toBe(a.length);
      for (let f = 0; f < a.length; f++) {
        const x = a[f] as Float64Array;
        const y = b[f] as Float64Array;
        expect(x.every(Number.isFinite)).toBe(true);
        expect(x.some((v) => v !== 0)).toBe(true);
        let diff = 0;
        for (let p = 0; p < x.length; p++) {
          const u = Math.abs(x[p] as number) < floor ? 0 : (x[p] as number);
          const v = Math.abs(y[p] as number) < floor ? 0 : (y[p] as number);
          if (!Object.is(u, v)) diff++;
        }
        expect(diff, `${kind}: Feld ${f} abweichende Zellen`).toBe(0);
      }
      device.destroy();
    }, 60_000);
  }
});
