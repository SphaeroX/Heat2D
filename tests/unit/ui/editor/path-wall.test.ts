// Offene Linien als Wand im Pfad-Werkzeug (Task_75): Umschalt+Enter, Umschalt-Doppelklick bzw. Knopf „Als Wand
// beenden“ übernehmen den offenen Umriss mit Dicke als Pfadform. Orakel: Fläche analytisch (L-Winkel mit Gehrung,
// mittig: (L₁ + L₂)·t; Strecke links: Rechteck um t/2 verschoben) aus den Weltlagen der Klickpunkte bei bekanntem
// Maßstab; gemischte Umrisse gegen `wallFromOutline` (Kern, gegen analytische Flächen in
// tests/unit/core/scene/wall.test.ts geprüft); Kommandos, Hinweise, Bildvorlage unverändert und nicht gewählt.
import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { localToWorld } from "../../../../src/core/scene/geometry";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { Annotation, PathNode, SceneDocument, Shape } from "../../../../src/core/scene/types";
import { wallFromOutline } from "../../../../src/core/scene/wall";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import { shortcutFor } from "../../../../src/ui/editor/shortcuts";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

/** 1000 px/m, Weltursprung bei (0, 400) px. */
const VIEW: View = { scale: 1000, ox: 0, oy: 400 };
const W = (x: number, y: number): [number, number] => [x / 1000, (400 - y) / 1000];

function setup(tool: "polygon" | "spline" = "polygon", doc?: SceneDocument) {
  const history = new SceneHistory(doc ?? ({ ...sampleScene(), shapes: [] } as SceneDocument));
  const log = {
    commits: [] as Command[],
    notes: [] as string[],
    annots: [] as (string | null)[],
    previews: [] as (SceneDocument | null)[],
  };
  let selected: string | null = null;
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => VIEW,
    fitView: () => VIEW,
    setView: () => {},
    preview: (c) => log.previews.push(c),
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
  return { ctl, history, log, selected: () => selected };
}

const P = (x: number, y: number, over: Partial<PointerInput> = {}): PointerInput => ({
  id: 1,
  x,
  y,
  type: "mouse",
  alt: true,
  ...over,
});
function click(ctl: EditorController, x: number, y: number, over: Partial<PointerInput> = {}) {
  ctl.down(P(x, y, over));
  ctl.up(P(x, y, over));
}
const last = (d: SceneDocument) => d.shapes[d.shapes.length - 1] as Shape;
function worldContours(s: Shape): PathNode[][] {
  if (s.geometry.kind !== "path") throw new Error(`kein Pfad: ${s.geometry.kind}`);
  return s.geometry.contours.map((c) =>
    c.map((n) => {
      expect(n).toHaveLength(2);
      return localToWorld(s.transform, [n[0], n[1]]) as PathNode;
    }),
  );
}
function area(cs: readonly (readonly PathNode[])[]): number {
  let a = 0;
  for (const c of cs)
    for (let i = 0; i < c.length; i++) {
      const p = c[i] as PathNode;
      const q = c[(i + 1) % c.length] as PathNode;
      a += p[0] * q[1] - q[0] * p[1];
    }
  return Math.abs(a / 2);
}

describe("Kürzel", () => {
  it("Umschalt+Enter = Als Wand beenden, Enter bleibt Schließen", () => {
    const k = (shiftKey: boolean) =>
      shortcutFor({ key: "Enter", shiftKey, ctrlKey: false, altKey: false, metaKey: false });
    expect(k(true)).toEqual({ kind: "finishWall" });
    expect(k(false)).toEqual({ kind: "enter" });
  });
});

