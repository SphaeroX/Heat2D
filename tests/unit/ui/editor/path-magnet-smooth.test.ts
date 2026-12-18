// Task_80: Kantenfang im Pfad-Werkzeug übernimmt den Live-Wire-Abschnitt geglättet: entlang einer geraden Bildkante
// genau eine Strecke (keine Zwischenpunkte), an einer Rundung ein ruhiger Zug ohne Richtungssprünge > 20°.
// Bild so gelegt, dass Bildpixel = Bildschirmpixel (1000 px/m, Weltursprung bei (0, 400) px).
import { describe, expect, it } from "vitest";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { Annotation, SceneDocument } from "../../../../src/core/scene/types";
import type { RgbaImage } from "../../../../src/core/trace/trace";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";
import { H, scenePhoto, W } from "../../core/trace/photo-fixtures";

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };
const image: Annotation = {
  id: "N1",
  kind: "image",
  src: "data:image/png;base64,QUFB",
  x: W / 2000,
  y: 0.4 - H / 2000,
  width: W / 1000,
  height: H / 1000,
};

/** dunkles Rechteck x 100…500, y 60,5…200 auf hellem Grund (640 × 260) */
function rectImage(): RgbaImage {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const cy = Math.max(0, Math.min(j + 1, 200) - Math.max(j, 60.5));
      const c = i >= 100 && i < 500 ? cy : 0;
      const p = 4 * (j * W + i);
      data[p] = data[p + 1] = data[p + 2] = Math.round(230 * (1 - c) + 40 * c);
      data[p + 3] = 255;
    }
  return { width: W, height: H, data };
}

function setup(pixels: RgbaImage) {
  const doc: SceneDocument = { ...sampleScene(), shapes: [], annotations: [image] };
  const history = new SceneHistory(doc);
  let selected: string | null = null;
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => VIEW,
    fitView: () => VIEW,
    setView: () => {},
    preview: () => {},
    commit: (cmd) => history.execute(cmd),
    selected: () => selected,
    select: (id) => {
      selected = id;
    },
    selectAnnotation: () => {},
    selectedAnnotation: () => null,
    newShapeDefaults: (kind) => ({ name: `Neu ${kind}`, material: "copper" }),
    imagePixels: () => pixels,
  };
  const ctl = new EditorController(host);
  ctl.setTool("polygon");
  ctl.setMagnet(true);
  return ctl;
}
const P = (x: number, y: number): PointerInput => ({ id: 1, x, y, type: "mouse" });
function click(ctl: EditorController, x: number, y: number) {
  ctl.move(P(x, y));
  ctl.down(P(x, y));
  ctl.up(P(x, y));
}
const points = (ctl: EditorController) => ctl.overlay().polygon?.points ?? [];

describe("Kantenfang geglättet (Task_80)", () => {
  it("gerade Bildkante: zwei Klicks → genau eine Strecke ohne Zwischenpunkte", () => {
    const ctl = setup(rectImage());
    click(ctl, 150, 58);
    click(ctl, 430, 63);
    const pts = points(ctl);
    expect(pts).toHaveLength(2);
    for (const [, y] of pts) expect(Math.abs(y - 60.5)).toBeLessThanOrEqual(0.5);
  });

  it("Rundung am Bug: ruhiger Zug, an inneren Punkten keine Richtungssprünge > 20°", () => {
    const ctl = setup(scenePhoto("C"));
    click(ctl, 124, 150);
    click(ctl, 150, 117);
    const p = points(ctl);
    expect(p.length).toBeGreaterThan(3);
    for (let k = 1; k + 1 < p.length; k++) {
      const [x0, y0] = p[k - 1] as [number, number];
      const [x1, y1] = p[k] as [number, number];
      const [x2, y2] = p[k + 1] as [number, number];
      const t = Math.abs(
        Math.atan2(
          (x1 - x0) * (y2 - y1) - (y1 - y0) * (x2 - x1),
          (x1 - x0) * (x2 - x1) + (y1 - y0) * (y2 - y1),
        ),
      );
      expect((t * 180) / Math.PI).toBeLessThanOrEqual(20);
    }
  });
});
