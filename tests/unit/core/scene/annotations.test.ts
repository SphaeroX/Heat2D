import { describe, expect, it } from "vitest";
import {
  annotationAnchor,
  nextAnnotationId,
  resolveTemplate,
  sceneAnnotations,
  shareableScene,
} from "../../../../src/core/scene/annotations";
import { CLIPART, CLIPART_NAMES } from "../../../../src/core/scene/clipart";
import { applyCommand, CommandError } from "../../../../src/core/scene/commands";
import { physicsUnchanged } from "../../../../src/core/scene/sensors";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import { decodeShareFragment, encodeShareFragment } from "../../../../src/core/scene/share";
import type { Annotation, SceneDocument } from "../../../../src/core/scene/types";
import { decodeScene, SceneValidationError } from "../../../../src/core/scene/validate";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { sampleScene } from "./fixtures";

// Task_34: Beschriftungen und Bilder als Dokumentobjekte. Orakel: Rundreise, Prüfung mit Pfad, Undo je
// Objekt, Platzhalter mit bekannten Werten, Teilen ohne eingebettete Bilder, Physik bitgleich.

const PNG = "data:image/png;base64,iVBORw0KGgo=";

function withAnnotations(): SceneDocument {
  const d = sampleScene();
  const shape = d.shapes[0]?.id as string;
  const list: Annotation[] = [
    { id: "N1", kind: "text", text: "Kupferstab", x: 0.05, y: 0.08, size: 0.006, align: "middle" },
    { id: "N2", kind: "label", shape, template: "{name}: {T}", dx: 0, dy: 0.01, size: 0.004 },
    {
      id: "N3",
      kind: "image",
      src: PNG,
      x: 0.1,
      y: 0.05,
      width: 0.02,
      height: 0.01,
      opacity: 0.5,
      layer: "back",
    },
    { id: "N4", kind: "image", src: "clipart:sun", x: 0.15, y: 0.08, width: 0.02, height: 0.02 },
    { id: "N5", kind: "graph", x: 0.1, y: 0.03, width: 0.06, height: 0.03 },
  ];
  return { ...d, annotations: list };
}

describe("Szenenformat: annotations", () => {
  it("Rundreise Datei ohne Verlust; fehlendes Feld = keine", () => {
    const d = withAnnotations();
    const back = parseScene(serializeScene(d));
    expect(back.annotations).toEqual(d.annotations);
    expect(sceneAnnotations(sampleScene())).toEqual([]);
  });

  it("Prüfung mit Pfad: Art, leerer Text, Größe, Bildquelle, Deckkraft, Ebene, doppelte ID, unbekanntes Feld", () => {
    const bad = (a: unknown, path: RegExp) => {
      const d = { ...sampleScene(), annotations: [a] };
      try {
        decodeScene(JSON.parse(JSON.stringify(d)));
        throw new Error("nicht abgelehnt");
      } catch (e) {
        expect(e).toBeInstanceOf(SceneValidationError);
        expect((e as SceneValidationError).path).toMatch(path);
      }
    };
    bad({ id: "N1", kind: "arrow", x: 0, y: 0 }, /annotations\[0\]\.kind/);
    bad({ id: "N1", kind: "text", text: "", x: 0, y: 0, size: 0.01 }, /annotations\[0\]\.text/);
    bad({ id: "N1", kind: "text", text: "a", x: 0, y: 0, size: 0 }, /annotations\[0\]\.size/);
    bad(
      { id: "N1", kind: "text", text: "a", x: 0, y: 0, size: 0.01, align: "left" },
      /annotations\[0\]\.align/,
    );
    bad(
      { id: "N1", kind: "image", src: "https://x/y.png", x: 0, y: 0, width: 1, height: 1 },
      /annotations\[0\]\.src/,
    );
    bad(
      { id: "N1", kind: "image", src: "clipart:unicorn", x: 0, y: 0, width: 1, height: 1 },
      /annotations\[0\]\.src/,
    );
    bad({ id: "N1", kind: "image", src: PNG, x: 0, y: 0, width: 1, height: 1, opacity: 1.5 }, /opacity/);
    bad({ id: "N1", kind: "image", src: PNG, x: 0, y: 0, width: 1, height: 1, layer: "top" }, /layer/);
    bad({ id: "N1", kind: "label", shape: "S1", template: "", size: 0.01 }, /template/);
    bad({ id: "N1", kind: "graph", x: 0, y: 0, width: 1, height: 1, colour: "red" }, /colour/);
    const d = sampleScene();
    bad({ id: d.shapes[0]?.id, kind: "text", text: "a", x: 0, y: 0, size: 0.01 }, /annotations\[0\]\.id/);
  });

  it("Beschriftung an einer gelöschten Form bleibt gültig (wird nicht gezeichnet)", () => {
    const d = {
      ...sampleScene(),
      annotations: [{ id: "N1", kind: "label", shape: "gibtsnicht", template: "x", size: 0.01 }],
    };
    expect(decodeScene(JSON.parse(JSON.stringify(d))).annotations?.length).toBe(1);
    expect(
      annotationAnchor(decodeScene(JSON.parse(JSON.stringify(d))), d.annotations[0] as Annotation),
    ).toBeNull();
  });

  it("alle Clipart-Motive sind SVG-Pfade", () => {
    expect(CLIPART_NAMES.length).toBeGreaterThanOrEqual(6);
    for (const n of CLIPART_NAMES)
      expect(CLIPART[n].paths.every((p) => /^M[\d .,\-MLCQZAHV]+$/i.test(p))).toBe(true);
  });
});

