import { describe, expect, it } from "vitest";
import { createGpuContext } from "../../../../src/sim/gpu/gpu-context";

// Geräteverlust mit gemockten Objekten: deterministisch, ohne echte GPU.

interface FakeDevice {
  id: number;
  lost: Promise<GPUDeviceLostInfo>;
  loseNow: (reason: GPUDeviceLostReason) => void;
  destroy: () => void;
}

function fakeGpu() {
  const devices: FakeDevice[] = [];
  let id = 0;
  const adapter = {
    features: new Set<string>(),
    limits: {
      maxStorageBufferBindingSize: 1,
      maxBufferSize: 1,
      maxComputeWorkgroupSizeX: 1,
      maxComputeInvocationsPerWorkgroup: 1,
    },
    info: { vendor: "v", architecture: "a", description: "", device: "", isFallbackAdapter: false },
    requestDevice: async () => {
      let resolveLost: (i: GPUDeviceLostInfo) => void = () => {};
      const d: FakeDevice = {
        id: ++id,
        lost: new Promise((r) => {
          resolveLost = r;
        }),
        loseNow: (reason) => resolveLost({ reason, message: "test" } as GPUDeviceLostInfo),
        destroy: () => d.loseNow("destroyed"),
      };
      devices.push(d);
      return d as unknown as GPUDevice;
    },
  };
  return { devices, nav: { gpu: { requestAdapter: async () => adapter } as unknown as GPU } };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("GPU-Kontext und Geräteverlust", () => {
  it("liefert ein Device und meldet es an Abonnenten", async () => {
    const g = fakeGpu();
    const ctx = await createGpuContext(g.nav);
    expect(ctx.kind).toBe("ok");
    if (ctx.kind !== "ok") return;
    expect((ctx.device as unknown as FakeDevice).id).toBe(1);
  });

  it("ohne WebGPU kein Absturz, sondern Erkennungszustand", async () => {
    expect(await createGpuContext({})).toEqual({ kind: "unsupported" });
  });

  it("erzeugt nach Geräteverlust ein neues Device und benachrichtigt (lost → restored)", async () => {
    const g = fakeGpu();
    const ctx = await createGpuContext(g.nav);
    if (ctx.kind !== "ok") throw new Error("erwartet ok");
    const events: string[] = [];
    ctx.onLost(() => events.push("lost"));
    ctx.onRestored((d) => events.push(`restored:${(d as unknown as FakeDevice).id}`));
    g.devices[0]?.loseNow("unknown");
    await tick();
    await tick();
    expect(events).toEqual(["lost", "restored:2"]);
    expect((ctx.device as unknown as FakeDevice).id).toBe(2);

    // auch ein zweiter Verlust wird behandelt
    g.devices[1]?.loseNow("unknown");
    await tick();
    await tick();
    expect((ctx.device as unknown as FakeDevice).id).toBe(3);
  });

  it("dispose() zerstört das Device ohne Neuaufbau", async () => {
    const g = fakeGpu();
    const ctx = await createGpuContext(g.nav);
    if (ctx.kind !== "ok") throw new Error("erwartet ok");
    let restored = 0;
    ctx.onRestored(() => restored++);
    ctx.dispose();
    await tick();
    await tick();
    expect(restored).toBe(0);
    expect(g.devices.length).toBe(1);
  });
});
