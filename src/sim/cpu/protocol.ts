// Nachrichten zwischen Haupt-Thread (`CpuClient`) und CPU-Worker (`worker.ts` → `createCpuHost`), Task_12.
// Alles strukturiert klonbar; das Feld θ geht als übertragbarer Puffer (Transferable) zurück.

import type { SceneDocument } from "../../core/scene/types";
import type { HistoryThumb } from "../history/journal";
import type { HistoryEntryInfo, HistoryInfo } from "../history/ring";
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
  | { type: "restore" }
  /** Verlauf (Task_26) */
  | { type: "history"; id: number; op: HistoryOp };

export type FromWorker =
  | { type: "scene"; id: number; info: SceneInfo }
  | { type: "frame"; id: number; frame: CpuFrame | null }
  | { type: "progress"; id: number; progress: number; eta: number }
  | { type: "steady"; id: number; result: SteadyResult }
  | { type: "history"; id: number; result: HistoryResult }
  | { type: "error"; id: number | null; name: string; message: string };

/**
 * Verlaufsauftrag (Task_26): Budget setzen, sichern, Eintrag einsetzen, nach Eintrag kürzen, leeren, abfragen.
 * Task_43: `frame` = Bild im Journal hinter dem Eintrag (exakte Zwischenposition, 0/fehlt = Schlüssel);
 * `thumb` = Vorschaubild eines Eintrags (längere Seite ≤ max).
 */
export type HistoryOp =
  | { op: "budget"; bytes: number }
  | { op: "capture"; jump?: "steady" }
  | { op: "restore"; entry: number; frame?: number }
  | { op: "truncate"; entry: number; frame?: number }
  | { op: "clear" }
  | { op: "info" }
  | { op: "thumb"; entry: number; max: number };

export interface HistoryResult {
  info: HistoryInfo;
  /** gesicherter bzw. eingesetzter Eintrag (null: nicht vorhanden/keiner) */
  entry: HistoryEntryInfo | null;
  /** Vorschaubild (nur `thumb`; null = kein Eintrag) */
  thumb?: HistoryThumb | null;
}
