import { describe, expect, it } from "vitest";
import { compareTable } from "../../../src/core/project/compare";
import { parseProject } from "../../../src/core/project/serialize";
import { buildCompareReport } from "../../../src/report/compare/build";
import { COMPARE_TEMPLATES, defaultCompareOptions } from "../../../src/report/compare/model";
import type { Block, Cell, ReportModel } from "../../../src/report/model";
import { compareInput, threeCases } from "./compare-helpers";

// Task_54: Berichtsmodell „Vergleich“ – Rangfolge und Δ von Hand nachgerechnet, Bezugsvariante wählbar,
// veraltete/fehlende Ergebnisse ausgewiesen, Kurzbericht nur Übersicht, Werte = Vergleichstabelle (case.compare).

const de = defaultCompareOptions("de");
const sec = (m: ReportModel, id: string) => m.sections.find((s) => s.id === id);
const tables = (m: ReportModel, id: string) =>
  (sec(m, id)?.blocks ?? []).filter((b): b is Extract<Block, { kind: "table" }> => b.kind === "table");
const table = (m: ReportModel, sid: string, tid: string) => tables(m, sid).find((t) => t.id === tid);
const allText = (m: ReportModel) => JSON.stringify(m);

describe("Vergleichsbericht: Übersicht", () => {
  it("Rangfolge nach der Zielgröße (T max, kleiner besser) mit Δ zur Bezugsvariante", () => {
    const m = buildCompareReport(compareInput(threeCases()), de);
    const rank = table(m, "overview", "ranking");
    expect(rank).toBeDefined();
    const rows = rank?.rows as Cell[][];
    // Rang, Variante, Wert, Δ, Δ %, Ergebnis, Genauigkeit
    expect(rows.map((r) => r[1]?.text)).toEqual(["B", "A", "C"]);
    expect(rows.map((r) => r[0]?.text)).toEqual(["1", "2", "3"]);
    expect(rows[0]?.[2]?.si).toBe(340);
    expect(rows[0]?.[2]?.mark).toBe("best");
    // Δ zur Bezugsvariante A (350 K): B −10 K (−10/350), C +10 K
    expect(rows[0]?.[3]?.si).toBeCloseTo(-10, 12);
    expect(rows[0]?.[4]?.si).toBeCloseTo(-10 / 350, 12);
    expect(rows[2]?.[3]?.si).toBeCloseTo(10, 12);
    expect(rows[1]?.[3]?.text).toBe("–"); // Bezug selbst
    expect(rows[0]?.[3]?.text).toBe("−10,00\u00a0K");
    expect(rows[0]?.[4]?.text).toBe("−2,9\u00a0%");
  });

  it("Richtung „größer besser“ kehrt die Rangfolge um; Bezugsvariante wählbar", () => {
    const m = buildCompareReport(
      compareInput(threeCases(), { reference: "C2", target: { key: "field.max", direction: "max" } }),
      de,
    );
    const rows = table(m, "overview", "ranking")?.rows as Cell[][];
    expect(rows.map((r) => r[1]?.text)).toEqual(["C", "A", "B"]);
    // Bezug B (340 K): A +10 K, C +20 K
    expect(rows[1]?.[3]?.si).toBeCloseTo(10, 12);
    expect(rows[0]?.[3]?.si).toBeCloseTo(20, 12);
    expect(rows[0]?.[4]?.si).toBeCloseTo(20 / 340, 12);
    const head = sec(m, "overview")?.blocks.find((b) => b.kind === "kv");
    expect(JSON.stringify(head)).toContain("B");
  });

  it("Vergleichstabelle: Werte und Δ = compareTable (case.compare), bester Wert markiert", () => {
    const p = threeCases();
    const input = compareInput(p, { directions: { "sensor.T1": "max" } });
    const m = buildCompareReport(input, de);
    const ref = compareTable(
      p.cases.map((c) => ({
        id: c.id,
        name: c.name,
        status: "current",
        ...(c.result ? { result: c.result } : {}),
      })),
      { reference: "C1", directions: { "sensor.T1": "max", "field.max": "min" } },
    );
    const values = tables(m, "overview").filter((t) => t.id.startsWith("compare"));
    expect(values.length).toBeGreaterThan(0);
    const t0 = values[0] as Extract<Block, { kind: "table" }>;
    for (const row of ref.rows) {
      const r = t0.rows.find((x) => x[0]?.key === row.key);
      expect(r, row.key).toBeDefined();
      row.cells.forEach((c, i) => {
        const cell = r?.[2 + i] as Cell;
        if (c.value === null) expect(cell.si).toBeUndefined();
        else expect(cell.si).toBe(c.value);
        expect(cell.mark === "best").toBe(c.best);
      });
    }
    const deltas = values.find((t) => t.id.startsWith("compare-delta")) as Extract<Block, { kind: "table" }>;
    const dT1 = deltas.rows.find((x) => x[0]?.key === "sensor.T1") as Cell[];
    // Spalten: Kennwert, Einheit, B, C (ohne Bezug); Δ in K
    expect(dT1[2]?.si).toBeCloseTo(-5, 12);
    expect(dT1[3]?.si).toBeCloseTo(5, 12);
    expect(dT1[2]?.text).toBe("−5,00\u00a0K (−1,5\u00a0%)");
  });

  it("veraltetes Ergebnis wird ausgewiesen (Hinweis, Spalte, Variantenabschnitt)", () => {
    const m = buildCompareReport(compareInput(threeCases({ stale: true })), de);
    expect(m.warnings.some((w) => w.includes("C") && w.includes("veraltet"))).toBe(true);
    const rank = table(m, "overview", "ranking")?.rows as Cell[][];
    const c = rank.find((r) => r[1]?.text === "C") as Cell[];
    expect(c[5]?.text).toBe("veraltet");
    expect(c[5]?.level).toBe("warn");
    const values = table(m, "overview", "compare-1");
    expect(values?.columns).toContain("C (veraltet)");
    const caseSec = sec(m, "case-C3");
    expect(JSON.stringify(caseSec)).toContain("veraltet");
  });

  it("fehlendes Ergebnis: ohne Wert, zuletzt in der Rangfolge, Hinweis", () => {
    const m = buildCompareReport(compareInput(threeCases({ missing: true })), de);
    const rank = table(m, "overview", "ranking")?.rows as Cell[][];
    expect(rank.map((r) => r[1]?.text)).toEqual(["B", "A", "C"]);
    expect(rank[2]?.[0]?.text).toBe("–");
    expect(rank[2]?.[2]?.si).toBeUndefined();
    expect(m.warnings.some((w) => w.includes("C") && w.includes("nicht gerechnet"))).toBe(true);
  });

  it("ohne Zielgröße keine Rangfolge, aber ein Hinweis", () => {
    const m = buildCompareReport(compareInput(threeCases(), { target: null }), de);
    expect(table(m, "overview", "ranking")).toBeUndefined();
    expect(JSON.stringify(sec(m, "overview"))).toContain("Keine Zielgröße");
  });
});

