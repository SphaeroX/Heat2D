// Über eine Bildvorlage nachzeichnen (Task_76): gesperrte Bilder sind im Feld nicht anklickbar/verschiebbar (auch
// nicht mit dem Auswahlwerkzeug), jedes Zeichenwerkzeug erzeugt über einem Bild (hinten/vorn, gesperrt/frei) seine
// Form, ohne das Bild zu ändern oder auszuwählen; Maßstab über Bezugsmaß im Controller (zwei Klicks ohne Fang,
// Länge, eine Undo-Stufe). Orakel: Bildlage unverändert (Gleichheit), Form-Art/Anzahl, Weltlagen bei bekanntem
// Maßstab (1000 px/m, Weltursprung bei (0, 400) px), `scaleImageToReference` (in
// tests/unit/core/scene/image-template.test.ts analytisch geprüft).
import { describe, expect, it } from "vitest";
import { scaleImageToReference } from "../../../../src/core/scene/annotations";
import type { Command } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { Annotation, SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };
type Img = Annotation & { kind: "image" };

/** Bild über das ganze Zeichenfeld 0…0,45 m × 0…0,4 m (Bildschirm x 0…450, y 0…400). */
const image = (layer: "front" | "back", locked: boolean): Img => ({
  id: "N1",
  kind: "image",
  src: "clipart:sun",
  x: 0.225,
  y: 0.2,
  width: 0.45,
  height: 0.4,
  layer,
  ...(locked ? { locked: true } : {}),
});

/** Quadrat 0,1…0,3 m → Bildschirm x 100…300, y 100…300 */
const square = (): Shape => ({
  id: "q",
  name: "Q",
  geometry: {
    kind: "polygon",
    points: [
      [-0.1, -0.1],
      [0.1, -0.1],
      [0.1, 0.1],
      [-0.1, 0.1],
    ],
  },
  transform: { x: 0.2, y: 0.2, rotation: 0 },
  material: "copper",
  role: { kind: "none" },
});

function setup(doc: SceneDocument) {
  const history = new SceneHistory(doc);
  const log = { commits: [] as Command[], notes: [] as string[], annots: [] as (string | null)[] };
  let selected: string | null = null;
  let selectedAnnot: string | null = null;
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
    selectAnnotation: (id) => {
      selectedAnnot = id;
      log.annots.push(id);
    },
    selectedAnnotation: () => selectedAnnot,
    newShapeDefaults: (kind) => ({ name: `Neu ${kind}`, material: "copper" }),
  };
  return {
    ctl: new EditorController(host),
    history,
    log,
    selected: () => selected,
    select: (id: string) => host.select(id),
  };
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
function drag(ctl: EditorController, from: [number, number], to: [number, number], steps = 4) {
  ctl.down(P(from[0], from[1]));
  for (let k = 1; k <= steps; k++)
    ctl.move(P(from[0] + ((to[0] - from[0]) * k) / steps, from[1] + ((to[1] - from[1]) * k) / steps));
  ctl.up(P(to[0], to[1]));
}

describe("Sperre „Als Vorlage“ im Auswahlwerkzeug", () => {
  for (const layer of ["front", "back"] as const) {
    it(`Bild „${layer}“ gesperrt: annotationAt trifft es nicht, Klick wählt es nicht, Ziehen verschiebt es nicht`, () => {
      const img = image(layer, true);
      const { ctl, history, log } = setup({ ...sampleScene(), shapes: [], annotations: [img] });
      ctl.setTool("select");
      expect(ctl.annotationAt(P(50, 50), layer === "back")).toBeNull();
      click(ctl, 50, 50);
      drag(ctl, [60, 60], [160, 160]);
      expect(log.annots.filter((a) => a !== null)).toEqual([]);
      expect(log.commits).toHaveLength(0);
      expect(history.doc.annotations).toEqual([img]);
      expect(ctl.cursorAt(P(50, 50))).toBe("default");
    });

    it(`Bild „${layer}“ frei: Klick wählt es wie bisher`, () => {
      const img = image(layer, false);
      const { ctl, log } = setup({ ...sampleScene(), shapes: [], annotations: [img] });
      ctl.setTool("select");
      expect(ctl.annotationAt(P(50, 50), layer === "back")).toBe("N1");
      click(ctl, 50, 50);
      expect(log.annots.at(-1)).toBe("N1");
    });
  }

  it("gesperrtes Bild vorn: Klick auf einen Körper darunter wählt den Körper", () => {
    const { ctl, selected } = setup({
      ...sampleScene(),
      shapes: [square()],
      annotations: [image("front", true)],
    });
    ctl.setTool("select");
    click(ctl, 200, 200);
    expect(selected()).toBe("q");
  });
});

