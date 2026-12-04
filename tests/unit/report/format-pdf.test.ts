import { describe, expect, it } from "vitest";
import { buildReport } from "../../../src/report/build";
import { QR_MAX_LINK, reportPdfDefinition } from "../../../src/report/format/pdf";
import { defaultReportOptions } from "../../../src/report/options";
import { sampleScene } from "../core/scene/fixtures";
import { inputOf, NOW, rampLog, statsOf } from "./helpers";

// Task_29: pdfmake-Dokumentdefinition (rein). Struktur: Tabellen mit headerRows, Fußzeile mit Seitenzahl,
// Anhänge (Szene, CSV), Metadaten mit creationDate = input.now, QR nur für kurze Links.

function model(shareUrl: string | null, paper: "A4" | "Letter" = "A4") {
  const doc = sampleScene();
  doc.sensors = [{ id: "a", name: "Fühler", kind: "thermometer", x: 0.05, y: 0.05 }];
  return buildReport(inputOf(doc, { stats: statsOf(), log: rampLog(["a"], 290, 300, 60), shareUrl }), {
    ...defaultReportOptions("de"),
    paper,
  });
}

// biome-ignore lint/suspicious/noExplicitAny: freie Struktur
const walk = (n: any, f: (x: any) => void) => {
  f(n);
  if (Array.isArray(n)) for (const x of n) walk(x, f);
  else if (n && typeof n === "object") for (const x of Object.values(n)) walk(x, f);
};

describe("reportPdfDefinition", () => {
  it("Seitenformat, Metadaten, Fußzeile mit Seitenzahl", () => {
    const d = reportPdfDefinition(model(null));
    expect(d.pageSize).toBe("A4");
    expect(reportPdfDefinition(model(null, "Letter")).pageSize).toBe("LETTER");
    expect(d.info.creationDate.getTime()).toBe(NOW.getTime());
    expect(d.info.creator).toBe("Heat2D 1.0.0");
    const foot = JSON.stringify(d.footer(2, 7));
    expect(foot).toContain("Seite 2 von 7");
  });

  it("alle Datentabellen mit headerRows 1; Abschnittstitel als Überschriften", () => {
    const d = reportPdfDefinition(model(null));
    let tables = 0;
    walk(d.content, (x) => {
      if (x?.table?.body && x.table.widths?.length > 2) {
        tables++;
        expect(x.table.headerRows).toBe(1);
      }
    });
    expect(tables).toBeGreaterThanOrEqual(4);
    const heads = d.content
      .filter((n: { style?: string }) => n.style === "h1")
      .map((n: { text: string }) => n.text);
    expect(heads).toContain("Sensoren");
  });

  it("Anhänge Szene und CSV mit Bytes; SVG-Graph", () => {
    const d = reportPdfDefinition(model(null));
    const names = Object.keys(d.files);
    expect(names.some((n) => n.endsWith(".heat2d.json"))).toBe(true);
    expect(names.some((n) => n.endsWith(".csv"))).toBe(true);
    for (const f of Object.values(d.files) as { src: Uint8Array }[]) expect(f.src.length).toBeGreaterThan(10);
    let svg = 0;
    walk(d.content, (x) => {
      if (typeof x?.svg === "string") svg++;
    });
    expect(svg).toBe(1);
  });

  it("QR nur bis 1 200 Zeichen, sonst Hinweis", () => {
    const short = JSON.stringify(reportPdfDefinition(model("https://x.org/#s=abc")).content);
    expect(short).toContain('"qr":"https://x.org/#s=abc"');
    const long = JSON.stringify(
      reportPdfDefinition(model(`https://x.org/#s=${"a".repeat(QR_MAX_LINK)}`)).content,
    );
    expect(long).not.toContain('"qr"');
    expect(long).toContain("Link zu lang");
  });
});
