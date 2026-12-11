// Task_52: Vergleichstabelle – Zeilen aus den Ergebnissen, Δ absolut/relativ zur Bezugsvariante (von Hand
// gerechnet), bester Wert je Richtung, Sortierung, fehlende/veraltete Ergebnisse, CSV.
import { describe, expect, it } from "vitest";
import { type CompareEntry, compareCsv, compareTable, sortCases } from "../../../../src/core/project/compare";
import type { CaseResult } from "../../../../src/core/project/results";
import { sampleScene } from "../scene/fixtures";
import { sampleResult } from "./result-fixtures";

function result(over: { tmax: number; q: number; body?: number; level?: "ok" | "warn" }): CaseResult {
  const r = sampleResult(sampleScene());
  return {
    ...r,
    field: { min: 293.15, max: over.tmax, mean: 300 },
    bodies: [{ id: "b", name: "Block", min: 294, max: over.body ?? 310, mean: 300, cells: 4 }],
    sensors: [
      {
        id: "Q1",
        name: "Q 1",
        kind: "heatFlux",
        unit: "W/m",
        value: over.q,
        mean: over.q,
        min: over.q,
        max: over.q,
        series: { t: [0], v: [over.q] },
      },
    ],
    accuracy: { level: over.level ?? "ok", checks: [] },
  };
}

const entries = (): CompareEntry[] => [
  { id: "C1", name: "A", status: "current", result: result({ tmax: 350, q: 10 }) },
  { id: "C2", name: "B", status: "current", result: result({ tmax: 340, q: 20, level: "warn" }) },
  { id: "C3", name: "C", status: "stale", result: result({ tmax: 360, q: 0 }) },
  { id: "C4", name: "D", status: "missing" },
];

const row = (t: ReturnType<typeof compareTable>, key: string) => {
  const r = t.rows.find((x) => x.key === key);
  if (!r) throw new Error(`Zeile ${key} fehlt`);
  return r;
};

describe("compareTable", () => {
  it("Zeilen aus den Ergebnissen, Spalten = Varianten, Bezug Standard erste", () => {
    const t = compareTable(entries());
    expect(t.reference).toBe("C1");
    expect(t.cases.map((c) => [c.id, c.status, c.accuracy, c.reference])).toEqual([
      ["C1", "current", "ok", true],
      ["C2", "current", "warn", false],
      ["C3", "stale", "ok", false],
      ["C4", "missing", null, false],
    ]);
    expect(t.rows.map((r) => r.key)).toEqual([
      "field.max",
      "field.mean",
      "field.min",
      "body.b.max",
      "body.b.mean",
      "sensor.Q1",
      "balance.supplied",
      "balance.removed",
      "balance.relError",
    ]);
    expect(row(t, "sensor.Q1")).toMatchObject({ group: "sensor", name: "Q 1", quantity: "power" });
    expect(row(t, "body.b.max")).toMatchObject({ group: "body", name: "Block", stat: "max" });
  });

  it("Δ absolut und relativ von Hand; Bezugswert 0 → relativ null", () => {
    const t = compareTable(entries());
    const q = row(t, "sensor.Q1");
    expect(q.cells.map((c) => [c.id, c.value, c.delta, c.rel])).toEqual([
      ["C1", 10, 0, 0],
      ["C2", 20, 10, 1],
      ["C3", 0, -10, -1],
      ["C4", null, null, null],
    ]);
    const tm = row(t, "field.max");
    expect(tm.cells[1]?.delta).toBeCloseTo(-10, 12);
    expect(tm.cells[1]?.rel).toBeCloseTo(-10 / 350, 15);
    // Bezug C3 (Q = 0): relative Abweichung nicht definiert
    const t3 = compareTable(entries(), { reference: "C3" });
    expect(row(t3, "sensor.Q1").cells.map((c) => [c.delta, c.rel])).toEqual([
      [10, null],
      [20, null],
      [0, null],
      [null, null],
    ]);
  });

  it("bester Wert je Richtung (min/max), neutral ohne; Gleichstand markiert alle", () => {
    const t = compareTable(entries(), { directions: { "field.max": "min", "sensor.Q1": "max" } });
    expect(row(t, "field.max").best).toEqual(["C2"]);
    expect(row(t, "sensor.Q1").best).toEqual(["C2"]);
    expect(row(t, "sensor.Q1").cells.map((c) => c.best)).toEqual([false, true, false, false]);
    expect(row(t, "field.mean").best).toEqual([]);
    const tie = compareTable(entries(), { directions: { "body.b.max": "min" } });
    expect(tie.rows.find((r) => r.key === "body.b.max")?.best).toEqual(["C1", "C2", "C3"]);
  });

  it("unbekannte Bezugsvariante → erste; gezeigte Varianten wählbar", () => {
    expect(compareTable(entries(), { reference: "X" }).reference).toBe("C1");
    const t = compareTable(entries(), { ids: ["C2", "C4"] });
    expect(t.cases.map((c) => c.id)).toEqual(["C2", "C4"]);
    expect(t.reference).toBe("C2");
  });

  it("sortCases nach einer Zeile: beste zuerst, fehlende zuletzt, sonst stabil", () => {
    const t = compareTable(entries(), { directions: { "field.max": "min", "sensor.Q1": "max" } });
    expect(sortCases(t, "field.max")).toEqual(["C2", "C1", "C3", "C4"]);
    expect(sortCases(t, "sensor.Q1")).toEqual(["C2", "C1", "C3", "C4"]);
    expect(sortCases(t, "sensor.Q1", "asc")).toEqual(["C3", "C1", "C2", "C4"]);
    expect(sortCases(t, "unbekannt")).toEqual(["C1", "C2", "C3", "C4"]);
  });
});

describe("compareCsv", () => {
  it("SI-Werte mit Punkt, Δ und Δ% je Variante außer dem Bezug", () => {
    const t = compareTable(entries(), { ids: ["C1", "C2"] });
    const csv = compareCsv(t, { caseName: (id) => (id === "C1" ? "A" : "B") });
    const lines = csv.trimEnd().split("\n");
    expect(lines[0]).toBe("key,quantity,unit,A,B,Δ B,Δ% B");
    expect(lines.find((l) => l.startsWith("sensor.Q1,"))).toBe("sensor.Q1,power,W/m,10,20,10,100");
    expect(lines.find((l) => l.startsWith("field.max,"))).toBe(
      "field.max,temperature,K,350,340,-10,-2.857142857",
    );
  });

  it("Beschriftung, Einheit und Umrechnung von außen; Kommas in Namen werden maskiert", () => {
    const t = compareTable(entries(), { ids: ["C1", "C2"] });
    const csv = compareCsv(t, {
      caseName: (id) => (id === "C1" ? "A, alt" : "B"),
      label: (r) => `L ${r.key}`,
      unit: (r) => (r.quantity === "temperature" ? "°C" : r.quantity === "power" ? "W/m" : ""),
      value: (r, v) => (r.quantity === "temperature" ? v - 273.15 : v),
      header: { key: "Kennwert", quantity: "Größe", unit: "Einheit", delta: "Δ", rel: "Δ %" },
    });
    const lines = csv.trimEnd().split("\n");
    expect(lines[0]).toBe('Kennwert,Größe,Einheit,"A, alt",B,Δ B,Δ % B');
    expect(lines[1]).toBe("L field.max,temperature,°C,76.85,66.85,-10,-2.857142857");
  });
});
