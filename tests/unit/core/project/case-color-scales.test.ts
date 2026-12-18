// Task_84: feste Farbskalen (Task_83, `scene.colorScales`) an Varianten vererben und auf andere Varianten
// übertragen – reine Operation `addCase` und Sitzung (`applyColorScales`, je Variante ein Verlaufsschritt).
import { describe, expect, it } from "vitest";
import { addCase, ProjectError, projectFromScene } from "../../../../src/core/project/project";
import { ProjectSession } from "../../../../src/core/project/session";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { sampleScene } from "../scene/fixtures";

const SCALES = { temperature: { min: 290, max: 310 }, speed: { min: 0, max: 0.2 } };
const withScales = (s: SceneDocument = sampleScene()): SceneDocument => ({
  ...s,
  colorScales: structuredClone(SCALES),
});

describe("addCase vererbt feste Skalen", () => {
  it("Kopie und leere Variante übernehmen die Skalen der Vorlage", () => {
    const p0 = projectFromScene(withScales());
    const copy = addCase(p0, { from: "C1" });
    expect(copy.project.cases[1]?.scene.colorScales).toEqual(SCALES);
    const empty = addCase(p0, { from: "C1", empty: true });
    expect(empty.project.cases[1]?.scene.colorScales).toEqual(SCALES);
    // tiefe Kopie
    expect(empty.project.cases[1]?.scene.colorScales).not.toBe(p0.cases[0]?.scene.colorScales);
  });

  it("vorgegebene Szene ohne eigene Skalen erbt die der Vorlage, eigene bleiben", () => {
    const p0 = projectFromScene(withScales());
    const { colorScales: _c, ...plain } = sampleScene();
    const a = addCase(p0, { from: "C1", scene: { ...plain, name: "Schnitt" } });
    expect(a.project.cases[1]?.scene.colorScales).toEqual(SCALES);
    expect(a.project.cases[1]?.scene.colorScales).not.toBe(p0.cases[0]?.scene.colorScales);
    const own = { temperature: { min: 300, max: 400 } };
    const b = addCase(p0, { from: "C1", scene: { ...plain, colorScales: own } });
    expect(b.project.cases[1]?.scene.colorScales).toEqual(own);
  });

  it("Vorlage ohne Skalen: vorgegebene Szene bleibt ohne Feld", () => {
    const p0 = projectFromScene(sampleScene());
    const a = addCase(p0, { from: "C1", scene: sampleScene() });
    expect("colorScales" in (a.project.cases[1]?.scene ?? {})).toBe(false);
  });
});

describe("ProjectSession.applyColorScales", () => {
  const session = () => {
    const s = new ProjectSession(projectFromScene(sampleScene()));
    s.addCase({ from: "C1" });
    s.addCase({ from: "C1" });
    s.execute({ type: "updateScene", changes: { colorScales: structuredClone(SCALES) } });
    return s;
  };

  it("auf alle übrigen Varianten: gleiche Skalen, Rückgabe der geänderten", () => {
    const s = session();
    expect(s.applyColorScales()).toEqual(["C2", "C3"]);
    for (const c of s.project.cases) expect(c.scene.colorScales).toEqual(SCALES);
    // nichts mehr zu ändern
    expect(s.applyColorScales()).toEqual([]);
  });

  it("Auswahl der Ziele und Vorlage; Skalen werden ersetzt (auch entfernt)", () => {
    const s = session();
    s.applyColorScales({ to: ["C3"] });
    expect(s.project.cases[1]?.scene.colorScales).toBeUndefined();
    expect(s.project.cases[2]?.scene.colorScales).toEqual(SCALES);
    // von B (ohne Skalen) auf C: entfernt die Skalen von C
    expect(s.applyColorScales({ from: "C2", to: ["C3"] })).toEqual(["C3"]);
    expect(s.project.cases[2]?.scene.colorScales).toBeUndefined();
  });

  it("je Variante ein Verlaufsschritt: Undo in der Ziel-Variante stellt deren Skalen her", () => {
    const s = session();
    s.applyColorScales();
    s.select("C2");
    expect(s.doc.colorScales).toEqual(SCALES);
    expect(s.canUndo).toBe(true);
    s.undo();
    expect(s.doc.colorScales).toBeUndefined();
    expect(s.project.cases[1]?.scene.colorScales).toBeUndefined();
    // A und C unberührt
    expect(s.project.cases[0]?.scene.colorScales).toEqual(SCALES);
    expect(s.project.cases[2]?.scene.colorScales).toEqual(SCALES);
    s.redo();
    expect(s.doc.colorScales).toEqual(SCALES);
  });

  it("unbekannte Variante: nichts geändert", () => {
    const s = session();
    expect(() => s.applyColorScales({ to: ["C2", "C9"] })).toThrow(ProjectError);
    expect(s.project.cases[1]?.scene.colorScales).toBeUndefined();
    expect(() => s.applyColorScales({ from: "C9" })).toThrow(ProjectError);
  });

  it("meldet die Projektänderung", () => {
    const s = session();
    let n = 0;
    s.onProject(() => n++);
    s.applyColorScales();
    expect(n).toBeGreaterThan(0);
  });
});
