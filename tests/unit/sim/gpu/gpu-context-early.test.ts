import { describe, expect, it } from "vitest";
import { requestEarlyGpu, takeEarlyGpu } from "../../../../src/sim/gpu/early";
import { createGpuContext } from "../../../../src/sim/gpu/gpu-context";

// Task_68: früher GPU-Start. Ein eigener kleiner Einstieg fragt Adapter und Device an, bevor die App lädt;
// `createGpuContext` übernimmt sie (kein zweites requestAdapter). Scheitert die frühe Anfrage, gilt der normale Weg.

function fakeGpu() {
  let adapters = 0;
  let devices = 0;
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
      devices++;
      return { id: devices, lost: new Promise(() => {}), destroy() {} } as unknown as GPUDevice;
    },
  };
  const gpu = {
    requestAdapter: async () => {
      adapters++;
      return adapter;
    },
  } as unknown as GPU;
  return { nav: { gpu }, counts: () => ({ adapters, devices }) };
}

describe("früher GPU-Start (Task_68)", () => {
  it("frühe Anfrage wird übernommen, kein zweites requestAdapter/requestDevice", async () => {
    const g = fakeGpu();
    requestEarlyGpu(g.nav);
    const early = takeEarlyGpu();
    expect(early).not.toBeNull();
    expect(takeEarlyGpu()).toBeNull(); // einmalig
    const ctx = await createGpuContext(g.nav, { early });
    expect(ctx.kind).toBe("ok");
    expect(g.counts()).toEqual({ adapters: 1, devices: 1 });
  });

  it("ohne WebGPU keine frühe Anfrage", () => {
    requestEarlyGpu({});
    expect(takeEarlyGpu()).toBeNull();
  });

  it("gescheiterte frühe Anfrage: normaler Weg", async () => {
    const g = fakeGpu();
    const early = { adapter: Promise.resolve(null), device: Promise.resolve(null) };
    const ctx = await createGpuContext(g.nav, { early });
    expect(ctx.kind).toBe("ok");
    expect(g.counts()).toEqual({ adapters: 1, devices: 1 });
  });
});

describe("Messschalter ?warmup=off (Task_68)", () => {
  it("schaltet frühen Start und Vorbau ab (Vergleichsmessung im selben Lauf)", async () => {
    const { warmupDisabled } = await import("../../../../src/sim/gpu/early");
    expect(warmupDisabled("?warmup=off")).toBe(true);
    expect(warmupDisabled("?lesson=a&warmup=off")).toBe(true);
    expect(warmupDisabled("")).toBe(false);
    expect(warmupDisabled("?warmup=on")).toBe(false);
    const g = fakeGpu();
    requestEarlyGpu(g.nav, "?warmup=off");
    expect(takeEarlyGpu()).toBeNull();
    expect(g.counts().adapters).toBe(0);
  });
});
