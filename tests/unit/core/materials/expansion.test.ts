// Wärmeausdehnungskoeffizient β (Task_14) in Bibliothek und Szenenmaterial: optional, nur Fluide, mit Quelle;
// Pr aus μ c_p / k. Orakel: Luft ideales Gas β = 1/T (293,15 K), Wasser 2,07·10⁻⁴ 1/K (Engineering ToolBox).
import { describe, expect, it } from "vitest";
import {
  LIBRARY,
  libraryMaterial,
  matchLibrary,
  prandtl,
  toSceneMaterial,
} from "../../../../src/core/materials/library";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import type { Material } from "../../../../src/core/scene/types";
import { scene } from "../../sim/raster/helpers";

describe("β in der Bibliothek", () => {
  it("Luft 1/T bei 293,15 K, Wasser 2,07e-4 1/K, jeweils mit Quelle", () => {
    const air = libraryMaterial("air-dry");
    const water = libraryMaterial("water");
    expect(air?.beta).toBeCloseTo(1 / 293.15, 6);
    expect(air?.refs.beta).toBeDefined();
    expect(water?.beta).toBe(2.07e-4);
    expect(water?.refs.beta?.original).toMatch(/2\.07/);
  });

  it("β nur bei Fluiden, > 0 und mit Quelle", () => {
    for (const m of LIBRARY.materials) {
      if (m.beta === undefined) continue;
      expect(m.phase).toBe("fluid");
      expect(m.beta).toBeGreaterThan(0);
      expect(m.refs.beta, `${m.id}.beta ohne Quelle`).toBeDefined();
    }
  });

  it("Szenenmaterial übernimmt β; fehlendes β älterer Szenen gilt nicht als Änderung", () => {
    const air = libraryMaterial("air-dry");
    if (!air) throw new Error("air-dry fehlt");
    const m = toSceneMaterial(air, "de");
    expect(m.beta).toBe(air.beta);
    expect(matchLibrary("air-dry", m)).toBe(air);
    const { beta: _b, ...old } = m;
    expect(matchLibrary("air-dry", old)).toBe(air);
    expect(matchLibrary("air-dry", { ...m, beta: 1e-3 })).toBeUndefined();
  });

  it("Pr = μ c_p / k (Luft ≈ 0,71)", () => {
    const air = libraryMaterial("air-dry");
    if (!air) throw new Error("air-dry fehlt");
    expect(prandtl(air)).toBeCloseTo((1.813e-5 * 1006) / 0.02587, 10);
    expect(prandtl(air)).toBeGreaterThan(0.69);
    expect(prandtl(air)).toBeLessThan(0.72);
    expect(prandtl({ k: 1, cp: 1 })).toBeUndefined();
  });

  it("Szenendatei: β wird gelesen und geschrieben, ungültiges β abgelehnt", () => {
    const doc = scene({ shapes: [] });
    doc.materials.air = { ...(doc.materials.air as Material), mu: 1.8e-5, beta: 3.4e-3 };
    const back = parseScene(serializeScene(doc));
    expect(back.materials.air?.beta).toBe(3.4e-3);
    const bad = JSON.parse(serializeScene(doc));
    bad.scene.materials.air.beta = -1;
    expect(() => parseScene(JSON.stringify(bad))).toThrow(/beta/);
  });
});
