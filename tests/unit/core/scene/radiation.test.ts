// Strahlung im Szenendokument (Task_16): Emissionsgrad ε an Materialien (0…1), optionales Feld
// `radiation` mit Strahlungsrand je Seite (Umgebung mit Temperatur oder reflektierend), Rundreise,
// Prüfung mit Pfad, Physik-Änderungserkennung.
import { describe, expect, it } from "vitest";
import { physicsUnchanged } from "../../../../src/core/scene/sensors";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { decodeScene, SceneValidationError } from "../../../../src/core/scene/validate";
import { sampleScene } from "./fixtures";

function withRadiation(): SceneDocument {
  const d = sampleScene();
  const first = Object.keys(d.materials)[0] as string;
  return {
    ...d,
    materials: {
      ...d.materials,
      [first]: { ...(d.materials[first] as SceneDocument["materials"][string]), emissivity: 0.85 },
    },
    radiation: {
      boundary: {
        west: { type: "environment", temperature: 263.15 },
        east: { type: "environment" },
        south: { type: "reflective" },
        north: { type: "environment", temperature: 250 },
      },
    },
  };
}

function rejects(doc: unknown, path: string, reason: RegExp): void {
  try {
    decodeScene(doc);
  } catch (e) {
    expect(e).toBeInstanceOf(SceneValidationError);
    expect((e as SceneValidationError).path).toBe(path);
    expect((e as SceneValidationError).reason).toMatch(reason);
    return;
  }
  throw new Error("keine Ausnahme");
}

describe("Strahlung im Szenendokument", () => {
  it("Rundreise mit ε und Strahlungsrändern", () => {
    const d = withRadiation();
    expect(parseScene(serializeScene(d))).toEqual(d);
  });

  it("prüft ε (0…1) und die Randarten mit Pfad", () => {
    const d = withRadiation();
    const first = Object.keys(d.materials)[0] as string;
    const bad = JSON.parse(JSON.stringify(d));
    bad.materials[first].emissivity = 1.2;
    rejects(bad, `scene.materials.${first}.emissivity`, /0 … 1|0…1|zwischen 0 und 1/);
    const bad2 = JSON.parse(JSON.stringify(d));
    bad2.radiation.boundary.east = { type: "mirror" };
    rejects(bad2, "scene.radiation.boundary.east.type", /environment|reflective/);
    const bad3 = JSON.parse(JSON.stringify(d));
    bad3.radiation.boundary.west.temperature = -3;
    rejects(bad3, "scene.radiation.boundary.west.temperature", /.+/);
    const bad4 = JSON.parse(JSON.stringify(d));
    delete bad4.radiation.boundary.north;
    rejects(bad4, "scene.radiation.boundary.north", /fehlt/);
  });

  it("ε = 0 ist erlaubt; ohne Feld `radiation` keine Strahlung", () => {
    const d = withRadiation();
    const first = Object.keys(d.materials)[0] as string;
    const z = JSON.parse(JSON.stringify(d));
    z.materials[first].emissivity = 0;
    expect(decodeScene(z).materials[first]?.emissivity).toBe(0);
    expect(decodeScene(sampleScene()).radiation).toBeUndefined();
  });

  it("Strahlung und ε sind Physik (Neu-Rasterung bzw. Neuberechnung nötig)", () => {
    const d = withRadiation();
    expect(physicsUnchanged(d, { ...d, radiation: undefined })).toBe(false);
  });
});

describe("Emissionsgrad aus der Bibliothek", () => {
  it("eigener Wert vor Bibliothek vor Standard 0,9; Fluide 0", async () => {
    const { libraryMaterial, materialEmissivity, toSceneMaterial } = await import(
      "../../../../src/core/materials/library"
    );
    const cu = libraryMaterial("copper");
    if (!cu) throw new Error("copper fehlt");
    const m = toSceneMaterial(cu, "de");
    expect(cu.emissivity).toBeGreaterThan(0);
    expect(materialEmissivity("copper", m)).toBe(cu.emissivity);
    expect(materialEmissivity("copper", { ...m, emissivity: 0.6 })).toBe(0.6);
    expect(materialEmissivity("copper", { ...m, k: 100 })).toBe(0.9);
    expect(materialEmissivity("eigen", { ...m, phase: "fluid" })).toBe(0);
    for (const x of ["silicon", "stone-wool"]) expect(libraryMaterial(x)?.emissivity ?? null).toBeNull();
  });
});
