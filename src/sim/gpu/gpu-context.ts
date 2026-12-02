import { type AdapterSummary, detectWebGpu, type GpuDetection, type NavigatorLike } from "./detect";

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

const RETRY_DELAYS_MS = [0, 250, 1000, 3000];

async function requestDevice(adapter: GPUAdapter): Promise<GPUDevice> {
  return adapter.requestDevice({ label: "heat2d" });
}

/**
 * Erzeugt Adapter und Device und behandelt Geräteverlust: Nach `device.lost` (nicht durch
 * dispose ausgelöst) wird ein neuer Adapter angefragt, ein neues Device erzeugt und an die
 * Abonnenten gemeldet. Kein DOM.
 */
export async function createGpuContext(nav: NavigatorLike | undefined): Promise<GpuContextResult> {
  const det = await detectWebGpu(nav);
  if (det.kind !== "ok") return det;
  let device: GPUDevice;
  try {
    device = await requestDevice(det.adapter);
  } catch (e) {
    return { kind: "error", message: e instanceof Error ? e.message : String(e) };
  }
  let summary = det.summary;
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
