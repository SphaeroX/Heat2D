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
 * Unabhängige f64-Referenz für den naiven expliziten 5-Punkt-Kernel mit adiabaten Rändern
 * (Nullfluss: fehlender Nachbar trägt nichts bei). Nur Testorakel für Task_03.
 */
export function referenceSteps(init: Float32Array, nx: number, ny: number, alpha: number, steps: number) {
  let a = Float64Array.from(init);
  let b = new Float64Array(a.length);
  for (let s = 0; s < steps; s++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const c = a[k] as number;
        let flux = 0;
        if (i > 0) flux += (a[k - 1] as number) - c;
        if (i < nx - 1) flux += (a[k + 1] as number) - c;
        if (j > 0) flux += (a[k - nx] as number) - c;
        if (j < ny - 1) flux += (a[k + nx] as number) - c;
        b[k] = c + alpha * flux;
      }
    }
    [a, b] = [b, a];
  }
  return a;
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
