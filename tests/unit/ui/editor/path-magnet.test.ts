// Kantenfang im Pfad-Werkzeug (Task_77): Schalter an/aus, Alt-Klick ohne Fang, Linien-Modus mit Live-Wire-Abschnitt,
// Spline-/Bogen-Passpunkte rasten, Rücktaste nimmt den ganzen Abschnitt zurück, Bild wird nie ausgewählt.
// Orakel: analytische Sollkontur des synthetischen Autos (photo-fixtures.ts), Bild so gelegt, dass Bildpixel =
// Bildschirmpixel (1000 px/m, Weltursprung bei (0, 400) px); Fläche gegen die analytische Sollfläche.
import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { shapeArea } from "../../../../src/core/scene/geometry";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { Annotation, SceneDocument } from "../../../../src/core/scene/types";
import type { RgbaImage } from "../../../../src/core/trace/trace";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import { pathMagnetKey } from "../../../../src/ui/editor/shortcuts";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";
import { carArea, carBoundary, H, scenePhoto, W } from "../../core/trace/photo-fixtures";

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };
const SRC = "data:image/png;base64,QUFB";
/** Bild 640 × 260 px über Bildschirm x 0…640, y 0…260 (Welt 0…0,64 m × 0,14…0,4 m) */
const image = (over: Partial<Annotation & { kind: "image" }> = {}): Annotation => ({
  id: "N1",
  kind: "image",
  src: SRC,
  x: W / 2000,
  y: 0.4 - H / 2000,
  width: W / 1000,
  height: H / 1000,
  ...over,
});

const BOUNDARY = carBoundary();
const dist = ([x, y]: readonly [number, number]) =>
  Math.min(...BOUNDARY.map(([bx, by]) => Math.hypot(bx - x, by - y)));

function setup(
  over: Partial<Annotation & { kind: "image" }> = {},
  pixels: RgbaImage | null = scenePhoto("C"),
) {
  const doc: SceneDocument = { ...sampleScene(), shapes: [], annotations: [image(over)] };
  const history = new SceneHistory(doc);
  const log = { commits: [] as Command[], annots: [] as (string | null)[], asked: [] as string[] };
  let selected: string | null = null;
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => VIEW,
    fitView: () => VIEW,
    setView: () => {},
    preview: () => {},
    commit: (cmd) => {
      log.commits.push(cmd);
      history.execute(cmd);
    },
    selected: () => selected,
    select: (id) => {
      selected = id;
    },
    selectAnnotation: (id) => log.annots.push(id),
    selectedAnnotation: () => null,
    newShapeDefaults: (kind) => ({ name: `Neu ${kind}`, material: "copper" }),
    imagePixels: (src) => {
      log.asked.push(src);
      return pixels;
    },
  };
  return { ctl: new EditorController(host), history, log };
}

const P = (x: number, y: number, over: Partial<PointerInput> = {}): PointerInput => ({
  id: 1,
  x,
  y,
  type: "mouse",
  ...over,
});
function click(ctl: EditorController, x: number, y: number, over: Partial<PointerInput> = {}) {
  ctl.move(P(x, y, over));
  ctl.down(P(x, y, over));
  ctl.up(P(x, y, over));
}
const points = (ctl: EditorController) => ctl.overlay().polygon?.points ?? [];

describe("Kantenfang an/aus", () => {
  it("Standard aus; setMagnet/toggleMagnet schalten, Werkzeugwechsel behält den Zustand", () => {
    const { ctl } = setup();
    expect(ctl.magnet).toBe(false);
    ctl.setMagnet(true);
    expect(ctl.magnet).toBe(true);
    ctl.setTool("spline");
    ctl.setTool("polygon");
    expect(ctl.magnet).toBe(true);
    ctl.toggleMagnet();
    expect(ctl.magnet).toBe(false);
  });

  it("aus: Klick 4 px neben der Kante bleibt (Alt, ohne Raster) unter dem Zeiger", () => {
    const { ctl } = setup();
    ctl.setTool("polygon");
    click(ctl, 124, 165, { alt: true });
    const p = points(ctl)[0] as [number, number];
    expect(p[0]).toBeCloseTo(124, 6);
    expect(p[1]).toBeCloseTo(165, 6);
  });

  it("an: Klick 4 px neben der Kante rastet ≤ 1 px an die Sollkontur", () => {
    const { ctl } = setup();
    ctl.setTool("polygon");
    ctl.setMagnet(true);
    click(ctl, 124, 165);
    expect(dist(points(ctl)[0] as [number, number])).toBeLessThanOrEqual(1);
  });

  it("an, aber Alt-Klick: ohne Fang genau unter dem Zeiger", () => {
    const { ctl } = setup();
    ctl.setTool("polygon");
    ctl.setMagnet(true);
    click(ctl, 124, 165, { alt: true });
    const p = points(ctl)[0] as [number, number];
    expect(p[0]).toBeCloseTo(124, 6);
    expect(p[1]).toBeCloseTo(165, 6);
  });

  it("Bildpixel noch nicht verfügbar (Dekodieren läuft): kein Fang, kein Fehler", () => {
    const { ctl, log } = setup({}, null);
    ctl.setTool("polygon");
    ctl.setMagnet(true);
    click(ctl, 124, 165, { alt: false });
    expect(log.asked).toContain(SRC);
    expect(points(ctl)).toHaveLength(1);
  });
});

