// Task_42: „Alles verschieben/skalieren“ als ein Kommando. Orakel: Ähnlichkeitsabbildung p' = o + s(p − o) + d:
// Flächen skalieren mit s² (Flächenverhältnisse bleiben), Abstände mit s, Drehwinkel bleiben; ein Undo stellt
// das Dokument bitgleich her.
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { shapeArea } from "../../../../src/core/scene/geometry";
import { transformAllCommand } from "../../../../src/core/scene/transform-all";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { MAT, scene, shape } from "../../sim/raster/helpers";

function doc(): SceneDocument {
  const a = {
    ...shape({ kind: "rect", width: 0.2, height: 0.1 }, { x: 0.3, y: 0.4, rotation: 0.3 }),
    id: "A",
  };
  const b = { ...shape({ kind: "ellipse", width: 0.1, height: 0.06 }, { x: 0.7, y: 0.6 }), id: "B" };
  const c = {
    ...shape(
      {
        kind: "polygon",
        points: [
          [0, 0],
          [0.1, 0],
          [0.05, 0.08],
        ],
      },
      { x: 0.5, y: 0.2 },
    ),
    id: "C",
    heliostat: { x: 0.1, y: 0.9 },
  };
  const p = {
    ...shape(
      {
        kind: "path",
        contours: [
          [
            [0, 0],
            [0.1, 0, 0, 0, 0, 0.05],
            [0.1, 0.1],
            [0, 0.1],
          ],
        ],
      },
      { x: 0.2, y: 0.7 },
    ),
    id: "P",
  };
  const box = {
    ...shape({ kind: "rect", width: 0.3, height: 0.2 }, { x: 0.6, y: 0.3 }),
    id: "K",
    container: { wallThickness: 0.02, open: true },
  };
  return {
    ...scene({ shapes: [a, b, c, p, box] as never }),
    materials: { ...MAT },
    sensors: [
      { id: "S1", name: "S1", kind: "thermometer", x: 0.5, y: 0.5 },
      { id: "S2", name: "S2", kind: "heatFlux", x: 0.4, y: 0.4, length: 0.1, angle: 0.5 },
      { id: "S3", name: "S3", kind: "areaMean", x: 0.6, y: 0.6, width: 0.1, height: 0.05 },
    ],
    annotations: [
      { id: "T1", kind: "text", text: "Hallo", x: 0.1, y: 0.9, size: 12 },
      { id: "I1", kind: "image", src: "clipart:sun", x: 0.8, y: 0.8, width: 0.1, height: 0.1 },
    ],
    particles: [{ id: "Q1", name: "Q1", x: 0.4, y: 0.6, diameter: 0.01, density: 1000 }],
    particleFeeders: [
      {
        id: "F1",
        name: "F1",
        x: 0.1,
        y: 0.1,
        width: 0.05,
        angle: 0,
        rate: 1,
        speed: 0.1,
        diameter: 0.01,
        density: 1000,
      },
    ],
    sunShades: [
      { id: "V1", name: "V1", kind: "cloud", x: 0.5, y: 0.9, width: 0.2, height: 0.05, transmittance: 0.3 },
    ],
  } as SceneDocument;
}

describe("transformAllCommand", () => {
  it("Skalieren erhält Flächenverhältnisse (Fläche × s²) und Drehungen", () => {
    const d = doc();
    const s = 0.5;
    const r = applyCommand(d, transformAllCommand(d, { scale: s, origin: { x: 0.5, y: 0.5 } }));
    const before = d.shapes.map(shapeArea);
    const after = r.doc.shapes.map(shapeArea);
    for (let i = 0; i < before.length; i++) {
      expect((after[i] as number) / (before[i] as number)).toBeCloseTo(s * s, 12);
      expect((after[i] as number) / (after[0] as number)).toBeCloseTo(
        (before[i] as number) / (before[0] as number),
        12,
      );
    }
    expect(r.doc.shapes[0]?.transform.rotation).toBe(0.3);
    expect(r.doc.shapes[0]?.transform.x).toBeCloseTo(0.5 + s * (0.3 - 0.5), 12);
    expect(r.doc.shapes[4]?.container?.wallThickness).toBeCloseTo(0.01, 12);
    expect(r.doc.shapes[2]?.heliostat?.x).toBeCloseTo(0.5 + s * (0.1 - 0.5), 12);
  });

  it("Verschieben bewegt Formen, Sensoren, Feldobjekte, Partikel, Quellen und Verschatter um d", () => {
    const d = doc();
    const r = applyCommand(d, transformAllCommand(d, { dx: 0.05, dy: -0.1 }));
    const n = r.doc;
    expect(n.shapes[1]?.transform.x).toBeCloseTo(0.75, 12);
    expect(n.shapes[1]?.transform.y).toBeCloseTo(0.5, 12);
    expect(n.shapes[1]?.geometry).toEqual(d.shapes[1]?.geometry);
    expect(n.sensors?.[0]).toMatchObject({ x: 0.55, y: 0.4 });
    expect((n.sensors?.[1] as { length: number } | undefined)?.length).toBe(0.1);
    const ann = n.annotations?.[0] as { x: number; y: number };
    expect(ann.x).toBeCloseTo(0.15, 12);
    expect(ann.y).toBeCloseTo(0.8, 12);
    expect(n.particles?.[0]?.x).toBeCloseTo(0.45, 12);
    expect(n.particleFeeders?.[0]?.y).toBeCloseTo(0, 12);
    expect(n.sunShades?.[0]?.x).toBeCloseTo(0.55, 12);
  });

  it("Skalieren um die Gebietsmitte (Standard) skaliert Sensorlängen und Feldobjektgrößen", () => {
    const d = doc();
    const r = applyCommand(d, transformAllCommand(d, { scale: 2 }));
    const s2 = r.doc.sensors?.[1] as unknown as { x: number; length: number; angle: number };
    expect(s2.x).toBeCloseTo(0.5 + 2 * (0.4 - 0.5), 12);
    expect(s2.length).toBeCloseTo(0.2, 12);
    expect(s2.angle).toBe(0.5);
    const s3 = r.doc.sensors?.[2] as unknown as { width: number; height: number };
    expect(s3.width).toBeCloseTo(0.2, 12);
    const img = r.doc.annotations?.[1] as { width: number };
    expect(img.width).toBeCloseTo(0.2, 12);
    expect(r.doc.sunShades?.[0]?.width).toBeCloseTo(0.4, 12);
    expect(r.doc.particles?.[0]?.diameter).toBe(0.01);
  });

  it("ein Undo stellt alles bitgleich her", () => {
    const d = doc();
    const r = applyCommand(d, transformAllCommand(d, { scale: 1.7, dx: 0.013, dy: 0.021 }));
    const back = applyCommand(r.doc, r.inverse);
    expect(back.doc).toEqual(d);
  });

  it("lehnt s ≤ 0 und nicht endliche Werte ab", () => {
    const d = doc();
    expect(() => transformAllCommand(d, { scale: 0 })).toThrow();
    expect(() => transformAllCommand(d, { dx: Number.NaN })).toThrow();
  });
});
