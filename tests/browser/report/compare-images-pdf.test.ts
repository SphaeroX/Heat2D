import { describe, expect, it } from "vitest";
import { encodeField } from "../../../src/core/project/results";
import type { Project } from "../../../src/core/project/types";
import { buildCompareReport } from "../../../src/report/compare/build";
import { compareFigures, compareImageSets } from "../../../src/report/compare/figures";
import { defaultCompareOptions } from "../../../src/report/compare/model";
import { reportPdf } from "../../../src/report/format/pdf-render";
import { compareInput, threeCases } from "../../unit/report/compare-helpers";
import { norm, readPdf } from "../helpers/pdf-read";

// Task_85: Bildvergleich im PDF (pdfmake + Roboto, geprüft mit pdfjs): Bildraster in Zeilen zu drei, Legende
// (SVG), Hinweis statt Bild, Differenzbilder der gewählten Größe.

function withSpeed(): Project {
  const p = threeCases();
  const speed = (m: number) => ({
    nx: 4,
    ny: 2,
    width: 0.1,
    height: 0.05,
    data: encodeField([0, m, m, m, 0, m, m, m]),
  });
  return {
    ...p,
    cases: p.cases.map((c, i) =>
      c.result && i < 2 ? { ...c, result: { ...c.result, fields: { speed: speed(i + 1) } } } : c,
    ),
  };
}

describe("PDF mit Bildvergleich", () => {
  it("gültig, Abschnitt Bildvergleich mit Legende und Hinweis, reproduzierbar", async () => {
    const p = withSpeed();
    const ids = ["C1", "C2", "C3"];
    const make = async () => {
      const fig = await compareFigures(p, ids, "C1", "inferno");
      const images = await compareImageSets(p, ids, "C1", "inferno", ["temperature", "speed"], fig);
      return buildCompareReport(
        compareInput(p, { ...fig, images, choice: { fields: ["temperature", "speed"] } }),
        {
          ...defaultCompareOptions("de"),
          sections: ["head", "images", "differences"],
        },
      );
    };
    const bytes = await reportPdf(await make());
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const pdf = await readPdf(bytes);
    const all = norm(pdf.text.join(" "));
    expect(all).toContain("Bildvergleich");
    expect(all).toContain(norm("Geschwindigkeit in m/s"));
    expect(all).toContain(norm("kein Feld dieser Größe"));
    expect(all).toContain(norm("Differenzbilder Geschwindigkeit"));
    expect(Array.from(await reportPdf(await make()))).toEqual(Array.from(bytes));
  }, 120_000);
});
