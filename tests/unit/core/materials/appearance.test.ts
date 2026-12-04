// Task_25: Materialdarstellung – Farbmathematik gegen veröffentlichte Werte (Ottosson 2020 / CSS Color 4,
// WCAG 2.1, Machado et al. 2009), automatische Farben, Auflösung Farbe/Textur. Orakel: Aufarbeitung
// docs/research/Task_25-materialfarben-texturen.md, Abschnitt 8.
import { describe, expect, it } from "vitest";
import {
  AUTO_PALETTE,
  autoMaterialColor,
  CATEGORY_TEXTURE,
  CVD_MATRICES,
  contrastRatio,
  deltaEOk,
  isTextureId,
  materialAppearance,
  minDeltaE,
  srgbToOklab,
  TEXTURES,
} from "../../../../src/core/materials/appearance";
import {
  CATEGORIES,
  LIBRARY,
  libraryMaterial,
  matchLibrary,
  toSceneMaterial,
} from "../../../../src/core/materials/library";

const close = (a: readonly number[], b: readonly number[], tol: number) => {
  a.forEach((v, i) => {
    expect(Math.abs(v - (b[i] as number))).toBeLessThan(tol);
  });
};

describe("Farbmathematik gegen veröffentlichte Werte", () => {
  it("sRGB → OKLab (Ottosson 2020, CSS Color 4) ± 1·10⁻⁴", () => {
    close(srgbToOklab("#FFFFFF"), [1, 0, 0], 1e-4);
    close(srgbToOklab("#FF0000"), [0.62796, 0.22486, 0.12585], 1e-4);
    close(srgbToOklab("#00ff00"), [0.86644, -0.23389, 0.1795], 1e-4);
    close(srgbToOklab("#0000FF"), [0.45201, -0.03246, -0.31153], 1e-4);
  });

  it("WCAG-Kontrast: Schwarz/Weiß 21, #767676 auf Weiß 4,54", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 6);
    expect(Math.abs(contrastRatio("#767676", "#FFFFFF") - 4.54)).toBeLessThan(0.01);
  });

  it("Machado-Matrizen (Schweregrad 1): Zeilensummen = 1 ± 2·10⁻⁶", () => {
    for (const m of Object.values(CVD_MATRICES))
      for (const row of m) expect(Math.abs(row[0] + row[1] + row[2] - 1)).toBeLessThanOrEqual(2e-6);
  });

  it("ΔE_OK ist euklidisch in OKLab", () => {
    expect(deltaEOk("#FFFFFF", "#FFFFFF")).toBe(0);
    expect(deltaEOk("#000000", "#FFFFFF")).toBeCloseTo(1, 4);
  });
});

describe("Automatische Farben", () => {
  it("12 Palettenfarben; die ersten 8 paarweise ≥ 0,09 auch bei Protan/Deutan, alle 12 ≥ 0,06", () => {
    expect(AUTO_PALETTE).toHaveLength(12);
    expect(minDeltaE(AUTO_PALETTE.slice(0, 8), true)).toBeGreaterThanOrEqual(0.09);
    expect(minDeltaE(AUTO_PALETTE, true)).toBeGreaterThanOrEqual(0.06);
  });

  it("autoMaterialColor ist deterministisch und weicht belegten Farben aus", () => {
    expect(autoMaterialColor([])).toBe(AUTO_PALETTE[0]);
    const used = [AUTO_PALETTE[0] as string];
    const next = autoMaterialColor(used);
    expect(next).toBe(autoMaterialColor(used));
    expect(next).not.toBe(AUTO_PALETTE[0]);
    // gewählt wird die Palettenfarbe mit dem größten kleinsten Abstand zu den belegten
    const best = Math.max(...AUTO_PALETTE.map((c) => minDeltaE([c, ...used], true)));
    expect(minDeltaE([next, ...used], true)).toBeCloseTo(best, 12);
    // alle vergeben → von vorn
    expect(autoMaterialColor([...AUTO_PALETTE])).toBe(AUTO_PALETTE[0]);
  });
});

describe("Bibliothek: materialnahe Kennfarben und Texturen", () => {
  it("innerhalb jeder Kategorie paarweise ΔE_OK ≥ 0,03", () => {
    for (const c of CATEGORIES) {
      const cols = LIBRARY.materials.filter((m) => m.category === c).map((m) => m.color);
      expect(minDeltaE(cols, false), c).toBeGreaterThanOrEqual(0.03);
    }
  });

  it("Kupfer und Aluminium klar unterscheidbar (≥ 0,1)", () => {
    expect(
      deltaEOk(libraryMaterial("copper")?.color ?? "", libraryMaterial("aluminium")?.color ?? ""),
    ).toBeGreaterThan(0.1);
  });

  it("zehn Textur-IDs, Kategorie-Standard, Fluide ohne Textur", () => {
    expect(TEXTURES).toEqual([
      "none",
      "plain",
      "brushed",
      "hatch",
      "grain",
      "brick",
      "stipple",
      "fiber",
      "glass",
      "dots",
    ]);
    expect(isTextureId("brick")).toBe(true);
    expect(isTextureId("marmor")).toBe(false);
    for (const c of CATEGORIES) expect(isTextureId(CATEGORY_TEXTURE[c])).toBe(true);
    expect(CATEGORY_TEXTURE.fluid).toBe("none");
  });
});

describe("Auflösung der Darstellung", () => {
  const cu = toSceneMaterial(
    libraryMaterial("copper") as NonNullable<ReturnType<typeof libraryMaterial>>,
    "de",
  );

  it("unverändertes Bibliotheksmaterial: Farbe/Textur aus der Bibliothek", () => {
    const a = materialAppearance("copper", cu);
    expect(a).toEqual({ color: libraryMaterial("copper")?.color, texture: "brushed", source: "library" });
  });

  it("eigene Werte gewinnen; Bibliothekserkennung bleibt (Darstellung ist keine Physik)", () => {
    const m = { ...cu, color: "#123456", texture: "brick" as const };
    expect(materialAppearance("copper", m)).toEqual({ color: "#123456", texture: "brick", source: "own" });
    expect(matchLibrary("copper", m)?.id).toBe("copper");
  });

  it("Ziegel bekommt „brick“, Beton „stipple“, Luft „none“", () => {
    const tex = (id: string) =>
      materialAppearance(
        id,
        toSceneMaterial(libraryMaterial(id) as NonNullable<ReturnType<typeof libraryMaterial>>, "de"),
      ).texture;
    expect(tex("clay-brick")).toBe("brick");
    expect(tex("concrete")).toBe("stipple");
    expect(tex("air-dry")).toBe("none");
    expect(tex("gypsum-plasterboard")).toBe("plain");
  });

  it("eigenes Material ohne Farbe: stabiler Rückfall nach Rang unter den farblosen eigenen Materialien", () => {
    const own = { name: "X", k: 1, rho: 1000, cp: 1000, phase: "solid" as const };
    const materials = { b: own, a: own, copper: cu, c: { ...own, color: "#ABCDEF" } };
    expect(materialAppearance("a", own, materials)).toEqual({
      color: AUTO_PALETTE[0],
      texture: "plain",
      source: "auto",
    });
    expect(materialAppearance("b", own, materials).color).toBe(AUTO_PALETTE[1]);
    expect(materialAppearance("c", materials.c, materials)).toEqual({
      color: "#ABCDEF",
      texture: "plain",
      source: "own",
    });
    // eigenes Fluid ohne Textur → none
    expect(materialAppearance("f", { ...own, phase: "fluid" }, {}).texture).toBe("none");
  });
});
