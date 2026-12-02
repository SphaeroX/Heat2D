import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import {
  parseScene,
  SCENE_FORMAT,
  SCENE_UNITS,
  SCENE_VERSION,
  SceneFormatError,
  serializeScene,
} from "../../../../src/core/scene/serialize";
import { randomCommand, rng, sampleScene } from "./fixtures";

const file = (doc = sampleScene()) => JSON.parse(serializeScene(doc));

/** Erwartet einen SceneFormatError mit Pfad und Meldungsteil. */
function rejects(raw: unknown, path: string, msg: RegExp) {
  try {
    parseScene(typeof raw === "string" ? raw : JSON.stringify(raw));
  } catch (e) {
    expect(e).toBeInstanceOf(SceneFormatError);
    const err = e as SceneFormatError;
    expect(err.path).toBe(path);
    expect(err.message).toMatch(msg);
    expect(err.message).toContain(path || "Datei");
    return;
  }
  throw new Error(`nicht abgelehnt: ${path}`);
}

describe("JSON-Format v1", () => {
  it("Kopf: Format, Version und explizite SI-Einheiten", () => {
    const f = file();
    expect(f.format).toBe(SCENE_FORMAT);
    expect(f.version).toBe(SCENE_VERSION);
    expect(SCENE_VERSION).toBe(1);
    expect(f.units).toEqual(SCENE_UNITS);
    expect(f.units.length).toBe("m");
    expect(f.units.temperature).toBe("K");
    expect(f.units.power).toBe("W/m");
    expect(f.units.angle).toBe("rad");
  });

  it("Rundreise: speichern → laden ergibt ein identisches Dokument (auch nach zufälligen Kommandos)", () => {
    expect(parseScene(serializeScene(sampleScene()))).toEqual(sampleScene());
    const r = rng(42);
    const counter = { n: 0 };
    let doc = sampleScene();
    for (let i = 0; i < 100; i++) {
      doc = applyCommand(doc, randomCommand(r, doc, counter)).doc;
      const back = parseScene(serializeScene(doc));
      expect(back).toEqual(doc);
      expect(serializeScene(back)).toBe(serializeScene(doc));
    }
  });

  it("Beispielszene der App ist gültig", () => {
    const text = readFileSync(
      new URL("../../../../src/core/scene/examples/kupferstab.json", import.meta.url),
      "utf8",
    );
    const doc = parseScene(text);
    expect(doc.shapes.length).toBeGreaterThanOrEqual(3);
    expect(new Set(doc.shapes.map((s) => s.geometry.kind))).toEqual(new Set(["rect", "ellipse", "polygon"]));
  });

  it("lehnt ungültige Dateien mit verständlichem Fehler (Pfad + Grund) ab", () => {
    rejects("{ kein json", "", /JSON/);
    rejects([1, 2], "", /Objekt/);
    rejects({ ...file(), format: "energy2d" }, "format", /heat2d-scene/);
    const noVersion = file();
    delete noVersion.version;
    rejects(noVersion, "version", /fehlt/);
    rejects({ ...file(), version: 99 }, "version", /neuer|unterstützt/);
    rejects({ ...file(), version: 1.5 }, "version", /ganze Zahl/);
    rejects({ ...file(), units: { ...SCENE_UNITS, length: "mm" } }, "units.length", /m/);
    const f1 = file();
    f1.scene.materials.copper.k = -3;
    rejects(f1, "scene.materials.copper.k", /> 0/);
    const f2 = file();
    f2.scene.shapes[0].material = "gold";
    rejects(f2, "scene.shapes[0].material", /gold/);
    const f3 = file();
    f3.scene.shapes[2].id = "s1";
    rejects(f3, "scene.shapes[2].id", /doppelt/);
    const f4 = file();
    f4.scene.shapes[2].geometry.points = [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
    ];
    rejects(f4, "scene.shapes[2].geometry.points", /überschneid/);
    const f5 = file();
    f5.scene.shapes[1].geometry.kind = "hexagon";
    rejects(f5, "scene.shapes[1].geometry.kind", /rect|ellipse|polygon/);
    const f6 = file();
    f6.scene.grid.nx = 0;
    rejects(f6, "scene.grid.nx", /ganze Zahl/);
    const f7 = file();
    f7.scene.boundary.east = { type: "robin", h: 10 };
    rejects(f7, "scene.boundary.east.Tinf", /fehlt/);
    const f8 = file();
    f8.scene.shapes[0].transform.x = "1";
    rejects(f8, "scene.shapes[0].transform.x", /Zahl/);
    const f9 = file();
    f9.scene.shapes[0].farbe = "rot";
    rejects(f9, "scene.shapes[0].farbe", /unbekannt/);
    const f10 = file();
    f10.scene.initialTemperature = -10;
    rejects(f10, "scene.initialTemperature", /> 0/);
    const f11 = file();
    f11.scene.shapes[2].role = { kind: "fixed" };
    rejects(f11, "scene.shapes[2].role.temperature", /fehlt/);
  });

  it("Migrationsgerüst: ältere Versionen laufen Schritt für Schritt bis zur aktuellen", () => {
    // Hypothetische Version 0 hieß "objects" statt "shapes"; Migration 0 → 1 benennt um.
    const v1 = file();
    const v0 = { ...v1, version: 0, scene: { ...v1.scene, objects: v1.scene.shapes } };
    delete v0.scene.shapes;
    const migrations = {
      0: (raw: Record<string, unknown>) => {
        const scene = { ...(raw.scene as Record<string, unknown>) };
        scene.shapes = scene.objects;
        delete scene.objects;
        return { ...raw, scene };
      },
    };
    expect(parseScene(JSON.stringify(v0), { migrations })).toEqual(sampleScene());
    // ohne passende Migration: verständlicher Fehler
    rejects(v0, "version", /Migration/);
  });
});
