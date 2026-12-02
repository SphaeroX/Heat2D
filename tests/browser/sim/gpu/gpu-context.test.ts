import { describe, expect, it } from "vitest";
import { createGpuContext } from "../../../../src/sim/gpu/gpu-context";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { createProblem } from "../../../../src/sim/ref/problem";

describe("GPU-Kontext auf echter GPU", () => {
  it("liefert Device und Adapter-Zusammenfassung", async () => {
    const ctx = await createGpuContext(navigator);
    if (ctx.kind !== "ok") throw new Error(`Kein WebGPU-Adapter: ${ctx.kind}`);
    console.log(`[gpu] Adapter: ${JSON.stringify(ctx.summary)}`);
    expect(ctx.summary.limits.maxStorageBufferBindingSize).toBeGreaterThanOrEqual(1024 * 1024 * 4);
    ctx.dispose();
  });

  it("baut nach Geräteverlust ein neues, funktionsfähiges Device auf", async () => {
    const ctx = await createGpuContext(navigator);
    if (ctx.kind !== "ok") throw new Error(`Kein WebGPU-Adapter: ${ctx.kind}`);
    const first = ctx.device;
    const restored = new Promise<GPUDevice>((r) => ctx.onRestored(r));
    let lost = false;
    ctx.onLost(() => {
      lost = true;
    });
    first.destroy(); // simuliert den Verlust (nicht über dispose)
    const dev = await restored;
    expect(lost).toBe(true);
    expect(dev).not.toBe(first);
    // Ressourcen neu erzeugen und rechnen: ein expliziter Schritt bei Δt_pos = Cap/(4G) (homogen,
    // adiabat) gibt den Fleck vollständig zu gleichen Teilen an die vier Nachbarn ab
    const pr = createProblem({ nx: 8, ny: 8, dx: 1e-3, dy: 1e-3, k: 1, rhoCp: 1e6 });
    const f = GpuHeatSolver.create(dev, pr, { tRef: 0 });
    const init = new Float64Array(64);
    init[27] = 4;
    f.setTemperature(init);
    f.setTimeStep(f.dtPos, "explicit");
    f.step(1);
    const out = await f.readTemperature();
    expect(out[27]).toBeCloseTo(0, 6);
    expect(out[26]).toBeCloseTo(1, 6);
    f.destroy();
    ctx.dispose();
  });
});
