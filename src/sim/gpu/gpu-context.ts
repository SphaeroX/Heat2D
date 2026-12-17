import {
  type AdapterSummary,
  detectWebGpu,
  type GpuDetection,
  type NavigatorLike,
  summarizeAdapter,
} from "./detect";
import { requestHeat2dDevice } from "./device-request";
import type { EarlyGpu } from "./early";

export interface GpuContext {
  kind: "ok";
  /** Aktuelles Device; ändert sich nach einem Geräteverlust. */
  readonly device: GPUDevice;
  readonly summary: AdapterSummary;
  /** Wird bei Geräteverlust aufgerufen (Ressourcen sind ab dann ungültig). */
  onLost(cb: (info: GPUDeviceLostInfo) => void): () => void;
  /** Wird mit dem neuen Device aufgerufen; Abonnenten erzeugen ihre Ressourcen neu. */
  onRestored(cb: (device: GPUDevice) => void): () => void;
  /** Gibt das Device frei; danach kein Neuaufbau mehr. */
  dispose(): void;
}

export type GpuContextResult = Exclude<GpuDetection, { kind: "ok" }> | GpuContext;

export interface GpuContextOptions {
  /**
   * Vorbereitung je Device (Task_68: Pipeline-Vorbau), abgewartet vor der Rückgabe des Kontexts und nach einem
   * Geräteverlust vor `onRestored`. Fehler werden ignoriert (der Start geht weiter).
   */
  prepare?: (device: GPUDevice) => Promise<unknown>;
  /** Früh angefragter Adapter und Device (Task_68, `src/gpu-early.ts`); null/fehlend = selbst anfragen */
  early?: EarlyGpu | null;
}

async function runPrepare(opts: GpuContextOptions, device: GPUDevice): Promise<void> {
  try {
    await opts.prepare?.(device);
  } catch {
    // Vorbereitung ist optional: der synchrone Weg erzeugt fehlende Pipelines bei Bedarf
  }
}

const RETRY_DELAYS_MS = [0, 250, 1000, 3000];

// timestamp-query (Task_64): GPU-Zeit je Phase für den Profiler, nur wenn der Adapter es hat
const requestDevice = requestHeat2dDevice;

/** Frühe Anfrage übernehmen, wenn sie ein Device geliefert hat. */
async function takeEarly(early: EarlyGpu | null | undefined) {
  if (!early) return null;
  const [adapter, device] = await Promise.all([early.adapter, early.device]);
  return adapter && device ? { adapter, device } : null;
}

/**
 * Erzeugt Adapter und Device und behandelt Geräteverlust: Nach `device.lost` (nicht durch
 * dispose ausgelöst) wird ein neuer Adapter angefragt, ein neues Device erzeugt und an die
 * Abonnenten gemeldet. Kein DOM.
 */
export async function createGpuContext(
  nav: NavigatorLike | undefined,
  opts: GpuContextOptions = {},
): Promise<GpuContextResult> {
  const pre = await takeEarly(opts.early);
  let device: GPUDevice;
  let summary: AdapterSummary;
  if (pre) {
    device = pre.device;
    summary = summarizeAdapter(pre.adapter);
  } else {
    const det = await detectWebGpu(nav);
    if (det.kind !== "ok") return det;
    try {
      device = await requestDevice(det.adapter);
    } catch (e) {
      return { kind: "error", message: e instanceof Error ? e.message : String(e) };
    }
    summary = det.summary;
  }
  let disposed = false;
  const lostCbs = new Set<(info: GPUDeviceLostInfo) => void>();
  const restoredCbs = new Set<(device: GPUDevice) => void>();

  const watch = (d: GPUDevice) => {
    d.lost.then(async (info) => {
      if (disposed || d !== device) return;
      for (const cb of lostCbs) cb(info);
      for (const delay of RETRY_DELAYS_MS) {
        if (delay > 0) await new Promise((r) => setTimeout(r, delay));
        if (disposed) return;
        const again = await detectWebGpu(nav);
        if (again.kind !== "ok") continue;
        try {
          const nd = await requestDevice(again.adapter);
          if (!disposed) await runPrepare(opts, nd);
          if (disposed) {
            nd.destroy();
            return;
          }
          device = nd;
          summary = again.summary;
          watch(nd);
          for (const cb of restoredCbs) cb(nd);
          return;
        } catch {
          // nächster Versuch
        }
      }
    });
  };
  watch(device);
  await runPrepare(opts, device);

  return {
    kind: "ok",
    get device() {
      return device;
    },
    get summary() {
      return summary;
    },
    onLost(cb) {
      lostCbs.add(cb);
      return () => lostCbs.delete(cb);
    },
    onRestored(cb) {
      restoredCbs.add(cb);
      return () => restoredCbs.delete(cb);
    },
    dispose() {
      disposed = true;
      device.destroy();
    },
  };
}
