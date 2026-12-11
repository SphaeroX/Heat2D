// Task_52: PNG-Kodierer ohne DOM (Feldbilder der Ergebnisse, auch im Headless-Host) – Signatur, Chunks mit
// CRC32 (Prüfwert der Spezifikation), Pixel nach Inflate unverändert.
import { describe, expect, it } from "vitest";
import { crc32, encodePng } from "../../../src/render/png";

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

describe("crc32", () => {
  it("Prüfwert „123456789“ = CBF43926", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});

describe("encodePng", () => {
  it("RGBA 3×2: Signatur, IHDR, IDAT mit Filter 0 je Zeile, IEND, CRC stimmt", async () => {
    const w = 3;
    const h = 2;
    const rgba = new Uint8Array(w * h * 4).map((_, i) => (i * 37) % 256);
    const png = await encodePng(rgba, w, h);
    expect(Array.from(png.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
    const chunks: { type: string; data: Uint8Array }[] = [];
    for (let o = 8; o < png.length; ) {
      const len = dv.getUint32(o);
      const type = new TextDecoder().decode(png.subarray(o + 4, o + 8));
      const data = png.subarray(o + 8, o + 8 + len);
      expect(dv.getUint32(o + 8 + len)).toBe(crc32(png.subarray(o + 4, o + 8 + len)));
      chunks.push({ type, data });
      o += 12 + len;
    }
    expect(chunks.map((c) => c.type)).toEqual(["IHDR", "IDAT", "IEND"]);
    const ihdr = new DataView((chunks[0] as { data: Uint8Array }).data.slice().buffer);
    expect([ihdr.getUint32(0), ihdr.getUint32(4), ihdr.getUint8(8), ihdr.getUint8(9)]).toEqual([w, h, 8, 6]);
    const raw = await inflate((chunks[1] as { data: Uint8Array }).data);
    expect(raw.length).toBe(h * (1 + 4 * w));
    for (let y = 0; y < h; y++) {
      expect(raw[y * (1 + 4 * w)]).toBe(0);
      expect(Array.from(raw.subarray(y * (1 + 4 * w) + 1, (y + 1) * (1 + 4 * w)))).toEqual(
        Array.from(rgba.subarray(y * 4 * w, (y + 1) * 4 * w)),
      );
    }
  });
});
