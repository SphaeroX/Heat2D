import { describe, expect, it } from "vitest";
import { DiffusionField } from "../../../../src/sim/gpu/diffusion-field";
import { createGpuContext } from "../../../../src/sim/gpu/gpu-context";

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
    // Ressourcen neu erzeugen und rechnen
    const f = DiffusionField.create(dev, { nx: 8, ny: 8, alpha: 0.25 });
    const init = new Float32Array(64);
    init[27] = 4;
    f.upload(init);
    f.step(1);
    const out = await f.read();
    expect(out[27]).toBeCloseTo(0, 6);
    expect(out[26]).toBeCloseTo(1, 6);
    f.destroy();
    ctx.dispose();
  });
});
