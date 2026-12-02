import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FlowOverlay, type FlowOverlaySource, STREAM_POINTS } from "../../../src/render/flow-overlay";
import { requireDevice } from "../helpers/gpu";
import { readPixels } from "../helpers/pixels";

// Task_15: Tracer-Partikel und Stromlinien. Orakel: exakte Bahn im gleichförmigen Feld (x = x0 + u·t), keine
// Partikel im Festkörper, Stromlinien als Geraden mit fester Schrittweite, Partikel an der erwarteten
// Bildschirmstelle gezeichnet.

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

const NX = 40;
const NY = 20;
const DX = 0.01;

function storage(data: Float32Array): GPUBuffer {
  const b = device.createBuffer({
    size: Math.max(16, data.byteLength),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(b, 0, data);
  return b;
}

/** gleichförmiges Feld (u, v) in m/s; Uhr mit Strömungszeit t (thi = t, tlo = 0) */
function uniformSource(u: number, v: number) {
  const U = storage(new Float32Array((NX + 1) * NY).fill(u));
  const V = storage(new Float32Array(NX * (NY + 1)).fill(v));
  const clock = storage(new Float32Array(8));
  const src: FlowOverlaySource = { nx: NX, ny: NY, dx: DX, dy: DX, u: U, v: V, clock };
  return {
    src,
    setTime(t: number) {
      device.queue.writeBuffer(clock, 0, new Float32Array([0, t, 0]));
    },
    destroy() {
      for (const b of [U, V, clock]) b.destroy();
    },
  };
}

function step(ov: FlowOverlay, target: GPUTextureView | null = null) {
  const enc = device.createCommandEncoder();
  ov.encode(enc, target);
  device.queue.submit([enc.finish()]);
}

describe("Strömungs-Overlay: Tracer", () => {
  it("folgt im gleichförmigen Feld exakt der Bahn x0 + u·t (< 1e-3 Zellen)", async () => {
    const f = uniformSource(0.3, 0.1); // 30 bzw. 10 Zellen/s
    const ov = new FlowOverlay(device, "rgba8unorm", 64);
    ov.setSource(f.src, new Float32Array(NX * NY).fill(1));
    ov.setOptions({ tracers: true, streamlines: false });
    const p0 = new Float32Array(64 * 4);
    for (let k = 0; k < 64; k++) p0.set([2 + (k % 8) * 0.37, 2 + Math.floor(k / 8) * 0.9, 0, 100], k * 4);
    ov.setParticlesForTest(p0);
    ov.setTimeForTest(0);
    let t = 0;
    for (const dt of [0.05, 0.13, 0.02, 0.2]) {
      t += dt;
      f.setTime(t);
      step(ov);
    }
    const p = await ov.readParticles();
    for (let k = 0; k < 64; k++) {
      expect(Math.abs((p[k * 4] as number) - ((p0[k * 4] as number) + 30 * t))).toBeLessThan(1e-3);
      expect(Math.abs((p[k * 4 + 1] as number) - ((p0[k * 4 + 1] as number) + 10 * t))).toBeLessThan(1e-3);
      expect(p[k * 4 + 2]).toBeCloseTo(t, 5);
    }
    ov.destroy();
    f.destroy();
  });

  it("dringt nicht in Festkörper ein (eingefroren: Halt davor; frei: Neusetzung nur im Fluid)", async () => {
    const f = uniformSource(0.5, 0);
    const fluid = new Float32Array(NX * NY).fill(1);
    for (let j = 0; j < NY; j++) for (let i = 20; i < 26; i++) fluid[j * NX + i] = 0;
    const ov = new FlowOverlay(device, "rgba8unorm", 512);
    ov.setSource(f.src, fluid);
    ov.setOptions({ tracers: true, streamlines: false });
    const p0 = new Float32Array(512 * 4);
    for (let k = 0; k < 512; k++) p0.set([5 + (k % 10), 0.5 + (k % 19), 0, 100], k * 4);
    ov.setParticlesForTest(p0, true);
    ov.setTimeForTest(0);
    f.setTime(1); // 50 Zellen weit: alle würden die Wand queren
    step(ov);
    let p = await ov.readParticles();
    for (let k = 0; k < 512; k++) expect(p[k * 4] as number).toBeLessThan(20);

    // frei: viele Bilder mit Neusetzungen; kein lebendes Partikel im Festkörper
    ov.setParticlesForTest(p0, false);
    ov.setLifetime(0.3);
    ov.resetParticles();
    for (let n = 1; n <= 30; n++) {
      f.setTime(1 + n * 0.05);
      step(ov);
    }
    p = await ov.readParticles();
    let alive = 0;
    for (let k = 0; k < 512; k++) {
      const x = p[k * 4] as number;
      const y = p[k * 4 + 1] as number;
      if ((p[k * 4 + 3] as number) <= 0) continue;
      alive++;
      expect(x >= 0 && x < NX && y >= 0 && y < NY).toBe(true);
      expect(fluid[Math.floor(y) * NX + Math.floor(x)]).toBe(1);
    }
    expect(alive).toBeGreaterThan(400);
    ov.destroy();
    f.destroy();
  });
});

describe("Strömungs-Overlay: Stromlinien", () => {
  it("sind im gleichförmigen Feld Geraden in Strömungsrichtung mit 0,6 Zellen Schrittweite", async () => {
    const f = uniformSource(0.3, 0.1);
    const ov = new FlowOverlay(device, "rgba8unorm", 16);
    ov.setSource(f.src, new Float32Array(NX * NY).fill(1));
    ov.setOptions({ tracers: false, streamlines: true });
    step(ov);
    const { data, seeds, k } = await ov.readLines();
    expect(k).toBe(STREAM_POINTS);
    const dir = [3 / Math.sqrt(10), 1 / Math.sqrt(10)];
    let segments = 0;
    for (let s = 0; s < seeds[0] * seeds[1]; s++) {
      for (let m = 0; m + 1 < k; m++) {
        const a = [data[(s * k + m) * 2] as number, data[(s * k + m) * 2 + 1] as number];
        const b = [data[(s * k + m + 1) * 2] as number, data[(s * k + m + 1) * 2 + 1] as number];
        if ((a[0] as number) < -1e8 || (b[0] as number) < -1e8) continue;
        segments++;
        const d = [(b[0] as number) - (a[0] as number), (b[1] as number) - (a[1] as number)];
        expect(Math.hypot(d[0] as number, d[1] as number)).toBeCloseTo(0.6, 4);
        expect((d[0] as number) * (dir[1] as number) - (d[1] as number) * (dir[0] as number)).toBeCloseTo(
          0,
          4,
        );
        expect((d[0] as number) * (dir[0] as number) + (d[1] as number) * (dir[1] as number)).toBeGreaterThan(
          0,
        );
      }
    }
    expect(segments).toBeGreaterThan(100);
    ov.destroy();
    f.destroy();
  });
});

describe("Strömungs-Overlay: Zeichnen", () => {
  it("zeichnet ein Partikel an seiner Bildschirmstelle, sonst nichts", async () => {
    const f = uniformSource(0, 0);
    const ov = new FlowOverlay(device, "rgba8unorm", 1);
    ov.setSource(f.src, new Float32Array(NX * NY).fill(1));
    ov.setOptions({ tracers: true, streamlines: false });
    ov.setParticlesForTest(new Float32Array([10, 5, 0.5, 1]));
    ov.setTimeForTest(0);
    const W = 200;
    const H = 100;
    ov.setView({ width: W, height: H, dpr: 1, field: { x: 0, y: 0, w: W, h: H } });
    const tex = device.createTexture({
      size: [W, H],
      format: "rgba8unorm",
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    // Ziel vorher leeren (Overlay lädt nur)
    const enc = device.createCommandEncoder();
    enc
      .beginRenderPass({
        colorAttachments: [
          { view: tex.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] },
        ],
      })
      .end();
    device.queue.submit([enc.finish()]);
    f.setTime(0);
    step(ov, tex.createView());
    const px = await readPixels(device, tex, W, H);
    // Zelle (10, 5) → x = 10/40·200 = 50, y = (1 − 5/20)·100 = 75
    expect(px(50, 75)[3] as number).toBeGreaterThan(150);
    expect(px(50, 75)[0] as number).toBeGreaterThan(150);
    expect(px(150, 20)[3]).toBe(0);
    expect(px(60, 75)[3]).toBe(0);
    tex.destroy();
    ov.destroy();
    f.destroy();
  });
});