describe("Vergleichsbericht: Abschnitte und Vorlagen", () => {
  it("Vollständig: Kopf, Übersicht, je Variante, Differenzen, Sensoren, Annahmen, Anhang", () => {
    const m = buildCompareReport(compareInput(threeCases()), { ...de, notes: "Fazit" });
    expect(m.sections.map((s) => s.id)).toEqual([
      "head",
      "overview",
      "case-C1",
      "case-C2",
      "case-C3",
      "differences",
      "sensors",
      "assumptions",
      "notes",
      "appendix",
    ]);
    expect(m.kind).toBe("compare");
    expect(m.sceneName).toBe("Platte");
  });

  it("Kurzbericht enthält nur die Übersicht (und Notizen)", () => {
    const m = buildCompareReport(compareInput(threeCases()), {
      ...de,
      template: "short",
      sections: COMPARE_TEMPLATES.short,
      notes: "Fazit",
    });
    expect(m.sections.map((s) => s.id)).toEqual(["head", "overview", "notes"]);
  });

  it("je Variante: Name, Notiz, Herkunft, Änderungen, Kennwerte, Bilanz, Ampel", () => {
    const m = buildCompareReport(compareInput(threeCases()), de);
    const b = JSON.stringify(sec(m, "case-C2"));
    expect(sec(m, "case-C2")?.title).toContain("B");
    expect(b).toContain("Block 10 mm nach rechts");
    expect(b).toContain("Kopie von „A“");
    expect(b).toContain("Block"); // Änderungsliste nennt den Körper
    const blocks = sec(m, "case-C2")?.blocks ?? [];
    expect(blocks.some((x) => x.kind === "verdict")).toBe(true);
    expect(blocks.some((x) => x.kind === "table" && x.id === "case-values")).toBe(true);
    const a = JSON.stringify(sec(m, "case-C1"));
    expect(a).toContain("keine Ursprungsvariante");
  });

  it("Änderungsliste aus describeChanges (Textzeilen der App) statt der Kurzform", () => {
    const m = buildCompareReport(
      compareInput(threeCases(), {
        describeChanges: (_d, _b, _t, lang) => [
          { name: "Block", status: "changed", details: [lang === "de" ? "verschoben um +10 mm" : "moved"] },
        ],
      }),
      de,
    );
    expect(JSON.stringify(sec(m, "case-C2"))).toContain("Block: verschoben um +10 mm");
  });

  it("Herkunft 3D-Schnitt: Achse und Lage in Modelleinheiten", () => {
    const p = threeCases();
    const origin = {
      kind: "mesh-slice",
      model: { name: "teil.stl", checksum: "0123456789abcdef" },
      axis: "z",
      position: 20,
      unit: 0.001,
      matrix: [1, 0, 0, 1, 0, 0],
      shapes: ["s1"],
    };
    const q = { ...p, cases: p.cases.map((c) => (c.id === "C3" ? { ...c, origin } : c)) };
    const m = buildCompareReport(compareInput(q), de);
    const s = JSON.stringify(sec(m, "case-C3"));
    expect(s).toContain("Z = 20 mm");
    expect(s).toContain("teil.stl");
  });

  it("Anhang: Projektdatei (lädt wieder) und Vergleichstabelle als CSV", () => {
    const p = threeCases();
    const m = buildCompareReport(compareInput(p), de);
    const proj = m.attachments.find((a) => a.mimeType === "application/json");
    expect(proj?.name).toMatch(/\.heat2d-project\.json$/);
    expect(parseProject(proj?.text ?? "")).toEqual(
      parseProject(JSON.stringify(JSON.parse(proj?.text ?? ""))),
    );
    expect(parseProject(proj?.text ?? "").cases.map((c) => c.id)).toEqual(["C1", "C2", "C3"]);
    const csv = m.attachments.find((a) => a.mimeType === "text/csv");
    expect(csv?.name).toMatch(/vergleich\.csv$/);
    const lines = (csv?.text ?? "").trim().split("\n");
    expect(lines[0]).toContain("A,B,C");
    expect(lines.some((l) => l.startsWith("Gebiet · T max,temperature,°C,76.85,66.85,86.85"))).toBe(true);
  });

  it("Englisch vollständig: keine offenen Platzhalter, andere Texte als Deutsch", () => {
    const p = threeCases({ stale: true });
    const mde = buildCompareReport(compareInput(p), { ...de, notes: "x" });
    const men = buildCompareReport(compareInput(p), { ...defaultCompareOptions("en"), notes: "x" });
    for (const m of [mde, men]) expect(allText(m)).not.toMatch(/\{[a-zA-Z]+\}/);
    expect(men.sections.map((s) => s.title)).not.toEqual(mde.sections.map((s) => s.title));
    expect(men.title).toBe("Variant comparison");
    expect(mde.title).toBe("Variantenvergleich");
    expect(allText(men)).toContain("stale");
  });

  it("gleiche Eingabe → gleiches Modell", () => {
    const a = buildCompareReport(compareInput(threeCases()), de);
    const b = buildCompareReport(compareInput(threeCases()), de);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
