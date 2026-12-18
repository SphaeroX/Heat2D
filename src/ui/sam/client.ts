// Haupt-Thread-Seite des KI-Segmentierers (Task_78): Promise-API über einem Modul-Worker (worker.ts), der das
// Modell lädt (model-store) und mit onnxruntime-web (WASM, ein Thread, ohne COOP/COEP) rechnet. Der Worker startet
// erst beim ersten Gebrauch; ein Ladevorgang für alle Anfragen. Ein Startfehler verwirft den Worker, damit der
// nächste Versuch neu beginnt.

import type { ObjectMask } from "../../core/trace/mask";
import type { SamPrompt } from "../../core/trace/sam";
import type { RgbaImage } from "../../core/trace/trace";

export type SamMask = ObjectMask & { data: Float32Array; score: number };

export type SamToWorker =
  | { type: "load"; id: number }
  | { type: "segment"; id: number; image: RgbaImage; prompt: SamPrompt };
export type SamFromWorker =
  | { type: "progress"; id: number; loaded: number; total: number }
  | { type: "loaded"; id: number }
  | { type: "mask"; id: number; mask: SamMask }
  | { type: "error"; id: number; message: string };

export interface SamWorkerLike {
  postMessage(m: SamToWorker): void;
  onmessage: ((e: MessageEvent<SamFromWorker>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  terminate(): void;
}

type Progress = (loaded: number, total: number) => void;
interface Pending {
  resolve: (v: never) => void;
  reject: (e: Error) => void;
  onProgress?: Progress;
}

export class SamClient {
  private worker: SamWorkerLike | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private loading: Promise<void> | null = null;
  private readonly listeners = new Set<Progress>();
  loaded = false;

  constructor(private readonly spawn: () => SamWorkerLike) {}

  /** Standard: Modul-Worker, von Vite gebündelt */
  static create(): SamClient {
    return new SamClient(
      () =>
        new Worker(new URL("./worker.ts", import.meta.url), {
          type: "module",
          name: "heat2d-sam",
        }) as unknown as SamWorkerLike,
    );
  }

  private ensure(): SamWorkerLike {
    if (this.worker) return this.worker;
    const w = this.spawn();
    w.onmessage = (e) => this.receive(e.data);
    w.onerror = (e) => {
      const err = new Error(e.message || "KI-Worker konnte nicht gestartet werden");
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
      w.terminate();
      this.worker = null;
      this.loading = null;
      this.loaded = false;
    };
    this.worker = w;
    return w;
  }

  private receive(m: SamFromWorker): void {
    const p = this.pending.get(m.id);
    if (!p) return;
    if (m.type === "progress") {
      p.onProgress?.(m.loaded, m.total);
      return;
    }
    this.pending.delete(m.id);
    if (m.type === "error") p.reject(new Error(m.message));
    else if (m.type === "mask") p.resolve(m.mask as never);
    else p.resolve(undefined as never);
  }

  private request<T>(make: (id: number) => SamToWorker, onProgress?: Progress): Promise<T> {
    const w = this.ensure();
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (v: never) => void,
        reject,
        ...(onProgress ? { onProgress } : {}),
      });
      w.postMessage(make(id));
    });
  }

  /** Modell laden (Cache oder Netz); Fortschritt in Bytes an alle Wartenden */
  load(onProgress?: Progress): Promise<void> {
    if (onProgress) this.listeners.add(onProgress);
    if (!this.loading) {
      const run = this.request<void>(
        (id) => ({ type: "load", id }),
        (l, t) => {
          for (const f of this.listeners) f(l, t);
        },
      );
      this.loading = run.then(
        () => {
          this.loaded = true;
          this.listeners.clear();
        },
        (e) => {
          this.loading = null;
          this.listeners.clear();
          throw e;
        },
      );
    }
    return this.loading;
  }

  /** Maske für Klicks/Rahmen in Bildpixeln (lädt das Modell bei Bedarf) */
  async segment(image: RgbaImage, prompt: SamPrompt, onProgress?: Progress): Promise<SamMask> {
    await this.load(onProgress);
    return this.request<SamMask>((id) => ({ type: "segment", id, image, prompt }));
  }
}

let shared: SamClient | null = null;
/** gemeinsamer Segmentierer der App (Dialog und Kommando-API teilen Modell und Embeddings) */
export function sharedSamClient(): SamClient {
  shared ??= SamClient.create();
  return shared;
}
