// Bogen im Pfad-Werkzeug (Task_73): A = Bogen über drei Punkte (Klick Durchgangspunkt, Klick Endpunkt), erneut A
// bzw. Umschalter = tangentialer Bogen (ein Klick). Orakel: Weltlage der Klickpunkte bei bekanntem Maßstab,
// Kontur = buildMixedContour der Punkte (Bögen gegen Kreis/Fläche in tests/unit/core/scene/mixed-path-arc.test.ts
// geprüft), Radius-Chip gegen den Umkreisradius der drei Weltpunkte (analytisch), Formtyp, Kommandos.
import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { localToWorld } from "../../../../src/core/scene/geometry";
import { SceneHistory } from "../../../../src/core/scene/history";
import { buildMixedContour, type MixedPoint, type SegmentKind } from "../../../../src/core/scene/mixed-path";
import type { Annotation, PathNode, SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import { pathModeKey } from "../../../../src/ui/editor/shortcuts";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

/** 1000 px/m, Weltursprung bei (0, 400) px. */
const VIEW: View = { scale: 1000, ox: 0, oy: 400 };
const W = (x: number, y: number): [number, number] => [x / 1000, (400 - y) / 1000];

function setup(tool: "polygon" | "spline" = "polygon", doc?: SceneDocument) {
  const history = new SceneHistory(doc ?? ({ ...sampleScene(), shapes: [] } as SceneDocument));
  const log = { commits: [] as Command[], notes: [] as string[], annots: [] as (string | null)[] };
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
    notify: (key) => log.notes.push(key),
    selectAnnotation: (id) => log.annots.push(id),
    selectedAnnotation: () => null,
    newShapeDefaults: (kind) => ({ name: `Neu ${kind}`, material: "copper" }),
  };
  const ctl = new EditorController(host);
  ctl.setTool(tool);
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
  ctl.down(P(x, y, over));
  ctl.up(P(x, y, over));
}
const last = (d: SceneDocument) => d.shapes[d.shapes.length - 1] as Shape;
function worldContour(s: Shape): PathNode[] {
  if (s.geometry.kind !== "path") throw new Error(`kein Pfad: ${s.geometry.kind}`);
  return (s.geometry.contours[0] as PathNode[]).map((n) => {
    const [x, y] = localToWorld(s.transform, [n[0], n[1]]);
    return n.length === 6 ? [x, y, n[2], n[3], n[4], n[5]] : [x, y];
  });
}
function expectNodes(a: readonly PathNode[], b: readonly PathNode[]) {
  expect(a).toHaveLength(b.length);
  a.forEach((n, i) => {
    const m = b[i] as PathNode;
    expect(n.length, `Knoten ${i}`).toBe(m.length);
    n.forEach((v, j) => {
      expect(v).toBeCloseTo(m[j] as number, 12);
    });
  });
}
const mp = (x: number, y: number, through?: [number, number]): MixedPoint => {
  const [wx, wy] = W(x, y);
  return through ? { x: wx, y: wy, through: W(through[0], through[1]) } : { x: wx, y: wy };
};
/** Umkreisradius dreier Punkte: r = abc / (4·Fläche) */
function circumradius(a: [number, number], b: [number, number], c: [number, number]): number {
  const ab = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
  const area2 = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return (ab * bc * ca) / (2 * area2);
}

describe("Kürzel A", () => {
  it("A = Bogen (nur bei offenem Umriss gefragt), Umschalt egal, mit Strg/Alt nicht", () => {
    const k = (key: string, over: Partial<{ shiftKey: boolean; ctrlKey: boolean; altKey: boolean }> = {}) =>
      pathModeKey({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...over });
    expect(k("a")).toEqual({ mode: "arc", smooth: false });
    expect(k("A", { shiftKey: true })).toEqual({ mode: "arc", smooth: false });
    expect(k("a", { ctrlKey: true })).toBeNull();
    expect(k("a", { altKey: true })).toBeNull();
  });
});

