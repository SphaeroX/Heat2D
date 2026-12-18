// Kantenfang-Anker verschieben, einfügen und löschen (Task_82): Ziehen eines Ankers rechnet nur die zwei
// Nachbarabschnitte neu (Live-Wire auf der Sollkante), Alt-Ziehen ohne Fang, Klick auf einen Anker setzt keinen
// Punkt, Ziehen am Startpunkt verschiebt statt zu schließen, Strg+Klick fügt ein, Entf löscht; nach dem Schließen
// mit Kantenfang bleibt der Umriss als Entwurf bearbeitbar (Enter übernimmt, Esc verwirft, Werkzeugwechsel
// übernimmt), Strg+Z/Strg+Y im Entwurf. Orakel: analytische Sollkontur und -fläche des synthetischen Autos
// (photo-fixtures.ts); Bild so gelegt, dass Bildpixel = Bildschirmpixel (1000 px/m, Weltursprung bei (0, 400) px).
import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { shapeArea } from "../../../../src/core/scene/geometry";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { Annotation, SceneDocument } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";
import { carArea, carBoundary, H, scenePhoto, W } from "../../core/trace/photo-fixtures";

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };
const IMAGE: Annotation = {
  id: "N1",
  kind: "image",
  src: "data:image/png;base64,QUFB",
  x: W / 2000,
  y: 0.4 - H / 2000,
  width: W / 1000,
  height: H / 1000,
  layer: "front",
  locked: true,
};
const PHOTO = scenePhoto("C");
const BOUNDARY = carBoundary();
const dist = ([x, y]: readonly number[]) =>
  Math.min(...BOUNDARY.map(([bx, by]) => Math.hypot(bx - (x as number), by - (y as number))));

function setup() {
  const doc: SceneDocument = { ...sampleScene(), shapes: [], annotations: [IMAGE] };
  const history = new SceneHistory(doc);
  const log = {
    commits: [] as Command[],
    annots: [] as (string | null)[],
    preview: null as SceneDocument | null,
  };
  let selected: string | null = null;
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => VIEW,
    fitView: () => VIEW,
    setView: () => {},
    preview: (d) => {
      log.preview = d;
    },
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
    imagePixels: () => PHOTO,
  };
  const ctl = new EditorController(host);
  ctl.setTool("polygon");
  ctl.setMagnet(true);
  return { ctl, history, log };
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
function drag(
  ctl: EditorController,
  from: readonly number[],
  to: [number, number],
  over: Partial<PointerInput> = {},
) {
  const [x0, y0] = from as [number, number];
  ctl.move(P(x0, y0, over));
  ctl.down(P(x0, y0, over));
  for (let k = 1; k <= 8; k++) ctl.move(P(x0 + ((to[0] - x0) * k) / 8, y0 + ((to[1] - y0) * k) / 8, over));
  ctl.up(P(to[0], to[1], over));
}
const points = (ctl: EditorController) => ctl.overlay().polygon?.points ?? [];
const anchors = (ctl: EditorController) => ctl.overlay().anchors?.points ?? [];
const same = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];

/** Klicks entlang des Dachs (3 px außen); der Anker [365, 20] liegt absichtlich im Himmel (Index 5) */
const ROOF: [number, number][] = [
  [125, 165],
  [130, 125],
  [177, 118],
  [222, 67],
  [340, 67],
  [365, 20],
  [393, 67],
  [453, 119],
  [490, 117],
];
const WRONG = 5;

