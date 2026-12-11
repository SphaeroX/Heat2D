import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildReport } from "../../../src/report/build";
import { reportHtml } from "../../../src/report/format/html";
import { reportMarkdownFiles } from "../../../src/report/format/markdown";
import { reportPdfDefinition } from "../../../src/report/format/pdf";
import type { ReportFigure } from "../../../src/report/model";
import { defaultReportOptions } from "../../../src/report/options";
import { exampleScene, inputOf, rampLog, statsOf } from "./helpers";

// Task_54: Der Einzelbericht (Task_29) bleibt bytegleich, obwohl Modell und Format-Schreiber für den
// Vergleichsbericht erweitert wurden. Die Prüfsummen wurden mit dem Stand vor Task_54 erzeugt
// (HEAT2D_WRITE_FIXTURE=1 schreibt sie neu – nur bewusst, nie um einen Fehlschlag zu „beheben“).

const FIXTURE = "tests/unit/report/fixtures/single-report-hashes.json";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const fig: ReportFigure = { png: PNG, width: 64, height: 32, time: 12, scale: "inferno", lo: 290, hi: 300 };

const sha = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex");

function outputs(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const scene of ["iso10211-fall1", "kupferstab"])
    for (const lang of ["de", "en"] as const)
      for (const template of ["short", "full"] as const) {
        const doc = exampleScene(scene);
        const ids = (doc.sensors ?? []).map((s) => s.id);
        const input = inputOf(doc, {
          stats: statsOf({
            sensors: { time: 120, ids, values: ids.map((_, i) => 300 + i) },
            energy: null,
          }),
          log: ids.length ? rampLog(ids, 290, 310, 120) : null,
          figures: [fig],
          shareUrl: "https://example.org/heat2d/#s=abc",
        });
        const m = buildReport(input, {
          ...defaultReportOptions(lang),
          template,
          sections:
            template === "short"
              ? ["head", "figures", "sensors", "accuracy", "notes"]
              : defaultReportOptions(lang).sections,
          title: "Bericht",
          author: "A. Autor",
          notes: "Zeile 1\nZeile 2",
        });
        const key = `${scene}/${lang}/${template}`;
        out[`${key}/html`] = sha(reportHtml(m));
        // Dateien statt ZIP-Bytes: Das ZIP trägt die Änderungszeit in Ortszeit (zeitzonenabhängig, CI ≠ lokal).
        const files = createHash("sha256");
        for (const f of reportMarkdownFiles(m)) files.update(f.path).update("\0").update(f.bytes);
        out[`${key}/zip`] = files.digest("hex");
        out[`${key}/pdf`] = sha(JSON.stringify(reportPdfDefinition(m)));
      }
  return out;
}

describe("Einzelbericht bytegleich zum Stand vor Task_54", () => {
  it("HTML, Markdown-ZIP und PDF-Dokumentdefinition", () => {
    const now = outputs();
    if (process.env.HEAT2D_WRITE_FIXTURE === "1") writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`);
    expect(existsSync(FIXTURE)).toBe(true);
    expect(now).toEqual(JSON.parse(readFileSync(FIXTURE, "utf8")));
  });
});