describe("Pfad-Werkzeug: Bogen über drei Punkte", () => {
  it("Linie → A → Durchgangspunkt → Klick auf den Start: Halbkreis als Pfadform", () => {
    const { ctl, history, log } = setup();
    click(ctl, 100, 300);
    click(ctl, 300, 300);
    ctl.setSegmentMode("arc");
    expect(ctl.segmentMode).toBe("arc");
    expect(ctl.arcTangential).toBe(false);
    click(ctl, 200, 200);
    expect(log.commits).toHaveLength(0);
    click(ctl, 101, 301);
    expect(log.commits).toHaveLength(1);
    const s = last(history.doc);
    expect(s.geometry.kind).toBe("path");
    expectNodes(
      worldContour(s),
      buildMixedContour([mp(100, 300, [200, 200]), mp(300, 300)], ["line", "arc"], true),
    );
    expect(ctl.tool).toBe("select");
  });

  it("Bogen mitten im Umriss, danach Linie, Enter schließt mit Linie", () => {
    const { ctl, history } = setup();
    click(ctl, 100, 300);
    click(ctl, 300, 300);
    ctl.setSegmentMode("arc");
    click(ctl, 360, 240);
    click(ctl, 300, 180);
    ctl.setSegmentMode("line");
    click(ctl, 100, 180);
    expect(ctl.finishPolygon()).toBe(true);
    const pts = [mp(100, 300), mp(300, 300), mp(300, 180, [360, 240]), mp(100, 180)];
    const segs: SegmentKind[] = ["line", "arc", "line", "line"];
    expectNodes(worldContour(last(history.doc)), buildMixedContour(pts, segs, true));
  });

  it("Vorschau: Durchgangspunkt markiert, Radius-Chip = Umkreisradius (m) am Zeiger", () => {
    const { ctl } = setup();
    click(ctl, 100, 300);
    click(ctl, 300, 300);
    ctl.setSegmentMode("arc");
    ctl.move(P(350, 250));
    expect(ctl.overlay().spline?.radius ?? null).toBeNull();
    click(ctl, 360, 240);
    expect(ctl.overlay().spline?.via).toEqual([360, 240]);
    ctl.move(P(300, 180));
    const ov = ctl.overlay().spline;
    const r = circumradius(W(300, 300), W(360, 240), W(300, 180));
    expect(ov?.radius?.r).toBeCloseTo(r, 12);
    expect(ov?.radius?.at).toEqual([300, 180]);
    expect(ov?.closed).toBe(false);
  });

  it("Rücktaste nimmt Bogenpunkte einzeln zurück (Endpunkt → Durchgangspunkt → voriger Punkt)", () => {
    const { ctl } = setup();
    click(ctl, 100, 300);
    click(ctl, 300, 300);
    ctl.setSegmentMode("arc");
    click(ctl, 360, 240);
    click(ctl, 300, 180);
    expect(ctl.removeLastPoint()).toBe(true);
    expect(ctl.segmentMode).toBe("arc");
    expect(ctl.overlay().spline?.via).toEqual([360, 240]);
    expect(ctl.overlay().spline?.nodes).toHaveLength(2);
    expect(ctl.removeLastPoint()).toBe(true);
    expect(ctl.overlay().spline?.via ?? null).toBeNull();
    expect(ctl.overlay().spline?.nodes).toHaveLength(2);
    expect(ctl.removeLastPoint()).toBe(true);
    expect(ctl.overlay().spline?.nodes).toHaveLength(1);
  });

  it("kollineare Punkte: Hinweis, Abschnitt wird Strecke (reine Linien bleiben ein Polygon)", () => {
    const { ctl, history, log } = setup();
    click(ctl, 100, 300);
    click(ctl, 300, 300);
    ctl.setSegmentMode("arc");
    click(ctl, 300, 250);
    click(ctl, 300, 150);
    expect(log.notes).toEqual(["arc.straight"]);
    ctl.setSegmentMode("line");
    expect(ctl.finishPolygon()).toBe(true);
    expect(last(history.doc).geometry.kind).toBe("polygon");
  });

  it("Bogen über 359°: Hinweis, Endpunkt nicht übernommen", () => {
    const { ctl, log } = setup();
    // Kreis um (250 | 300) mit r = 200 px: Start bei 0°, Durchgang bei 180°, Ende knapp vor dem Start (−0,5°)
    const at = (deg: number): [number, number] => [
      250 + 200 * Math.cos((deg * Math.PI) / 180),
      300 - 200 * Math.sin((deg * Math.PI) / 180),
    ];
    click(ctl, 100, 100);
    click(ctl, ...at(0));
    ctl.setSegmentMode("arc");
    click(ctl, ...at(180));
    // Alt: ohne Fangraster, sonst rastet der Endpunkt auf den letzten Punkt
    const [ex, ey] = at(-0.5);
    click(ctl, ex, ey, { alt: true });
    expect(log.notes).toEqual(["arc.tooLarge"]);
    expect(ctl.overlay().spline?.nodes).toHaveLength(2);
    expect(ctl.overlay().spline?.via).toEqual(at(180));
  });

  it("Esc verwirft auch den offenen Durchgangspunkt; Tab führt vom Bogen zur Linie", () => {
    const { ctl } = setup();
    click(ctl, 100, 300);
    ctl.setSegmentMode("arc");
    click(ctl, 200, 200);
    ctl.toggleSegmentMode();
    expect(ctl.segmentMode).toBe("line");
    expect(ctl.overlay().spline?.via ?? null).toBeNull();
    ctl.setSegmentMode("arc");
    click(ctl, 200, 200);
    expect(ctl.cancel()).toBe(true);
    expect(ctl.busy).toBe(false);
    expect(ctl.segmentMode).toBe("line");
  });
});