/** Ein Werkzeug über dem Bild ausführen; Ergebnis: Formen nach dem Lauf. */
type Run = (ctl: EditorController, sel: (id: string) => void) => void;
const TOOLS: { name: string; shapes: () => Shape[]; run: Run; expect: (d: SceneDocument) => void }[] = [
  {
    name: "Pfad Linie",
    shapes: () => [],
    run: (ctl) => {
      ctl.setTool("polygon");
      click(ctl, 100, 300);
      click(ctl, 300, 300);
      click(ctl, 200, 120);
      ctl.finishPolygon();
    },
    expect: (d) => expect(d.shapes.map((s) => s.geometry.kind)).toEqual(["polygon"]),
  },
  {
    name: "Pfad Linie + Spline",
    shapes: () => [],
    run: (ctl) => {
      ctl.setTool("polygon");
      click(ctl, 100, 300);
      click(ctl, 300, 300);
      ctl.setSegmentMode("spline");
      click(ctl, 330, 200);
      click(ctl, 200, 120);
      ctl.finishPolygon();
    },
    expect: (d) => expect(d.shapes.map((s) => s.geometry.kind)).toEqual(["path"]),
  },
  {
    name: "Pfad Bogen",
    shapes: () => [],
    run: (ctl) => {
      ctl.setTool("polygon");
      click(ctl, 100, 300);
      click(ctl, 300, 300);
      ctl.setSegmentMode("arc");
      click(ctl, 200, 200);
      ctl.doubleClick(P(200, 200));
    },
    expect: (d) => expect(d.shapes.map((s) => s.geometry.kind)).toEqual(["path"]),
  },
  {
    name: "Spline-Werkzeug",
    shapes: () => [],
    run: (ctl) => {
      ctl.setTool("spline");
      click(ctl, 100, 300);
      click(ctl, 300, 320);
      click(ctl, 330, 120);
      ctl.finishPolygon();
    },
    expect: (d) => expect(d.shapes.map((s) => s.geometry.kind)).toEqual(["path"]),
  },
  {
    name: "Wand",
    shapes: () => [],
    run: (ctl) => {
      ctl.setTool("polygon");
      click(ctl, 50, 350);
      click(ctl, 250, 350);
      click(ctl, 250, 150);
      ctl.finishWall();
    },
    expect: (d) => expect(d.shapes.map((s) => s.geometry.kind)).toEqual(["path"]),
  },
  {
    name: "Rechteck",
    shapes: () => [],
    run: (ctl) => {
      ctl.setTool("rect");
      drag(ctl, [100, 100], [250, 220]);
    },
    expect: (d) => expect(d.shapes.map((s) => s.geometry.kind)).toEqual(["rect"]),
  },
  {
    name: "Ellipse",
    shapes: () => [],
    run: (ctl) => {
      ctl.setTool("ellipse");
      drag(ctl, [100, 100], [250, 220]);
    },
    expect: (d) => expect(d.shapes.map((s) => s.geometry.kind)).toEqual(["ellipse"]),
  },
  {
    name: "Freihand",
    shapes: () => [],
    run: (ctl) => {
      ctl.setTool("freehand");
      ctl.down(P(300, 200));
      for (let i = 1; i < 120; i++) {
        const t = (2 * Math.PI * i) / 120;
        ctl.move(P(200 + 100 * Math.cos(t), 200 + 100 * Math.sin(t)));
      }
      ctl.up(P(300, 200));
    },
    expect: (d) => expect(d.shapes.map((s) => s.geometry.kind)).toEqual(["path"]),
  },
  {
    name: "Messer",
    shapes: () => [square()],
    run: (ctl) => {
      ctl.setTool("knife");
      drag(ctl, [250, 50], [250, 350]);
    },
    expect: (d) => expect(d.shapes).toHaveLength(2),
  },
  {
    name: "Knotenbearbeitung (Ziehen und Umschalt-Klick)",
    shapes: () => [square()],
    run: (ctl) => {
      ctl.setTool("select");
      ctl.editNodes("q");
      click(ctl, 100, 300);
      click(ctl, 300, 300, { shift: true });
      expect(ctl.nodeSelection.nodes).toEqual([
        [0, 0],
        [0, 1],
      ]);
      drag(ctl, [300, 100], [340, 80]);
    },
    expect: (d) => {
      const s = d.shapes[0] as Shape;
      if (s.geometry.kind !== "polygon") throw new Error(s.geometry.kind);
      expect(s.geometry.points[2]?.[0]).toBeCloseTo(0.14, 9);
      expect(s.geometry.points[2]?.[1]).toBeCloseTo(0.12, 9);
    },
  },
  {
    name: "Verrundung",
    shapes: () => [square()],
    run: (ctl, sel) => {
      ctl.setTool("select");
      sel("q");
      ctl.fillet(0.02, "round");
    },
    expect: (d) => expect(d.shapes.map((s) => s.geometry.kind)).toEqual(["path"]),
  },
];

