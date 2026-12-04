import { describe, expect, it } from "vitest";
import { buildReport } from "../../../src/report/build";
import { sceneChecksum } from "../../../src/report/file-name";
import { SECTION_IDS, TEMPLATES } from "../../../src/report/model";
import {
  defaultReportOptions,
  parseReportSettings,
  serializeReportSettings,
} from "../../../src/report/options";
import { REPORT_TEXTS } from "../../../src/report/texts";
import { sampleScene } from "../core/scene/fixtures";
import { inputOf, rampLog, statsOf } from "./helpers";

// Task_29, Modell: Abschnittswahl, Vorlagen, Sprache, Prüfsumme, Reproduzierbarkeit.

const GERMAN_ONLY = Object.entries(REPORT_TEXTS.de)
  .filter(([k, v]) => v !== REPORT_TEXTS.en[k as keyof typeof REPORT_TEXTS.en] && v.length > 12)
  .map(([, v]) => v.replace(/\{\w+\}.*$/, ""))
  .filter((v) => v.length > 8);

describe("Abschnitte und Vorlagen", () => {
  const doc = sampleScene();
  doc.sensors = [{ id: "a", name: "Fühler", kind: "thermometer", x: 0.05, y: 0.05 }];
  const input = inputOf(doc, { stats: statsOf(), log: rampLog(["a"], 290, 300, 60) });

  it("Vollständig enthält alle Abschnitte in fester Reihenfolge (Notizen nur mit Text)", () => {
    const m = buildReport(input, { ...defaultReportOptions("de"), notes: "Fazit" });
    expect(m.sections.map((s) => s.id)).toEqual([...SECTION_IDS]);
    const n = buildReport(input, defaultReportOptions("de"));
    expect(n.sections.map((s) => s.id)).not.toContain("notes");
  });

  it("Kurzbericht: nur seine Abschnitte, Sensoren ohne Mittel und Graph", () => {
    const m = buildReport(input, {
      ...defaultReportOptions("de"),
      template: "short",
      sections: TEMPLATES.short,
      notes: "x",
    });
    expect(m.sections.map((s) => s.id)).toEqual([...TEMPLATES.short]);
    const sensors = m.sections.find((s) => s.id === "sensors");
    expect(sensors?.blocks.some((b) => b.kind === "svg")).toBe(false);
    const full = buildReport(input, defaultReportOptions("de")).sections.find((s) => s.id === "sensors");
    expect(full?.blocks.some((b) => b.kind === "svg")).toBe(true);
  });

  it("abgewählte Abschnitte fehlen, Reihenfolge der Wahl egal", () => {
    const m = buildReport(input, { ...defaultReportOptions("de"), sections: ["materials", "head"] });
    expect(m.sections.map((s) => s.id)).toEqual(["head", "materials"]);
  });

  it("EN-Modell ohne deutschen Katalogtext", () => {
    const m = buildReport(input, { ...defaultReportOptions("en"), notes: "" });
    const json = JSON.stringify({ ...m, attachments: [] });
    for (const g of GERMAN_ONLY) expect(json, g).not.toContain(g);
  });

  it("gleiche Eingabe → gleiches Modell; Anhang Szene + CSV", () => {
    const a = buildReport(input, defaultReportOptions("de"));
    const b = buildReport(input, defaultReportOptions("de"));
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(a.attachments.map((x) => x.mimeType)).toEqual(["application/json", "text/csv"]);
    expect(a.created).toBe("2026-12-03T10:00:00.000Z");
  });

  it("Prüfsumme SHA-256 der Szenendatei (64 Hex), Änderung ändert sie", async () => {
    const h = await sceneChecksum(doc);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await sceneChecksum({ ...doc, name: "Andere" })).not.toBe(h);
    expect(await sceneChecksum(structuredClone(doc))).toBe(h);
  });

  it("Browser-Einstellung: Rundreise, Unsinn → Standard", () => {
    const s = parseReportSettings(null);
    expect(s.paper).toBe("A4");
    const t = { ...s, paper: "Letter" as const, sections: ["sensors" as const, "head" as const] };
    expect(parseReportSettings(serializeReportSettings(t)).sections).toEqual(["head", "sensors"]);
    expect(parseReportSettings("{kaputt").format).toBe("pdf");
    expect(parseReportSettings(JSON.stringify({ sections: ["x", "head"] })).sections).toEqual(["head"]);
  });
});
