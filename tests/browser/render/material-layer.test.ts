// Task_25: Materialebene im Browser (Canvas 2D). Prüft Pixel gegen die Gestaltungsregeln, nicht gegen eine
// eigene Ausgabe: deckende Fläche in Materialfarbe (Ansicht „Material“), Saum in Materialfarbe an der Kontur,
// Körperinneres in der Mischung überwiegend frei (Skalenfarbe bleibt lesbar), Export übernimmt die Ebene,
// Zeichenzeit im Budget.
import { describe, expect, it } from "vitest";
import { materialAppearance } from "../../../src/core/materials/appearance";
import { type SceneDocument, TEXTURES, type TextureId } from "../../../src/core/scene/types";
import { drawMaterialLayer, drawMaterialOver } from "../../../src/render/material-layer";
import { fieldPngWithLegend } from "../../../src/ui/field-image";
import { sampleScene } from "../../unit/core/scene/fixtures";

const W = 800;
const H = 400;
// Gebiet 0,2 m × 0,1 m auf 800 × 400 px: 4000 px/m, y nach oben
const view = { ox: 0, oy: H, scale: W / 0.2 };
const toPx = (x: number, y: number) => [
  Math.round(view.ox + x * view.scale),
  Math.round(view.oy - y * view.scale),
];

function render(doc: SceneDocument, mode: "blend" | "full") {
  const c = new OffscreenCanvas(W, H);
  const ctx = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
  drawMaterialLayer(ctx, { doc, view, dpr: 1, width: W, height: H, mode });
  return ctx.getImageData(0, 0, W, H).data;
}
const px = (d: Uint8ClampedArray, x: number, y: number) => {
  const i = 4 * (y * W + x);
  return [d[i], d[i + 1], d[i + 2], d[i + 3]] as const;
};
const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

/** ein großes, achsparalleles Rechteck aus Kupfer mit Textur `t` */
function slab(t: TextureId | undefined): SceneDocument {
  const d = sampleScene();
  d.shapes = [
    {
      id: "a",
      name: "Block",
      geometry: { kind: "rect", width: 0.1, height: 0.06 },
      transform: { x: 0.1, y: 0.05, rotation: 0 },
      material: "copper",
      role: { kind: "none" },
    },
  ];
  if (t)
    d.materials.copper = { ...(d.materials.copper as NonNullable<typeof d.materials.copper>), texture: t };
  return d;
}

