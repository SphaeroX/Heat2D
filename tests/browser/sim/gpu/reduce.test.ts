import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GpuReducer } from "../../../../src/sim/gpu/reduce";
import { requireDevice, sum64 } from "../../helpers/gpu";
import { rng } from "../../helpers/scenarios";

// Paarweise Pyramiden-Reduktion (Task_05). Orakel: f64-Summe der hochgeladenen f32-Werte.

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

async function gpuSum(data: Float32Array): Promise<number> {
  const src = device.createBuffer({
    size: data.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(src, 0, data);
  const out = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const staging = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const red = new GpuReducer(device);
  const job = red.createJob({ kind: "f32", src, length: data.length }, out, 1);
  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass();
  job.encode(pass);
  pass.end();
  enc.copyBufferToBuffer(out, 0, staging, 0, 16);
  device.queue.submit([enc.finish()]);
  await staging.mapAsync(GPUMapMode.READ);
  const v = new Float32Array(staging.getMappedRange())[1] as number;
  staging.unmap();
  job.destroy();
  for (const b of [src, out, staging]) b.destroy();
  return v;
}

describe("GpuReducer (paarweise Summe)", () => {
  it("1024² Zufallswerte: relativ < 1e-6 gegen die f64-Summe", async () => {
    const r = rng(42);
    const data = Float32Array.from({ length: 1024 * 1024 }, () => r());
    const exact = sum64(Float64Array.from(data));
    const got = await gpuSum(data);
    expect(Math.abs(got - exact) / exact).toBeLessThan(1e-6);
  });

  it("Längen, die keine Zweierpotenz sind, und Vorzeichenwechsel", async () => {
    for (const n of [1, 2, 3, 511, 512, 513, 1000, 262_145]) {
      const r = rng(n);
      const data = Float32Array.from({ length: n }, () => r() * 2 - 1);
      let abs = 0;
      for (const v of data) abs += Math.abs(v);
      const exact = sum64(Float64Array.from(data));
      expect(Math.abs((await gpuSum(data)) - exact)).toBeLessThanOrEqual(1e-6 * abs + 1e-30);
    }
  });
});
