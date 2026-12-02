/** Zusammenfassung des Adapters für Anzeige und Entscheidungen (kein GPU-Objekt, serialisierbar). */
export interface AdapterSummary {
  vendor: string;
  architecture: string;
  description: string;
  /** true bei Software-Adapter (z. B. SwiftShader). */
  isFallback: boolean;
  features: { shaderF16: boolean; timestampQuery: boolean };
  limits: {
    maxStorageBufferBindingSize: number;
    maxBufferSize: number;
    maxComputeWorkgroupSizeX: number;
    maxComputeInvocationsPerWorkgroup: number;
  };
}

export type GpuDetection =
  | { kind: "unsupported" }
  | { kind: "no-adapter" }
  | { kind: "error"; message: string }
  | { kind: "ok"; adapter: GPUAdapter; summary: AdapterSummary };

/** Minimaler Navigator-Ausschnitt, damit die Erkennung ohne DOM testbar bleibt. */
export interface NavigatorLike {
  gpu?: GPU | undefined;
}

export function summarizeAdapter(adapter: GPUAdapter): AdapterSummary {
  const info = adapter.info;
  const l = adapter.limits;
  return {
    vendor: info?.vendor ?? "",
    architecture: info?.architecture ?? "",
    description: info?.description ?? "",
    isFallback: Boolean(info?.isFallbackAdapter),
    features: {
      shaderF16: adapter.features.has("shader-f16"),
      timestampQuery: adapter.features.has("timestamp-query"),
    },
    limits: {
      maxStorageBufferBindingSize: l.maxStorageBufferBindingSize,
      maxBufferSize: l.maxBufferSize,
      maxComputeWorkgroupSizeX: l.maxComputeWorkgroupSizeX,
      maxComputeInvocationsPerWorkgroup: l.maxComputeInvocationsPerWorkgroup,
    },
  };
}

/** Prüft WebGPU-Verfügbarkeit und fragt einen Adapter an (bevorzugt Hochleistungs-GPU). */
export async function detectWebGpu(nav: NavigatorLike | undefined): Promise<GpuDetection> {
  const gpu = nav?.gpu;
  if (!gpu) return { kind: "unsupported" };
  let adapter: GPUAdapter | null;
  try {
    adapter = await gpu.requestAdapter({ powerPreference: "high-performance" });
  } catch (e) {
    return { kind: "error", message: e instanceof Error ? e.message : String(e) };
  }
  if (!adapter) return { kind: "no-adapter" };
  return { kind: "ok", adapter, summary: summarizeAdapter(adapter) };
}
