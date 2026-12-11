import { describe, expect, it } from "vitest";
import { parseProject } from "../../../src/core/project/serialize";
import { buildCompareReport } from "../../../src/report/compare/build";
import { compareFigures } from "../../../src/report/compare/figures";
import { defaultCompareOptions } from "../../../src/report/compare/model";
import { reportPdf } from "../../../src/report/format/pdf-render";
import { compareInput, threeCases } from "../../unit/report/compare-helpers";
import { norm, readPdf } from "../helpers/pdf-read";

// Task_54: Vergleichsbericht als PDF im Browser (pdfmake + Roboto), geprüft mit pdfjs: gültig, Abschnitte je
// Variante, Rangfolge, Anhänge (Projektdatei-Rundreise, Vergleichs-CSV), gleiche Eingabe → gleiche Bytes.

async function model(lang: "de" | "en" = "de") {
  const p = threeCases({ stale: true });
  const fig = await compareFigures(p, ["C1", "C2", "C3"], "C1", "inferno");
  return {
    p,
    m: buildCompareReport(compareInput(p, { ...fig }), {
      ...defaultCompareOptions(lang),
      notes: "Fazit: B gewinnt",
    }),
  };
}

describe("PDF-Vergleichsbericht", () => {
  it("gültig, Abschnitte, Rangfolge, Anhänge, reproduzierbar", async () => {
    const { p, m } = await model();
    const bytes = await reportPdf(m);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const pdf = await readPdf(bytes);
    const all = norm(pdf.text.join(" "));
    for (const s of m.sections) expect(all).toContain(norm(s.title));
    expect(all).toContain("Variantenvergleich");
    expect(all).toContain("bester");
    expect(all).toContain("veraltet");
    expect(all).toContain(norm("−10,00 K"));
    const proj = Object.keys(pdf.attachments).find((n) => n.endsWith(".heat2d-project.json")) as string;
    expect(parseProject(new TextDecoder().decode(pdf.attachments[proj])).cases).toEqual(p.cases);
    const csv = Object.keys(pdf.attachments).find((n) => n.endsWith("-vergleich.csv")) as string;
    expect(new TextDecoder().decode(pdf.attachments[csv])).toContain("A,B,C");
    const again = await reportPdf((await model()).m);
    expect(Array.from(again)).toEqual(Array.from(bytes));
  }, 120_000);

  it("Englisch", async () => {
    const pdf = await readPdf(await reportPdf((await model("en")).m));
    const all = norm(pdf.text.join(" "));
    expect(all).toContain("Variant comparison");
    expect(all).toContain("Difference fields");
  }, 60_000);
});
