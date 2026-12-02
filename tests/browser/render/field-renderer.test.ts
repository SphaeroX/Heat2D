import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildLut, COLORMAPS, type ColormapName } from "../../../src/render/colormap";
import { FieldRenderer, type FieldSource } from "../../../src/render/field-renderer";
import { requireDevice, staticField } from "../helpers/gpu";

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

async function renderToPixels(
  field: FieldSource,
  w: number,
  h: number,
  range: [number, number],
  colormap?: ColormapName,
) {
  const tex = device.createTexture({
    size: [w, h],
    format: "rgba8unorm",
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
  const r = FieldRenderer.create(device, "rgba8unorm");
  r.setField(field);
  r.setRange(...range);
  if (colormap) r.setColormap(colormap);
  const bytesPerRow = 256;
  const buf = device.createBuffer({
    size: bytesPerRow * h,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  const enc = device.createCommandEncoder();
  r.encode(enc, tex.createView());
  enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow }, [w, h]);
  device.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const raw = new Uint8Array(buf.getMappedRange().slice(0));
  buf.unmap();
  r.destroy();
  tex.destroy();
  return (x: number, y: number) => [...raw.slice(y * bytesPerRow + x * 4, y * bytesPerRow + x * 4 + 4)];
}

describe("FieldRenderer (Inferno-LUT)", () => {
  const lut = buildLut(COLORMAPS.inferno, 256);
  const lutAt = (k: number) => [...lut.slice(k * 4, k * 4 + 4)];

  it("bildet Werte über den Bereich auf die LUT ab (inkl. Klemmen außerhalb)", async () => {
    const f = staticField(device, 6, 1, Float32Array.from([-5, 0, 10, 20, 30, 99]));
    const px = await renderToPixels(f, 6, 1, [0, 30]);
    expect(px(0, 0)).toEqual(lutAt(0));
    expect(px(1, 0)).toEqual(lutAt(0));
    expect(px(2, 0)).toEqual(lutAt(85));
    expect(px(3, 0)).toEqual(lutAt(170));
    expect(px(4, 0)).toEqual(lutAt(255));
    expect(px(5, 0)).toEqual(lutAt(255));
    f.destroy();
  });

  it("Zeile j = 0 liegt unten (y nach oben)", async () => {
    const f = staticField(device, 1, 2, Float32Array.from([1, 0])); // j = 0 heiß, j = 1 kalt
    const px = await renderToPixels(f, 1, 2, [0, 1]);
    expect(px(0, 1)).toEqual(lutAt(255)); // unten
    expect(px(0, 0)).toEqual(lutAt(0)); // oben
    f.destroy();
  });
});

describe("FieldRenderer: Farbskala wechseln (Task_10)", () => {
  for (const name of ["viridis", "cividis", "waermebild"] as const) {
    it(`${name}: Min, Mitte und Max aus der LUT der Skala`, async () => {
      const lut = buildLut(COLORMAPS[name], 256);
      const at = (k: number) => [...lut.slice(k * 4, k * 4 + 4)];
      const f = staticField(device, 3, 1, Float32Array.from([10, 35, 60]));
      const px = await renderToPixels(f, 3, 1, [10, 60], name);
      expect(px(0, 0)).toEqual(at(0));
      expect(px(1, 0)).toEqual(at(128));
      expect(px(2, 0)).toEqual(at(255));
      f.destroy();
    });
  }
});
