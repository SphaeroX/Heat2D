// Task_83: feste Farbskala je Anzeigegröße, gespeichert in der Szene (`scene.colorScales`). Orakel: Formatregeln
// aus docs/scene-format.md (endlich, max > min, nur bekannte Größen, SI-Werte unverändert), Rundreise
// Speichern/Laden/Teilen-Link, Undo über das inverse Kommando, Fingerabdruck und physicsUnchanged unverändert.
import { describe, expect, it } from "vitest";
import { diffCount, diffScenes } from "../../../../src/core/project/diff";
import { sceneFingerprint } from "../../../../src/core/project/results";
import {
  colorScaleOf,
  isScaledField,
  normalizeColorScales,
  SCALED_FIELDS,
  scaledFieldOf,
  validColorScale,
  withColorScale,
} from "../../../../src/core/scene/color-scales";
import { applyCommand } from "../../../../src/core/scene/commands";
import { physicsUnchanged } from "../../../../src/core/scene/sensors";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import { decodeShareFragment, encodeShareFragment } from "../../../../src/core/scene/share";
import { sampleScene } from "./fixtures";

describe("Skalenmodell (rein)", () => {
  it("alle Größen mit Farbskala; Material nutzt die Temperaturskala", () => {
    expect([...SCALED_FIELDS]).toEqual([
      "temperature",
      "energy",
      "speed",
      "vorticity",
      "marker",
      "humidity",
      "mixingRatio",
      "dewPoint",
    ]);
    expect(scaledFieldOf("material")).toBe("temperature");
    expect(scaledFieldOf("speed")).toBe("speed");
    expect(isScaledField("material")).toBe(false);
    expect(isScaledField("dewPoint")).toBe(true);
  });

  it("Validierung: endlich und max > min", () => {
    expect(validColorScale({ min: 290, max: 300 })).toBe(true);
    expect(validColorScale({ min: -0.5, max: 0.25 })).toBe(true);
    expect(validColorScale({ min: 300, max: 300 })).toBe(false);
    expect(validColorScale({ min: 300, max: 290 })).toBe(false);
    expect(validColorScale({ min: Number.NaN, max: 1 })).toBe(false);
    expect(validColorScale({ min: 0, max: Number.POSITIVE_INFINITY })).toBe(false);
  });

  it("setzen, entfernen, normalisieren (leer = undefined, ungültige und unbekannte fallen weg)", () => {
    const a = withColorScale(undefined, "speed", { min: 0, max: 0.5 });
    expect(a).toEqual({ speed: { min: 0, max: 0.5 } });
    const b = withColorScale(a, "temperature", { min: 280, max: 320 });
    expect(b).toEqual({ speed: { min: 0, max: 0.5 }, temperature: { min: 280, max: 320 } });
    expect(a).toEqual({ speed: { min: 0, max: 0.5 } }); // unverändert
    expect(withColorScale(b, "speed", null)).toEqual({ temperature: { min: 280, max: 320 } });
    expect(withColorScale(a, "speed", null)).toBeUndefined();
    expect(
      normalizeColorScales({
        speed: { min: 1, max: 0 },
        bogus: { min: 0, max: 1 },
        vorticity: { min: -2, max: 3 },
      } as never),
    ).toEqual({ vorticity: { min: -2, max: 3 } });
    expect(normalizeColorScales({})).toBeUndefined();
    expect(colorScaleOf(b, "material")).toEqual({ min: 280, max: 320 });
    expect(colorScaleOf(b, "energy")).toBeNull();
    expect(colorScaleOf(undefined, "temperature")).toBeNull();
  });
});

describe("Szene: scene.colorScales", () => {
  const scales = {
    temperature: { min: 290.123456789012, max: 350.987654321098 },
    vorticity: { min: -3, max: 1.5 },
    mixingRatio: { min: 0.004, max: 0.0125 },
  };

  it("Speichern und Laden runden nichts weg; Dateien ohne das Feld bleiben gleich", () => {
    const doc = { ...sampleScene(), colorScales: scales };
    expect(parseScene(serializeScene(doc))).toEqual(doc);
    expect(parseScene(serializeScene(sampleScene())).colorScales).toBeUndefined();
  });

  it("ungültige Werte werden mit Pfad abgelehnt", () => {
    const bad = (cs: unknown) => {
      const f = JSON.parse(serializeScene(sampleScene()));
      f.scene.colorScales = cs;
      return () => parseScene(JSON.stringify(f));
    };
    expect(bad([])).toThrow(/scene\.colorScales/);
    expect(bad({ speed: { min: 1, max: 1 } })).toThrow(/scene\.colorScales\.speed/);
    expect(bad({ speed: { min: 0 } })).toThrow(/scene\.colorScales\.speed\.max/);
    expect(bad({ speed: { min: 0, max: 1, extra: 2 } })).toThrow(/scene\.colorScales\.speed\.extra/);
    expect(bad({ pressure: { min: 0, max: 1 } })).toThrow(/scene\.colorScales\.pressure/);
    expect(bad({ material: { min: 0, max: 1 } })).toThrow(/scene\.colorScales\.material/);
    expect(bad({ temperature: { min: "20 °C", max: 300 } })).toThrow(/scene\.colorScales\.temperature\.min/);
  });

  it("Kommando updateScene setzt und entfernt die Skalen mit Undo", () => {
    const doc = sampleScene();
    const r = applyCommand(doc, { type: "updateScene", changes: { colorScales: scales } });
    expect(r.doc.colorScales).toEqual(scales);
    expect(applyCommand(r.doc, r.inverse).doc).toEqual(doc);
    const off = applyCommand(r.doc, { type: "updateScene", changes: { colorScales: null } });
    expect(off.doc.colorScales).toBeUndefined();
    expect(applyCommand(off.doc, off.inverse).doc).toEqual(r.doc);
    expect(() =>
      applyCommand(doc, { type: "updateScene", changes: { colorScales: { speed: { min: 2, max: 1 } } } }),
    ).toThrow(/colorScales/);
  });

  it("reines Darstellungsfeld: Fingerabdruck und Physik unverändert", () => {
    const doc = sampleScene();
    const withScales = { ...doc, colorScales: scales };
    expect(sceneFingerprint(withScales)).toBe(sceneFingerprint(doc));
    expect(sceneFingerprint({ ...doc, colorScales: { speed: { min: 0, max: 9 } } })).toBe(
      sceneFingerprint(doc),
    );
    expect(physicsUnchanged(doc, withScales)).toBe(true);
    // Unterschiede zweier Varianten (Task_51) nennen die Darstellung nicht
    expect(diffCount(diffScenes(doc, withScales))).toBe(0);
  });

  it("kommt über den Teilen-Link mit", async () => {
    const doc = { ...sampleScene(), colorScales: scales };
    expect(await decodeShareFragment(await encodeShareFragment(doc))).toEqual(doc);
  });
});
