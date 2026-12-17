// Task_64: GPU-Profiler (`src/sim/gpu/profiler.ts`). Prüft: Feature-Anforderung im GpuContext, Profilmodus an ⇒
// Felder bitgleich zum Profilmodus aus (nur die Pass-Aufteilung ändert sich), Dispatch-Zähler gegen eine
// unabhängige Handzählung (Aufarbeitung docs/research/Task_64-performance.md: ≈ 660 bei 512² Interaktiv),
// Summe der Phasenzeiten innerhalb 10 % der Gesamt-GPU-Zeit, Rückfall auf die Wanduhr ohne Feature.
import { describe, expect, it } from "vitest";
import { detectWebGpu } from "../../../../src/sim/gpu/detect";
import { createGpuContext } from "../../../../src/sim/gpu/gpu-context";
import { GpuProfiler, type ProfileFrame, type ProfileLevel } from "../../../../src/sim/gpu/profiler";
import { MODES } from "../../../../src/sim/modes";
import { requireDevice } from "../../helpers/gpu";
import { BITGLEICH_SCENES, buildProfileRig, hashFields, type ProfileRig } from "../../helpers/profile-scenes";

/** Device mit `timestamp-query`, falls der Adapter es kann. */
async function timestampDevice(): Promise<{ device: GPUDevice; timestamps: boolean; fallback: boolean }> {
  const det = await detectWebGpu(navigator);
  if (det.kind !== "ok") throw new Error(`Kein WebGPU-Adapter im Test-Browser: ${det.kind}`);
  const timestamps = det.adapter.features.has("timestamp-query");
  const device = await det.adapter.requestDevice({
    requiredFeatures: timestamps ? ["timestamp-query"] : [],
  });
  return { device, timestamps, fallback: det.summary.isFallback };
}

/** `frames` Bilder zu je `perFrame` Teilschritten mit Profiler; Rückgabe aller Bilder. */
async function profileRun(
  device: GPUDevice,
  rig: ProfileRig,
  profiler: GpuProfiler,
  frames: number,
  perFrame: number,
): Promise<ProfileFrame[]> {
  rig.target.profiler = profiler;
  const out: ProfileFrame[] = [];
  for (let f = 0; f < frames; f++) {
    const enc = device.createCommandEncoder();
    rig.encode(enc, perFrame);
    profiler.endFrame(enc);
    device.queue.submit([enc.finish()]);
    out.push(await profiler.read());
  }
  return out;
}

