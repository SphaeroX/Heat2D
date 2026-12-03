// Nachrichten zwischen Haupt-Thread (`CpuClient`) und CPU-Worker (`worker.ts` → `createCpuHost`), Task_12.
// Alles strukturiert klonbar; das Feld θ geht als übertragbarer Puffer (Transferable) zurück.

import type { SceneDocument } from "../../core/scene/types";
import type { AccuracyMode } from "../modes";
import type { SensorSpec } from "../sensors/program";
import type { SteadyResult } from "../solver";
import type { CpuFrame, FrameRequest, SceneInfo } from "./engine";

export type ToWorker =
  | { type: "scene"; id: number; doc: SceneDocument; reset: boolean }
  | { type: "mode"; mode: AccuracyMode }
  | { type: "probe"; specs: readonly SensorSpec[] }
  | { type: "reset" }
  /** Zeitgrenze des Planers (Task_18), ∞ = keine */
  | { type: "limit"; time: number }
  | { type: "frame"; id: number; req: FrameRequest }
  | { type: "steady"; id: number; tol?: number }
  | { type: "restore" };

export type FromWorker =
  | { type: "scene"; id: number; info: SceneInfo }
  | { type: "frame"; id: number; frame: CpuFrame | null }
  | { type: "progress"; id: number; progress: number; eta: number }
  | { type: "steady"; id: number; result: SteadyResult }
  | { type: "error"; id: number | null; name: string; message: string };
