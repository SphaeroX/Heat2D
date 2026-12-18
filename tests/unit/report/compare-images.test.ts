// Task_85: Variantenbericht mit Bildvergleich je Größe (Feldbilder nebeneinander, gemeinsame bzw. feste Skala,
// Legende) und Auswahl, was verglichen wird (Größen, Sensoren, Kennwert-Gruppen). Standard = bisheriger Bericht.
// Orakel: feste Skala = Werte der Szene; Auto-Skala = Minimum/Maximum der von Hand gesetzten Felder.
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { ROW_GROUPS } from "../../../src/core/project/compare-choice";
import { encodeField } from "../../../src/core/project/results";
import type { Project } from "../../../src/core/project/types";
import { buildCompareReport } from "../../../src/report/compare/build";
import { compareFigures, compareImageSets } from "../../../src/report/compare/figures";
import { defaultCompareOptions } from "../../../src/report/compare/model";
import { reportHtml } from "../../../src/report/format/html";
import { reportMarkdownFiles, reportZip } from "../../../src/report/format/markdown";
import { reportPdfDefinition } from "../../../src/report/format/pdf";
import type { Block, ReportModel } from "../../../src/report/model";
import { compareInput, threeCases } from "./compare-helpers";

const de = defaultCompareOptions("de");
const sec = (m: ReportModel, id: string) => m.sections.find((s) => s.id === id);
const blocksOf = <K extends Block["kind"]>(m: ReportModel, id: string, kind: K) =>
  (sec(m, id)?.blocks ?? []).filter((b): b is Extract<Block, { kind: K }> => b.kind === kind);

/** |u| als 4×2-Feld: A 0…2 m/s, B 0…3 m/s, C ohne Strömung (kein Feld) */
function withSpeed(p: Project, fixedT = false): Project {
  const speed = (max: number) => ({
    nx: 4,
    ny: 2,
    width: 0.1,
    height: 0.05,
    data: encodeField([0, max / 2, max / 2, max, 0, max / 2, max / 2, max]),
  });
  const max: Record<string, number> = { C1: 2, C2: 3 };
  return {
    ...p,
    cases: p.cases.map((c) => {
      const m = max[c.id];
      const result = c.result && m !== undefined ? { ...c.result, fields: { speed: speed(m) } } : c.result;
      const scene = fixedT
        ? { ...c.scene, colorScales: { temperature: { min: 273.15, max: 373.15 } } }
        : c.scene;
      return { ...c, scene, ...(result ? { result } : {}) };
    }),
  };
}

async function input(p: Project, fields: Parameters<typeof compareImageSets>[4]) {
  const ids = p.cases.map((c) => c.id);
  const fig = await compareFigures(p, ids, "C1", "inferno");
  const images = await compareImageSets(p, ids, "C1", "inferno", fields, fig);
  return compareInput(p, { ...fig, images, choice: { fields: [...fields] } });
}

describe("Standard = bisheriger Bericht", () => {
  it("leere bzw. ausdrücklich vollständige Auswahl ändert das Modell nicht", () => {
    const p = threeCases();
    const base = buildCompareReport(compareInput(p), de);
    expect(buildCompareReport(compareInput(p, { choice: {} }), de)).toEqual(base);
    expect(
      buildCompareReport(
        compareInput(p, { choice: { fields: ["temperature"], groups: [...ROW_GROUPS] } }),
        de,
      ),
    ).toEqual(base);
  });

  it("Temperaturbilder ohne feste Skala: gemeinsamer Bereich wie bisher", async () => {
    const f = await compareFigures(threeCases(), ["C1", "C2", "C3"], "C1", "inferno");
    const x = f.figures[f.figureIndex.field.C1 as number];
    expect(x?.lo).toBeCloseTo(293.15, 4);
    expect(x?.hi).toBe(360);
  });
});

