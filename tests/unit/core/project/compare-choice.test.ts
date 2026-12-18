// Task_85: Auswahl des Variantenvergleichs (Varianten, Bildgrößen, Sensoren, Kennwert-Gruppen) – rein, im Projekt
// gespeichert (`compare.choice`), Standard = bisheriges Verhalten; Filter der Vergleichstabelle.
import { describe, expect, it } from "vitest";
import { compareTable } from "../../../../src/core/project/compare";
import {
  CompareChoiceError,
  chosenCaseIds,
  decodeCompareChoice,
  normalizeCompareChoice,
  ROW_GROUPS,
  resolveChoice,
} from "../../../../src/core/project/compare-choice";
import {
  addCase,
  projectFromScene,
  setCaseResult,
  setCompareSettings,
} from "../../../../src/core/project/project";
import { resultStatus, runSettingsOf } from "../../../../src/core/project/results";
import { ProjectFormatError, parseProject, serializeProject } from "../../../../src/core/project/serialize";
import { sampleScene } from "../scene/fixtures";
import { sampleResult } from "./result-fixtures";

function withResults() {
  let p = addCase(projectFromScene(sampleScene()), { from: "C1" }).project;
  p = addCase(p, { from: "C1" }).project;
  const scene = p.cases[0]?.scene ?? sampleScene();
  for (const c of p.cases) p = setCaseResult(p, c.id, sampleResult(scene));
  return p;
}
const entries = (p: ReturnType<typeof withResults>) =>
  p.cases.map((c) => ({
    id: c.id,
    name: c.name,
    status: resultStatus(c, runSettingsOf(p)),
    ...(c.result ? { result: c.result } : {}),
  }));

describe("Auswahl des Vergleichs", () => {
  it("Standard: Temperaturbilder, alle Sensoren, alle Kennwert-Gruppen", () => {
    expect(resolveChoice(undefined)).toEqual({
      fields: ["temperature"],
      sensors: null,
      groups: [...ROW_GROUPS],
    });
    expect(resolveChoice({})).toEqual(resolveChoice(undefined));
    expect(resolveChoice({ fields: [], sensors: [], groups: [] })).toEqual({
      fields: [],
      sensors: [],
      groups: [],
    });
  });

  it("Normalform: feste Reihenfolge, ohne Doppelte; leere Auswahl entfällt", () => {
    expect(
      normalizeCompareChoice({
        cases: ["C2", "C1", "C2"],
        fields: ["speed", "temperature", "speed"],
        sensors: ["b", "a", "a"],
        groups: ["sensor", "field"],
      }),
    ).toEqual({
      cases: ["C2", "C1"],
      fields: ["temperature", "speed"],
      sensors: ["b", "a"],
      groups: ["field", "sensor"],
    });
    expect(normalizeCompareChoice({})).toBeUndefined();
  });

  it("Prüfung mit Pfad: unbekannte Felder, Größen, Gruppen, falsche Typen", () => {
    expect(decodeCompareChoice({ fields: ["energy"], groups: ["metric"] })).toEqual({
      fields: ["energy"],
      groups: ["metric"],
    });
    const fail = (v: unknown) => {
      try {
        decodeCompareChoice(v, "compare.choice");
      } catch (e) {
        expect(e).toBeInstanceOf(CompareChoiceError);
        return (e as CompareChoiceError).path;
      }
      return "ok";
    };
    expect(fail({ fields: ["druck"] })).toBe("compare.choice.fields[0]");
    expect(fail({ groups: ["x"] })).toBe("compare.choice.groups[0]");
    expect(fail({ sensors: [""] })).toBe("compare.choice.sensors[0]");
    expect(fail({ cases: "C1" })).toBe("compare.choice.cases");
    expect(fail({ bilder: true })).toBe("compare.choice.bilder");
    expect(fail([])).toBe("compare.choice");
  });

  it("gespeicherte Varianten: nur bekannte, mindestens zwei, sonst null", () => {
    expect(chosenCaseIds({ cases: ["C3", "C1", "X"] }, ["C1", "C2", "C3"])).toEqual(["C3", "C1"]);
    expect(chosenCaseIds({ cases: ["C1", "X"] }, ["C1", "C2"])).toBeNull();
    expect(chosenCaseIds(undefined, ["C1", "C2"])).toBeNull();
  });

  it("Vergleichstabelle filtert Kennwert-Gruppen und Sensoren; ohne Filter unverändert", () => {
    const p = withResults();
    const all = compareTable(entries(p));
    expect(compareTable(entries(p), { groups: [...ROW_GROUPS] })).toEqual(all);
    const groups = new Set(all.rows.map((r) => r.group));
    expect(groups.has("field") && groups.has("sensor")).toBe(true);
    const only = compareTable(entries(p), { groups: ["field"] });
    expect(only.rows.map((r) => r.key)).toEqual(["field.max", "field.mean", "field.min"]);
    expect(only.cases).toEqual(all.cases);
    const sensorKeys = all.rows.filter((r) => r.group === "sensor").map((r) => r.key);
    expect(sensorKeys.length).toBeGreaterThan(0);
    const first = sensorKeys[0]?.slice("sensor.".length) as string;
    const s = compareTable(entries(p), { sensors: [first] });
    expect(s.rows.filter((r) => r.group === "sensor").map((r) => r.key)).toEqual([`sensor.${first}`]);
    expect(s.rows.filter((r) => r.group !== "sensor")).toEqual(all.rows.filter((r) => r.group !== "sensor"));
    expect(compareTable(entries(p), { sensors: [] }).rows.some((r) => r.group === "sensor")).toBe(false);
  });

  it("im Projekt: setCompareSettings behält die Auswahl, Rundreise der Datei, Prüfung beim Laden", () => {
    let p = withResults();
    p = setCompareSettings(p, {
      reference: "C2",
      choice: { fields: ["speed", "temperature"], groups: ["field", "body"], cases: ["C1", "C2"] },
    });
    expect(p.compare?.choice).toEqual({
      cases: ["C1", "C2"],
      fields: ["temperature", "speed"],
      groups: ["field", "body"],
    });
    const back = parseProject(serializeProject(p));
    expect(back.compare).toEqual(p.compare);
    // leere Auswahl entfällt
    expect(setCompareSettings(p, { reference: "C2", choice: {} }).compare).toEqual({ reference: "C2" });
    const raw = JSON.parse(serializeProject(p));
    raw.compare.choice.fields = ["temperature", "druck"];
    try {
      parseProject(JSON.stringify(raw));
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ProjectFormatError);
      expect((e as ProjectFormatError).path).toBe("compare.choice.fields[1]");
    }
  });
});
