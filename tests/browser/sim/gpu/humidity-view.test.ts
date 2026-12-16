// Task_61: GPU-Pass der Feuchte-Ansichten gegen die CPU-Referenz `humidityViewField` (f64; diese ist gegen die
// Tabelle 7.5 der Aufarbeitung geprüft): Werte auf f32-Genauigkeit, Markierungen und Platzhalter exakt.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GpuHumidityView } from "../../../../src/sim/gpu/humidity-view";
import { specificHumidity } from "../../../../src/sim/humidity";
import {
  humidityViewField,
  VIEW_NO_FLUID,
  VIEW_RISK,
  VIEW_SUPERSAT,
} from "../../../../src/sim/humidity-view";
import { requireDevice } from "../../helpers/gpu";

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

async function readF32(b: GPUBuffer, n: number): Promise<Float32Array> {
  const st = device.createBuffer({ size: n * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = device.createCommandEncoder();
  enc.copyBufferToBuffer(b, 0, st, 0, n * 4);
  device.queue.submit([enc.finish()]);
  await st.mapAsync(GPUMapMode.READ);
  const out = new Float32Array(st.getMappedRange().slice(0));
  st.unmap();
  st.destroy();
  return out;
}

function storage(data: Float32Array): GPUBuffer {
  const b = device.createBuffer({
    size: data.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(b, 0, data);
  return b;
}

describe("GPU-Feuchteansichten (Task_61)", () => {
  it("φ, x, Taupunkt und Markierungen wie die CPU-Referenz", async () => {
    const nx = 24;
    const ny = 10;
    const tRef = 285;
    const qb = specificHumidity(275.15, 0.8);
    const T = new Float64Array(nx * ny);
    const w = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        T[k] = 273.15 + 2 + (19 * i) / (nx - 1) - 3 * Math.sin(j);
        const phi = 0.3 + (0.95 * j) / (ny - 1);
        w[k] = specificHumidity(T[k] as number, phi) - qb;
        if (i === 6 && j > 2) w[k] = -1e30; // Wand
      }
    const view = new GpuHumidityView(device, nx, ny);
    const th = storage(Float32Array.from(T, (t) => t - tRef));
    const wb = storage(Float32Array.from(w));
    for (const mode of [0, 1, 2]) {
      view.setParams({ mode, tRef, qb, pressure: 101325 });
      const enc = device.createCommandEncoder();
      view.encode(enc, th, wb);
      device.queue.submit([enc.finish()]);
      const g = await readF32(view.output, nx * ny);
      // Referenz mit den f32-gerundeten Eingängen
      const Tf = Float64Array.from(
        Float32Array.from(T, (t) => t - tRef),
        (t) => t + tRef,
      );
      const ref = humidityViewField(mode, Tf, Float64Array.from(Float32Array.from(w)), nx, ny, qb, 101325);
      let marks = 0;
      for (let k = 0; k < nx * ny; k++) {
        const r = ref[k] as number;
        if (r === VIEW_NO_FLUID || r === VIEW_RISK || r === VIEW_SUPERSAT) {
          expect(g[k]).toBe(Math.fround(r));
          marks++;
        } else {
          const tol = mode === 2 ? 2e-3 : mode === 1 ? 1e-4 * Math.abs(r) + 1e-6 : 1e-4;
          expect(Math.abs((g[k] as number) - r)).toBeLessThan(tol);
        }
      }
      expect(marks).toBeGreaterThan(7);
      const kinds = new Set(Array.from(ref).filter((r) => r > 1e28 || r < -1e28));
      expect(kinds.size).toBe(3);
    }
    view.destroy();
    th.destroy();
    wb.destroy();
  });
});
