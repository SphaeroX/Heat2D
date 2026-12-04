import { describe, expect, it } from "vitest";
import { formatPercent } from "../../../src/core/format/measure";
import { buildReport } from "../../../src/report/build";
import { defaultReportOptions } from "../../../src/report/options";
import { summarizeBalance } from "../../../src/sim/balance";
import { accuracyOf } from "../../../src/sim/metrics";
import { MODES } from "../../../src/sim/modes";
import type { EnergyReport } from "../../../src/sim/solver";
import { sampleScene } from "../core/scene/fixtures";
import { blocks, inputOf, kv, statsOf } from "./helpers";

// Task_29, Modell: Bilanz, Ampel und Pflichthinweise. Orakel: dieselben Funktionen wie balance.get
// (summarizeBalance, accuracyOf mit den Schwellen des Modus); Hinweise erscheinen auch im Kurzbericht.

function energy(imbalanceRel: number): EnergyReport {
  // 100 J/m über die Quelle zugeführt in 10 s, davon (1 − rel) gespeichert
  const dE = 100 * (1 - imbalanceRel);
  return {
    time: 10,
    steps: 100,
    stored: 1000 + dE,
    storedChange: dE,
    supplied: { west: 0, east: 0, south: 0, north: 0, source: 100, fixed: 0, total: 100 },
    imbalance: dE - 100,
  } as EnergyReport;
}

describe("Abschnitt Genauigkeit", () => {
  it("Bilanzwerte und Ampel wie summarizeBalance/accuracyOf", () => {
    const doc = sampleScene();
    const st = statsOf({ energy: energy(0.03) });
    const b = summarizeBalance(st.energy as EnergyReport);
    expect(b.relError).toBeCloseTo(0.03, 12);
    const v = accuracyOf(doc, st, b, "interactive");
    const m = buildReport(inputOf(doc, { stats: st }), defaultReportOptions("de"));
    expect(kv(m, "accuracy", "relError")?.si).toBe(b.relError);
    expect(kv(m, "accuracy", "relError")?.text).toBe(formatPercent(b.relError, "de"));
    const verdict = blocks(m, "accuracy", "verdict")[0];
    expect(verdict?.level).toBe(v.level);
    expect(verdict?.rows.map((r) => r.key)).toEqual(v.checks.map((c) => c.key));
    const bal = verdict?.rows.find((r) => r.key === "balance");
    expect(bal?.levelLabel).toBe("unzuverlässig");
    expect(bal?.threshold).toContain(formatPercent(MODES.interactive.thresholds.balance.ok, "de"));
  });

  it("Ampel nicht „gut“ → Pflichthinweis auch im Kurzbericht; 2D-Satz immer", () => {
    const doc = sampleScene();
    // Körper mit 1 Zelle → Auflösung „unzuverlässig“
    doc.grid = { nx: 4, ny: 2 };
    const st = statsOf({ grid: { nx: 4, ny: 2 } });
    const opts = { ...defaultReportOptions("de"), template: "short" as const, sections: [] };
    const m = buildReport(inputOf(doc, { stats: st }), opts);
    expect(m.sections).toHaveLength(0);
    expect(m.warnings[0]).toContain("2D-Schnitt");
    expect(m.warnings.some((w) => w.includes("„unzuverlässig“"))).toBe(true);
  });

  it("Leitungs-Zeitraffer mit Strömung → Warnung ohne Konvektion; ohne Laufzeit → Hinweis", () => {
    const doc = {
      ...sampleScene(),
      flow: {
        boundary: {
          west: { type: "wall" },
          east: { type: "wall" },
          south: { type: "wall" },
          north: { type: "wall" },
        },
      },
    } as ReturnType<typeof sampleScene>;
    const m = buildReport(
      inputOf(doc, { stats: statsOf(), timeMode: "conduction" }),
      defaultReportOptions("en"),
    );
    expect(m.warnings.some((w) => w.includes("convection is not computed"))).toBe(true);
    const n = buildReport(inputOf(sampleScene()), defaultReportOptions("de"));
    expect(n.warnings.some((w) => w.includes("keine Messwerte"))).toBe(true);
  });
});
