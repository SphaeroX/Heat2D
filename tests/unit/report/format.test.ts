import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { sceneSensors } from "../../../src/core/scene/sensors";
import { parseScene } from "../../../src/core/scene/serialize";
import { buildReport } from "../../../src/report/build";
import { reportFileName } from "../../../src/report/file-name";
import { reportHtml } from "../../../src/report/format/html";
import { reportMarkdownFiles, reportZip } from "../../../src/report/format/markdown";
import type { ReportFigure } from "../../../src/report/model";
import { defaultReportOptions } from "../../../src/report/options";
import { sensorCsv } from "../../../src/sim/sensors/csv";
import { sampleScene } from "../core/scene/fixtures";
import { inputOf, rampLog, statsOf } from "./helpers";

// Task_29, Formate HTML und Markdown-ZIP (Aufarbeitung 7.4): eigenständig, maskiert, Rundreise der Szene.

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const fig: ReportFigure = { png: PNG, width: 64, height: 32, time: 12, scale: "Eisen", lo: 290, hi: 300 };

function evilModel(lang: "de" | "en" = "de") {
  const doc = sampleScene();
  doc.name = 'Bö<script>alert("x")</script> | Teil';
  (doc.shapes[0] as { name: string }).name = "A|B <b>fett</b>";
  doc.sensors = [{ id: "a", name: "T|1 </script>", kind: "thermometer", x: 0.05, y: 0.05 }];
  const log = rampLog(["a"], 290, 300, 60);
  const input = inputOf(doc, {
    stats: statsOf(),
    log,
    figures: [fig],
    shareUrl: "https://example.org/heat2d/#s=abc",
  });
  const model = buildReport(input, {
    ...defaultReportOptions(lang),
    title: "Bericht <img src=x onerror=1>",
    notes: "Zeile 1\n<script>böse()</script> | `code`",
  });
  return { doc, log, model };
}

describe("HTML-Bericht", () => {
  const { doc, model } = evilModel();
  const html = reportHtml(model);

  it("eigenständig: keine externen Ressourcen, Bilder nur data:, kein Skript außer JSON", () => {
    for (const m of html.matchAll(/\s(src|href)="([^"]*)"/g)) {
      const [, attr, url] = m as unknown as [string, string, string];
      if (attr === "src") expect(url).toMatch(/^data:image\/png;base64,/);
      else expect(url).toMatch(/^(https?:|data:)/);
    }
    expect(html).not.toMatch(/url\(\s*['"]?https?:/);
    const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
    expect(scripts).toEqual(['<script type="application/json" id="heat2d-scene">']);
    expect(html).toContain("<figure><img");
    expect(html).toContain("<svg");
  });

  it("Nutzertexte maskiert", () => {
    expect(html).not.toContain("<b>fett</b>");
    expect(html).toContain("A|B &lt;b&gt;fett&lt;/b&gt;");
    expect(html).toContain("&lt;script&gt;böse()&lt;/script&gt;");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("@page { size: A4");
  });

  it("Rundreise der Szene über den JSON-Block", () => {
    const m = html.match(/<script type="application\/json" id="heat2d-scene">([\s\S]*?)<\/script>/);
    const json = m?.[1] ?? "";
    expect(parseScene(json)).toEqual(doc);
  });

  it("alle Abschnittstitel und Pflichthinweise enthalten; Letter", () => {
    for (const s of model.sections) expect(html).toContain(`<h2>${s.title}</h2>`);
    expect(html).toContain("2D-Schnitt");
    expect(reportHtml({ ...model, paper: "Letter" })).toContain("@page { size: letter");
  });
});

describe("Markdown-ZIP", () => {
  const { doc, log, model } = evilModel("en");
  const files = reportMarkdownFiles(model);
  const zip = unzipSync(reportZip(files, model.created));
  const md = new TextDecoder().decode(zip["report.md"]);

  it("jede referenzierte Datei liegt im Archiv", () => {
    const refs = [...md.matchAll(/\]\(([^)<>]+)\)/g)]
      .map((m) => decodeURI(m[1] as string))
      .filter((r) => !r.startsWith("http"));
    expect(refs.length).toBeGreaterThanOrEqual(4);
    for (const r of refs) expect(zip[r], r).toBeDefined();
    expect(zip["images/feld-1.png"]).toEqual(PNG);
  });

  it("Tabellen spaltenrein trotz | im Namen", () => {
    const rows = md.split("\n").filter((l) => l.includes(String.raw`A\|B`));
    expect(rows).toHaveLength(1);
    const cols = (rows[0] as string).replaceAll(String.raw`\|`, "").split("|").length;
    const head = md.split("\n").find((l) => l.startsWith("| Name |")) as string;
    expect(cols).toBe(head.split("|").length);
    expect(md).not.toContain("<script>");
  });

  it("Szene und CSV im Archiv: Rundreise und CSV = sensorCsv", () => {
    const sceneName = Object.keys(zip).find((k) => k.endsWith(".heat2d.json")) as string;
    expect(parseScene(new TextDecoder().decode(zip[sceneName]))).toEqual(doc);
    const csv = Object.keys(zip).find((k) => k.endsWith(".csv")) as string;
    expect(new TextDecoder().decode(zip[csv])).toBe(
      sensorCsv(log, sceneSensors(doc), { temperature: "°C", power: "W/m", depth: 1 }),
    );
  });

  it("gleiche Eingabe → gleiche Bytes; Dateinamen", () => {
    expect(reportZip(files, model.created)).toEqual(reportZip(reportMarkdownFiles(model), model.created));
    expect(reportFileName("Wärme: Test/1", "pdf")).toBe("Warme-Test-1.pdf");
    expect(reportFileName("", "markdown")).toBe("bericht.zip");
  });
});