describe("Bildvergleich je Größe", () => {
  it("feste Temperaturskala aller Varianten → Bilder und Legende mit den festen Grenzen", async () => {
    const p = withSpeed(threeCases(), true);
    const m = buildCompareReport(await input(p, ["temperature"]), de);
    const grid = blocksOf(m, "images", "figures");
    expect(grid.map((g) => g.id)).toEqual(["images-temperature"]);
    const items = grid[0]?.items ?? [];
    expect(items.map((i) => i.caption)).toEqual(["A", "B", "C"]);
    for (const it of items) {
      const f = m.figures[it.index as number];
      expect(f?.lo).toBe(273.15);
      expect(f?.hi).toBe(373.15);
    }
    // je Variante: dasselbe Bild wie im Variantenabschnitt (keine doppelten PNG)
    const caseFig = blocksOf(m, "case-C1", "figure")[0];
    expect(caseFig?.index).toBe(items[0]?.index);
    const legend = blocksOf(m, "images", "svg")[0];
    expect(legend?.id).toBe("legend-temperature");
    // 273,15 … 373,15 K in °C, gerundet wie die Achsen der App
    expect(legend?.svg).toContain(">0\u00a0°C<");
    expect(legend?.svg).toContain(">100\u00a0°C<");
    expect(legend?.caption).toContain("fest");
    expect(legend?.svg).not.toMatch(/class=|var\(--/);
  });

  it("Auto-Skala |u| ab 0 bis zum größten Wert; Variante ohne Feld → Hinweis statt Bild", async () => {
    const p = withSpeed(threeCases());
    const m = buildCompareReport(await input(p, ["temperature", "speed"]), de);
    const grid = blocksOf(m, "images", "figures").find((g) => g.id === "images-speed");
    const items = grid?.items ?? [];
    expect(items).toHaveLength(3);
    const a = m.figures[items[0]?.index as number];
    expect(a?.lo).toBe(0);
    expect(a?.hi).toBe(3);
    expect(items[2]?.index).toBeNull();
    expect(items[2]?.caption).toContain("kein Feld");
    const legend = blocksOf(m, "images", "svg").find((s) => s.id === "legend-speed");
    expect(legend?.svg).toContain("m/s");
    expect(legend?.caption).toContain("auto");
    expect(grid?.caption).toContain("Geschwindigkeit");
  });

  it("Differenzbilder der gewählten Größe gegen den Bezug; ohne Temperatur keine Temperatur-Differenzen", async () => {
    const p = withSpeed(threeCases());
    const m = buildCompareReport(await input(p, ["speed"]), de);
    expect(blocksOf(m, "differences", "figure")).toHaveLength(0);
    const g = blocksOf(m, "differences", "figures").find((x) => x.id === "diff-speed");
    // B − A: max 3 − 2 = 1 m/s → ±1 m/s; C ohne Feld
    const items = g?.items ?? [];
    expect(items).toHaveLength(2);
    const d = m.figures[items[0]?.index as number];
    expect(d?.lo).toBeCloseTo(-1, 6);
    expect(d?.hi).toBeCloseTo(1, 6);
    expect(d?.scale).toBe("differenz");
    expect(items[0]?.caption).toContain("±1");
    expect(items[1]?.index).toBeNull();
    // ohne Auswahl von Bildern: kein Abschnitt Bildvergleich
    const none = buildCompareReport(await input(p, []), de);
    expect(sec(none, "images")).toBeUndefined();
  });
});

describe("Auswahl filtert Werte und Sensoren", () => {
  it("Kennwert-Gruppe Feld: Tabellen und CSV nur mit Feldzeilen, Rangfolge nach Sensor bleibt", () => {
    const m = buildCompareReport(
      compareInput(threeCases(), {
        target: { key: "sensor.T1", direction: "min" },
        choice: { groups: ["field"] },
      }),
      de,
    );
    const t = blocksOf(m, "overview", "table");
    const cmp = t.find((x) => x.id === "compare-1");
    expect(cmp?.rows.map((r) => r[0]?.key)).toEqual(["field.max", "field.mean", "field.min"]);
    const rank = t.find((x) => x.id === "ranking");
    expect(rank?.rows.map((r) => r[1]?.text)).toEqual(["B", "A", "C"]);
    const csv = m.attachments.find((a) => a.mimeType === "text/csv")?.text ?? "";
    expect(csv.trim().split("\n")).toHaveLength(4);
    // je Variante: keine Bilanz, keine Sensortabelle (Gruppen nicht gewählt)
    expect(blocksOf(m, "case-C1", "table").map((x) => x.id)).toEqual(["case-values"]);
    expect(JSON.stringify(sec(m, "case-C1"))).not.toContain('"key":"supplied"');
  });

  it("Sensorauswahl leer: keine Sensorzeilen, keine Sensorkurven", () => {
    const m = buildCompareReport(compareInput(threeCases(), { choice: { sensors: [] } }), de);
    expect(JSON.stringify(sec(m, "overview"))).not.toContain("sensor.T1");
    expect(blocksOf(m, "sensors", "svg")).toHaveLength(0);
    const all = buildCompareReport(compareInput(threeCases(), { choice: { sensors: ["T1"] } }), de);
    expect(blocksOf(all, "sensors", "svg").map((s) => s.id)).toEqual(["sensor-T1"]);
  });
});

describe("Ausgabe des Bildrasters", () => {
  it("HTML: Bilder nebeneinander (umbrechend), Markdown ohne doppelte Dateien, PDF in Zeilen zu drei", async () => {
    const p = withSpeed(threeCases());
    const m = buildCompareReport(await input(p, ["temperature", "speed"]), { ...de, sections: ["images"] });
    const html = reportHtml(m);
    expect(html).toContain('data-figures="images-temperature"');
    expect(html).toMatch(/display:\s*flex;[^"]*flex-wrap:\s*wrap/);
    expect((html.match(/<img /g) ?? []).length).toBe(5); // 3 Temperatur + 2 |u|
    expect(html).toContain("kein Feld");
    const files = reportMarkdownFiles(m);
    const zip = unzipSync(reportZip(files, m.created));
    const pngs = Object.keys(zip).filter((n) => n.endsWith(".png"));
    expect(new Set(pngs).size).toBe(pngs.length);
    expect(pngs).toHaveLength(5);
    const def = reportPdfDefinition(m) as { content: unknown[] };
    const text = JSON.stringify(def.content);
    expect(text).toContain('"columns"');
    expect((text.match(/data:image\/png;base64/g) ?? []).length).toBe(5);
  });
});
