import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// editor.css übernimmt die Design-Blöcke wörtlich (docs/design.md). Geprüft werden die Blöcke aus
// Task_08, Task_09 und Task_10.

const root = resolve(import.meta.dirname, "../../../..");
const MARK = "/* === Materialbibliothek und Ränder (Task_08";
const MARK9 = "/* === Sensoren und Messwerte (Task_09";
const MARK10 = "/* === Visualisierung Wärme (Task_10";
const MARK26 = "/* === Verlauf (Task_26";
const MARK27 = "/* === Drehen und Sperren (Task_27";
const MARK30 = "/* === Ausströmrichtung (Task_30";
const MARK33 = "/* === Zusatzansichten (Task_33";
const MARK34 = "/* === Beschriftungen und Bilder (Task_34";
const MARK35 = "/* === Wärmetropfer und veränderliche Quellen (Task_35";
const MARK36 = "/* === Tiefenverlust und Randprofile (Task_36";
const MARK37 = "/* === Wärmestromanteile (Task_37";
const MARK38 = "/* === Partikel (Task_38";
const MARK39 = "/* === Partikel II (Task_39";
const MARK40 = "/* === Sonne II: Heliostat und Photovoltaik (Task_40";
const MARK41 = "/* === Verschatter (Task_41";
const MARK42 = "/* === Lektionen und Alles verschieben (Task_42";
const MARK43 = "/* === Verlauf Stufe 2: Zeitleiste mit Vorschau (Task_43";
const MARK44 = "/* === Umrisse als Körper importieren (Task_44";
const MARK45 = "/* === Umrisse erkennen (Task_45";
const MARK46 = "/* === Konturauswahl und Nachfahren (Task_46";
const MARK47 = "/* === 3D-Modell schneiden (Task_47";

function block(text: string, mark = MARK): string {
  const a = text.indexOf(mark);
  if (a < 0) return "fehlt";
  const rest = text.slice(a + mark.length);
  const b = rest.indexOf("/* ===");
  return (b < 0 ? rest : rest.slice(0, b)).trim();
}

describe("Design-Kopie", () => {
  it("Block „Materialbibliothek und Ränder“ in editor.css = Entwurf, nur Tokens (keine Hex-Farben)", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"));
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"));
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("Block „Sensoren und Messwerte“ (Task_09) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK9);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK9);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("Block „Visualisierung Wärme“ (Task_10) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK10);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK10);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("Block „Verlauf“ (Task_26) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK26);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK26);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("Block „Drehen und Sperren“ (Task_27) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK27);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK27);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("Block „Ausströmrichtung“ (Task_30) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK30);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK30);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("Block „Zusatzansichten“ (Task_33) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK33);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK33);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("Block „Beschriftungen und Bilder“ (Task_34) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK34);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK34);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("Block „Wärmetropfer und veränderliche Quellen“ (Task_35) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK35);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK35);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("Block „Wärmestromanteile“ (Task_37) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK37);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK37);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("Block „Tiefenverlust und Randprofile“ (Task_36) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK36);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK36);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("Block „Partikel“ (Task_38) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK38);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK38);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("Block „Partikel II“ (Task_39) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK39);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK39);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("Block „Sonne II“ (Task_40) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK40);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK40);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("Block „Verschatter“ (Task_41) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK41);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK41);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("Block „Lektionen und Alles verschieben“ (Task_42) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK42);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK42);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("Block „Verlauf Stufe 2“ (Task_43) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK43);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK43);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("Block „Umrisse als Körper importieren“ (Task_44) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK44);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK44);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("Block „Umrisse erkennen“ (Task_45) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK45);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK45);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("Block „Konturauswahl und Nachfahren“ (Task_46) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK46);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK46);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("Block „3D-Modell schneiden“ (Task_47) in editor.css = Entwurf, nur Tokens", () => {
    const design = block(readFileSync(resolve(root, "docs/design/haupt-editor.html"), "utf8"), MARK47);
    const code = block(readFileSync(resolve(root, "src/ui/theme/editor.css"), "utf8"), MARK47);
    expect(code).not.toBe("fehlt");
    expect(code).toBe(design);
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
