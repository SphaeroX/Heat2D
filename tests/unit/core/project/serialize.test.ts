// Task_50: Projektdatei (format "heat2d-project", Version 1) – Rundreise, strenge Prüfung, Szenendateien.
import { describe, expect, it } from "vitest";
import { addCase, projectFromScene, renameCase, setCaseNote } from "../../../../src/core/project/project";
import {
  PROJECT_FILE_EXTENSION,
  PROJECT_FORMAT,
  PROJECT_VERSION,
  ProjectFormatError,
  parseProject,
  parseProjectOrScene,
  serializeProject,
} from "../../../../src/core/project/serialize";
import { SCENE_UNITS, serializeScene } from "../../../../src/core/scene/serialize";
import { sampleScene } from "../scene/fixtures";

function nth<T>(a: T[], i: number): T {
  const v = a[i];
  if (v === undefined) throw new Error(`Index ${i} fehlt`);
  return v;
}

function sample() {
  let p = projectFromScene(sampleScene());
  p = addCase(p, { from: "C1" }).project;
  p = addCase(p, {
    from: "C2",
    origin: { kind: "meshSlice", axis: "z", position: 0.01, ids: ["s1"] },
  }).project;
  p = renameCase(p, "C2", "dicker");
  p = setCaseNote(p, "C2", "Wand 2 cm\nzweite Zeile");
  return { ...p, active: "C2" };
}

const fileOf = (p = sample()) => JSON.parse(serializeProject(p)) as Record<string, unknown>;

