import type { GpuContext, GpuContextResult } from "../sim/gpu/gpu-context";
import type { MessageKey } from "./i18n/de";

export type GpuState = { kind: "pending" } | GpuContextResult;

/** Meldungstexte (Titel, Text) für Zustände ohne nutzbare GPU; null, wenn alles in Ordnung ist. */
export function gpuMessage(state: GpuState, lost: boolean): [MessageKey, MessageKey] | null {
  if (lost) return ["gpu.lost.title", "gpu.lost.body"];
  switch (state.kind) {
    case "unsupported":
      return ["gpu.unsupported.title", "gpu.unsupported.body"];
    case "no-adapter":
      return ["gpu.noAdapter.title", "gpu.noAdapter.body"];
    case "error":
      return ["gpu.error.title", "gpu.error.body"];
    default:
      return null;
  }
}

export function isReady(state: GpuState): state is GpuContext {
  return state.kind === "ok";
}
