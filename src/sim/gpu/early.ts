// Früher GPU-Start (Task_68): Adapter und Device werden von einem eigenen, winzigen Einstieg (`src/gpu-early.ts`)
// angefragt, noch bevor der App-Chunk geladen und ausgeführt ist; `createGpuContext` übernimmt sie einmalig.
// Der Kaltstart von Adapter/Device (≈ 0,5 s) überlappt so mit Laden und Ausführen der App.

import { requestHeat2dDevice } from "./device-request";

export interface EarlyGpu {
  adapter: Promise<GPUAdapter | null>;
  device: Promise<GPUDevice | null>;
}

const KEY = Symbol.for("heat2d.earlyGpu");
type Holder = { [KEY]?: EarlyGpu | undefined };

/**
 * Messschalter `?warmup=off`: kein früher GPU-Start und kein Pipeline-Vorbau (synchroner Weg wie vor Task_68) – für
 * die Vergleichsmessung im selben Lauf (`tests/e2e/pwa/startup.bench.spec.ts`).
 */
export function warmupDisabled(search: string): boolean {
  return new URLSearchParams(search).get("warmup") === "off";
}

/** Fragt Adapter und Device an und legt die Zusagen global ab (ohne WebGPU oder mit `?warmup=off`: nichts). */
export function requestEarlyGpu(nav: { gpu?: GPU | undefined } | undefined, search = ""): void {
  const gpu = nav?.gpu;
  if (!gpu || warmupDisabled(search)) return;
  const adapter = gpu.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
  const device = adapter.then((a) => (a ? requestHeat2dDevice(a).catch(() => null) : null));
  (globalThis as Holder)[KEY] = { adapter, device };
}

/** Übernimmt die frühe Anfrage (einmalig); null, wenn es keine gibt. */
export function takeEarlyGpu(): EarlyGpu | null {
  const h = globalThis as Holder;
  const e = h[KEY] ?? null;
  h[KEY] = undefined;
  return e;
}
