import { describe, expect, it } from "vitest";
import { buildLut, COLORMAPS } from "../../../src/render/colormap";
import { fieldToRgba, isothermSegments, overlayLevels } from "../../../src/render/field-2d";
import { ARROW_TARGET_PX, arrowMaxCssPx, arrowWindow, colorAt } from "../../../src/render/scale";

// Task_12: Feld- und Overlay-Darstellung ohne WebGPU (Canvas 2D). Orakel: die Farbformel des Shaders
// (`colorAt`), analytische Isothermen-Lage im linearen Feld und die Pfeilraster-Formel aus Task_10.

describe("Feld als RGBA (Canvas 2D, gleiche Farbformel wie field.wgsl)", () => {
  it("jede Zelle hat die Farbe von colorAt; Zeile j = 0 liegt unten (Bildzeile ny − 1)", () => {
    const nx = 5;
    const ny = 3;
    const tRef = 300;
    const theta = Float32Array.from({ length: nx * ny }, (_, p) => (p % nx) * 4 - 8 + Math.floor(p / nx));
    const out = new Uint8ClampedArray(nx * ny * 4);
    fieldToRgba(theta, nx, ny, tRef, { min: 290, max: 305 }, buildLut(COLORMAPS.viridis), out);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const T = (theta[j * nx + i] as number) + tRef;
        const rgb = colorAt("viridis", T, 290, 305);
        const o = ((ny - 1 - j) * nx + i) * 4;
        expect([out[o], out[o + 1], out[o + 2], out[o + 3]]).toEqual([...rgb, 255]);
      }
    }
  });
});

describe("Isothermen (Marching Squares auf den Zellmittelpunkten)", () => {
  it("lineares Feld: Segmente liegen exakt auf der analytischen Linie", () => {
    // θ = 0,7·u + 0,3·v mit u, v = Zellmittelpunkt-Koordinaten (i + ½, j + ½)
    const nx = 12;
    const ny = 9;
    const theta = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) theta[j * nx + i] = 0.7 * (i + 0.5) + 0.3 * (j + 0.5);
    const level = 4.2;
    const seg = isothermSegments(theta, nx, ny, level);
    expect(seg.length).toBeGreaterThan(0);
    expect(seg.length % 4).toBe(0);
    for (let k = 0; k < seg.length; k += 2) {
      const x = seg[k] as number;
      const y = seg[k + 1] as number;
      expect(0.7 * x + 0.3 * y).toBeCloseTo(level, 4);
      expect(x).toBeGreaterThanOrEqual(0.5);
      expect(x).toBeLessThanOrEqual(nx - 0.5);
    }
    // Länge der Linie innerhalb der Hülle der Mittelpunkte = Summe der Segmentlängen
    let len = 0;
    for (let k = 0; k < seg.length; k += 4) {
      len += Math.hypot(
        (seg[k + 2] as number) - (seg[k] as number),
        (seg[k + 3] as number) - (seg[k + 1] as number),
      );
    }
    // analytisch: Schnitt der Geraden 0,7x + 0,3y = 4,2 mit [0,5; 11,5] × [0,5; 8,5]
    const yAt = (x: number) => (level - 0.7 * x) / 0.3;
    const xAt = (y: number) => (level - 0.3 * y) / 0.7;
    const a: [number, number] = [xAt(8.5), 8.5];
    const b: [number, number] = [5.785714285714286, 0.5];
    expect(yAt(b[0])).toBeCloseTo(0.5, 9);
    expect(len).toBeCloseTo(Math.hypot(a[0] - b[0], a[1] - b[1]), 4);
  });

  it("Niveaus: (T − Versatz)/Abstand ganzzahlig, nur im Wertebereich", () => {
    const lv = overlayLevels(293.2, 305.9, 5, 273.15);
    expect(lv.length).toBe(2);
    expect(lv[0]).toBeCloseTo(298.15, 10);
    expect(lv[1]).toBeCloseTo(303.15, 10);
    expect(overlayLevels(300, 300, 5, 0)).toEqual([300]);
    expect(overlayLevels(300, 301, 0, 0)).toEqual([]);
  });
});

describe("Pfeilraster (gemeinsam für GPU und CPU)", () => {
  it("Abstand als Zweierpotenz der Zellen, nur sichtbarer Ausschnitt", () => {
    // 128 Zellen auf 512 CSS-px (dpr 1): 4 px je Zelle → Abstand 8 Zellen (32 px ≈ 28 px)
    const view = { width: 600, height: 600, dpr: 1, field: { x: 44, y: 44, w: 512, h: 512 } };
    const w = arrowWindow(view, 128, 128);
    expect(w).toEqual({ s: 8, a0: 0, b0: 0, na: 16, nb: 16 });
    expect(arrowMaxCssPx(view, 128, w.s)).toBeCloseTo(Math.min(0.9 * 8 * 4, 2 * ARROW_TARGET_PX), 12);
    // nach rechts geschoben: linke Hälfte des Felds außerhalb
    const half = arrowWindow({ ...view, field: { x: -256, y: 44, w: 512, h: 512 } }, 128, 128);
    expect(half.a0).toBe(7);
    expect(half.na).toBe(9);
    expect(arrowWindow({ ...view, field: { x: 0, y: 0, w: 0, h: 0 } }, 128, 128).na).toBe(0);
  });
});