// --- Handzählung (unabhängig vom Code: nur die Struktur des MGPCG aus docs/research/Task_11 und Task_13) ---
function levelsOf(n: number): number {
  let l = 1;
  let m = n;
  while (m > 1) {
    m = Math.ceil(m / 2);
    l++;
  }
  return l;
}
/** erste Ebene mit beiden Seiten ≤ 32 (Grobebenen in einer Workgroup) bei quadratischem Gitter n² */
function coarseStart(n: number): number {
  let l = 0;
  let m = n;
  while (m > 32) {
    m = Math.ceil(m / 2);
    l++;
  }
  return l;
}
// Stand Task_64 (vor der Dispatch-Diät): Nullsetzen + je Ebene 2·2·Durchläufe RBGS + Restriktion + Prolongation,
// gröbste Ebene ohne beides: vCycle = 1 + (L − 1)·(4·sweeps + 2) + 4·sweeps → 512²: 99, Teilschritt Kanal 660.
// Stand Task_65 (Entscheidung per Delegation, Task_64/65): kein Nullsetzen (erster Halbschritt liest x nicht), je
// Ebene oberhalb der Grobebenen 2·2·Durchläufe RBGS + Restriktion + Prolongation, alle Ebenen ≤ 32² in EINEM
// Dispatch → vCycle = c·(4·sweeps + 2) + 1 mit c = Anzahl Ebenen > 32² → 512²: 4·10 + 1 = 41, Teilschritt 312.
/** V-Zyklus bei quadratischem Gitter n² (Stand Task_65) */
const vCycle = (n: number, sweeps: number) => coarseStart(n) * (4 * sweeps + 2) + 1;
// Stand Task_70 (Entscheidung per Delegation: der Task verlangt das Falten von Reduktionen und Mittelwertabzug, das
// die Dispatch-Struktur ändert; die Zählung bleibt exakt): Beginn = kompakten Operator vorbereiten und x nullen (1,
// ersetzt das Nullsetzen), Residuum, ‖b‖ (2), V-Zyklus, r·z samt Skalarschritt (2), p (1); Iteration = A p samt
// Teilsummen p·q (1), Endsumme samt α (1), x/r (1), V-Zyklus, r·z samt β (2), p (1); Abschluss = Residuum,
// V-Zyklus, r·z (2), Σ diag x² samt Status (2); Deflation = Σ r (2), Σ Senke samt γ (2), Korrektur (1); Statistik =
// max |x| samt Ampel (2). Strömung: Divergenz samt Teilsummen von b (1); singulär + Endsumme, b − b̄, Σ φ (2),
// Endsumme (φ − φ̄ rechnet die Korrektur) = + 4 statt + 6. → 512² Kanal Interaktiv 296 statt 312.
/** Druck-MGPCG mit `it` Iterationen: Beginn, Iterationen, Abschluss, Deflation, Statistik (Stand Task_70) */
function pressureSolve(n: number, sweeps: number, it: number): number {
  const V = vCycle(n, sweeps);
  const begin = 1 + 1 + 2 + V + 2 + 1;
  const iter = 1 + 1 + 1 + V + 2 + 1;
  const finish = 1 + V + 2 + 2;
  return begin + it * iter + finish + (2 + 2 + 1) + 2;
}
/** Strömungsteilschritt: CFL (2), Stufen (2), Divergenz, Druck, Korrektur, Uhr; singulär +4 (Mittelwerte, Task_70) */
const flowSubstep = (n: number, it: number, singular: boolean) =>
  2 + 2 + 1 + pressureSolve(n, 2, it) + 1 + 1 + (singular ? 4 : 0);

