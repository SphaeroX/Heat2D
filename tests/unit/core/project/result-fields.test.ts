// Task_84: Ergebnisfelder weiterer Anzeigegrößen im CaseResult (`fields`, gleiches Format wie `temperature`):
// Prüfung, Zugriff je Größe, ältere Ergebnisse ohne Felder bleiben gültig; Mittelung mit Lücken (NaN = kein Fluid).
import { describe, expect, it } from "vitest";
import { remapField, remapMasked } from "../../../../src/core/project/field";
import {
  type CaseResult,
  decodeCaseResult,
  encodeField,
  RESULT_FIELD_NAMES,
  resultField,
  resultGrid,
} from "../../../../src/core/project/results";
import { SceneValidationError } from "../../../../src/core/scene/validate";
import { sampleScene } from "../scene/fixtures";
import { sampleResult } from "./result-fixtures";

const grid = (values: number[], nx = 4, ny = 2) => ({
  nx,
  ny,
  width: 0.4,
  height: 0.2,
  data: encodeField(Float64Array.from(values)),
});

describe("Ergebnisfelder weiterer Größen", () => {
  it("Namen: alle Größen mit Farbskala außer Temperatur", () => {
    expect(RESULT_FIELD_NAMES).toEqual([
      "energy",
      "speed",
      "vorticity",
      "marker",
      "humidity",
      "mixingRatio",
      "dewPoint",
    ]);
  });

  it("decodeCaseResult nimmt fields an; ältere Ergebnisse ohne fields bleiben gültig", () => {
    const old = sampleResult(sampleScene());
    const d0 = decodeCaseResult(JSON.parse(JSON.stringify(old)));
    expect("fields" in d0).toBe(false);
    const r: CaseResult = {
      ...old,
      fields: { speed: grid([0, 1, 2, 3, 4, 5, 6, 7]), vorticity: grid([1, -1, 1, -1], 2, 2) },
    };
    const d = decodeCaseResult(JSON.parse(JSON.stringify(r)));
    expect(d.fields?.speed?.nx).toBe(4);
    expect(d.fields?.vorticity?.ny).toBe(2);
  });

  it("decodeCaseResult lehnt unbekannte Größe und falsche Länge mit Pfad ab", () => {
    const old = sampleResult(sampleScene());
    const bad = (fields: unknown) => () => decodeCaseResult({ ...JSON.parse(JSON.stringify(old)), fields });
    expect(bad({ temperature: grid([1, 2, 3, 4, 5, 6, 7, 8]) })).toThrow(/result\.fields\.temperature/);
    expect(bad({ pressure: grid([1, 2, 3, 4, 5, 6, 7, 8]) })).toThrow(SceneValidationError);
    expect(bad({ speed: { ...grid([1, 2]), nx: 4 } })).toThrow(/result\.fields\.speed\.data/);
    expect(bad([])).toThrow(/result\.fields/);
  });

  it("resultGrid liefert Temperatur und weitere Größen; fehlende → null", () => {
    const r: CaseResult = {
      ...sampleResult(sampleScene()),
      fields: { speed: grid([0, 1, 2, 3, 4, 5, 6, 7]) },
    };
    expect(resultGrid(r, "temperature")).toEqual(resultField(r));
    expect(Array.from(resultGrid(r, "speed")?.data ?? [])).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(resultGrid(r, "vorticity")).toBeNull();
    expect(resultGrid(sampleResult(sampleScene()), "speed")).toBeNull();
  });
});

describe("remapMasked: flächentreue Mittelung mit Lücken", () => {
  it("ohne Lücken wie remapField", () => {
    const f = { nx: 4, ny: 2, width: 1, height: 1, data: Float64Array.of(1, 2, 3, 4, 5, 6, 7, 8) };
    const a = remapField(f, 2, 1).data;
    const b = remapMasked(f, 2, 1).data;
    for (let k = 0; k < a.length; k++) expect(b[k]).toBeCloseTo(a[k] as number, 12);
  });

  it("NaN-Zellen zählen nicht; nur Lücken → NaN", () => {
    const f = {
      nx: 4,
      ny: 1,
      width: 1,
      height: 1,
      data: Float64Array.of(1, Number.NaN, Number.NaN, Number.NaN),
    };
    const r = remapMasked(f, 2, 1).data;
    expect(r[0]).toBe(1);
    expect(Number.isNaN(r[1])).toBe(true);
  });
});