describe("Linien-Modus mit Live-Wire", () => {
  it("zweiter Klick: Abschnitt folgt der Kante (Zwischenpunkte ≤ 2 px), Vorschau am Zeiger, Rücktaste nimmt ihn ganz zurück", () => {
    const { ctl } = setup();
    ctl.setTool("polygon");
    ctl.setMagnet(true);
    click(ctl, 124, 144);
    ctl.move(P(176, 116));
    const wire = ctl.overlay().wire ?? [];
    expect(wire.length).toBeGreaterThan(3);
    click(ctl, 176, 116);
    const pts = points(ctl);
    expect(pts.length).toBeGreaterThan(3);
    for (const p of pts) expect(dist(p)).toBeLessThanOrEqual(2);
    expect(ctl.removeLastPoint()).toBe(true);
    expect(points(ctl)).toHaveLength(1);
  });

  it("Umriss rund ums Auto mit 3 px Klickfehler: Körperfläche ≤ 2 % neben der Sollfläche, Bild unverändert und nie ausgewählt", () => {
    const { ctl, history, log } = setup({ layer: "front" });
    ctl.setTool("polygon");
    ctl.setMagnet(true);
    // Klicks entlang der Kontur (Bildpixel), je 3 px nach außen versetzt; Start und Schluss am Bug
    const clicks: [number, number][] = [
      [125, 165],
      [130, 125],
      [177, 118],
      [222, 67],
      [340, 67],
      [393, 67],
      [453, 119],
      [490, 117],
      [515, 140],
      [515, 175],
      [470, 193],
      [440, 225],
      [405, 193],
      [235, 193],
      [200, 225],
      [165, 193],
      [126, 186],
    ];
    for (const [x, y] of clicks) click(ctl, x, y);
    click(ctl, 125, 165); // schließt am ersten Punkt
    expect(log.commits).toHaveLength(1);
    const cmd = log.commits[0] as Command & { type: "addShape" };
    expect(cmd.type).toBe("addShape");
    const area = shapeArea(cmd.shape) * 1e6; // m² → px²
    expect(Math.abs(area - carArea()) / carArea()).toBeLessThanOrEqual(0.02);
    expect(history.doc.annotations).toEqual([image({ layer: "front" })]);
    expect(log.annots.filter((a) => a !== null)).toEqual([]);
  });
});

describe("Spline- und Bogen-Modus", () => {
  it("Spline-Passpunkt rastet an die Kante (ohne Live-Wire-Weg)", () => {
    const { ctl } = setup();
    ctl.setTool("spline");
    ctl.setMagnet(true);
    click(ctl, 124, 165);
    const n = ctl.overlay().spline?.nodes ?? [];
    expect(n).toHaveLength(1);
    expect(dist((n[0] as { at: [number, number] }).at)).toBeLessThanOrEqual(1);
    expect(ctl.overlay().wire ?? null).toBeNull();
  });

  it("Bogen: Durchgangs- und Endpunkt rasten an die Kante", () => {
    const { ctl } = setup();
    ctl.setTool("polygon");
    ctl.setMagnet(true);
    click(ctl, 124, 165);
    ctl.setSegmentMode("arc");
    click(ctl, 130, 125);
    click(ctl, 177, 116);
    const n = ctl.overlay().spline?.nodes ?? [];
    expect(n.length).toBeGreaterThanOrEqual(2);
    expect(ctl.overlay().spline?.via ?? null).toBeNull();
    for (const q of n) expect(dist(q.at)).toBeLessThanOrEqual(1);
  });
});

describe("Kürzel M", () => {
  const key = (
    k: string,
    over: Partial<{ ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey: boolean }> = {},
  ) => ({
    key: k,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    ...over,
  });
  it("M bzw. m = Kantenfang umschalten; mit Strg, Umschalt, Alt oder Cmd nicht", () => {
    expect(pathMagnetKey(key("m"))).toBe(true);
    expect(pathMagnetKey(key("M"))).toBe(true);
    expect(pathMagnetKey(key("m", { ctrlKey: true }))).toBe(false);
    expect(pathMagnetKey(key("M", { shiftKey: true }))).toBe(false);
    expect(pathMagnetKey(key("m", { altKey: true }))).toBe(false);
    expect(pathMagnetKey(key("m", { metaKey: true }))).toBe(false);
    expect(pathMagnetKey(key("l"))).toBe(false);
  });
});
