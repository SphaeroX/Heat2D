import { detectWebGpu } from "../../../src/sim/gpu/detect";

/**
 * Echtes Device für GPU-Tests. Ein fehlender Adapter ist ein Fehler, kein Skip (docs/testing.md).
 */
export async function requireDevice(): Promise<{ device: GPUDevice; adapter: GPUAdapter }> {
  const det = await detectWebGpu(navigator);
  if (det.kind !== "ok") throw new Error(`Kein WebGPU-Adapter im Test-Browser: ${det.kind}`);
  const device = await det.adapter.requestDevice();
  return { device, adapter: det.adapter };
}

/**
 * Festes Feld für Render-Tests: beide Ping-Pong-Buffer enthalten `data`, aktueller Index 0.
 */
export function staticField(device: GPUDevice, nx: number, ny: number, data: Float32Array) {
  const make = () => {
    const b = device.createBuffer({
      size: nx * ny * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(b, 0, data);
    return b;
  };
  const buffers = [make(), make()] as const;
  return {
    nx,
    ny,
    buffers,
    currentIndex: 0 as const,
    destroy() {
      for (const b of buffers) b.destroy();
    },
  };
}

export function sum64(f: ArrayLike<number>): number {
  // paarweise Summation in f64
  const rec = (lo: number, hi: number): number => {
    if (hi - lo <= 64) {
      let s = 0;
      for (let i = lo; i < hi; i++) s += f[i] as number;
      return s;
    }
    const mid = (lo + hi) >> 1;
    return rec(lo, mid) + rec(mid, hi);
  };
  return rec(0, f.length);
}
