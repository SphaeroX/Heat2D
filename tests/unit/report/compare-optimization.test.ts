import { describe, expect, it } from "vitest";
import { buildCompareReport } from "../../../src/report/compare/build";
import {
  COMPARE_SECTION_IDS,
  COMPARE_TEMPLATES,
  type CompareOptimization,
  defaultCompareOptions,
} from "../../../src/report/compare/model";
import type { Block, ReportModel } from "../../../src/report/model";
import { compareInput, threeCases } from "./compare-helpers";

// Task_55: Abschnitt „Optimierung“ im Vergleichsbericht – Aufgabe (Verfahren, Ausgangsvariante, Zielgröße,
// Stellgrößen mit Grenzen in Anzeigeeinheiten), Konvergenzgraph (SVG nur mit Attributen), Tabelle der besten
// Auswertungen mit markiertem Optimum, ehrliche Grenzen (lokales Optimum, Gitter begrenzt die Feinheit).

const de = defaultCompareOptions("de");
const en = defaultCompareOptions("en");
const sec = (m: ReportModel, id: string) => m.sections.find((s) => s.id === id);
const blocks = <K extends Block["kind"]>(m: ReportModel, kind: K) =>
  (sec(m, "optimization")?.blocks ?? []).filter((b): b is Extract<Block, { kind: K }> => b.kind === kind);

const entry = (n: number, x: number, value: number | null, bestSoFar: number, invalid = false) => ({
  n,
  x: [x],
  value,
  constraints: [],
  feasible: !invalid,
  invalid,
  level: invalid ? null : ("ok" as const),
  phase: "scan",
  bestSoFar,
});

function optimization(over: Partial<CompareOptimization> = {}): CompareOptimization {
  return {
    method: "optimize",
    baseName: "A",
    objective: { key: "field.max", sense: "min" },
    objectiveRow: { key: "field.max", group: "field", name: "", stat: "max", quantity: "temperature" },
    constraints: [],
    variables: [
      { label: "x(Block)", unit: "m", kind: "continuous", lo: 0.03, hi: 0.07, resolution: 0.0005, steps: 80 },
    ],
    evaluations: [
      entry(1, 0.05, 350, 1),
      entry(2, 0.06, 340, 2),
      entry(3, 0.07, null, 2, true),
      entry(4, 0.065, 345, 2),
    ],
    best: 2,
    reason: "resolution",
    diagnosis: [{ uncertainty: 0.0007, gridLimited: true }],
    budget: 25,
    grid: { nx: 20, ny: 10 },
    ...over,
  };
}

describe("Vergleichsbericht: Abschnitt Optimierung", () => {
  it("ID vor den Annahmen, in Vollständig, nicht im Kurzbericht", () => {
    const ids = [...COMPARE_SECTION_IDS];
    expect(ids.indexOf("optimization")).toBe(ids.indexOf("assumptions") - 1);
    expect(COMPARE_TEMPLATES.full).toContain("optimization");
    expect(COMPARE_TEMPLATES.short).not.toContain("optimization");
  });

  it("ohne Lauf kein Abschnitt", () => {
    const m = buildCompareReport(compareInput(threeCases()), de);
    expect(sec(m, "optimization")).toBeUndefined();
    const m2 = buildCompareReport(compareInput(threeCases(), { optimization: null }), de);
    expect(sec(m2, "optimization")).toBeUndefined();
  });

  it("Aufgabe, Stellgrößen in mm, Konvergenzgraph, beste Auswertungen mit Optimum markiert, Grenzen", () => {
    const m = buildCompareReport(compareInput(threeCases(), { optimization: optimization() }), de);
    const ids = m.sections.map((s) => s.id);
    expect(ids.indexOf("optimization")).toBe(ids.indexOf("assumptions") - 1);
    const s = sec(m, "optimization");
    expect(s?.title).toBe("Optimierung");
    const kv = blocks(m, "kv")[0];
    const kvText = JSON.stringify(kv);
    expect(kvText).toContain("Optimierer");
    expect(kvText).toContain("„A“");
    expect(kvText).toContain("Gebiet · T max");
    expect(kvText).toContain("kleinst");
    expect(kvText).toContain("4 (3 gültig)");
    expect(kvText).toContain("Auflösung erreicht");
    // Stellgrößen: Grenzen und Ergebnis in mm, Unsicherheit
    const vars = blocks(m, "table").find((t) => t.id === "opt-vars");
    expect(vars?.rows[0]?.map((c) => c.text)).toEqual([
      "x(Block)",
      "30 mm … 70 mm",
      "0,5 mm",
      "60 mm",
      "±0,7 mm",
    ]);
    // Konvergenzgraph: nur Attribute, keine CSS-Variablen
    const svg = blocks(m, "svg")[0];
    expect(svg?.id).toBe("opt-history");
    expect(svg?.svg).not.toMatch(/var\(|class=/);
    expect(svg?.svg).toContain("stroke-dasharray");
    // beste Auswertungen: zuerst das Optimum, markiert; ungültige fehlen
    const best = blocks(m, "table").find((t) => t.id === "opt-best");
    expect(best?.rows.map((r) => r[0]?.text)).toEqual(["2", "4", "1"]);
    expect(best?.rows[0]?.[2]?.mark).toBe("best");
    expect(best?.rows[1]?.[2]?.mark).toBeUndefined();
    expect(best?.rows[0]?.[2]?.text).toBe("66,85 °C");
    // ehrliche Grenzen
    const list = JSON.stringify(blocks(m, "list"));
    expect(list).toContain("lokales Optimum");
    expect(list).toContain("20 × 10");
  });

  it("Parameterstudie und Englisch: keine offenen Platzhalter", () => {
    for (const o of [de, en]) {
      const m = buildCompareReport(
        compareInput(threeCases(), { optimization: optimization({ method: "study", reason: null }) }),
        o,
      );
      expect(JSON.stringify(sec(m, "optimization"))).not.toMatch(/\{[a-zA-Z]+\}/);
    }
    const men = buildCompareReport(compareInput(threeCases(), { optimization: optimization() }), en);
    expect(sec(men, "optimization")?.title).toBe("Optimization");
  });
});