describe("Projektdatei", () => {
  it("Kopf: format, version, sceneVersion, units; Endung", () => {
    const f = fileOf();
    expect(f.format).toBe(PROJECT_FORMAT);
    expect(PROJECT_FORMAT).toBe("heat2d-project");
    expect(f.version).toBe(PROJECT_VERSION);
    expect(PROJECT_VERSION).toBe(1);
    expect(f.sceneVersion).toBe(1);
    expect(f.units).toEqual(SCENE_UNITS);
    expect(PROJECT_FILE_EXTENSION).toBe(".heat2d-project.json");
    expect(Object.keys(f)).toEqual(["format", "version", "sceneVersion", "units", "name", "active", "cases"]);
  });

  it("Rundreise identisch und deterministisch", () => {
    const p = sample();
    const text = serializeProject(p);
    const back = parseProject(text);
    expect(back).toEqual(p);
    expect(serializeProject(back)).toBe(text);
    expect(text.endsWith("}\n")).toBe(true);
    // Felder je Variante in fester Reihenfolge, fehlende optionale Felder werden nicht geschrieben
    const cases = (fileOf().cases as Record<string, unknown>[]).map((c) => Object.keys(c));
    expect(cases[0]).toEqual(["id", "name", "note", "scene"]);
    expect(cases[1]).toEqual(["id", "name", "note", "basedOn", "scene"]);
    expect(cases[2]).toEqual(["id", "name", "note", "basedOn", "origin", "scene"]);
  });

  it("Szene je Variante im Szenenformat v1 (gleiches JSON wie serializeScene)", () => {
    const f = fileOf();
    const scene0 = (f.cases as { scene: unknown }[])[0]?.scene;
    expect(scene0).toEqual(JSON.parse(serializeScene(sampleScene())).scene);
  });

  it("Fehlerpfade mit Variantenindex", () => {
    const f = fileOf();
    nth(
      nth(f.cases as { scene: { shapes: { geometry: { width: number } }[] } }[], 1).scene.shapes,
      0,
    ).geometry.width = -1;
    expect(() => parseProject(JSON.stringify(f))).toThrow(ProjectFormatError);
    try {
      parseProject(JSON.stringify(f));
    } catch (e) {
      expect((e as ProjectFormatError).path).toBe("cases[1].scene.shapes[0].geometry.width");
    }
  });

  it("unbekannte Felder werden abgelehnt (oben, je Variante, in origin nicht)", () => {
    expect(() => parseProject(JSON.stringify({ ...fileOf(), extra: 1 }))).toThrow(/extra: unbekanntes Feld/);
    const f = fileOf();
    nth(f.cases as Record<string, unknown>[], 0).color = "rot";
    expect(() => parseProject(JSON.stringify(f))).toThrow(/cases\[0\]\.color: unbekanntes Feld/);
    // origin ist ein erweiterbares Objekt: zusätzliche Felder bleiben erhalten
    const g = fileOf();
    (nth(g.cases as Record<string, unknown>[], 2).origin as Record<string, unknown>).model = "teil.stl";
    expect(parseProject(JSON.stringify(g)).cases[2]?.origin).toMatchObject({ model: "teil.stl" });
  });

  it("Konsistenz: eindeutige IDs, aktive und basedOn vorhanden, keine Zyklen, mindestens eine Variante", () => {
    const dup = fileOf();
    nth(dup.cases as { id: string }[], 1).id = "C1";
    expect(() => parseProject(JSON.stringify(dup))).toThrow(/cases\[1\]\.id: doppelte ID/);
    expect(() => parseProject(JSON.stringify({ ...fileOf(), active: "C9" }))).toThrow(/^active:/);
    const based = fileOf();
    nth(based.cases as { basedOn?: string }[], 1).basedOn = "C9";
    expect(() => parseProject(JSON.stringify(based))).toThrow(/cases\[1\]\.basedOn/);
    const cyc = fileOf();
    nth(cyc.cases as { basedOn?: string }[], 0).basedOn = "C3";
    expect(() => parseProject(JSON.stringify(cyc))).toThrow(/Zyklus/);
    expect(() => parseProject(JSON.stringify({ ...fileOf(), cases: [] }))).toThrow(/cases: /);
    const self = fileOf();
    nth(self.cases as { basedOn?: string }[], 1).basedOn = "C2";
    expect(() => parseProject(JSON.stringify(self))).toThrow(/Zyklus|sich selbst/);
  });

  it("Kopf: falsches Format, neuere Version, falsche Einheit, origin ohne kind", () => {
    expect(() => parseProject("{")).toThrow(/kein gültiges JSON/);
    expect(() => parseProject(JSON.stringify({ ...fileOf(), format: "heat2d-scene" }))).toThrow(/^format:/);
    expect(() => parseProject(JSON.stringify({ ...fileOf(), version: 2 }))).toThrow(/neuer/);
    expect(() => parseProject(JSON.stringify({ ...fileOf(), sceneVersion: 2 }))).toThrow(/sceneVersion/);
    const u = fileOf();
    (u.units as Record<string, string>).length = "mm";
    expect(() => parseProject(JSON.stringify(u))).toThrow(/units\.length/);
    const o = fileOf();
    nth(o.cases as Record<string, unknown>[], 2).origin = { axis: "z" };
    expect(() => parseProject(JSON.stringify(o))).toThrow(/cases\[2\]\.origin\.kind/);
  });

  it("Szenen der Varianten werden wie Szenendateien migriert (Szenen-Migration greift)", () => {
    const f = fileOf();
    f.sceneVersion = 0;
    for (const c of f.cases as { scene: Record<string, unknown> }[]) c.scene.title = c.scene.name;
    for (const c of f.cases as { scene: Record<string, unknown> }[]) delete c.scene.name;
    const p = parseProject(JSON.stringify(f), {
      sceneMigrations: {
        0: (raw) => {
          const s = raw.scene as Record<string, unknown>;
          const { title, ...rest } = s;
          return { ...raw, scene: { ...rest, name: title } };
        },
      },
    });
    expect(p.cases[0]?.scene.name).toBe("Probe");
  });
});

describe("Szenendatei oder Projektdatei", () => {
  it("Szenendatei → Projekt mit einer Variante", () => {
    const p = parseProjectOrScene(serializeScene(sampleScene()));
    expect(p).toEqual(projectFromScene(sampleScene()));
  });

  it("Projektdatei → Projekt; Fehler der Szenendatei behalten ihren Pfad", () => {
    expect(parseProjectOrScene(serializeProject(sample()))).toEqual(sample());
    const bad = JSON.parse(serializeScene(sampleScene()));
    bad.scene.grid.nx = 0;
    expect(() => parseProjectOrScene(JSON.stringify(bad))).toThrow(/scene\.grid\.nx/);
    expect(() => parseProjectOrScene(JSON.stringify({ format: "x" }))).toThrow(/^format:/);
  });
});
