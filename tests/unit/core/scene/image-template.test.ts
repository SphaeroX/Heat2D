import { describe, expect, it } from "vitest";
import { scaleImageToReference } from "../../../../src/core/scene/annotations";
import { applyCommand } from "../../../../src/core/scene/commands";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import type { Annotation, SceneDocument } from "../../../../src/core/scene/types";
import { decodeScene, SceneValidationError } from "../../../../src/core/scene/validate";
import { sampleScene } from "./fixtures";

// Task_76: Bildvorlage zum Nachzeichnen. Orakel: Maßstab über Bezugsmaß analytisch (Länge/Abstand der Punkte,
// Streckung um den Mittelpunkt der Bezugspunkte – dessen Lage im Feld und relativ zum Bild bleibt), Sperre als
// optionales Feld im Szenenformat (Rundreise, strenge Prüfung, Undo).

type Img = Annotation & { kind: "image" };
const PNG = "data:image/png;base64,iVBORw0KGgo=";
const rel = (a: number, b: number) => Math.abs(a / b - 1);

describe("scaleImageToReference", () => {
  // Bild 1000 px breit, auf 2 m Breite gesetzt: 1 px = 2 mm; Bezugspunkte 400 px = 0,8 m auseinander
  const img: Img = { id: "N1", kind: "image", src: PNG, x: 1.3, y: -0.4, width: 2, height: 0.8 };
  const px = (u: number, v: number): [number, number] => [
    img.x - img.width / 2 + (u / 1000) * img.width,
    img.y - img.height / 2 + (v / 400) * img.height,
  ];
  const a = px(250, 300);
  const b = px(650, 300);

  it("Radstand 2,7 m über 400 px eines 1000 px breiten Bilds → Bildbreite 6,75 m, Seitenverhältnis bleibt", () => {
    const c = scaleImageToReference(img, a, b, 2.7);
    if (!c) throw new Error("kein Ergebnis");
    expect(rel(c.width, 6.75)).toBeLessThanOrEqual(1e-12);
    expect(rel(c.height, 6.75 * 0.4)).toBeLessThanOrEqual(1e-12);
  });

  it("Mittelpunkt der Bezugspunkte bleibt an Ort und Stelle, die Punkte liegen danach 2,7 m auseinander", () => {
    const c = scaleImageToReference(img, a, b, 2.7);
    if (!c) throw new Error("kein Ergebnis");
    const m: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    // gleiche relative Bildlage vor und nach dem Skalieren
    const u0 = (m[0] - (img.x - img.width / 2)) / img.width;
    const v0 = (m[1] - (img.y - img.height / 2)) / img.height;
    expect(c.x - c.width / 2 + u0 * c.width).toBeCloseTo(m[0], 12);
    expect(c.y - c.height / 2 + v0 * c.height).toBeCloseTo(m[1], 12);
    const s = c.width / img.width;
    expect(rel(Math.hypot(b[0] - a[0], b[1] - a[1]) * s, 2.7)).toBeLessThanOrEqual(1e-12);
  });

  it("schräge Bezugsstrecke: Abstand euklidisch", () => {
    const c = scaleImageToReference(img, [0, 0], [0.3, 0.4], 1);
    expect(c && rel(c.width, 4)).toBeLessThanOrEqual(1e-12);
  });

  it("gleiche Punkte, Länge ≤ 0 oder nicht endlich → null", () => {
    expect(scaleImageToReference(img, a, a, 2.7)).toBeNull();
    expect(scaleImageToReference(img, a, b, 0)).toBeNull();
    expect(scaleImageToReference(img, a, b, -1)).toBeNull();
    expect(scaleImageToReference(img, a, b, Number.NaN)).toBeNull();
  });
});

describe("Sperre „Als Vorlage“ im Szenenformat", () => {
  const first = (d: SceneDocument) => (d.annotations ?? [])[0] as Img;
  const withImage = (extra: Record<string, unknown>): SceneDocument =>
    ({
      ...sampleScene(),
      annotations: [
        { id: "N1", kind: "image", src: PNG, x: 0.1, y: 0.05, width: 0.02, height: 0.01, ...extra },
      ],
    }) as SceneDocument;

  it("locked: true übersteht die Rundreise", () => {
    const d = withImage({ locked: true });
    const back = parseScene(serializeScene(d));
    expect(first(back).locked).toBe(true);
  });

  it("ohne Feld bleibt das Bild frei (Standard), locked muss ein Wahrheitswert sein", () => {
    expect(first(decodeScene(withImage({}))).locked).toBeUndefined();
    expect(() => decodeScene(withImage({ locked: "ja" }))).toThrow(SceneValidationError);
  });

  it("Sperren und Entsperren sind je eine Undo-Stufe", () => {
    const d = withImage({});
    const r = applyCommand(d, { type: "updateAnnotation", id: "N1", changes: { locked: true } });
    expect(first(r.doc).locked).toBe(true);
    const u = applyCommand(r.doc, r.inverse);
    expect("locked" in first(u.doc)).toBe(false);
    const free = applyCommand(r.doc, { type: "updateAnnotation", id: "N1", changes: { locked: undefined } });
    expect("locked" in first(free.doc)).toBe(false);
  });
});
