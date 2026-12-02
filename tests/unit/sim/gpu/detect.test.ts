import { describe, expect, it } from "vitest";
import { detectWebGpu } from "../../../../src/sim/gpu/detect";

// Fallback-Tests mit gemocktem Navigator (ausdrücklich ohne echte GPU).

function fakeAdapter(features: string[], fallback = false): GPUAdapter {
  return {
    features: new Set(features),
    limits: {
      maxStorageBufferBindingSize: 134217728,
      maxBufferSize: 268435456,
      maxComputeWorkgroupSizeX: 256,
      maxComputeInvocationsPerWorkgroup: 256,
    },
    info: {
      vendor: "acme",
      architecture: "turbo",
      description: "Acme X1",
      device: "",
      isFallbackAdapter: fallback,
    },
    requestDevice: async () => {
      throw new Error("nicht benötigt");
    },
  } as unknown as GPUAdapter;
}

describe("WebGPU-Erkennung", () => {
  it("ohne navigator.gpu → Zustand 'unsupported'", async () => {
    expect(await detectWebGpu({})).toEqual({ kind: "unsupported" });
    expect(await detectWebGpu(undefined)).toEqual({ kind: "unsupported" });
  });

  it("ohne Adapter → Zustand 'no-adapter'", async () => {
    const nav = { gpu: { requestAdapter: async () => null } as unknown as GPU };
    expect(await detectWebGpu(nav)).toEqual({ kind: "no-adapter" });
  });

  it("Fehler bei requestAdapter → Zustand 'error' mit Meldung", async () => {
    const nav = {
      gpu: {
        requestAdapter: async () => {
          throw new Error("kaputt");
        },
      } as unknown as GPU,
    };
    expect(await detectWebGpu(nav)).toEqual({ kind: "error", message: "kaputt" });
  });

  it("mit Adapter → Features, Limits und Adapter-Info", async () => {
    const adapter = fakeAdapter(["shader-f16", "timestamp-query"]);
    const nav = { gpu: { requestAdapter: async () => adapter } as unknown as GPU };
    const r = await detectWebGpu(nav);
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.adapter).toBe(adapter);
    expect(r.summary).toEqual({
      vendor: "acme",
      architecture: "turbo",
      description: "Acme X1",
      isFallback: false,
      features: { shaderF16: true, timestampQuery: true },
      limits: {
        maxStorageBufferBindingSize: 134217728,
        maxBufferSize: 268435456,
        maxComputeWorkgroupSizeX: 256,
        maxComputeInvocationsPerWorkgroup: 256,
      },
    });
  });

  it("Software-Adapter wird als Fallback erkannt, fehlende Features als false", async () => {
    const nav = { gpu: { requestAdapter: async () => fakeAdapter([], true) } as unknown as GPU };
    const r = await detectWebGpu(nav);
    expect(r.kind === "ok" && r.summary.isFallback).toBe(true);
    expect(r.kind === "ok" && r.summary.features).toEqual({ shaderF16: false, timestampQuery: false });
  });
});
