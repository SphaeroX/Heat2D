// Task_51: Änderungsliste – Diff-Einträge als Zeilen in Anzeigeeinheiten (DE/EN), welche zurücksetzbar sind.
import { describe, expect, it } from "vitest";
import { diffScenes } from "../../../../src/core/project/diff";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { changeRows } from "../../../../src/ui/editor/change-list";
import { createTranslator } from "../../../../src/ui/i18n/translate";
import { sampleScene } from "../../core/scene/fixtures";

const shape = (d: SceneDocument, id: string): Shape => d.shapes.find((s) => s.id === id) as Shape;
const NB = " ";

function rows(locale: "de" | "en", edit: (b: SceneDocument) => void) {
  const a = sampleScene();
  shape(a, "s2").transform.x = 0.01;
  const b = structuredClone(a);
  edit(b);
  return changeRows(diffScenes(a, b), {
    t: createTranslator(locale),
    locale,
    units: { temperature: "°C", power: "W/m" },
    base: a,
    target: b,
  });
}

describe("Änderungsliste", () => {
  it("verschoben: Δx/Δy in mm mit Vorzeichen; zurücksetzbar", () => {
    const r = rows("de", (b) => {
      shape(b, "s2").transform.x = 0.02;
    });
    expect(r).toEqual([
      {
        key: "shape:s2",
        group: "shape",
        id: "s2",
        name: "Heizung",
        status: "changed",
        details: [`verschoben Δx +10,00${NB}mm, Δy 0,00${NB}mm`],
        revertable: true,
      },
    ]);
  });

  it("gedreht, Größe, Material, Rolle (DE) und Reihenfolge", () => {
    const r = rows("de", (b) => {
      const s = shape(b, "s1");
      s.transform.rotation = 0;
      s.geometry = { kind: "rect", width: 0.1, height: 0.02 };
      s.material = "pvc";
      s.role = { kind: "heater", power: 20 };
    });
    expect(r[0]?.details).toEqual([
      `gedreht 17,2° → 0,0°`,
      `Größe 80,00 × 20,00${NB}mm → 100,00 × 20,00${NB}mm`,
      "Material Kupfer → PVC",
      `Rolle Keine → Wärmequelle 20,0${NB}W/m`,
    ]);
  });

  it("neu/entfernt; entfernte sind wiederherstellbar, neue nicht", () => {
    const r = rows("en", (b) => {
      b.shapes = b.shapes.filter((s) => s.id !== "s3");
      b.shapes.push({ ...structuredClone(shape(b, "s1")), id: "s9", name: "New" });
    });
    expect(r.map((x) => [x.id, x.status, x.details, x.revertable])).toEqual([
      ["s9", "added", ["new"], false],
      ["s3", "removed", ["removed"], true],
    ]);
  });

  it("Szenenwerte: Gitter, Rand, Strömung an (EN)", () => {
    const r = rows("en", (b) => {
      b.grid = { nx: 80, ny: 40 };
      b.boundary.south = { type: "dirichlet", T: 280 };
      b.flow = {
        boundary: {
          west: { type: "wall" },
          east: { type: "wall" },
          south: { type: "wall" },
          north: { type: "wall" },
        },
      } as SceneDocument["flow"];
    });
    expect(r.map((x) => [x.group, x.name, x.details])).toEqual([
      ["scene", "Grid", ["40 × 20 → 80 × 40"]],
      ["scene", "Boundary south", ["changed"]],
      ["scene", "Flow", ["off → on"]],
    ]);
    expect(r.every((x) => !x.revertable)).toBe(true);
  });
});
