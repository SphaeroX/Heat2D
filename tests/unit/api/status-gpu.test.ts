// Task_66: GPU-Zeit je Rechen-Batch als Entwicklerhilfe in `sim.status` (`gpuMs`, ms; null ohne Messung bzw. im
// CPU-Modus).
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import { scene } from "../sim/raster/helpers";

async function status(patch?: Record<string, unknown>) {
  const host = new HeadlessHost(
    scene({ domain: { width: 1, height: 1 }, grid: { nx: 16, ny: 16 }, shapes: [] }),
  );
  const api = new HeatApi(host);
  host.attach(api);
  await host.ready();
  if (patch) {
    const orig = host.stats.bind(host);
    host.stats = () => {
      const s = orig();
      return s ? { ...s, ...patch } : s;
    };
  }
  const r = await api.call("sim.status");
  if (!r.ok) throw new Error(r.error.message);
  return r.value as { gpuMs: number | null };
}

describe("sim.status: GPU-Zeit je Batch (Task_66)", () => {
  it("CPU-Rechenkern: null", async () => {
    expect((await status()).gpuMs).toBeNull();
  });
  it("gemessen: Wert in ms", async () => {
    expect((await status({ gpuMs: 4.25 })).gpuMs).toBe(4.25);
  });
  it("NaN (noch keine Messung): null", async () => {
    expect((await status({ gpuMs: Number.NaN })).gpuMs).toBeNull();
  });
});
