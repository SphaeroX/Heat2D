import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { containerAreas, dissolveContainer } from "../../../../src/core/scene/container";
import type { Container, Geometry, SceneDocument, Shape } from "../../../../src/core/scene/types";

import { minCellsAcrossBodies } from "../../../../src/sim/balance";
import { buildPatches } from "../../../../src/sim/radiation/model";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { CpuRasterBackend, SceneCompiler } from "../../../../src/sim/raster/compiler";
import { F, FIELD_COUNT } from "../../../../src/sim/raster/fields";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { flowingFluid } from "../../../../src/sim/raster/shapes";
import { MAT, scene } from "./helpers";

// Task_31, Rasterung der Behälter (Aufarbeitung 6.1, 6.4). Orakel: dieselbe Szene mit den durch „Auflösen“
// erzeugten Einzelformen (bitgleich, Stapel statt Loch), analytische Flächen, Fugenlosigkeit (Summe der
// Anteile je Zelle), offene Flächenanteile der Öffnung.

const WATER = { name: "Wasser", k: 0.6, rho: 998, cp: 4184, phase: "fluid" as const };

function doc(geometry: Geometry, container: Container, rotation = 0, grid = 60): SceneDocument {
  return scene({
    domain: { width: 0.12, height: 0.12 },
    grid: { nx: grid, ny: grid },
    materials: { ...MAT, water: WATER },
    shapes: [
      {
        id: "b",
        name: "Behälter",
        geometry,
        transform: { x: 0.06, y: 0.06, rotation },
        material: "copper",
        role: { kind: "heater", power: 40 },
        container,
      },
    ],
  });
}

const dissolved = (d: SceneDocument): SceneDocument => {
  const cmd = dissolveContainer(d, "b");
  if (!cmd) throw new Error("kein Behälter");
  return applyCommand(d, cmd).doc;
};

/** Summe eines Feldanteils über das Gebiet × Zellfläche */
function sumField(d: SceneDocument, f: number): number {
  const r = rasterizeScene(d);
  const A = (d.domain.width / d.grid.nx) * (d.domain.height / d.grid.ny);
  let s = 0;
  for (let p = 0; p < d.grid.nx * d.grid.ny; p++) s += r.data[p * FIELD_COUNT + f] as number;
  return s * A;
}

const RECT: Geometry = { kind: "rect", width: 0.06, height: 0.04 };

describe("Behälter = aufgelöste Einzelformen", () => {
  const cases: [string, Geometry, Container, number][] = [
    ["Rechteck voll", RECT, { wallThickness: 0.004, fill: { material: "water" } }, 0],
    ["Rechteck halb, gedreht", RECT, { wallThickness: 0.004, fill: { material: "water", level: 0.5 } }, 0.5],
    ["Rechteck leer", RECT, { wallThickness: 0.004 }, 0],
    [
      "Rechteck offen",
      RECT,
      { wallThickness: 0.004, open: true, fill: { material: "water", level: 0.6 } },
      0,
    ],
    [
      "Kreis voll",
      { kind: "ellipse", width: 0.06, height: 0.06 },
      { wallThickness: 0.005, fill: { material: "water" } },
      0,
    ],
    [
      "Ellipse Teilfüllung",
      { kind: "ellipse", width: 0.08, height: 0.05 },
      { wallThickness: 0.004, fill: { material: "water", level: 0.3 } },
      0.3,
    ],
    [
      "Polygon",
      {
        kind: "polygon",
        points: [
          [-0.03, -0.02],
          [0.03, -0.02],
          [0.03, 0.02],
          [0, 0.005],
          [-0.03, 0.02],
        ],
      },
      { wallThickness: 0.003, fill: { material: "water", level: 0.7 } },
      0,
    ],
  ];
  for (const [name, g, c, rot] of cases)
    it(`${name}: Felder bitgleich, Problem gleich`, () => {
      const d = doc(g, c, rot);
      const e = dissolved(d);
      expect(rasterizeScene(d).data).toEqual(rasterizeScene(e).data);
      const pa = assembleProblem(d, rasterizeScene(d));
      const pe = assembleProblem(e, rasterizeScene(e));
      expect(pa.problem.rhoCp).toEqual(pe.problem.rhoCp);
      expect(pa.problem.q).toEqual(pe.problem.q);
      expect(pa.T0).toEqual(pe.T0);
    });
});