describe("Alle Zeichenwerkzeuge über der Bildvorlage", () => {
  for (const tool of TOOLS)
    for (const layer of ["back", "front"] as const)
      for (const locked of [false, true])
        it(`${tool.name}: Bild „${layer}“${locked ? " gesperrt" : ""} – Form entsteht, Bild unverändert und nicht gewählt`, () => {
          const img = image(layer, locked);
          const h = setup({ ...sampleScene(), shapes: tool.shapes(), annotations: [img] });
          tool.run(h.ctl, h.select);
          expect(h.log.commits.length).toBeGreaterThanOrEqual(1);
          tool.expect(h.history.doc);
          expect(h.history.doc.annotations).toEqual([img]);
          expect(h.log.annots.filter((a) => a !== null)).toEqual([]);
        });
});

describe("Maßstab über Bezugsmaß", () => {
  for (const locked of [false, true])
    it(`${locked ? "gesperrtes" : "freies"} Bild: zwei Klicks ohne Fang, Länge → eine Undo-Stufe, Mittelpunkt bleibt`, () => {
      const img = image("back", locked);
      const { ctl, history, log } = setup({ ...sampleScene(), shapes: [], annotations: [img] });
      ctl.setTool("polygon");
      ctl.startImageScale("N1");
      expect(ctl.imageScale).toEqual({ id: "N1", points: [] });
      // absichtlich neben dem Raster; Fang (ohne Alt) darf nicht greifen
      click(ctl, 123.4, 277.7, { alt: false });
      click(ctl, 323.9, 277.7, { alt: false });
      const a: [number, number] = [0.1234, (400 - 277.7) / 1000];
      const b: [number, number] = [0.3239, (400 - 277.7) / 1000];
      const st = ctl.imageScale;
      expect(st?.points).toHaveLength(2);
      expect(st?.points[0]?.[0]).toBeCloseTo(a[0], 12);
      expect(st?.points[1]?.[0]).toBeCloseTo(b[0], 12);
      expect(ctl.overlay().imageRef?.points).toHaveLength(2);
      // keine Zeichnung, kein Kommando, keine Auswahl während der Bezugspunkte
      expect(ctl.drawingPath).toBe(false);
      expect(log.commits).toHaveLength(0);
      expect(ctl.applyImageScale(2.7)).toBe(true);
      expect(log.commits).toHaveLength(1);
      const want = scaleImageToReference(img, a, b, 2.7);
      const got = history.doc.annotations?.[0] as Img;
      expect(got.width).toBeCloseTo(want?.width as number, 9);
      expect(got.height).toBeCloseTo(want?.height as number, 9);
      expect(got.x).toBeCloseTo(want?.x as number, 9);
      expect(got.y).toBeCloseTo(want?.y as number, 9);
      expect(got.locked).toBe(img.locked);
      expect(ctl.imageScale).toBeNull();
      history.undo();
      expect(history.doc.annotations).toEqual([img]);
    });

  it("Gummiband zum Zeiger nach dem ersten Punkt; Escape bricht ab; ohne zwei Punkte keine Änderung", () => {
    const { ctl, log } = setup({ ...sampleScene(), shapes: [], annotations: [image("front", true)] });
    ctl.startImageScale("N1");
    expect(ctl.applyImageScale(1)).toBe(false);
    click(ctl, 100, 100);
    ctl.move(P(200, 150));
    expect(ctl.overlay().imageRef).toEqual({ points: [[100, 100]], pointer: [200, 150] });
    expect(ctl.applyImageScale(1)).toBe(false);
    expect(ctl.cancel()).toBe(true);
    expect(ctl.imageScale).toBeNull();
    expect(ctl.overlay().imageRef).toBeNull();
    expect(log.commits).toHaveLength(0);
  });

  it("dritter Klick beginnt die Bezugsstrecke neu; ungültige Länge ändert nichts", () => {
    const { ctl, log } = setup({ ...sampleScene(), shapes: [], annotations: [image("front", false)] });
    ctl.startImageScale("N1");
    click(ctl, 100, 100);
    click(ctl, 200, 100);
    click(ctl, 50, 50);
    expect(ctl.imageScale?.points).toHaveLength(1);
    click(ctl, 50, 150);
    expect(ctl.applyImageScale(0)).toBe(false);
    expect(ctl.applyImageScale(Number.NaN)).toBe(false);
    expect(log.commits).toHaveLength(0);
    expect(ctl.imageScale?.points).toHaveLength(2);
  });

  it("unbekanntes Bild: Modus startet nicht", () => {
    const { ctl } = setup({ ...sampleScene(), shapes: [], annotations: [] });
    expect(ctl.startImageScale("N9")).toBe(false);
    expect(ctl.imageScale).toBeNull();
  });
});
