// Pixel-Hilfen für Render-Tests: Textur lesen, PNG kodieren/dekodieren, toleranter Bildvergleich.

/** Liest eine rgba8unorm-Textur; Rückgabe: Zugriff (x, y) → [r, g, b, a] und die Rohdaten (dicht). */
export async function readPixels(device: GPUDevice, tex: GPUTexture, w: number, h: number) {
  const data = await readRgba(device, tex, w, h);
  return (x: number, y: number) => [...data.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
}

export async function readRgba(
  device: GPUDevice,
  tex: GPUTexture,
  w: number,
  h: number,
): Promise<Uint8Array> {
  const bytesPerRow = Math.ceil((w * 4) / 256) * 256;
  const buf = device.createBuffer({
    size: bytesPerRow * h,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  const enc = device.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow }, [w, h]);
  device.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const raw = new Uint8Array(buf.getMappedRange());
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) out.set(raw.subarray(y * bytesPerRow, y * bytesPerRow + w * 4), y * w * 4);
  buf.unmap();
  buf.destroy();
  return out;
}

/** RGBA (dicht, nicht vormultipliziert) → PNG als Base64. */
export async function encodePng(rgba: Uint8Array, w: number, h: number): Promise<string> {
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  const blob = await c.convertToBlob({ type: "image/png" });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** PNG (Base64) → RGBA (dicht). */
export async function decodePng(base64: string): Promise<{ w: number; h: number; rgba: Uint8Array }> {
  const bin = atob(base64);
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
  return { w: bmp.width, h: bmp.height, rgba: new Uint8Array(img.data.buffer) };
}

/** Anteil der Pixel, deren größte Kanalabweichung `tol` übersteigt, und die größte Abweichung. */
export function compareRgba(
  a: Uint8Array,
  b: Uint8Array,
  tol: number,
): { badFraction: number; maxDiff: number } {
  let bad = 0;
  let maxDiff = 0;
  const n = Math.min(a.length, b.length) / 4;
  for (let p = 0; p < n; p++) {
    let d = 0;
    for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs((a[p * 4 + c] ?? 0) - (b[p * 4 + c] ?? 0)));
    if (d > tol) bad++;
    maxDiff = Math.max(maxDiff, d);
  }
  return { badFraction: a.length === b.length ? bad / n : 1, maxDiff };
}
