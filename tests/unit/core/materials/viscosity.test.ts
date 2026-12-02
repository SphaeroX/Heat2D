// Viskosität μ in der Materialbibliothek (Task_13): optionales Feld mit eigener Quelle, nur für Fluide.
import { describe, expect, it } from "vitest";
import {
  LIBRARY,
  libraryMaterial,
  matchLibrary,
  toSceneMaterial,
} from "../../../../src/core/materials/library";

describe("Viskosität in der Bibliothek", () => {
  it("Luft und Wasser tragen μ mit Quelle (Engineering ToolBox bzw. NIST WebBook)", () => {
    const air = libraryMaterial("air-dry");
    const water = libraryMaterial("water");
    expect(air?.mu).toBe(1.813e-5);
    expect(air?.refs.mu?.original).toMatch(/18\.13/);
    expect(water?.mu).toBe(0.0010016);
    expect(water?.refs.mu?.source).toBe("nist-webbook-fluid");
  });

  it("μ nur bei Fluiden, immer > 0 und mit Quelle", () => {
    for (const m of LIBRARY.materials) {
      if (m.mu === undefined) continue;
      expect(m.phase).toBe("fluid");
      expect(m.mu).toBeGreaterThan(0);
      expect(m.refs.mu, `${m.id}.mu ohne Quelle`).toBeDefined();
    }
  });

  it("Szenenmaterial übernimmt μ; Vergleich mit der Bibliothek ignoriert fehlendes μ älterer Szenen", () => {
    const air = libraryMaterial("air-dry");
    if (!air) throw new Error("air-dry fehlt");
    const m = toSceneMaterial(air, "de");
    expect(m.mu).toBe(1.813e-5);
    expect(matchLibrary("air-dry", m)).toBe(air);
    const { mu: _mu, ...old } = m;
    expect(matchLibrary("air-dry", old)).toBe(air);
    expect(matchLibrary("air-dry", { ...m, mu: 2e-5 })).toBeUndefined();
  });
});