describe("Pfad-Werkzeug: offener Umriss als Wand", () => {
  it("Standard: Dicke 2 Zellen (10 mm), mittig, stumpf", () => {
    const { ctl } = setup();
    expect(ctl.wallSettings()).toEqual({ thickness: 0.01, align: "center", cap: "butt" });
  });

  it("L-Winkel + finishWall (Umschalt+Enter): Pfadform, Fläche (L₁ + L₂)·t, Werkzeug zurück auf Auswahl", () => {
    const { ctl, history, log, selected } = setup();
    click(ctl, 20, 380);
    click(ctl, 150, 380);
    click(ctl, 150, 320);
    expect(ctl.finishWall()).toBe(true);
    expect(log.commits).toHaveLength(1);
    const s = last(history.doc);
    expect(s.geometry.kind).toBe("path");
    expect(Math.abs(area(worldContours(s)) / ((0.13 + 0.06) * 0.01) - 1)).toBeLessThan(1e-9);
    expect(ctl.tool).toBe("select");
    expect(ctl.drawingPath).toBe(false);
    expect(selected()).toBe(s.id);
    expect(log.notes).toEqual([]);
  });

  it("Dicke, Lage links und Enden einstellbar: Strecke links → Rechteck oberhalb der Linie", () => {
    const { ctl, history } = setup();
    ctl.setWall({ thickness: 0.006, align: "left" });
    expect(ctl.wallSettings()).toEqual({ thickness: 0.006, align: "left", cap: "butt" });
    click(ctl, 20, 380);
    click(ctl, 120, 380);
    expect(ctl.finishWall()).toBe(true);
    const cs = worldContours(last(history.doc));
    expect(Math.abs(area(cs) / (0.1 * 0.006) - 1)).toBeLessThan(1e-9);
    const ys = cs.flat().map((n) => n[1]);
    expect(Math.min(...ys)).toBeCloseTo(W(0, 380)[1], 12);
    expect(Math.max(...ys)).toBeCloseTo(W(0, 380)[1] + 0.006, 12);
  });

  it("Umschalt-Klick auf den letzten Punkt (Umschalt-Doppelklick) beendet als Wand – auch mit nur zwei Punkten", () => {
    const { ctl, history, log } = setup();
    click(ctl, 20, 380);
    click(ctl, 120, 380);
    click(ctl, 120, 380, { shift: true });
    ctl.doubleClick(P(120, 380, { shift: true }));
    expect(log.commits).toHaveLength(1);
    expect(Math.abs(area(worldContours(last(history.doc))) / (0.1 * 0.01) - 1)).toBeLessThan(1e-9);
  });

  it("Umschalt-Doppelklick im Spline-Modus: Wand des offenen Splines (= Kern wallFromOutline)", () => {
    const { ctl, history, log } = setup("spline");
    click(ctl, 20, 380);
    click(ctl, 80, 340);
    click(ctl, 150, 370);
    click(ctl, 150, 370, { shift: true });
    ctl.doubleClick(P(150, 370, { shift: true }));
    expect(log.commits).toHaveLength(1);
    const pts = [W(20, 380), W(80, 340), W(150, 370)].map(([x, y]) => ({ x, y }));
    const ref = wallFromOutline(pts, ["spline", "spline"], {
      thickness: 0.01,
      align: "center",
      cap: "butt",
      tolerance: 0.005 / 32,
    });
    expect(Math.abs(area(worldContours(last(history.doc))) / area(ref.contours) - 1)).toBeLessThan(1e-9);
  });

  it("Linie + Bogen gemischt, runde Enden: Fläche wie der Kern", () => {
    const { ctl, history } = setup();
    ctl.setWall({ cap: "round" });
    click(ctl, 20, 380);
    click(ctl, 100, 380);
    ctl.setSegmentMode("arc");
    click(ctl, 130, 350);
    click(ctl, 100, 320);
    expect(ctl.finishWall()).toBe(true);
    const pts = [
      { x: W(20, 380)[0], y: W(20, 380)[1] },
      { x: W(100, 380)[0], y: W(100, 380)[1] },
      { x: W(100, 320)[0], y: W(100, 320)[1], through: W(130, 350) },
    ];
    const ref = wallFromOutline(pts, ["line", "arc"], {
      thickness: 0.01,
      align: "center",
      cap: "round",
      tolerance: 0.005 / 32,
    });
    expect(Math.abs(area(worldContours(last(history.doc))) / area(ref.contours) - 1)).toBeLessThan(1e-9);
  });

  it("weniger als zwei Punkte: Hinweis, keine Form", () => {
    const { ctl, log } = setup();
    click(ctl, 20, 380);
    expect(ctl.finishWall()).toBe(false);
    expect(log.commits).toHaveLength(0);
    expect(log.notes).toContain("wall.tooFew");
    expect(ctl.drawingPath).toBe(true);
  });

  it("Hinweise: dünner als eine Zelle (wall.thin), Selbstüberschneidung zusammengefasst (wall.overlap)", () => {
    const a = setup();
    a.ctl.setWall({ thickness: 0.002 });
    click(a.ctl, 20, 380);
    click(a.ctl, 120, 380);
    expect(a.ctl.finishWall()).toBe(true);
    expect(a.log.notes).toContain("wall.thin");
    // U mit Spalt 12 mm < Dicke 20 mm (Endpunkte > 8 px auseinander, sonst schlösse der Klick den Umriss)
    const b = setup();
    b.ctl.setWall({ thickness: 0.02 });
    click(b.ctl, 20, 380);
    click(b.ctl, 120, 380);
    click(b.ctl, 120, 368);
    click(b.ctl, 20, 368);
    expect(b.ctl.finishWall()).toBe(true);
    expect(b.log.notes).toContain("wall.overlap");
  });

  it("Vorschau der Wand (halbtransparent) nur auf Wunsch (Umschalt gehalten bzw. Wand-Bereich)", () => {
    const { ctl } = setup();
    click(ctl, 20, 380);
    ctl.setWallPreview(true);
    expect(ctl.overlay().wall ?? null).toBeNull();
    click(ctl, 120, 380);
    const d = ctl.overlay().wall?.d ?? "";
    expect(d.startsWith("M")).toBe(true);
    expect(d).toContain("Z");
    ctl.setWallPreview(false);
    expect(ctl.overlay().wall ?? null).toBeNull();
  });

  it("solange die Wand-Vorschau läuft, keine Vorschau des geschlossenen Polygons", () => {
    const { ctl, log } = setup();
    click(ctl, 20, 380);
    click(ctl, 120, 380);
    ctl.move(P(120, 320));
    expect(log.previews.at(-1)?.shapes).toHaveLength(1);
    ctl.setWallPreview(true);
    expect(log.previews.at(-1)).toBeNull();
    ctl.move(P(120, 300));
    expect(log.previews.at(-1)).toBeNull();
    ctl.setWallPreview(false);
    ctl.move(P(120, 310));
    expect(log.previews.at(-1)?.shapes).toHaveLength(1);
  });
});

describe("Wand über einer Bildvorlage (Nachzeichnen)", () => {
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
    it(`Bild „${layer}“: Klicks setzen Punkte, Umschalt-Doppelklick ergibt die Wand, Bild unverändert und nicht gewählt`, () => {
      const img = image(layer);
      const { ctl, history, log } = setup("polygon", { ...sampleScene(), shapes: [], annotations: [img] });
      click(ctl, 20, 380);
      click(ctl, 150, 380);
      click(ctl, 150, 320);
      click(ctl, 150, 320, { shift: true });
      ctl.doubleClick(P(150, 320, { shift: true }));
      expect(log.commits).toHaveLength(1);
      expect(Math.abs(area(worldContours(last(history.doc))) / (0.19 * 0.01) - 1)).toBeLessThan(1e-9);
      expect(history.doc.annotations).toEqual([img]);
      expect(log.annots.filter((a) => a !== null)).toEqual([]);
    });
  }
});
