import { describe, expect, it } from "vitest";
import { LIBRARY, libraryMaterial, toSceneMaterial } from "../../../src/core/materials/library";
import { buildReport } from "../../../src/report/build";
import { defaultReportOptions } from "../../../src/report/options";
import { sampleScene } from "../core/scene/fixtures";
import { blocks, inputOf } from "./helpers";

// Task_29, Modell: Materialien mit Quelle je Wert. Orakel: die Bibliothek (refs → sources); ein geändertes
// Material ist „eigenes Material“ ohne Quelle.

describe("Abschnitt Materialien", () => {
  const doc = sampleScene();
  const cu = libraryMaterial("copper");
  if (!cu) throw new Error("copper fehlt in der Bibliothek");
  doc.materials.copper = toSceneMaterial(cu, "de");
  const m = buildReport(inputOf(doc), defaultReportOptions("de"));
  const table = blocks(m, "materials", "table")[0];
  const list = blocks(m, "materials", "list")[0];

  it("verwendete Materialien: Hintergrund zuerst, dann Formen, ohne Doppel", () => {
    expect(table?.rows.map((r) => r[0]?.text)).toEqual(["Luft", cu.name.de, "PVC"]);
  });

  it("Bibliotheksmaterial: SI-Werte und Quellen mit Titel und URL", () => {
    const row = table?.rows[1];
    expect(row?.[1]?.si).toBe(cu.k);
    expect(row?.[2]?.si).toBe(cu.rho);
    expect(row?.[3]?.si).toBe(cu.cp);
    const ids = [cu.refs.k.source, cu.refs.rho.source, cu.refs.cp.source];
    const n = new Set(ids).size;
    expect(row?.[5]?.text.match(/\[\d+\]/g)?.length).toBeGreaterThanOrEqual(n);
    for (const id of ids) {
      const s = LIBRARY.sources[id];
      expect(list?.items.some((i) => i.url === s?.url && i.text.includes(s?.title ?? "?"))).toBe(true);
    }
  });

  it("geändertes Material (PVC, Luft hier ohne Bibliothekswerte) = eigenes Material", () => {
    expect(table?.rows[2]?.[5]?.text).toBe("eigenes Material – keine Quelle");
    const changed = { ...doc, materials: { ...doc.materials, copper: { ...doc.materials.copper, k: 400 } } };
    const m2 = buildReport(inputOf(changed as typeof doc), defaultReportOptions("en"));
    expect(blocks(m2, "materials", "table")[0]?.rows[1]?.[5]?.text).toBe("custom material – no source");
    expect(blocks(m2, "materials", "list")).toHaveLength(0);
  });
});
