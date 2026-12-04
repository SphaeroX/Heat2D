import { describe, expect, it } from "vitest";
import { annotationBox, sceneAnnotations } from "../../../../src/core/scene/annotations";
import type { Command } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { Annotation, SceneDocument } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import { shortcutFor } from "../../../../src/ui/editor/shortcuts";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

// Task_34: Werkzeug „Text“, Auswählen und Verschieben von Beschriftungen und Bildern. Orakel: erwartete
// Weltkoordinaten bei bekanntem Maßstab (1000 px/m, Fangraster 1 cm), Kommandos über die Historie.

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };

function setup(doc: SceneDocument = sampleScene()) {
  const history = new SceneHistory(doc);
  const log = { commits: [] as Command[] };
  let shape: string | null = null;
  let annot: string | null = null;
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
    selected: () => shape,
    select: (id) => {
      shape = id;
      if (id) annot = null;
    },
    newShapeDefaults: (kind) => ({ name: `Neu ${kind}`, material: "copper" }),
    selectedAnnotation: () => annot,
    selectAnnotation: (id) => {
      annot = id;
      if (id) shape = null;
    },
    newText: () => "Text",
  };
  const ctl = new EditorController(host);
  return { ctl, history, log, shape: () => shape, annot: () => annot };
}

const P = (x: number, y: number, over: Partial<PointerInput> = {}): PointerInput => ({
  id: 1,
  x,
  y,
  type: "mouse",
  ...over,
});

function drag(ctl: EditorController, from: [number, number], to: [number, number]) {
  ctl.down(P(from[0], from[1]));
  for (let k = 1; k <= 4; k++)
    ctl.move(P(from[0] + ((to[0] - from[0]) * k) / 4, from[1] + ((to[1] - from[1]) * k) / 4));
  ctl.up(P(to[0], to[1]));
}

const TEXT: Annotation = { id: "N1", kind: "text", text: "Kupfer", x: 0.1, y: 0.05, size: 0.01 };

describe("Werkzeug „Text“", () => {
  it("Klick setzt einen Text am Fangpunkt (Größe 16 px), wählt ihn aus, zurück zu „Auswahl“; Undo", () => {
    const { ctl, history, log, annot } = setup();
    ctl.setTool("text");
    ctl.down(P(102, 351));
    ctl.up(P(102, 351));
    expect(log.commits).toHaveLength(1);
    const a = sceneAnnotations(history.doc)[0];
    expect(a).toMatchObject({ kind: "text", text: "Text", id: "N1" });
    if (a?.kind !== "text") throw new Error("kein Text");
    expect(a.x).toBeCloseTo(0.1, 12);
    expect(a.y).toBeCloseTo(0.05, 12);
    expect(a.size).toBeCloseTo(0.016, 12);
    expect(annot()).toBe("N1");
    expect(ctl.tool).toBe("select");
    history.undo();
    expect(sceneAnnotations(history.doc)).toEqual([]);
  });

  it("Taste T wählt das Werkzeug", () => {
    expect(shortcutFor({ key: "t", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false })).toEqual(
      {
        kind: "tool",
        tool: "text",
      },
    );
  });
});

describe("Auswahl und Verschieben", () => {
  it("Treffer auf einen Text hat Vorrang vor Formen; Ziehen verschiebt (ein Kommando, Undo)", () => {
    const doc: SceneDocument = { ...sampleScene(), annotations: [TEXT] };
    const { ctl, history, log, annot, shape } = setup(doc);
    // Textanfang (0,1; 0,05) liegt in der Platte s1 – der Text gewinnt
    drag(ctl, [105, 350], [135, 330]);
    expect(annot()).toBe("N1");
    expect(shape()).toBeNull();
    expect(log.commits).toHaveLength(1);
    expect(log.commits[0]?.type).toBe("updateAnnotation");
    const a = sceneAnnotations(history.doc)[0] as Extract<Annotation, { kind: "text" }>;
    expect(a.x).toBeCloseTo(0.13, 12);
    expect(a.y).toBeCloseTo(0.07, 12);
    history.undo();
    expect((sceneAnnotations(history.doc)[0] as typeof a).x).toBeCloseTo(0.1, 12);
    // Klick daneben wählt die Form und hebt die Textauswahl auf
    ctl.down(P(80, 350));
    ctl.up(P(80, 350));
    expect(annot()).toBeNull();
  });

  it("Beschriftung: Ziehen ändert den Versatz zur Form (dx, dy), die Form bleibt", () => {
    const d0 = sampleScene();
    const s = d0.shapes[0];
    if (!s) throw new Error("keine Form");
    const label: Annotation = {
      id: "N1",
      kind: "label",
      shape: s.id,
      template: "{name}",
      size: 0.01,
      dx: 0,
      dy: 0,
    };
    const { ctl, history } = setup({ ...d0, annotations: [label] });
    const sx = s.transform.x * 1000;
    const sy = 400 - s.transform.y * 1000;
    drag(ctl, [sx, sy], [sx + 20, sy - 10]);
    const a = sceneAnnotations(history.doc)[0] as Extract<Annotation, { kind: "label" }>;
    expect(a.dx).toBeCloseTo(0.02, 12);
    expect(a.dy).toBeCloseTo(0.01, 12);
    expect(history.doc.shapes[0]?.transform).toEqual(s.transform);
  });

  it("Hintergrundbild verdeckt die Formen nicht: Formtreffer zuerst, sonst das Bild", () => {
    const back: Annotation = {
      id: "N1",
      kind: "image",
      src: "clipart:sun",
      x: 0.1,
      y: 0.05,
      width: 0.2,
      height: 0.1,
      layer: "back",
    };
    const { ctl, annot, shape } = setup({ ...sampleScene(), annotations: [back] });
    ctl.down(P(80, 350));
    ctl.up(P(80, 350));
    expect(shape()).not.toBeNull();
    expect(annot()).toBeNull();
    // leere Stelle des Gebiets: das Bild
    ctl.down(P(195, 305));
    ctl.up(P(195, 305));
    expect(annot()).toBe("N1");
  });
});

describe("annotationBox", () => {
  it("Text: links bündig ab x, mittig in y; Bild und Graph um den Mittelpunkt; Beschriftung ohne Form = null", () => {
    const d = sampleScene();
    const b = annotationBox(d, TEXT);
    expect(b?.x0).toBeCloseTo(0.1, 12);
    expect(b?.y0).toBeCloseTo(0.045, 12);
    expect(b?.y1).toBeCloseTo(0.055, 12);
    expect((b?.x1 ?? 0) - 0.1).toBeGreaterThan(0.02);
    const mid = annotationBox(d, { ...TEXT, align: "middle" });
    expect(((mid?.x0 ?? 0) + (mid?.x1 ?? 0)) / 2).toBeCloseTo(0.1, 12);
    const g = annotationBox(d, { id: "N2", kind: "graph", x: 0.1, y: 0.05, width: 0.04, height: 0.02 });
    for (const [k, v] of Object.entries({ x0: 0.08, y0: 0.04, x1: 0.12, y1: 0.06 }))
      expect(g?.[k as keyof typeof g]).toBeCloseTo(v, 12);
    expect(annotationBox(d, { id: "N3", kind: "label", shape: "weg", template: "x", size: 0.01 })).toBeNull();
  });
});
