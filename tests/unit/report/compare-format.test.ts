import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { parseProject } from "../../../src/core/project/serialize";
import { buildCompareReport } from "../../../src/report/compare/build";
import { compareFigures } from "../../../src/report/compare/figures";
import { defaultCompareOptions } from "../../../src/report/compare/model";
import { reportHtml } from "../../../src/report/format/html";
import { reportMarkdownFiles, reportZip } from "../../../src/report/format/markdown";
import { reportPdfDefinition } from "../../../src/report/format/pdf";
import { compareInput, threeCases } from "./compare-helpers";

// Task_54: Vergleichsbericht über die vorhandenen Format-Schreiber – bester Wert und Stufen als Form + Text,
// Bilder (gemeinsame Skala, Differenzfelder), Anhänge, gleiche Eingabe → gleiche Bytes.

async function model(lang: "de" | "en" = "de", stale = true) {
  const p = threeCases({ stale });
  const fig = await compareFigures(p, ["C1", "C2", "C3"], "C1", "inferno");
  return buildCompareReport(compareInput(p, { ...fig }), { ...defaultCompareOptions(lang), notes: "Fazit" });
}

describe("Bilder des Vergleichs", () => {
  it("ein Feldbild je Variante (gemeinsamer Bereich) und ein Differenzfeld je Nicht-Bezug", async () => {
    const p = threeCases();
    const f = await compareFigures(p, ["C1", "C2", "C3"], "C1", "viridis");
    expect(Object.keys(f.figureIndex.field)).toEqual(["C1", "C2", "C3"]);
    expect(Object.keys(f.figureIndex.diff)).toEqual(["C2", "C3"]);
    const fields = Object.values(f.figureIndex.field).map((i) => f.figures[i]);
    for (const x of fields) {
      expect(x?.lo).toBeCloseTo(293.15, 4);
      expect(x?.hi).toBe(360);
      expect(x?.scale).toBe("viridis");
      expect([...(x?.png.subarray(0, 4) ?? [])]).toEqual([0x89, 0x50, 0x4e, 0x47]);
      expect(x?.width).toBe(4 * 96); // 4×2-Feld, ganzzahlig auf 384 px vergrößert
      expect(x?.height).toBe(2 * 96);
    }
    const d = f.figures[f.figureIndex.diff.C2 as number];
    // B − A: max 340 − 350 = −10 K → symmetrisch ±10 K
    expect(d?.lo).toBeCloseTo(-10, 4);
    expect(d?.hi).toBeCloseTo(10, 4);
    expect(d?.scale).toBe("differenz");
  });
});

describe("HTML des Vergleichsberichts", () => {
  it("bester Wert und Status als Form + Text, Abschnitte je Variante, Bilder als data:", async () => {
    const html = reportHtml(await model());
    expect(html).toMatch(/<td class="num is-best">[^<]*<strong class="best">★ bester<\/strong><\/td>/);
    expect(html).toContain('<span class="lvl lvl-warn">▲ veraltet</span>');
    expect(html).toContain('<section id="case-C2">');
    expect(html).toContain('<section id="differences">');
    expect((html.match(/<img /g) ?? []).length).toBe(5);
    expect(html).toContain('data-svg="sensor-T1"');
    expect(html).toContain('id="heat2d-scene"'); // Projektdatei als JSON-Block
  });

  it("gleiche Eingabe → gleiche Bytes (HTML, ZIP)", async () => {
    const [a, b] = [await model(), await model()];
    expect(reportHtml(a)).toBe(reportHtml(b));
    expect(reportZip(reportMarkdownFiles(a), a.created)).toEqual(
      reportZip(reportMarkdownFiles(b), b.created),
    );
  });
});

describe("Markdown-ZIP des Vergleichsberichts", () => {
  it("bericht.md, Bilder, Projektdatei und CSV; Markierungen lesbar", async () => {
    const m = await model();
    const zip = unzipSync(reportZip(reportMarkdownFiles(m), m.created));
    const names = Object.keys(zip);
    expect(names).toContain("bericht.md");
    expect(names.filter((n) => n.startsWith("bilder/feld-"))).toHaveLength(5);
    expect(names.some((n) => n.endsWith("-vergleich.csv"))).toBe(true);
    const proj = names.find((n) => n.endsWith(".heat2d-project.json")) as string;
    expect(parseProject(new TextDecoder().decode(zip[proj])).cases).toHaveLength(3);
    const md = new TextDecoder().decode(zip["bericht.md"]);
    expect(md).toContain("**★ bester**");
    expect(md).toContain("▲ veraltet");
    expect(md).toContain("## Variante „B“");
  });
});

describe("PDF-Dokumentdefinition des Vergleichsberichts", () => {
  it("bester Wert als Vektorform + fettem Text, Stufe als Form + Text, Anhänge", async () => {
    const m = await model("en");
    const def = reportPdfDefinition(m);
    const s = JSON.stringify(def.content);
    expect(s).toContain('"text":"best","bold":true');
    expect(s).toContain('"text":"stale"');
    expect(Object.keys(def.files)).toEqual(["Platte.heat2d-project.json", "Platte-comparison.csv"]);
    expect(def.info.subject).toBe("Platte");
  });
});
