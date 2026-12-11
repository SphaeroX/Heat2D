// Task_55: Kennwert einer Zeile der Vergleichstabelle für ein einzelnes Ergebnis (Zielgröße des Optimierers) –
// derselbe Wert wie in compareTable, unbekannte Zeile → null.
import { describe, expect, it } from "vitest";
import { compareTable, rowMeta, rowValue } from "../../../../src/core/project/compare";
import type { CaseResult } from "../../../../src/core/project/results";
import { sampleScene } from "../scene/fixtures";
import { sampleResult } from "./result-fixtures";

describe("rowValue", () => {
  const r: CaseResult = sampleResult(sampleScene());
  it("jede Zeile der Vergleichstabelle: gleicher Wert und gleiche Größe", () => {
    const t = compareTable([{ id: "A", name: "A", status: "current", result: r }]);
    expect(t.rows.length).toBeGreaterThan(3);
    for (const row of t.rows)
      expect(rowValue(r, row.key)).toEqual({ value: row.cells[0]?.value, quantity: row.quantity });
  });
  it("Feldkennwerte direkt aus result.field; unbekannte Zeile → null", () => {
    expect(rowValue(r, "field.mean")).toEqual({ value: r.field.mean, quantity: "temperature" });
    expect(rowValue(r, "sensor.gibtsnicht")).toBeNull();
    expect(rowValue(r, "quatsch")).toBeNull();
  });
  it("rowMeta: Gruppe, Name, Kennwert und Größe wie die Zeile der Vergleichstabelle", () => {
    const t = compareTable([{ id: "A", name: "A", status: "current", result: r }]);
    for (const row of t.rows)
      expect(rowMeta(r, row.key)).toEqual({
        key: row.key,
        group: row.group,
        name: row.name,
        stat: row.stat,
        quantity: row.quantity,
      });
    expect(rowMeta(r, "quatsch")).toBeNull();
  });
});
