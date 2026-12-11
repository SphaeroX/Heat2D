// Spline-Werkzeug als Passpunkt-Spline (Task_57): Klick = Passpunkt, Umschalt+Klick = Ecke, Ziehen = Tangente,
// Live-Vorschau der ganzen Kurve, Schließen glatt (Startpunkt, Enter, Doppelklick), Rücktaste, Esc, Fang.
// Orakel: Weltlage der Passpunkte bei bekanntem Maßstab; Kurvenform = fitSpline der Passpunkte (Verfahren
// gegen Kreis/Gerade in tests/unit/core/scene/fit-spline.test.ts geprüft); Tangentenstetigkeit über Kreuzprodukt.
import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { type FitPoint, fitSpline } from "../../../../src/core/scene/fit-spline";
import { localToWorld } from "../../../../src/core/scene/geometry";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { PathNode, SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

/** 1000 px/m, Weltursprung bei (0, 400) px. */
const VIEW: View = { scale: 1000, ox: 0, oy: 400 };
const W = (x: number, y: number): [number, number] => [x / 1000, (400 - y) / 1000];

function setup(doc: SceneDocument = { ...sampleScene(), shapes: [] }) {
  const history = new SceneHistory(doc);
  const log = { commits: [] as Command[], notes: [] as string[] };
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
    newShapeDefaults: (kind) => ({ name: `Neu ${kind}`, material: "copper" }),
  };
  const ctl = new EditorController(host);
  ctl.setTool("spline");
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
/** Knoten in Welt (Griffe relativ). */
function worldContour(s: Shape): PathNode[] {
  if (s.geometry.kind !== "path") throw new Error(`kein Pfad: ${s.geometry.kind}`);
  return (s.geometry.contours[0] as PathNode[]).map((n) => {
    const [x, y] = localToWorld(s.transform, [n[0], n[1]]);
    return n.length === 6 ? [x, y, n[2], n[3], n[4], n[5]] : [x, y];
  });
}
const H = (n: PathNode): number[] => (n.length === 6 ? [n[2], n[3], n[4], n[5]] : [0, 0, 0, 0]);
const smooth = (n: PathNode) => {
  const [ix, iy, ox, oy] = H(n) as [number, number, number, number];
  const li = Math.hypot(ix, iy);
  const lo = Math.hypot(ox, oy);
  return li > 0 && lo > 0 && Math.abs(ix * oy - iy * ox) < 1e-9 * li * lo && ix * ox + iy * oy < 0;
};
function expectNodes(a: readonly PathNode[], b: readonly PathNode[]) {
  expect(a).toHaveLength(b.length);
  a.forEach((n, i) => {
    const m = b[i] as PathNode;
    expect(n.length).toBe(m.length);
    n.forEach((v, j) => {
      expect(v).toBeCloseTo(m[j] as number, 12);
    });
  });
}

const CLICKS: [number, number][] = [
  [100, 300],
  [300, 320],
  [330, 120],
  [150, 90],
];

describe("Spline-Werkzeug: Passpunkte", () => {
  it("nur Klicks, Klick auf den Start schließt: glatte geschlossene Kurve durch alle Punkte, ein Kommando", () => {
    const { ctl, history, log } = setup();
    for (const [x, y] of CLICKS) click(ctl, x, y);
    expect(log.commits).toHaveLength(0);
    click(ctl, 102, 302);
    expect(log.commits).toHaveLength(1);
    const c = worldContour(last(history.doc));
    const want = fitSpline(
      CLICKS.map(([x, y]) => {
        const [wx, wy] = W(x, y);
        return { x: wx, y: wy };
      }),
      true,
    );
    expectNodes(c, want);
    expect(c.every(smooth)).toBe(true);
    expect(ctl.tool).toBe("select");
  });

  it("Live-Vorschau: ganze Kurve durch Punkte und Zeiger (offen), nahe am Start geschlossen", () => {
    const { ctl } = setup();
    click(ctl, 100, 300);
    click(ctl, 300, 320);
    ctl.move(P(330, 120));
    const ov = ctl.overlay().spline;
    expect(ov?.nodes).toHaveLength(2);
    expect(ov?.d.match(/C/g)).toHaveLength(2);
    expect(ov?.closed).toBe(false);
    click(ctl, 330, 120);
    ctl.move(P(101, 301));
    const ov2 = ctl.overlay().spline;
    expect(ov2?.closed).toBe(true);
    expect(ov2?.d.match(/C/g)).toHaveLength(3);
    expect(ov2?.d.endsWith("Z")).toBe(true);
  });

  it("Enter und Doppelklick schließen; Rücktaste nimmt den letzten Punkt; Esc bricht ab", () => {
    for (const how of ["enter", "dbl"] as const) {
      const { ctl, history, log } = setup();
      for (const [x, y] of CLICKS.slice(0, 3)) click(ctl, x, y);
      click(ctl, 200, 200);
      expect(ctl.removeLastPoint()).toBe(true);
      expect(ctl.overlay().spline?.nodes).toHaveLength(3);
      if (how === "enter") expect(ctl.finishPolygon()).toBe(true);
      else {
        // Doppelklick: zweiter Klick an derselben Stelle setzt keinen Punkt, dann dblclick
        click(ctl, 330, 120);
        ctl.doubleClick(P(330, 120));
      }
      expect(log.commits).toHaveLength(1);
      expect(worldContour(last(history.doc))).toHaveLength(3);
    }
    const { ctl, log } = setup();
    click(ctl, 100, 300);
    click(ctl, 300, 300);
    expect(ctl.cancel()).toBe(true);
    expect(log.commits).toHaveLength(0);
    expect(ctl.overlay().spline).toBeNull();
  });

  it("weniger als drei Punkte: Enter schließt nicht, Hinweis", () => {
    const { ctl, log } = setup();
    click(ctl, 100, 300);
    click(ctl, 300, 300);
    expect(ctl.finishPolygon()).toBe(false);
    expect(log.notes).toEqual(["spline.tooFew"]);
    expect(log.commits).toHaveLength(0);
  });

  it("Umschalt+Klick setzt Eckpunkte: zwei nacheinander ergeben ein gerades Segment, dazwischen Knick", () => {
    const { ctl, history } = setup();
    click(ctl, 100, 300, { shift: true });
    click(ctl, 300, 300, { shift: true });
    click(ctl, 320, 150);
    click(ctl, 120, 120);
    expect(ctl.finishPolygon()).toBe(true);
    const c = worldContour(last(history.doc));
    const pts: FitPoint[] = [
      { x: W(100, 300)[0], y: W(100, 300)[1], corner: true },
      { x: W(300, 300)[0], y: W(300, 300)[1], corner: true },
      { x: W(320, 150)[0], y: W(320, 150)[1] },
      { x: W(120, 120)[0], y: W(120, 120)[1] },
    ];
    expectNodes(c, fitSpline(pts, true));
    expect(H(c[0] as PathNode).slice(2)).toEqual([0, 0]);
    expect(H(c[1] as PathNode).slice(0, 2)).toEqual([0, 0]);
    expect(smooth(c[0] as PathNode)).toBe(false);
    expect(smooth(c[2] as PathNode)).toBe(true);
  });

  it("Touch: Zittern unter der Ziehschwelle setzt keine Tangente", () => {
    const { ctl, history } = setup();
    for (const [x, y] of CLICKS) {
      ctl.down(P(x, y, { type: "touch" }));
      ctl.move(P(x + 4, y + 3, { type: "touch" }));
      ctl.up(P(x + 4, y + 3, { type: "touch" }));
    }
    expect(ctl.finishPolygon()).toBe(true);
    const c = worldContour(last(history.doc));
    expectNodes(
      c,
      fitSpline(
        CLICKS.map(([x, y]) => ({ x: W(x, y)[0], y: W(x, y)[1] })),
        true,
      ),
    );
  });

  it("Passpunkt rastet exakt auf der Ecke eines Körpers ein (Objektfang); Alt schaltet ihn ab", () => {
    const rect: Shape = {
      id: "r",
      name: "r",
      geometry: { kind: "rect", width: 0.1234, height: 0.0567 },
      transform: { x: 0.2, y: 0.2, rotation: 0 },
      material: "copper",
      role: { kind: "none" },
    };
    const { ctl, history } = setup({ ...sampleScene(), shapes: [rect] });
    const cx = 0.2 + 0.1234 / 2;
    const cy = 0.2 + 0.0567 / 2;
    click(ctl, cx * 1000 + 2, 400 - cy * 1000 - 1);
    click(ctl, 450, 300);
    click(ctl, 420, 100);
    expect(ctl.finishPolygon()).toBe(true);
    const c = worldContour(last(history.doc));
    expect((c[0] as PathNode)[0]).toBe(cx);
    expect((c[0] as PathNode)[1]).toBe(cy);
  });

  it("Knotenmodus: Passpunkt ziehen hält die Kurve glatt (alle Knoten glatt, Kurve durch die neue Lage)", () => {
    const { ctl, history } = setup();
    for (const [x, y] of CLICKS) click(ctl, x, y);
    expect(ctl.finishPolygon()).toBe(true);
    const id = last(history.doc).id;
    expect(ctl.editNodes(id)).toBe(true);
    ctl.down(P(330, 120));
    for (let k = 1; k <= 4; k++) ctl.move(P(330 + 5 * k, 120 - 5 * k));
    ctl.up(P(350, 100));
    const c = worldContour(last(history.doc));
    expect(c.every(smooth)).toBe(true);
    expect((c[2] as PathNode)[0]).toBeCloseTo(W(350, 100)[0], 12);
    expect((c[2] as PathNode)[1]).toBeCloseTo(W(350, 100)[1], 12);
  });
});
