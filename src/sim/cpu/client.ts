// Haupt-Thread-Seite des CPU-Modus (Task_12): Promise-API über den Worker-Nachrichten. Ein Worker,
// keine geteilten Puffer (läuft ohne COOP/COEP, z. B. auf GitHub Pages). Fehler des Workers kommen als
// abgelehnte Promises an (SingularProblemError bleibt als Klasse erhalten), Fehler ohne Auftrag über
// `onError`.

import type { SceneDocument } from "../../core/scene/types";
import type { AccuracyMode } from "../modes";
import { SingularProblemError } from "../ref/implicit";
import type { SensorSpec } from "../sensors/program";
import type { SteadyResult } from "../solver";
import type { CpuFrame, FrameRequest, SceneInfo } from "./engine";
import type { FromWorker, HistoryOp, HistoryResult, ToWorker } from "./protocol";

export interface WorkerLike {
  postMessage(msg: ToWorker): void;
  onmessage: ((e: MessageEvent<FromWorker>) => void) | null;
  onerror?: ((e: ErrorEvent) => void) | null;
  terminate(): void;
}

interface Pending {
  resolve: (v: never) => void;
  reject: (e: Error) => void;
  onProgress?: (progress: number, eta: number) => void;
}

function toError(name: string, message: string): Error {
  if (name === "SingularProblemError") return new SingularProblemError();
  const e = new Error(message);
  e.name = name;
  return e;
}

export class CpuClient {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  /** Fehler ohne zugehörigen Auftrag (z. B. Worker nicht ladbar) */
  onError: ((e: Error) => void) | null = null;

  constructor(private readonly worker: WorkerLike) {
    worker.onmessage = (e) => this.receive(e.data);
    worker.onerror = (e) => {
      const err = new Error(e.message || "CPU-Worker konnte nicht gestartet werden");
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
      this.onError?.(err);
    };
  }

  /** Startet den Worker (`worker.ts`, Modul-Worker, von Vite gebündelt). */
  static create(): CpuClient {
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "heat2d-cpu" });
    return new CpuClient(w as unknown as WorkerLike);
  }

  private receive(msg: FromWorker): void {
    if (msg.type === "progress") {
      this.pending.get(msg.id)?.onProgress?.(msg.progress, msg.eta);
      return;
    }
    if (msg.type === "error" && msg.id === null) {
      this.onError?.(toError(msg.name, msg.message));
      return;
    }
    const id = msg.id as number;
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    if (msg.type === "error") p.reject(toError(msg.name, msg.message));
    else if (msg.type === "scene") p.resolve(msg.info as never);
    else if (msg.type === "frame") p.resolve(msg.frame as never);
    else p.resolve(msg.result as never);
  }

  private request<T>(make: (id: number) => ToWorker, onProgress?: Pending["onProgress"]): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: never) => void, reject, onProgress });
      this.worker.postMessage(make(id));
    });
  }

  /** Szene übernehmen; `reset` = Anfangsfeld, t = 0. */
  scene(doc: SceneDocument, reset: boolean): Promise<SceneInfo> {
    return this.request((id) => ({ type: "scene", id, doc, reset }));
  }

  frame(req: FrameRequest): Promise<CpuFrame | null> {
    return this.request((id) => ({ type: "frame", id, req }));
  }

  steady(
    tol: number | undefined,
    onProgress?: (progress: number, eta: number) => void,
  ): Promise<SteadyResult> {
    return this.request((id) => ({ type: "steady", id, tol }), onProgress);
  }

  /** Verlauf (Task_26): Auftrag an den Rechenkern, Antwort mit Übersicht und Eintrag. */
  history(op: HistoryOp): Promise<HistoryResult> {
    return this.request((id) => ({ type: "history", id, op }));
  }

  mode(mode: AccuracyMode): void {
    this.worker.postMessage({ type: "mode", mode });
  }

  probe(specs: readonly SensorSpec[]): void {
    this.worker.postMessage({ type: "probe", specs });
  }

  /** Zeitgrenze des Planers (Task_18): nicht über `time` hinausrechnen (∞ = keine). */
  limit(time: number): void {
    this.worker.postMessage({ type: "limit", time });
  }

  reset(): void {
    this.worker.postMessage({ type: "reset" });
  }

  /** Letztes „stationär lösen“ rückgängig machen (Abbruch nach Ende im Worker). */
  restore(): void {
    this.worker.postMessage({ type: "restore" });
  }

  destroy(): void {
    this.worker.onmessage = null;
    this.worker.terminate();
    for (const p of this.pending.values()) p.reject(new Error("CPU-Worker beendet"));
    this.pending.clear();
  }
}