describe("Materialebene", () => {
  it("Ansicht „Material“: Körper und Hintergrund deckend in Materialfarbe", () => {
    const d = slab("plain");
    const data = render(d, "full");
    const cu = materialAppearance("copper", d.materials.copper as never, d.materials).color;
    const [x, y] = toPx(0.1, 0.05) as [number, number];
    expect([...px(data, x, y)]).toEqual([...rgb(cu), 255]);
    // Hintergrund (Luft, Fluid ohne Muster) deckend in seiner Farbe
    const air = materialAppearance("air", d.materials.air as never, d.materials).color;
    expect([...px(data, 10, 10)]).toEqual([...rgb(air), 255]);
  });

  it("Mischung: Saum innen an der Kontur in Materialfarbe, außen und im Inneren frei", () => {
    const d = slab("plain");
    const data = render(d, "blend");
    const cu = rgb(materialAppearance("copper", d.materials.copper as never, d.materials).color);
    const [x0] = toPx(0.05, 0) as [number, number]; // linke Kante x = 0,05 m → 200 px
    const [, yc] = toPx(0, 0.05) as [number, number];
    expect([...px(data, x0 + 1, yc)]).toEqual([...cu, 255]);
    expect(px(data, x0 - 2, yc)[3]).toBe(0);
    const [xc] = toPx(0.1, 0) as [number, number];
    expect(px(data, xc, yc)[3]).toBe(0);
  });

  it("Mischung: je Textur bleiben ≥ 75 % des Körperinneren unbedeckt", () => {
    for (const t of TEXTURES) {
      const data = render(slab(t), "blend");
      // Inneres ohne Saum: 10 px Abstand zur Kontur
      const [x0, y0] = toPx(0.05, 0.08) as [number, number];
      const [x1, y1] = toPx(0.15, 0.02) as [number, number];
      let free = 0;
      let all = 0;
      for (let y = y0 + 10; y < y1 - 10; y++)
        for (let x = x0 + 10; x < x1 - 10; x++) {
          all++;
          if ((px(data, x, y)[3] as number) === 0) free++;
        }
      expect(free / all, t).toBeGreaterThanOrEqual(0.75);
      if (t !== "none" && t !== "plain") expect(free / all, `${t} hat ein Muster`).toBeLessThan(1);
    }
  });

  it("oberste Form gewinnt: Überlappung zeigt nur die obere Darstellung", () => {
    const d = slab("plain");
    d.shapes.push({
      id: "b",
      name: "Oben",
      geometry: { kind: "rect", width: 0.04, height: 0.04 },
      transform: { x: 0.1, y: 0.05, rotation: 0 },
      material: "pvc",
      role: { kind: "none" },
    });
    d.materials.pvc = { ...(d.materials.pvc as NonNullable<typeof d.materials.pvc>), texture: "plain" };
    const data = render(d, "full");
    const pvc = materialAppearance("pvc", d.materials.pvc, d.materials).color;
    const [x, y] = toPx(0.1, 0.05) as [number, number];
    expect([...px(data, x, y)]).toEqual([...rgb(pvc), 255]);
  });

  it("Export: PNG mit Ebene „Material“ zeigt die Materialfarbe im Feld", async () => {
    const d = slab("plain");
    const nx = 40;
    const ny = 20;
    const f = { theta: new Float32Array(nx * ny), nx, ny, tRef: 293.15 };
    const r = await fieldPngWithLegend(
      f as never,
      { colormap: "inferno", range: { min: 280, max: 320 } },
      { unit: "°C", ticks: [], isoMarks: [], isoLabel: null } as never,
      { background: "#000000", text: "#ffffff", muted: "#888888", font: "12px sans-serif" },
      800,
      { doc: d, mode: "full" },
    );
    const bmp = await createImageBitmap(r.blob);
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
    ctx.drawImage(bmp, 0, 0);
    const top = (r.height - r.field.height) / 2;
    const p = ctx.getImageData(r.field.width / 2, top + r.field.height / 2, 1, 1).data;
    const cu = rgb(materialAppearance("copper", d.materials.copper as never, d.materials).color);
    for (let k = 0; k < 3; k++) expect(Math.abs((p[k] as number) - (cu[k] as number))).toBeLessThanOrEqual(2);
  });

  it("drawMaterialOver legt die Ebene über vorhandenen Inhalt (Video-Einzelbild)", () => {
    const d = slab("plain");
    const c = new OffscreenCanvas(W, H);
    const ctx = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
    ctx.fillStyle = "#00ff00";
    ctx.fillRect(0, 0, W, H);
    drawMaterialOver(ctx, d, "blend", W, H);
    const data = ctx.getImageData(0, 0, W, H).data;
    const [xc, yc] = toPx(0.1, 0.05) as [number, number];
    expect([...px(data, xc, yc)]).toEqual([0, 255, 0, 255]); // Inneres frei: Feld bleibt
    const [x0] = toPx(0.05, 0) as [number, number];
    const cu = rgb(materialAppearance("copper", d.materials.copper as never, d.materials).color);
    expect([...px(data, x0 + 1, yc)]).toEqual([...cu, 255]);
  });

  it("Zeichenzeit: Median ≤ 4 ms für die Beispielszene auf 1440 × 900 (dpr 1)", () => {
    const d = sampleScene();
    const c = new OffscreenCanvas(1440, 900);
    const ctx = c.getContext("2d") as OffscreenCanvasRenderingContext2D;
    const v = { ox: 20, oy: 880, scale: 1400 / 0.2 };
    const times: number[] = [];
    for (let i = 0; i < 40; i++) {
      const t0 = performance.now();
      drawMaterialLayer(ctx, {
        doc: d,
        view: v,
        dpr: 1,
        width: 1440,
        height: 900,
        mode: i % 2 ? "full" : "blend",
      });
      ctx.getImageData(0, 0, 1, 1); // Zeichnen abschließen
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    expect(times[20]).toBeLessThanOrEqual(4);
  });
});