describe("Flächen und Fugenlosigkeit", () => {
  it("Rechteck zellbündig: Wandfläche aus ρc_p exakt (10⁻¹²), Quelle speist genau P", () => {
    // Zelle 2 mm; Behälter 60 × 40 mm um (60, 60) mm, Wand 4 mm → alle Kanten auf Zellflächen
    const d = doc(RECT, { wallThickness: 0.004, fill: { material: "water", level: 0.5 } });
    const a = containerAreas(d.shapes[0] as Shape);
    const rc = (m: { rho: number; cp: number }) => m.rho * m.cp;
    const want =
      rc(MAT.copper) * a.wall + rc(WATER) * a.fill + rc(MAT.air) * (a.empty + 0.12 * 0.12 - 0.06 * 0.04);
    expect(Math.abs(sumField(d, F.RHOCP) / want - 1)).toBeLessThan(1e-12);
    const p = assembleProblem(d, rasterizeScene(d));
    const V = (0.12 / 60) ** 2;
    let P = 0;
    for (const q of p.problem.q) P += q * V;
    expect(Math.abs(P / 40 - 1)).toBeLessThan(1e-12);
  });

  it("geschlossener Behälter: kein Hintergrund innerhalb der Außenkontur, Summe je Zelle = 1", () => {
    const d = doc(
      { kind: "ellipse", width: 0.07, height: 0.05 },
      { wallThickness: 0.004, fill: { material: "water", level: 0.4 } },
      0.7,
    );
    const r = rasterizeScene(d);
    // ρc_p je Zelle liegt zwischen den Stoffen (keine Lücke → kein Wert unter Luft, keiner über Wasser)
    for (let p = 0; p < 60 * 60; p++) {
      const v = r.data[p * FIELD_COUNT + F.RHOCP] as number;
      expect(v).toBeGreaterThanOrEqual(MAT.air.rho * MAT.air.cp * (1 - 1e-12));
      expect(v).toBeLessThanOrEqual(WATER.rho * WATER.cp * (1 + 1e-12));
    }
  });

  it("offenes Rechteck: Öffnung für die Strömung offen (Oberkante zellbündig und um eine halbe Zelle versetzt)", () => {
    for (const shift of [0, 0.001]) {
      const d = doc(RECT, { wallThickness: 0.004, open: true }, 0);
      (d.shapes[0] as { transform: { y: number } }).transform.y += shift;
      const r = rasterizeScene(d);
      // Zellen in der Kerbe oberhalb des Bodens: vollständig Fluid, Südflächen offen
      const j = Math.floor((0.06 + shift + 0.015) / 0.002);
      for (let i = 20; i < 40; i++) {
        if (i < 17 || i > 42) continue;
        const o = (j * 60 + i) * FIELD_COUNT;
        if (i >= 18 && i <= 41) {
          expect(r.data[o + F.SOLID]).toBe(0);
          expect(r.data[o + F.OPEN_S]).toBe(1);
        }
      }
    }
  });
});

