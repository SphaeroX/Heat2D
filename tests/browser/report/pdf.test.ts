import { describe, expect, it } from "vitest";
import { parseScene } from "../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../src/core/scene/types";
import { buildReport } from "../../../src/report/build";
import { reportPdf } from "../../../src/report/format/pdf-render";
import type { ReportInput } from "../../../src/report/model";
import { defaultReportOptions } from "../../../src/report/options";
import { SensorLog } from "../../../src/sim/sensors/log";
import { norm, readPdf } from "../helpers/pdf-read";

// Task_29: vollständiger PDF-Bericht im Browser (pdfmake + Roboto), geprüft mit pdfjs: gültig, Abschnittstitel,
// Sensorwerte mit Sonderzeichen, Anhang-Rundreise der Szene, Reproduzierbarkeit, CJK im Nutzertext bricht nicht ab.

function scene(): SceneDocument {
  return {
    name: "Wärme Prüfung",
    domain: { width: 0.2, height: 0.1 },
    grid: { nx: 40, ny: 20 },
    initialTemperature: 293.15,
    background: { material: "air" },
    boundary: {
      west: { type: "dirichlet", T: 300 },
      east: { type: "robin", h: 10, Tinf: 293.15 },
      south: { type: "adiabatic" },
      north: { type: "neumann", qIn: 50 },
    },
    materials: {
      air: { name: "Luft", k: 0.0263, rho: 1.177, cp: 1007, phase: "fluid" },
      cu: { name: "Kupfer", k: 401, rho: 8933, cp: 385, phase: "solid" },
    },
    shapes: [
      {
        id: "s1",
        name: "Größe Ü",
        geometry: { kind: "rect", width: 0.08, height: 0.02 },
        transform: { x: 0.1, y: 0.05, rotation: 0 },
        material: "cu",
        role: { kind: "heater", power: 12.5 },
      },
    ],
    sensors: [{ id: "a", name: "Fühler Δ", kind: "thermometer", x: 0.05, y: 0.05 }],
  };
}

function input(): ReportInput {
  const log = new SensorLog();
  log.setColumns(["a"]);
  for (let k = 0; k <= 20; k++) log.push(k * 3, [293.15 + k]);
  return {
    doc: scene(),
    stats: {
      backend: "gpu",
      simTime: 60,
      stepCount: 600,
      grid: { nx: 40, ny: 20 },
      plan: { dt: 0.1, scheme: "rkl2", stages: 5, dtPos: 0.02 },
      energy: null,
      field: { minK: 293.15, maxK: 313.15 },
      solver: null,
      sensors: { time: 60, ids: ["a"], values: [313.15] },
      flow: null,
    },
    log,
    mode: "interactive",
    timeMode: "transient",
    units: { temperature: "°C", power: "W/m", depth: 1 },
    steady: null,
    app: { version: "1.0.0", adapter: "Testadapter" },
    shareUrl: "https://example.org/heat2d/#s=abc",
    figures: [],
    now: new Date("2026-12-03T10:00:00Z"),
    checksum: "a".repeat(64),
  };
}

describe("PDF-Bericht", () => {
  it("gültig, Abschnitte, Werte, Anhang, reproduzierbar", async () => {
    const t0 = performance.now();
    const model = buildReport(input(), {
      ...defaultReportOptions("de"),
      notes: "Fazit: 漢字 und ✓ bleiben stehen",
    });
    const bytes = await reportPdf(model);
    const ms = performance.now() - t0;
    console.log(`[report-pdf] ${bytes.length} Bytes, ${ms.toFixed(0)} ms`);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const pdf = await readPdf(bytes);
    expect(pdf.pages).toBeGreaterThanOrEqual(2);
    const all = norm(pdf.text.join(" "));
    for (const s of model.sections) expect(all).toContain(norm(s.title));
    expect(all).toContain(norm(model.title));
    expect(all).toContain("Fühler Δ");
    expect(all).toContain(norm("40,0 °C"));
    expect(all).toContain("Größe Ü");
    expect(all).toContain(norm("λ"));
    expect(all).toContain(`Seite 1 von ${pdf.pages}`);
    const name = Object.keys(pdf.attachments).find((n) => n.endsWith(".heat2d.json")) as string;
    expect(parseScene(new TextDecoder().decode(pdf.attachments[name]))).toEqual(scene());
    expect(Object.keys(pdf.attachments).some((n) => n.endsWith(".csv"))).toBe(true);
    const again = await reportPdf(
      buildReport(input(), { ...defaultReportOptions("de"), notes: "Fazit: 漢字 und ✓ bleiben stehen" }),
    );
    expect(again.length).toBe(bytes.length);
    expect(Array.from(again)).toEqual(Array.from(bytes));
  }, 120_000);

  it("Englisch und Letter", async () => {
    const bytes = await reportPdf(buildReport(input(), { ...defaultReportOptions("en"), paper: "Letter" }));
    const pdf = await readPdf(bytes);
    expect(norm(pdf.text.join(" "))).toContain("Energy balance and accuracy");
  }, 60_000);
});