describe("GPU-Profiler (Task_64)", () => {
  it("GpuContext fordert timestamp-query an, wenn der Adapter es hat", async () => {
    const det = await detectWebGpu(navigator);
    if (det.kind !== "ok") throw new Error("kein Adapter");
    const ctx = await createGpuContext(navigator);
    if (ctx.kind !== "ok") throw new Error(ctx.kind);
    expect(ctx.device.features.has("timestamp-query")).toBe(det.adapter.features.has("timestamp-query"));
    ctx.dispose();
  });

  it("Profilmodus an (Phasen, Gesamt): Felder bitgleich zum Profilmodus aus", async () => {
    const { device, fallback } = await timestampDevice();
    const floor = fallback ? 1e-12 : 0;
    for (const [kind, mode] of BITGLEICH_SCENES) {
      const hashes: string[] = [];
      for (const level of [null, "phases", "total"] as (ProfileLevel | null)[]) {
        const rig = buildProfileRig(device, kind, 80, 64, mode);
        const profiler = level ? new GpuProfiler(device, { level }) : null;
        rig.target.profiler = profiler;
        for (let done = 0; done < 40; done += 10) {
          const enc = device.createCommandEncoder();
          rig.encode(enc, 10);
          profiler?.endFrame(enc);
          device.queue.submit([enc.finish()]);
          if (profiler) await profiler.read();
        }
        hashes.push(await hashFields(await rig.read(), floor));
        profiler?.destroy();
        rig.destroy();
      }
      expect(hashes[1], `${kind} Phasen`).toBe(hashes[0]);
      expect(hashes[2], `${kind} Gesamt`).toBe(hashes[0]);
    }
    device.destroy();
  }, 240_000);

  it("Dispatch-Zähler = tatsächliche dispatchWorkgroups-Aufrufe ohne Profiler (alle Szenen)", async () => {
    // unabhängig von der Struktur der Löser: zählt die echten Aufrufe am Pass-Encoder (Profilmodus aus)
    const { device } = await timestampDevice();
    const proto = GPUComputePassEncoder.prototype;
    const original = proto.dispatchWorkgroups;
    let calls = 0;
    try {
      for (const [kind, mode] of BITGLEICH_SCENES) {
        const rig = buildProfileRig(device, kind, 80, 64, mode);
        const warm = device.createCommandEncoder();
        rig.encode(warm, 1); // Neuaufbau, Sanieren
        device.queue.submit([warm.finish()]);
        calls = 0;
        proto.dispatchWorkgroups = function (this: GPUComputePassEncoder, x: number, y?: number, z?: number) {
          calls++;
          original.call(this, x, y, z);
        };
        const enc = device.createCommandEncoder();
        rig.encode(enc, 3);
        device.queue.submit([enc.finish()]);
        proto.dispatchWorkgroups = original;
        const off = calls;
        const profiler = new GpuProfiler(device, { level: "phases", capacity: 2048 });
        const [f] = await profileRun(device, rig, profiler, 1, 3);
        expect(f?.dispatches, kind).toBe(off);
        expect(off, kind).toBeGreaterThan(0);
        profiler.destroy();
        rig.destroy();
      }
    } finally {
      proto.dispatchWorkgroups = original;
    }
    device.destroy();
  }, 120_000);

  // Stand Task_65: Pass-Struktur nach der Dispatch-Diät (vorher „Interaktiv ≈ 660“, Herleitung oben bei vCycle)
  it("Dispatch-Zähler je Teilschritt 512² = Handzählung (Interaktiv 296, Stand Task_70)", async () => {
    const { device } = await timestampDevice();
    const n = 512;
    const L = levelsOf(n);
    const lc = coarseStart(n);
    const it = MODES.interactive.flow.pressureIterations;
    const per = async (kind: Parameters<typeof buildProfileRig>[1], mode: "interactive" | "accurate") => {
      const rig = buildProfileRig(device, kind, n, n, mode);
      const profiler = new GpuProfiler(device, { level: "phases", capacity: 2048 });
      const [, f] = await profileRun(device, rig, profiler, 2, 2); // Bild 1 mit Neuaufbau verwerfen
      profiler.destroy();
      rig.destroy();
      return f as ProfileFrame;
    };
    const kanal = await per("kanal", "interactive");
    expect(kanal.dispatches / 2).toBe(flowSubstep(n, it, false));
    expect(flowSubstep(n, it, false)).toBe(296); // Stand Task_64: 660, Task_65: 312
    // Ebenen ≤ 32² (Phase der ersten Grobebene): ein Dispatch je V-Zyklus, 2 + it V-Zyklen je Lösevorgang;
    // gröbere Ebenen haben keine eigenen Dispatches mehr (Stand Task_64: gröbste Ebene 8 RBGS je V-Zyklus)
    expect(lc).toBe(4);
    expect(kanal.phases[`mg-L${lc}`]?.dispatches).toBe(2 * (it + 2));
    for (let l = lc + 1; l < L; l++) expect(kanal.phases[`mg-L${l}`], `mg-L${l}`).toBeUndefined();
    const box = await per("stroemung", "interactive");
    expect(box.dispatches / 2).toBe(flowSubstep(n, it, true));
    const acc = await per("kanal", "accurate");
    expect(acc.dispatches / 2).toBe(flowSubstep(n, MODES.accurate.flow.pressureIterations, false));
    // gekoppelt (geschlossener Kasten, singulär): + Auftrieb, Flächenflüsse, 2 × (Advektion + Wärmestufe)
    const cpl = await per("gekoppelt", "interactive");
    expect(cpl.dispatches / 2).toBe(flowSubstep(n, it, true) + 1 + 1 + 2 * 2);
    // zwei Skalare: je 2 Heun-Stufen
    const sc = await per("skalare", "interactive");
    expect(sc.dispatches / 2).toBe(flowSubstep(n, it, true) + 6 + 2 * 2);
    // Leitung RKL2 Interaktiv: s = 10 Stufen je Schritt (27·Δt_pos), ein Dispatch je Stufe
    const heat = await per("leitung", "interactive");
    expect(heat.dispatches / 2).toBe(10);
    device.destroy();
  }, 120_000);

  it("Summe der Phasenzeiten innerhalb 10 % der Gesamt-GPU-Zeit (bzw. Wanduhr ohne Feature)", async () => {
    const { device, timestamps } = await timestampDevice();
    const rig = buildProfileRig(device, "skalare", 256, 256, "interactive");
    const profiler = new GpuProfiler(device, { level: "phases", capacity: 2048 });
    expect(profiler.timestamps).toBe(timestamps);
    const frames = (await profileRun(device, rig, profiler, 6, 3)).slice(1);
    for (const f of frames) {
      expect(f.passes).toBeGreaterThan(50);
      expect(f.untimed).toBe(0);
      if (timestamps) {
        expect(f.source).toBe("timestamp");
        expect(f.totalMs).toBeGreaterThan(0);
        expect(f.phaseSumMs).toBeLessThanOrEqual(f.totalMs * 1.0001);
        expect(f.phaseSumMs).toBeGreaterThanOrEqual(0.9 * f.totalMs);
        for (const name of [
          "dt",
          "stufen",
          "divergenz",
          "mg-L0",
          "cg-vektor",
          "reduktion",
          "waerme",
          "skalare",
        ])
          expect(f.phases[name]?.ms, name).toBeGreaterThan(0);
      } else {
        expect(f.source).toBe("wall");
      }
    }
    profiler.destroy();
    rig.destroy();
    device.destroy();
  }, 120_000);

  it("ohne Feature: Rückfall auf die Wanduhr mit Kennzeichnung, Dispatches weiter gezählt", async () => {
    const { device } = await requireDevice(); // Device ohne timestamp-query
    expect(device.features.has("timestamp-query")).toBe(false);
    const rig = buildProfileRig(device, "kanal", 128, 64, "interactive");
    const profiler = new GpuProfiler(device, { level: "phases" });
    expect(profiler.timestamps).toBe(false);
    const [, f] = await profileRun(device, rig, profiler, 2, 2);
    expect(f?.source).toBe("wall");
    expect(f?.totalMs).toBeGreaterThan(0);
    expect(f?.dispatches).toBe(2 * flowSubstep(128, MODES.interactive.flow.pressureIterations, false));
    expect(Number.isNaN(f?.phases["mg-L0"]?.ms)).toBe(true);
    expect(f?.phases["mg-L0"]?.dispatches).toBeGreaterThan(0);
    profiler.destroy();
    rig.destroy();
    device.destroy();
  }, 60_000);

  it("Kapazität überschritten: weitere Pässe ohne Zeitstempel, gezählt als `untimed`", async () => {
    const { device, timestamps } = await timestampDevice();
    const rig = buildProfileRig(device, "kanal", 64, 64, "interactive");
    const profiler = new GpuProfiler(device, { level: "phases", capacity: 8 });
    const [, f] = await profileRun(device, rig, profiler, 2, 1);
    if (timestamps) {
      expect(f?.untimed).toBe((f?.passes ?? 0) - 8);
      expect(f?.untimed).toBeGreaterThan(0);
    }
    expect(f?.dispatches).toBe(flowSubstep(64, MODES.interactive.flow.pressureIterations, false));
    profiler.destroy();
    rig.destroy();
    device.destroy();
  }, 60_000);
});