describe("Pfad-Werkzeug: tangentialer Bogen", () => {
  it("erneutes A schaltet auf tangential; ein Klick setzt den Endpunkt", () => {
    const { ctl, history } = setup();
    click(ctl, 100, 300);
    click(ctl, 300, 300);
    ctl.setSegmentMode("arc");
    ctl.setSegmentMode("arc");
    expect(ctl.arcTangential).toBe(true);
    click(ctl, 400, 200);
    ctl.setSegmentMode("line");
    click(ctl, 100, 200);
    expect(ctl.finishPolygon()).toBe(true);
    const pts = [mp(100, 300), mp(300, 300), mp(400, 200), mp(100, 200)];
    expectNodes(
      worldContour(last(history.doc)),
      buildMixedContour(pts, ["line", "arc", "line", "line"], true),
    );
    // nochmals A: zurück zum Bogen über drei Punkte
    ctl.setTool("polygon");
    click(ctl, 100, 300);
    ctl.setSegmentMode("arc");
    ctl.setSegmentMode("arc");
    ctl.setSegmentMode("arc");
    expect(ctl.arcTangential).toBe(false);
  });

  it("Radius-Chip beim tangentialen Bogen: Viertelkreis r = 100 px = 0,1 m", () => {
    const { ctl } = setup();
    click(ctl, 100, 300);
    click(ctl, 300, 300);
    ctl.setSegmentMode("arc");
    ctl.setSegmentMode("arc");
    ctl.move(P(400, 200));
    expect(ctl.overlay().spline?.radius?.r).toBeCloseTo(0.1, 12);
  });

  it("Klick auf den Start schließt mit tangentialem Bogen", () => {
    const { ctl, history } = setup();
    click(ctl, 100, 300);
    click(ctl, 300, 300);
    click(ctl, 300, 200);
    ctl.setSegmentMode("arc");
    ctl.setSegmentMode("arc");
    click(ctl, 101, 301);
    const pts = [mp(100, 300), mp(300, 300), mp(300, 200)];
    expectNodes(worldContour(last(history.doc)), buildMixedContour(pts, ["line", "line", "arc"], true));
  });

  it("als erster Abschnitt ohne Vorgänger: Hinweis, Strecke", () => {
    const { ctl, log } = setup();
    click(ctl, 100, 300);
    ctl.setSegmentMode("arc");
    ctl.setSegmentMode("arc");
    click(ctl, 300, 300);
    expect(log.notes).toEqual(["arc.straight"]);
    expect(ctl.overlay().spline?.nodes).toHaveLength(2);
  });
});

describe("Bogen über einer Bildvorlage (Nachzeichnen)", () => {
  const image = (layer: "front" | "back"): Annotation => ({
    id: "B1",
    kind: "image",
    src: "clipart:sun",
    x: 0.0517,
    y: 0.0517,
    width: 0.45,
    height: 0.33,
    layer,
  });

  for (const layer of ["front", "back"] as const) {
    it(`Bild „${layer}“: Bogenklicks setzen Punkte, Bild unverändert und nicht ausgewählt`, () => {
      const img = image(layer);
      const { ctl, history, log } = setup("polygon", { ...sampleScene(), shapes: [], annotations: [img] });
      click(ctl, 100, 300);
      click(ctl, 300, 300);
      ctl.setSegmentMode("arc");
      click(ctl, 200, 200);
      ctl.doubleClick(P(200, 200));
      // Doppelklick auf dem Durchgangspunkt schließt mit dem Bogen durch ihn
      expect(log.commits).toHaveLength(1);
      expectNodes(
        worldContour(last(history.doc)),
        buildMixedContour([mp(100, 300, [200, 200]), mp(300, 300)], ["line", "arc"], true),
      );
      expect(history.doc.annotations).toEqual([img]);
      expect(log.annots.filter((a) => a !== null)).toEqual([]);
    });
  }
});
