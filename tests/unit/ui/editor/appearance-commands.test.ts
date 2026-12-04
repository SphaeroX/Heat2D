// Task_25: Farbe/Textur ändern ist ein gewöhnliches `setMaterial` (ein Undo-Schritt, Inverses aus
// applyCommand); eigene Materialien bekommen beim Anlegen eine unterscheidbare Palettenfarbe.
import { describe, expect, it } from "vitest";
import { AUTO_PALETTE, materialAppearance } from "../../../../src/core/materials/appearance";
import { applyCommand } from "../../../../src/core/scene/commands";
import { physicsUnchanged } from "../../../../src/core/scene/sensors";
import { customMaterialCommand, setAppearanceCommand } from "../../../../src/ui/editor/materials";
import { sampleScene } from "../../core/scene/fixtures";

describe("Darstellung als Kommando", () => {
  it("setzt Farbe und Textur, Undo stellt zurück, Physik unverändert", () => {
    const d = sampleScene();
    const cmd = setAppearanceCommand(d, "copper", { color: "#c87533", texture: "brushed" });
    const { doc, inverse } = applyCommand(d, cmd);
    expect(doc.materials.copper).toMatchObject({ color: "#C87533", texture: "brushed", k: 401 });
    expect(physicsUnchanged(d, doc)).toBe(true);
    expect(applyCommand(doc, inverse).doc).toEqual(d);
  });

  it("einzelnes Feld ändern lässt das andere stehen; null setzt beide zurück", () => {
    const d = applyCommand(
      sampleScene(),
      setAppearanceCommand(sampleScene(), "copper", { color: "#112233", texture: "brick" }),
    ).doc;
    const t = applyCommand(d, setAppearanceCommand(d, "copper", { texture: "dots" })).doc;
    expect(t.materials.copper).toMatchObject({ color: "#112233", texture: "dots" });
    const r = applyCommand(t, setAppearanceCommand(t, "copper", null)).doc;
    expect(r.materials.copper).not.toHaveProperty("color");
    expect(r.materials.copper).not.toHaveProperty("texture");
  });

  it("unbekanntes Material wirft", () => {
    expect(() => setAppearanceCommand(sampleScene(), "gibt-es-nicht", { color: "#112233" })).toThrow();
  });

  it("neues eigenes Material bekommt eine Palettenfarbe, die den Farben der Szene ausweicht", () => {
    const d = sampleScene();
    const cmd = customMaterialCommand(d, null, {
      name: "Dämmung",
      k: 0.04,
      rho: 30,
      cp: 1400,
      phase: "solid",
    });
    const after = applyCommand(d, cmd).doc;
    const key = Object.keys(after.materials).find((k) => !(k in d.materials)) as string;
    const color = after.materials[key]?.color as string;
    expect(AUTO_PALETTE).toContain(color);
    const used = Object.entries(d.materials).map(([k, m]) => materialAppearance(k, m, d.materials).color);
    expect(used).not.toContain(color);
    // Bearbeiten eines vorhandenen eigenen Materials ändert seine Farbe nicht
    const edit = customMaterialCommand(after, key, {
      ...(after.materials[key] as NonNullable<(typeof after.materials)[string]>),
      k: 0.05,
    });
    expect(applyCommand(after, edit).doc.materials[key]?.color).toBe(color);
  });
});
