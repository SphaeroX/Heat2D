// Task_52: Ergebnisse im Projekt – Feld `result` je Variante, Lauf-Einstellungen `run` und Vergleich `compare`
// im Projektkopf (Format v1 ohne Versionssprung), Kopieren ohne Ergebnis, Sitzung, Rundreise, Prüfung.
import { describe, expect, it } from "vitest";
import { compareTable } from "../../../../src/core/project/compare";
import {
  addCase,
  projectFromScene,
  setCaseResult,
  setCompareSettings,
  setRunSettings,
} from "../../../../src/core/project/project";
import { DEFAULT_RUN_SETTINGS, resultStatus, runSettingsOf } from "../../../../src/core/project/results";
import { ProjectFormatError, parseProject, serializeProject } from "../../../../src/core/project/serialize";
import { ProjectSession } from "../../../../src/core/project/session";
import { sampleScene } from "../scene/fixtures";
import { sampleResult } from "./result-fixtures";

function withResults() {
  let p = addCase(projectFromScene(sampleScene()), { from: "C1" }).project;
  const scene = p.cases[0]?.scene ?? sampleScene();
  p = setCaseResult(p, "C1", sampleResult(scene));
  p = setCaseResult(p, "C2", sampleResult(scene, { field: { min: 293.15, max: 320, mean: 300 } }));
  p = setRunSettings(p, { kind: "duration", duration: 120, mode: "accurate" });
  p = setCompareSettings(p, { reference: "C2", directions: { "field.max": "min" } });
  return p;
}

describe("Ergebnisse im Projekt", () => {
  it("Rundreise mit result, run und compare; feste Feldreihenfolge", () => {
    const p = withResults();
    const text = serializeProject(p);
    const back = parseProject(text);
    expect(back).toEqual(p);
    expect(serializeProject(back)).toBe(text);
    const raw = JSON.parse(text);
    expect(Object.keys(raw)).toEqual([
      "format",
      "version",
      "sceneVersion",
      "units",
      "name",
      "active",
      "run",
      "compare",
      "cases",
    ]);
    expect(Object.keys(raw.cases[1])).toEqual(["id", "name", "note", "basedOn", "scene", "result"]);
    // gleiche Tabelle nach dem Laden
    const entries = (q: typeof p) =>
      q.cases.map((c) => ({
        id: c.id,
        name: c.name,
        status: resultStatus(c, runSettingsOf(q)),
        ...(c.result ? { result: c.result } : {}),
      }));
    expect(compareTable(entries(back), back.compare)).toEqual(compareTable(entries(p), p.compare));
  });

  it("ohne Ergebnisse bleibt die Datei wie bisher (keine neuen Felder)", () => {
    const p = addCase(projectFromScene(sampleScene()), { from: "C1" }).project;
    const raw = JSON.parse(serializeProject(p));
    expect(raw.run).toBeUndefined();
    expect(raw.compare).toBeUndefined();
    expect(raw.cases[0].result).toBeUndefined();
    expect(runSettingsOf(p)).toEqual(DEFAULT_RUN_SETTINGS);
  });

  it("Kopie einer Variante übernimmt kein Ergebnis", () => {
    const p = withResults();
    const r = addCase(p, { from: "C1" });
    expect(r.project.cases.find((c) => c.id === r.id)?.result).toBeUndefined();
  });

  it("Prüfung beim Laden mit Pfad", () => {
    const raw = JSON.parse(serializeProject(withResults()));
    const bad = structuredClone(raw);
    bad.cases[1].result.time = "spät";
    expect(() => parseProject(JSON.stringify(bad))).toThrow(ProjectFormatError);
    expect(() => parseProject(JSON.stringify(bad))).toThrow(/cases\[1\]\.result\.time/);
    const run = structuredClone(raw);
    run.run = { kind: "duration", mode: "interactive" };
    expect(() => parseProject(JSON.stringify(run))).toThrow(/run\.duration/);
    const cmp = structuredClone(raw);
    cmp.compare = { directions: { "field.max": "kleiner" } };
    expect(() => parseProject(JSON.stringify(cmp))).toThrow(/compare\.directions\.field\.max/);
    const cmp2 = structuredClone(raw);
    cmp2.compare = { reference: 5 };
    expect(() => parseProject(JSON.stringify(cmp2))).toThrow(/compare\.reference/);
  });

  it("setCaseResult(undefined) entfernt, unbekannte Variante wird abgelehnt", () => {
    const p = withResults();
    expect(setCaseResult(p, "C1", undefined).cases[0]?.result).toBeUndefined();
    expect(() => setCaseResult(p, "C9", undefined)).toThrow(/C9/);
  });

  it("Sitzung: setResult/setRunSettings/setCompare melden das Projekt, ohne Undo-Schritt und ohne Wechsel", () => {
    const s = new ProjectSession(addCase(projectFromScene(sampleScene()), { from: "C1" }).project);
    const seen: number[] = [];
    let switched = 0;
    s.onProject(() => seen.push(1));
    s.onSwitch(() => switched++);
    s.setResult("C2", sampleResult(s.doc));
    s.setRunSettings({ kind: "steady", mode: "accurate" });
    s.setCompare({ reference: "C2" });
    expect(seen.length).toBe(3);
    expect(switched).toBe(0);
    expect(s.canUndo).toBe(false);
    expect(s.project.cases[1]?.result).toBeDefined();
    expect(s.project.run).toEqual({ kind: "steady", mode: "accurate" });
    expect(s.project.compare).toEqual({ reference: "C2" });
    // Bearbeiten der aktiven Variante behält ihr Ergebnis (Status über den Fingerabdruck)
    s.setResult("C1", sampleResult(s.doc));
    s.execute({ type: "deleteShape", id: "s1" } as never);
    expect(s.project.cases[0]?.result).toBeDefined();
    expect(resultStatus(s.project.cases[0] as never, runSettingsOf(s.project))).toBe("stale");
  });
});
