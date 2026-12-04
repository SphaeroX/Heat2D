import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../src/core/scene/types";
import {
  ACCURACY_THRESHOLDS,
  accuracyVerdict,
  minCellsAcrossBodies,
  summarizeBalance,
} from "../../../src/sim/balance";
import type { EnergyReport } from "../../../src/sim/solver";
import { sampleScene } from "../core/scene/fixtures";

// Task_09: Energiebilanz-Zusammenfassung und Genauigkeitsampel (Schwellen: docs/design.md).

function report(
  p: Partial<EnergyReport["supplied"]>,
  storedChange: number,
  time = 10,
  stored = storedChange,
): EnergyReport {
  const supplied = { west: 0, east: 0, south: 0, north: 0, source: 0, fixed: 0, total: 0, ...p };
  supplied.total =
    supplied.west + supplied.east + supplied.south + supplied.north + supplied.source + supplied.fixed;
  return { time, steps: 100, stored, storedChange, supplied, imbalance: storedChange - supplied.total };
}

describe("Energiebilanz-Zusammenfassung", () => {
  it("Zugeführt/Abgeführt/Gespeichert als mittlere Leistung über das Bilanzfenster (W/m)", () => {
    // Quelle 80 J/m in 10 s, Rand führt 50 J/m ab, gespeichert 30 J/m → exakt geschlossen
    const s = summarizeBalance(report({ source: 80, east: -50 }, 30));
    expect(s.window).toBe(10);
    expect(s.suppliedPower).toBeCloseTo(8, 12);
    expect(s.removedPower).toBeCloseTo(5, 12);
    expect(s.storedPower).toBeCloseTo(3, 12);
    expect(s.errorPower).toBeCloseTo(0, 12);
    expect(s.relError).toBe(0);
  });

  it("relativer Bilanzfehler = |Rest| / Umsatz (größere Seite von Zu- und Abfluss inkl. Speicher)", () => {
    // Abkühlung ohne Quelle: Speicher gibt 100 J/m ab, Rand nimmt 99 J/m auf → Rest 1 J/m
    const s = summarizeBalance(report({ west: -99 }, -100));
    expect(s.relError).toBeCloseTo(1 / 100, 12);
    expect(s.errorPower).toBeCloseTo(-0.1, 12);
  });

  it("ohne Umsatz (Gleichgewicht ohne Quellen) ist der Fehler unbestimmt (NaN)", () => {
    expect(summarizeBalance(report({}, 0)).relError).toBeNaN();
  });

  it("f32-Auflösung der gespeicherten Energie wird als Messgrenze ausgewiesen", () => {
    // 1e6 J/m gespeichert, Umsatz 100 J/m: Messgrenze ≈ 1e-6·2e6/100 = 2e-2
    const s = summarizeBalance(report({ source: 100 }, 100, 10, 1e6));
    expect(s.floor).toBeGreaterThan(1e-2);
    expect(s.floor).toBeLessThan(3e-2);
  });
});

describe("Genauigkeitsampel", () => {
  const T = ACCURACY_THRESHOLDS;
  const bal = (rel: number) => ({ ...summarizeBalance(report({ source: 1 }, 1)), relError: rel, floor: 0 });

  it("Schwellen sind dokumentiert und plausibel geordnet", () => {
    expect(T.balance.ok).toBe(1e-4);
    expect(T.balance.warn).toBe(1e-2);
    expect(T.timeStep.ok).toBeLessThan(T.timeStep.warn);
    expect(T.resolution.ok).toBeGreaterThan(T.resolution.warn);
  });

  it("Bilanzfehler: < 1e-4 gut, < 1e-2 prüfen, darüber unzuverlässig", () => {
    const v = (rel: number) => accuracyVerdict({ balance: bal(rel), dtRatio: 1, minCells: 50 }).level;
    expect(v(1e-7)).toBe("ok");
    expect(v(9.9e-5)).toBe("ok");
    expect(v(1e-4)).toBe("warn");
    expect(v(5e-3)).toBe("warn");
    expect(v(1e-2)).toBe("error");
  });

  it("Messgrenze (f32) wird vom Fehler abgezogen, bevor bewertet wird", () => {
    const b = { ...bal(2e-3), floor: 1.95e-3 };
    expect(accuracyVerdict({ balance: b, dtRatio: 1, minCells: 50 }).level).toBe("ok");
  });

  it("Zeitschrittverhältnis τ/Δt_pos und Auflösung der kleinsten Körper", () => {
    const v = (dtRatio: number, minCells: number | null) =>
      accuracyVerdict({ balance: bal(1e-8), dtRatio, minCells });
    expect(v(27, 40).level).toBe("ok"); // App-Standard RKL2 s = 10
    expect(v(500, 40).level).toBe("warn");
    expect(v(5000, 40).level).toBe("error");
    expect(v(1, 5).level).toBe("warn");
    expect(v(1, 1.5).level).toBe("error");
    expect(v(1, null).level).toBe("ok"); // keine Körper: Auflösung ohne Bewertung
    const w = v(500, 5);
    expect(w.checks.map((c) => [c.key, c.level])).toEqual([
      ["balance", "ok"],
      ["timeStep", "warn"],
      ["resolution", "warn"],
    ]);
  });

  it("ohne Bilanz neutral („–“), außer ein anderes Kriterium warnt schon", () => {
    expect(accuracyVerdict({ balance: null, dtRatio: 1, minCells: 50 }).level).toBe("none");
    expect(accuracyVerdict({ balance: null, dtRatio: null, minCells: null }).level).toBe("none");
    expect(accuracyVerdict({ balance: null, dtRatio: 1, minCells: 1 }).level).toBe("error");
    const nan = summarizeBalance(report({}, 0));
    expect(accuracyVerdict({ balance: nan, dtRatio: 1, minCells: 50 }).level).toBe("none");
  });
});

describe("Auflösung relativ zu den kleinsten Körpern", () => {
  it("kleinste Ausdehnung je Form (gedreht: lokale Maße) in Zellen der gröberen Richtung", () => {
    const doc: SceneDocument = sampleScene(); // 0,2 × 0,1 m, 40 × 20 → Δ = 5 mm
    const cells = minCellsAcrossBodies(doc);
    const expected = Math.min(
      ...doc.shapes.map((s) => {
        const g = s.geometry;
        if (g.kind === "polygon") {
          const xs = g.points.map((p) => p[0]);
          const ys = g.points.map((p) => p[1]);
          return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
        }
        if (g.kind === "path") throw new Error("Probeszene enthält keine Pfadform"); // nur Typeinengung (Task_23)
        return Math.min(g.width, g.height);
      }),
    );
    expect(cells).toBeCloseTo(expected / 0.005, 12);
    expect(minCellsAcrossBodies({ ...doc, shapes: [] })).toBeNull();
  });
});
