import { describe, expect, it } from "vitest";
import { loadReportFonts, renderPdf } from "../../../src/report/format/pdf-render";
import { norm, readPdf } from "../helpers/pdf-read";

// Task_29, Durchstich (Entscheidungstor, Aufarbeitung 7.1): pdfmake + Roboto im Browser – Sonderzeichen,
// Tabelle über zwei Seiten mit wiederholtem Kopf, SVG, eingebettete Datei; geprüft mit pdfjs.

const SAMPLE =
  "λ = 0,04 W/(m·K), ρ = 1 200 kg/m³, ΔT = −5 K, 8,2 · 10⁻⁶, 2 m², 3 m³, Größe, Wärmeübergang, ε ≈ 0,9 ≤ 1, 20 °C";

describe("PDF-Durchstich", () => {
  it("Sonderzeichen, Tabelle über zwei Seiten, SVG und Anhang", async () => {
    const fonts = await loadReportFonts();
    const scene = new TextEncoder().encode('{"format":"heat2d-scene"}');
    const rows = Array.from({ length: 80 }, (_, i) => [`Zeile ${i + 1}`, `${i} °C`]);
    const bytes = await renderPdf(
      {
        info: { title: "Durchstich", creationDate: new Date(Date.UTC(2026, 11, 3)) },
        content: [
          { text: SAMPLE },
          { table: { headerRows: 1, body: [["Kopf A", "Kopf B"], ...rows] } },
          {
            svg: '<svg width="40" height="20" xmlns="http://www.w3.org/2000/svg"><rect width="40" height="20" fill="#333"/></svg>',
          },
        ],
        files: { "szene.heat2d.json": { src: scene } },
      },
      fonts,
    );
    const head = new TextDecoder().decode(bytes.slice(0, 5));
    expect(head).toBe("%PDF-");
    expect(new TextDecoder().decode(bytes.slice(-8))).toContain("%%EOF");
    const pdf = await readPdf(bytes);
    expect(pdf.pages).toBeGreaterThanOrEqual(2);
    expect(norm(pdf.text.join(" "))).toContain(norm(SAMPLE));
    for (const page of pdf.text) expect(page).toContain("Kopf A");
    expect(Array.from(pdf.attachments["szene.heat2d.json"] ?? [])).toEqual(Array.from(scene));
  }, 60_000);
});