describe("Kommandos", () => {
  it("anlegen, ändern, löschen – je mit Inversem; doppelte ID abgelehnt", () => {
    const d0 = sampleScene();
    const id = nextAnnotationId(d0);
    const a: Annotation = { id, kind: "text", text: "Hallo", x: 0.01, y: 0.02, size: 0.005 };
    const r1 = applyCommand(d0, { type: "addAnnotation", annotation: a });
    expect(sceneAnnotations(r1.doc)).toEqual([a]);
    expect(applyCommand(r1.doc, r1.inverse).doc.annotations).toEqual([]);
    const r2 = applyCommand(r1.doc, { type: "updateAnnotation", id, changes: { text: "Welt", x: 0.03 } });
    expect(sceneAnnotations(r2.doc)[0]).toMatchObject({ text: "Welt", x: 0.03, y: 0.02 });
    expect(sceneAnnotations(applyCommand(r2.doc, r2.inverse).doc)[0]).toEqual(a);
    const r3 = applyCommand(r2.doc, { type: "deleteAnnotation", id });
    expect(sceneAnnotations(r3.doc)).toEqual([]);
    expect(sceneAnnotations(applyCommand(r3.doc, r3.inverse).doc)[0]).toMatchObject({ text: "Welt" });
    expect(() => applyCommand(r1.doc, { type: "addAnnotation", annotation: a })).toThrow(CommandError);
    expect(() => applyCommand(r1.doc, { type: "updateAnnotation", id, changes: { size: -1 } })).toThrow(
      CommandError,
    );
    expect(nextAnnotationId(r1.doc)).not.toBe(id);
  });

  it("Undo nimmt vorher fehlende Felder wieder heraus; undefined entfernt ein optionales Feld", () => {
    const d0 = withAnnotations();
    const r = applyCommand(d0, {
      type: "updateAnnotation",
      id: "N4",
      changes: { opacity: 0.3, layer: "back" },
    });
    expect(sceneAnnotations(r.doc)[3]).toMatchObject({ opacity: 0.3, layer: "back" });
    const back = applyCommand(r.doc, r.inverse).doc;
    expect(sceneAnnotations(back)[3]).toEqual(sceneAnnotations(d0)[3]);
    expect("opacity" in (sceneAnnotations(back)[3] as object)).toBe(false);
    const g = applyCommand(d0, { type: "updateAnnotation", id: "N5", changes: { sensors: ["T1"] } }).doc;
    const all = applyCommand(g, { type: "updateAnnotation", id: "N5", changes: { sensors: undefined } }).doc;
    expect("sensors" in (sceneAnnotations(all)[4] as object)).toBe(false);
  });

  it("Physik unberührt: physicsUnchanged und Rasterung bitgleich", () => {
    const a = sampleScene();
    const b = withAnnotations();
    expect(physicsUnchanged(a, b)).toBe(true);
    expect(rasterizeScene(b).data).toEqual(rasterizeScene(a).data);
  });
});

describe("Platzhalter", () => {
  const fmt = {
    temperature: (k: number) => `${(k - 273.15).toFixed(1)} °C`,
    power: (w: number) => `${w.toFixed(0)} W/m`,
  };
  it("{name}, {T}, {P} mit bekannten Werten; fehlend = –; Unbekanntes bleibt stehen", () => {
    expect(resolveTemplate("{name}: {T}", { name: "Heizer", T: 300 }, fmt)).toBe("Heizer: 26.9 °C");
    expect(resolveTemplate("P = {P}, T = {T}", { name: "x", P: 12 }, fmt)).toBe("P = 12 W/m, T = –");
    expect(resolveTemplate("{foo} {name}", { name: "A" }, fmt)).toBe("{foo} A");
  });
});

describe("Teilen", () => {
  it("eingebettete Bilder fallen im Link weg (Clipart bleibt), Zahl wird gemeldet", async () => {
    const d = withAnnotations();
    const s = shareableScene(d);
    expect(s.droppedImages).toBe(1);
    expect(sceneAnnotations(s.doc).map((x) => x.id)).toEqual(["N1", "N2", "N4", "N5"]);
    const back = await decodeShareFragment(await encodeShareFragment(d));
    expect(sceneAnnotations(back).map((x) => x.id)).toEqual(["N1", "N2", "N4", "N5"]);
    expect(shareableScene(sampleScene()).droppedImages).toBe(0);
  });
});
