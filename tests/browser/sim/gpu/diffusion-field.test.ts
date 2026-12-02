import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DiffusionField } from "../../../../src/sim/gpu/diffusion-field";
import { hotSpotField } from "../../../../src/sim/initial";
import { referenceSteps, requireDevice, sum64 } from "../../helpers/gpu";

// Echte GPU-Tests des Platzhalter-Diffusionskernels (Task_03).

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

describe("DiffusionField (WGSL, expliziter 5-Punkt-Kernel)", () => {
  it("lehnt instabile Schrittweiten ab (α > 1/4)", () => {
    expect(() => DiffusionField.create(device, { nx: 16, ny: 16, alpha: 0.26 })).toThrow(RangeError);
  });

  it("Upload und Readback ohne Schritt liefern das Anfangsfeld", async () => {
    const f = DiffusionField.create(device, { nx: 20, ny: 12, alpha: 0.2 });
    const init = Float32Array.from({ length: 240 }, (_, k) => k * 0.5);
    f.upload(init);
    expect([...(await f.read())]).toEqual([...init]);
    f.destroy();
  });

  it("stimmt nach 50 Schritten mit der f64-Referenz überein (nicht quadratisches Gitter)", async () => {
    const nx = 40;
    const ny = 24;
    const alpha = 0.24;
    const init = Float32Array.from({ length: nx * ny }, (_, k) => ((k * 7919) % 101) / 10);
    const f = DiffusionField.create(device, { nx, ny, alpha });
    f.upload(init);
    f.step(50);
    const gpu = await f.read();
    const ref = referenceSteps(init, nx, ny, alpha, 50);
    let maxErr = 0;
    for (let k = 0; k < ref.length; k++) maxErr = Math.max(maxErr, Math.abs((gpu[k] ?? 0) - (ref[k] ?? 0)));
    // f32-Rundung: Werte ≤ 10, 50 Schritte → Fehler ≪ 1e-4
    expect(maxErr).toBeLessThan(1e-4);
    f.destroy();
  });

  it("Summe bleibt bei adiabaten Rändern nach 1000 Schritten erhalten (rel. < 1e-5)", async () => {
    const n = 256;
    const init = hotSpotField(n, n, { radiusCells: 12, deltaT: 50 });
    const f = DiffusionField.create(device, { nx: n, ny: n, alpha: 0.25 });
    f.upload(init);
    f.step(1000);
    const out = await f.read();
    const s0 = sum64(init);
    const s1 = sum64(out);
    expect(Math.abs(s1 - s0) / s0).toBeLessThan(1e-5);
    // Wärme hat sich tatsächlich verteilt
    expect(Math.max(...out)).toBeLessThan(50);
    f.destroy();
  });

  it("ein heißer Fleck verteilt sich spiegelsymmetrisch (x, y, diagonal) bis 1e-6 relativ", async () => {
    const n = 256;
    const f = DiffusionField.create(device, { nx: n, ny: n, alpha: 0.2 });
    f.upload(hotSpotField(n, n, { radiusCells: 3, deltaT: 50 }));
    f.step(500);
    const out = await f.read();
    let peak = 0;
    for (const v of out) peak = Math.max(peak, Math.abs(v));
    let maxAsym = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const v = out[j * n + i] as number;
        maxAsym = Math.max(
          maxAsym,
          Math.abs(v - (out[j * n + (n - 1 - i)] as number)),
          Math.abs(v - (out[(n - 1 - j) * n + i] as number)),
          Math.abs(v - (out[i * n + j] as number)),
        );
      }
    }
    expect(maxAsym / peak).toBeLessThan(1e-6);
    // Fleck hat sich ausgebreitet (Nachbarschaft außerhalb des Anfangsradius ist warm)
    expect(out[128 * n + 140]).toBeGreaterThan(0);
    f.destroy();
  });

  it("Ping-Pong: ungerade und gerade Schrittzahlen in Teilen ergeben dasselbe wie am Stück", async () => {
    const n = 64;
    const init = hotSpotField(n, n, { radiusCells: 4, deltaT: 10 });
    const a = DiffusionField.create(device, { nx: n, ny: n, alpha: 0.2 });
    const b = DiffusionField.create(device, { nx: n, ny: n, alpha: 0.2 });
    a.upload(init);
    b.upload(init);
    a.step(37);
    b.step(10);
    b.step(1);
    b.step(26);
    expect([...(await b.read())]).toEqual([...(await a.read())]);
    expect(a.stepCount).toBe(37);
    a.destroy();
    b.destroy();
  });
});