describe("inkrementell = vollständig", () => {
  it("Füllstand, Wanddicke und Füllmaterial ändern: Teilbereich bitgleich zum Vollzusammenbau", async () => {
    const compiler = new SceneCompiler(new CpuRasterBackend());
    let d = doc(RECT, { wallThickness: 0.004, fill: { material: "water", level: 0.5 } });
    d = { ...d, materials: { ...d.materials, steel: MAT.steel } };
    await compiler.compile(d);
    const steps: Container[] = [
      { wallThickness: 0.004, fill: { material: "water", level: 0.8 } },
      { wallThickness: 0.006, fill: { material: "water", level: 0.8 } },
      { wallThickness: 0.006, fill: { material: "steel", level: 0.8, role: { kind: "heater", power: 7 } } },
      { wallThickness: 0.006 },
    ];
    for (const c of steps) {
      d = applyCommand(d, { type: "updateShape", id: "b", changes: { container: c } }).doc;
      const res = await compiler.compile(d);
      expect(res.update.kind).toBe("region");
      const full = assembleProblem(
        d,
        rasterizeScene(d, { heaterSlots: compiler.heaterSlots }),
        compiler.heaterSlots,
      );
      expect(res.problem.rhoCp).toEqual(full.problem.rhoCp);
      expect(res.problem.q).toEqual(full.problem.q);
      expect(res.T0).toEqual(full.T0);
      expect(res.heaters).toEqual(full.heaters);
    }
  });
});

describe("Fluidregel (Aufarbeitung 5): fremde Fluide ruhen", () => {
  const WALLS = { type: "wall" as const };
  const flow = (fluid?: string) => ({
    boundary: { west: WALLS, east: WALLS, south: WALLS, north: WALLS },
    ...(fluid ? { fluid } : {}),
  });
  // Fluidanteil = 1 − SOLID
  const fluidAt = (d: SceneDocument, i: number, j: number) =>
    1 - (rasterizeScene(d).data[(j * d.grid.nx + i) * FIELD_COUNT + F.SOLID] as number);

  it("mit Strömung: nur das strömende Fluid (Hintergrund) ist FLUID, die Wasserfüllung ruht", () => {
    const d = { ...doc(RECT, { wallThickness: 0.004, fill: { material: "water" } }), flow: flow() };
    expect(fluidAt(d, 2, 2)).toBe(1);
    expect(fluidAt(d, 30, 30)).toBe(0);
    expect(flowingFluid(d)).toBe("air");
  });

  it("flow.fluid wählt das Wasser: Füllung strömt, Hintergrundluft ruht", () => {
    const d = { ...doc(RECT, { wallThickness: 0.004, fill: { material: "water" } }), flow: flow("water") };
    expect(fluidAt(d, 2, 2)).toBe(0);
    expect(fluidAt(d, 30, 30)).toBe(1);
    expect(flowingFluid(d)).toBe("water");
  });

  it("ohne Strömung bleibt die Rasterung unverändert (alle Fluide FLUID = 1)", () => {
    const d = doc(RECT, { wallThickness: 0.004, fill: { material: "water" } });
    expect(fluidAt(d, 2, 2)).toBe(1);
    expect(fluidAt(d, 30, 30)).toBe(1);
  });
});

describe("übrige Geometrie-Nutzer sehen die Teile (Aufarbeitung 7, Risiko 4)", () => {
  const refl = { type: "reflective" as const };
  const withRad = (d: SceneDocument): SceneDocument => ({
    ...d,
    radiation: { boundary: { west: refl, east: refl, south: refl, north: refl } },
  });

  it("Strahlung: Flächenstücke eines leeren und eines offenen Behälters = die der Einzelformen", () => {
    for (const c of [{ wallThickness: 0.004 }, { wallThickness: 0.004, open: true }] as Container[]) {
      const d = withRad(doc(RECT, c, 0.4));
      expect(buildPatches(d, { patchLength: 0.01 })).toEqual(
        buildPatches(dissolved(d), { patchLength: 0.01 }),
      );
    }
  });

  it("Ampel: kleinste Ausdehnung = Wanddicke in Zellen", () => {
    const d = doc(RECT, { wallThickness: 0.004, fill: { material: "water" } });
    expect(minCellsAcrossBodies(d)).toBeCloseTo(2, 12);
  });
});
