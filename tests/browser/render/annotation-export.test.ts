import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../src/core/scene/types";
import { drawAnnotations, drawClock } from "../../../src/render/annotation-draw";
import { fieldPngWithLegend } from "../../../src/ui/field-image";
import { sampleScene } from "../../unit/core/scene/fixtures";

// Task_34: Feldobjekte und Uhr im Export. Orakel: Pixel an bekannten Stellen auf schwarzem Grund
// (Text und Uhr hell, Hintergrundbild rot mit Deckkraft 0,4), PNG-Export mit Uhr oben links.

const style = { ink: "#ffffff", halo: "#000000", family: "sans-serif" };
const W = 400;
const H = 200;
function canvas() {
  const c = new OffscreenCanvas(W, H);
  const g = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  return g;
}
/** Anzahl heller Pixel (R > 128) im Rechteck */
function bright(g: OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number): number {
  const d = g.getImageData(x, y, w, h).data;
  let n = 0;
  for (let k = 0; k < d.length; k += 4) if ((d[k] as number) > 128) n++;
  return n;
}
const doc = (annotations: SceneDocument["annotations"]): SceneDocument => ({ ...sampleScene(), annotations });
// Gebiet 0,2 m × 0,1 m auf 400 × 200 px: 2000 px/m
const opts = { scale: 2000, oy: 0, fh: H, labelText: new Map<string, string>(), images: new Map() };

describe("Feldobjekte zeichnen", () => {
  it("Text links bündig ab dem Bezugspunkt, sonst nichts", () => {
    const g = canvas();
    drawAnnotations(g, doc([{ id: "N1", kind: "text", text: "HHHH", x: 0.05, y: 0.05, size: 0.01 }]), {
      ...opts,
      layer: "front",
      style,
    });
    // Bezugspunkt (100 px, 100 px), Texthöhe 20 px
    expect(bright(g, 100, 85, 60, 30)).toBeGreaterThan(30);
    expect(bright(g, 0, 0, 90, 200)).toBe(0);
    // Hintergrund-Durchgang zeichnet keinen Text
    const g2 = canvas();
    drawAnnotations(g2, doc([{ id: "N1", kind: "text", text: "HHHH", x: 0.05, y: 0.05, size: 0.01 }]), {
      ...opts,
      layer: "back",
      style,
    });
    expect(bright(g2, 0, 0, W, H)).toBe(0);
  });

  it("Beschriftung mit aufgelöstem Text an der Form; Clipart als Umriss", () => {
    const g = canvas();
    drawAnnotations(
      g,
      doc([
        { id: "N1", kind: "label", shape: "s2", template: "{name}", size: 0.01 },
        { id: "N2", kind: "image", src: "clipart:sun", x: 0.15, y: 0.05, width: 0.04, height: 0.04 },
      ]),
      { ...opts, labelText: new Map([["N1", "MMMM"]]), layer: "front", style },
    );
    // s2 bei (0,05; 0,05) → (100, 100), mittig
    expect(bright(g, 75, 90, 50, 20)).toBeGreaterThan(30);
    // Sonne um (300, 100), 80 px
    expect(bright(g, 260, 60, 80, 80)).toBeGreaterThan(30);
  });

  it("Hintergrundbild: Deckkraft 0,4 über dem Feld", () => {
    const red = new OffscreenCanvas(4, 4);
    const r = red.getContext("2d") as OffscreenCanvasRenderingContext2D;
    r.fillStyle = "#ff0000";
    r.fillRect(0, 0, 4, 4);
    const src = "data:image/png;base64,AAAA";
    const g = canvas();
    drawAnnotations(
      g,
      doc([{ id: "N1", kind: "image", src, x: 0.1, y: 0.05, width: 0.2, height: 0.1, layer: "back" }]),
      { ...opts, images: new Map([[src, red]]), layer: "back", style },
    );
    const p = g.getImageData(200, 100, 1, 1).data;
    expect(p[0]).toBeGreaterThan(95);
    expect(p[0]).toBeLessThan(110);
    expect(p[1]).toBe(0);
  });
});

describe("Uhr im PNG-Export", () => {
  it("Uhr oben links im Feld, über dem Feld gezeichnet", async () => {
    const nx = 40;
    const ny = 20;
    const f = { theta: new Float32Array(nx * ny), nx, ny, tRef: 280 };
    const r = await fieldPngWithLegend(
      f as never,
      { colormap: "inferno", range: { min: 280, max: 320 } },
      { unit: "°C", ticks: [], isoMarks: [], isoLabel: null } as never,
      { background: "#000000", text: "#ffffff", muted: "#888888", font: "12px sans-serif" },
      800,
      null,
      { draw: (ctx, _fw, _fh, oy) => drawClock(ctx, "t = 88:88", oy, style) },
    );
    const bmp = await createImageBitmap(r.blob);
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
    g.drawImage(bmp, 0, 0);
    const top = (r.height - r.field.height) / 2;
    expect(bright(g, 8, top + 6, 90, 20)).toBeGreaterThan(20);
    expect(bright(g, 200, top + 200, 100, 50)).toBe(0);
  });
});
