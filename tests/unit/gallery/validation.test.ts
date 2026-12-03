// Task_21: Validierungsgalerie. Fälle, Sollwerte und Szenen stammen aus derselben Quelle wie die Testsuite
// (src/validation/) – der Test prüft die Identität. Bewertung: Ampel aus Abweichung und Toleranz. Der CPU-Fall
// (Sichtfaktor) läuft hier vollständig; die GPU-Fälle laufen in den *.bench-Tests mit denselben Funktionen.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { judge, tolFor, VALIDATION_CASES } from "../../../src/validation/cases";
import * as conv from "../../../src/validation/convection";
import * as flow from "../../../src/validation/flow";
import * as iso from "../../../src/validation/iso10211";
import * as rad from "../../../src/validation/radiation";
import * as ref from "../../../src/validation/references";
import * as helper from "../../helpers/iso10211";

const examples = resolve(import.meta.dirname, "../../../src/core/scene/examples");

describe("Validierungsgalerie: eine Quelle mit der Testsuite", () => {
  it("Sollwerte der Fälle sind die Konstanten aus references.ts (auch im Test-Helfer)", () => {
    const byId = Object.fromEntries(VALIDATION_CASES.map((c) => [c.id, c]));
    expect(byId["iso-1"]?.tol).toEqual({ abs: ref.ISO_TOL_T });
    expect(byId["iso-2-flow"]?.target).toBe(ref.CASE2_Q);
    expect(byId["iso-2-flow"]?.tol).toEqual({ abs: ref.ISO_TOL_Q });
    expect(byId["dvd-1e4"]?.target).toBe(ref.HORTMANN[1e4]);
    expect(byId["dvd-1e5"]?.target).toBe(ref.HORTMANN[1e5]);
    expect(byId["dvd-1e6"]?.target).toBe(ref.HORTMANN[1e6]);
    expect(byId["cavity-1000"]?.target).toBe(ref.BOTELLA_PSI);
    expect(byId.dfg?.target).toBe(ref.DFG_ST);
    expect(byId["hottel-parallel"]?.target).toBe(ref.HOTTEL_PARALLEL.F);
    // Test-Helfer reicht dieselben Objekte weiter
    expect(helper.CASE1_REF).toBe(ref.CASE1_REF);
    expect(helper.CASE2_POINTS).toBe(ref.CASE2_POINTS);
    expect(helper.evaluateCase2).toBe(iso.evaluateCase2);
  });

  it("ISO-Szenen der Galerie sind die Dateien der Testsuite", () => {
    expect(iso.fall1Text.replace(/\r\n/g, "\n")).toBe(
      readFileSync(resolve(examples, "iso10211-fall1.json"), "utf8").replace(/\r\n/g, "\n"),
    );
    expect(iso.fall2Text.replace(/\r\n/g, "\n")).toBe(
      readFileSync(resolve(examples, "iso10211-fall2.json"), "utf8").replace(/\r\n/g, "\n"),
    );
  });

  it("die Läufe der Fälle sind die Funktionen der Benchmarks", () => {
    const fns = VALIDATION_CASES.map((c) => c.uses);
    for (const f of [
      conv.deVahlDavis,
      conv.rayleighBenard,
      conv.conjugateWall,
      flow.liddrivenCavity,
      flow.dfgCylinder,
      iso.solveIsoScene,
      rad.parallelPlatesF,
    ])
      expect(fns).toContain(f);
  });

  it("jeder Fall: Titel DE/EN, Quelle, Einheit, Laufzeitangabe", () => {
    expect(VALIDATION_CASES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(VALIDATION_CASES.map((c) => c.id)).size).toBe(VALIDATION_CASES.length);
    for (const c of VALIDATION_CASES) {
      expect(c.title.de.length).toBeGreaterThan(3);
      expect(c.title.en.length).toBeGreaterThan(3);
      expect(ref.SOURCES[c.source]).toBeDefined();
      expect(c.estimate.length).toBeGreaterThan(0);
    }
  });
});

describe("Bewertung", () => {
  it("relativ, absolut, Bedingung", () => {
    const j = judge({ target: 2, tol: { rel: 0.01 } }, 2.015);
    expect(j.ok).toBe(true);
    expect(j.deviation).toBeCloseTo(0.015, 12);
    expect(j.relative).toBeCloseTo(0.0075, 12);
    expect(judge({ target: 2, tol: { rel: 0.01 } }, 2.03).ok).toBe(false);
    expect(judge({ target: 0, tol: { abs: 0.1 } }, 0.04).ok).toBe(true);
    expect(judge({ target: 0, tol: { abs: 0.1 } }, -0.2).ok).toBe(false);
    expect(judge({ target: 1, tol: { below: 0.95 } }, 0.9).ok).toBe(true);
    expect(judge({ target: 1, tol: { above: 1.05 } }, 1.02).ok).toBe(false);
    expect(judge({ target: 1, tol: { rel: 0.01 } }, Number.NaN).ok).toBe(false);
  });

  it("Toleranz je Modus wie in der Testsuite (de Vahl Davis: Genau 1 %, Interaktiv 5 %)", () => {
    const c = VALIDATION_CASES.find((x) => x.id === "dvd-1e4");
    if (!c) throw new Error("Fall fehlt");
    expect(tolFor(c, "accurate")).toEqual({ rel: 0.01 });
    expect(tolFor(c, "interactive")).toEqual({ rel: 0.05 });
    expect(judge({ target: c.target, tol: tolFor(c, "interactive") }, c.target * 1.03).ok).toBe(true);
    expect(judge({ target: c.target, tol: tolFor(c, "accurate") }, c.target * 1.03).ok).toBe(false);
    const iso = VALIDATION_CASES.find((x) => x.id === "iso-1");
    expect(iso && tolFor(iso, "interactive")).toEqual({ abs: ref.ISO_TOL_T });
  });

  it("CPU-Fall Sichtfaktor paralleler Platten: grüne Ampel", async () => {
    const c = VALIDATION_CASES.find((x) => x.id === "hottel-parallel");
    if (!c) throw new Error("Fall fehlt");
    expect(c.gpu).toBe(false);
    const r = await c.run({ device: null, mode: "accurate" });
    expect(judge(c, r.measured).ok).toBe(true);
  });
});