/** Umriss rund ums Auto (3 px außen) mit absichtlich falschem Dachpunkt (Index 4) */
const CAR: [number, number][] = [
  [125, 165],
  [130, 125],
  [177, 118],
  [222, 67],
  [340, 20],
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
describe("Anker verschieben (offener Umriss)", () => {
  it("Ziehen: Anker rastet an die Kante, nur die zwei Nachbarabschnitte neu (Weg auf der Sollkante), Rest bitgleich", () => {
    const { ctl } = setup();
    for (const [x, y] of ROOF) click(ctl, x, y);
    const before = points(ctl);
    const a0 = anchors(ctl);
    expect(a0).toHaveLength(ROOF.length);
    const i4 = before.findIndex((p) => same(p, a0[WRONG - 1] as number[]));
    const i6 = before.findIndex((p) => same(p, a0[WRONG + 1] as number[]));
    drag(ctl, a0[WRONG] as number[], [365, 72]);
    const after = points(ctl);
    const a1 = anchors(ctl);
    expect(a1).toHaveLength(ROOF.length);
    expect(dist(a1[WRONG] as number[])).toBeLessThanOrEqual(1);
    // vor Anker 4 und ab Anker 6 bitgleich
    expect(after.slice(0, i4 + 1)).toEqual(before.slice(0, i4 + 1));
    const j6 = after.findIndex((p) => same(p, a1[WRONG + 1] as number[]));
    expect(after.slice(j6)).toEqual(before.slice(i6));
    // neue Abschnitte (Anker 4 … Anker 6) auf der Sollkante
    const mid = after.slice(i4, j6 + 1);
    const mean = mid.reduce((s, p) => s + dist(p), 0) / mid.length;
    expect(mean).toBeLessThanOrEqual(1);
  });

  it("Alt-Ziehen: Anker ohne Fang genau unter dem Zeiger", () => {
    const { ctl } = setup();
    for (const [x, y] of ROOF) click(ctl, x, y);
    drag(ctl, anchors(ctl)[WRONG] as number[], [366.3, 75.7], { alt: true });
    const a = anchors(ctl)[WRONG] as [number, number];
    expect(a[0]).toBeCloseTo(366.3, 6);
    expect(a[1]).toBeCloseTo(75.7, 6);
  });

  it("Klick ohne Ziehen auf einen Anker setzt keinen Punkt, wählt ihn an; Entf löscht ihn, Nachbarn verbunden", () => {
    const { ctl } = setup();
    for (const [x, y] of ROOF) click(ctl, x, y);
    const n = points(ctl).length;
    const a = anchors(ctl)[WRONG] as [number, number];
    click(ctl, a[0] + 2, a[1] - 1);
    expect(points(ctl)).toHaveLength(n);
    expect(ctl.overlay().anchors?.selected).toBe(WRONG);
    expect(ctl.deleteAnchor()).toBe(true);
    expect(anchors(ctl)).toHaveLength(ROOF.length - 1);
    // neuer Abschnitt Anker 4 → (ehemals) Anker 6 folgt dem Dach
    const a1 = anchors(ctl);
    const pts = points(ctl);
    const i4 = pts.findIndex((p) => same(p, a1[WRONG - 1] as number[]));
    const i5 = pts.findIndex((p) => same(p, a1[WRONG] as number[]));
    for (const p of pts.slice(i4, i5 + 1)) expect(dist(p)).toBeLessThanOrEqual(2);
  });

  it("Rücktaste nimmt weiterhin den zuletzt gesetzten Punkt (mit seinem Abschnitt) zurück", () => {
    const { ctl } = setup();
    for (const [x, y] of ROOF) click(ctl, x, y);
    expect(ctl.removeLastPoint()).toBe(true);
    expect(anchors(ctl)).toHaveLength(ROOF.length - 1);
  });

  it("Ziehen am Startpunkt verschiebt ihn und schließt nicht; Klick darauf schließt wie bisher", () => {
    const { ctl, log } = setup();
    for (const [x, y] of CAR) click(ctl, x, y);
    const s = anchors(ctl)[0] as [number, number];
    drag(ctl, s, [s[0] - 2, s[1] - 12]);
    expect(log.commits).toHaveLength(0);
    const s1 = anchors(ctl)[0] as [number, number];
    expect(s1[1]).toBeLessThan(s[1] - 8);
    expect(dist(s1)).toBeLessThanOrEqual(1);
    click(ctl, s1[0], s1[1]);
    expect(log.commits).toHaveLength(1);
  });

  it("Strg+Klick auf einen Abschnitt fügt dort einen Anker ein (Lage gleich)", () => {
    const { ctl } = setup();
    for (const [x, y] of ROOF) click(ctl, x, y);
    const n = points(ctl).length;
    click(ctl, 280, 70.5, { ctrl: true });
    expect(anchors(ctl)).toHaveLength(ROOF.length + 1);
    expect(points(ctl).length).toBeGreaterThanOrEqual(n);
    const ins = anchors(ctl)[4] as [number, number];
    expect(Math.abs(ins[0] - 280)).toBeLessThanOrEqual(1);
    // liegt auf dem gezeichneten Weg (geglättet mit 1,5 px Toleranz, Task_80)
    expect(dist(ins)).toBeLessThanOrEqual(1.5);
  });

  it("Trefferfläche: Touch 12 px, Maus 6 px", () => {
    const { ctl } = setup();
    for (const [x, y] of ROOF) click(ctl, x, y);
    const a = anchors(ctl)[WRONG] as [number, number];
    expect(ctl.anchorAt(P(a[0] + 10, a[1], { type: "touch" }))).toBe(WRONG);
    expect(ctl.anchorAt(P(a[0] + 10, a[1]))).toBeNull();
    expect(ctl.anchorAt(P(a[0] + 5, a[1]))).toBe(WRONG);
  });

  it("Zeiger über einem Anker: Ziehgriff (Cursor) und Hervorhebung", () => {
    const { ctl } = setup();
    for (const [x, y] of ROOF) click(ctl, x, y);
    const a = anchors(ctl)[WRONG] as [number, number];
    ctl.move(P(a[0] + 1, a[1]));
    expect(ctl.cursorAt(P(a[0] + 1, a[1]))).toBe("grab");
    expect(ctl.overlay().anchors?.hover).toBe(WRONG);
  });
});

const relErr = (cmd: Command | undefined, doc: SceneDocument) => {
  const s = doc.shapes[0];
  if (!s || !cmd) return Infinity;
  return Math.abs(shapeArea(s) * 1e6 - carArea()) / carArea();
};

describe("Entwurf nach dem Schließen", () => {
  function closed() {
    const t = setup();
    for (const [x, y] of CAR) click(t.ctl, x, y);
    click(t.ctl, 125, 165);
    return t;
  }

  it("Schließen legt die Form an und lässt die Anker als Entwurf sichtbar", () => {
    const { ctl, log, history } = closed();
    expect(log.commits).toHaveLength(1);
    expect(relErr(log.commits[0], history.doc)).toBeGreaterThan(0.02);
    expect(ctl.anchorDraft).toBe(true);
    expect(ctl.overlay().anchors?.closed).toBe(true);
    expect(anchors(ctl)).toHaveLength(CAR.length);
    expect(ctl.drawingPath).toBe(false);
  });

  it("Anker im Entwurf ziehen, Enter übernimmt: eine Stufe, Fläche ≤ 2 % neben der Sollfläche", () => {
    const { ctl, log, history } = closed();
    drag(ctl, anchors(ctl)[4] as number[], [340, 72]);
    expect(log.commits).toHaveLength(1);
    expect(log.preview).not.toBeNull();
    expect(ctl.finishPolygon()).toBe(true);
    expect(log.commits).toHaveLength(2);
    expect(ctl.anchorDraft).toBe(false);
    expect(ctl.tool).toBe("select");
    expect(history.doc.shapes).toHaveLength(1);
    expect(relErr(log.commits[1], history.doc)).toBeLessThanOrEqual(0.02);
    // Bild unverändert, nie ausgewählt
    expect(history.doc.annotations).toEqual([IMAGE]);
    expect(log.annots.filter((a) => a !== null)).toEqual([]);
  });

  it("Esc verwirft die Nachbearbeitung: Form bleibt wie geschlossen", () => {
    const { ctl, log, history } = closed();
    const geo = history.doc.shapes[0]?.geometry;
    drag(ctl, anchors(ctl)[4] as number[], [340, 72]);
    expect(ctl.cancel()).toBe(true);
    expect(ctl.anchorDraft).toBe(false);
    expect(log.commits).toHaveLength(1);
    expect(history.doc.shapes[0]?.geometry).toBe(geo);
    expect(log.preview).toBeNull();
  });

  it("Werkzeugwechsel übernimmt den Entwurf", () => {
    const { ctl, log, history } = closed();
    drag(ctl, anchors(ctl)[4] as number[], [340, 72]);
    ctl.setTool("rect");
    expect(log.commits).toHaveLength(2);
    expect(ctl.tool).toBe("rect");
    expect(relErr(log.commits[1], history.doc)).toBeLessThanOrEqual(0.02);
  });

  it("Doppelklick auf einen Abschnitt fügt im Entwurf einen Anker ein; Klick daneben setzt nichts", () => {
    const { ctl, log } = closed();
    ctl.doubleClick(P(300, 193.5));
    expect(anchors(ctl)).toHaveLength(CAR.length + 1);
    click(ctl, 600, 30);
    expect(anchors(ctl)).toHaveLength(CAR.length + 1);
    expect(log.commits).toHaveLength(1);
    expect(ctl.anchorDraft).toBe(true);
  });

  it("Strg+Z/Strg+Y im Entwurf: Ankeroperationen zurück und wieder her", () => {
    const { ctl } = closed();
    const a = anchors(ctl)[4] as [number, number];
    drag(ctl, a, [340, 72]);
    const moved = anchors(ctl)[4] as [number, number];
    expect(ctl.undoAnchor()).toBe(true);
    expect(anchors(ctl)[4]).toEqual(a);
    expect(ctl.redoAnchor()).toBe(true);
    expect(anchors(ctl)[4]).toEqual(moved);
    // nur eine Operation gespeichert
    expect(ctl.undoAnchor()).toBe(true);
    expect(ctl.undoAnchor()).toBe(false);
  });
});
