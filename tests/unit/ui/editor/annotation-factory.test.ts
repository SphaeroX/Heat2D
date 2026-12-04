import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import {
  backgroundChanges,
  clipartAnnotation,
  graphAnnotation,
  imageAnnotation,
  imageMime,
  labelAnnotation,
  traceTemplate,
} from "../../../../src/ui/editor/annotations";
import { sampleScene } from "../../core/scene/fixtures";

// Task_34: neue Feldobjekte aus dem Editor. Orakel: Gebietsgröße der Probe (0,2 m × 0,1 m), gültige Kommandos.

describe("neue Feldobjekte", () => {
  const d = sampleScene();
  it("Bild: ¼ der kürzeren Gebietsseite hoch, Seitenverhältnis wie das Bild, mittig; Kommando gültig", () => {
    const a = imageAnnotation(d, "data:image/png;base64,AAAA", 2);
    expect(a).toMatchObject({ kind: "image", id: "N1", x: 0.1, y: 0.05 });
    if (a.kind !== "image") throw new Error();
    expect(a.height).toBeCloseTo(0.025, 12);
    expect(a.width).toBeCloseTo(0.05, 12);
    expect(() => applyCommand(d, { type: "addAnnotation", annotation: a })).not.toThrow();
  });

  it("Clipart quadratisch oben rechts, Graph 40 % × 20 % unten rechts, Beschriftung mit {name} an der Form", () => {
    const c = clipartAnnotation(d, "sun");
    // Clipart oben rechts (Mitte bei 85 % der Breite und Höhe), Graph unten rechts mit 3 % Rand: verdecken
    // nicht die Mitte, wo meist die Körper liegen
    expect(c).toMatchObject({ kind: "image", src: "clipart:sun", width: 0.025, height: 0.025 });
    if (c.kind !== "image") throw new Error();
    expect(c.x).toBeCloseTo(0.17, 12);
    expect(c.y).toBeCloseTo(0.085, 12);
    const g = graphAnnotation(d);
    expect(g).toMatchObject({ kind: "graph" });
    if (g.kind !== "graph") throw new Error();
    expect(g.width).toBeCloseTo(0.08, 12);
    expect(g.height).toBeCloseTo(0.02, 12);
    expect(g.x).toBeCloseTo(0.2 - 0.04 - 0.003, 12);
    expect(g.y).toBeCloseTo(0.01 + 0.003, 12);
    const l = labelAnnotation(d, "s2", 0.004);
    expect(l).toMatchObject({ kind: "label", shape: "s2", template: "{name}", size: 0.004 });
    for (const a of [c, g, l])
      expect(() => applyCommand(d, { type: "addAnnotation", annotation: a })).not.toThrow();
  });

  it("Hintergrund: ganzes Gebiet, hinter dem Feld", () => {
    expect(backgroundChanges(d)).toEqual({ x: 0.1, y: 0.05, width: 0.2, height: 0.1, layer: "back" });
  });

  it("nur PNG, JPEG, SVG als eigene Bilder", () => {
    expect(imageMime("image/png")).toBe(true);
    expect(imageMime("image/jpeg")).toBe(true);
    expect(imageMime("image/svg+xml")).toBe(true);
    expect(imageMime("image/gif")).toBe(false);
  });
});

describe("Vorlage zum Nachzeichnen (Task_45)", () => {
  const d = sampleScene();
  it("breites Bild: 90 % der Gebietsbreite, Seitenverhältnis erhalten, mittig, hinten", () => {
    const a = traceTemplate(d, "data:image/png;base64,AAAA", 4);
    if (a.kind !== "image") throw new Error();
    expect(a).toMatchObject({ x: 0.1, y: 0.05, layer: "back" });
    expect(a.width).toBeCloseTo(0.18, 12);
    expect(a.height).toBeCloseTo(0.045, 12);
  });
  it("hohes Bild: 90 % der Gebietshöhe", () => {
    const a = traceTemplate(d, "data:image/png;base64,AAAA", 0.5);
    if (a.kind !== "image") throw new Error();
    expect(a.height).toBeCloseTo(0.09, 12);
    expect(a.width).toBeCloseTo(0.045, 12);
    expect(() => applyCommand(d, { type: "addAnnotation", annotation: a })).not.toThrow();
  });
});
