import { describe, expect, it } from "vitest";
import { polygonSignedArea } from "../../../../src/core/scene/geometry";
import type { Shape } from "../../../../src/core/scene/types";
import { F, fieldValues } from "../../../../src/sim/raster/fields";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { rng, scene, shape } from "./helpers";

// Flächentreue der Rasterung (Task_06): Summe der Volumenanteile gegen die analytische Fläche.
// Energy2D-Regressionsfall (Henning-Bericht): ein Rechteck aus einer Zelle belegte 3 Zellen, ein
// 10×10-Rechteck 120 Zellen. Hintergrund ist Luft (Fluid), die Formen fest → Fläche = Σ solidFrac·V.

function solidArea(shapes: Shape[], nx = 50, ny = nx, domain = { width: 1, height: 1 }): number {
  const doc = scene({ shapes, grid: { nx, ny }, domain });
  const f = rasterizeScene(doc);
  const solid = fieldValues(f, F.SOLID);
  const V = (domain.width / nx) * (domain.height / ny);
  let A = 0;
  for (const v of solid) A += v * V;
  return A;
}

const rel = (a: number, b: number) => Math.abs(a / b - 1);
let worst = 0;
const track = (e: number) => {
  worst = Math.max(worst, e);
  return e;
};

describe("Flächentreue", () => {
  it("Energy2D-Regressionsfall: zellbündiges 1×1- und 10×10-Rechteck belegen genau 1 bzw. 100 Zellen", () => {
    const h = 1 / 50;
    // Zelle (20, 30): Mittelpunkt (20,5·h, 30,5·h)
    const one = shape({ kind: "rect", width: h, height: h }, { x: 20.5 * h, y: 30.5 * h });
    expect(Math.abs(solidArea([one]) / (h * h) - 1)).toBeLessThan(1e-12);
    const ten = shape({ kind: "rect", width: 10 * h, height: 10 * h }, { x: 20 * h, y: 30 * h });
    expect(Math.abs(solidArea([ten]) / (h * h) - 100)).toBeLessThan(1e-10);
  });

  it("Rechteck mit ≥ 10 Zellen Kantenlänge an zufälliger Lage und Drehung: Fläche < 0,5 %", () => {
    const r = rng(1);
    for (let t = 0; t < 40; t++) {
      const w = (10 + 10 * r()) / 50;
      const hgt = (10 + 10 * r()) / 50;
      const s = shape(
        { kind: "rect", width: w, height: hgt },
        { x: 0.35 + 0.3 * r(), y: 0.35 + 0.3 * r(), rotation: 2 * Math.PI * r() },
      );
      expect(track(rel(solidArea([s]), w * hgt))).toBeLessThan(5e-3);
    }
  });

  it("1×1-Zellen-Rechteck an zufälliger (nicht zellbündiger) Lage: Fehler ≤ 4 Ecken · ¼ Teilzelle = 1/16 Zelle (Energy2D: +200 %)", () => {
    const r = rng(2);
    const h = 1 / 50;
    for (let t = 0; t < 40; t++) {
      const s = shape({ kind: "rect", width: h, height: h }, { x: 0.3 + 0.4 * r(), y: 0.3 + 0.4 * r() });
      expect(rel(solidArea([s]), h * h)).toBeLessThanOrEqual(1 / 16 + 1e-12);
    }
  });

  it("Ellipse mit ≥ 10 Zellen Durchmesser: Fläche π·a·b auf < 0,5 %", () => {
    const r = rng(3);
    for (let t = 0; t < 40; t++) {
      const w = (10 + 20 * r()) / 50;
      const hgt = (10 + 20 * r()) / 50;
      const s = shape(
        { kind: "ellipse", width: w, height: hgt },
        { x: 0.4 + 0.2 * r(), y: 0.4 + 0.2 * r(), rotation: 2 * Math.PI * r() },
      );
      expect(track(rel(solidArea([s]), (Math.PI * w * hgt) / 4))).toBeLessThan(5e-3);
    }
  });

  it("nicht konvexes Polygon (Stern, L-Form): Fläche nach Gaußscher Trapezformel auf < 0,5 %", () => {
    const r = rng(4);
    const star: [number, number][] = [];
    for (let k = 0; k < 10; k++) {
      const rad = k % 2 === 0 ? 0.2 : 0.09;
      star.push([rad * Math.cos((k * Math.PI) / 5), rad * Math.sin((k * Math.PI) / 5)]);
    }
    const L: [number, number][] = [
      [0, 0],
      [0.3, 0],
      [0.3, 0.1],
      [0.1, 0.1],
      [0.1, 0.3],
      [0, 0.3],
    ];
    for (let t = 0; t < 20; t++) {
      for (const pts of [star, L]) {
        const s = shape(
          { kind: "polygon", points: pts },
          { x: 0.35 + 0.1 * r(), y: 0.35 + 0.1 * r(), rotation: 2 * Math.PI * r() },
        );
        expect(track(rel(solidArea([s]), Math.abs(polygonSignedArea(pts))))).toBeLessThan(5e-3);
      }
    }
  });

  it("gedrehtes Rechteck: Fläche invariant unter Drehung (< 0,5 %), auch bei dx ≠ dy", () => {
    const w = 0.3;
    const hgt = 0.12;
    const areas: number[] = [];
    for (let k = 0; k <= 12; k++) {
      const s = shape(
        { kind: "rect", width: w, height: hgt },
        { x: 0.51, y: 0.49, rotation: (k * Math.PI) / 24 },
      );
      areas.push(solidArea([s], 60, 40));
    }
    for (const a of areas) expect(track(rel(a, w * hgt))).toBeLessThan(5e-3);
    expect((Math.max(...areas) - Math.min(...areas)) / (w * hgt)).toBeLessThan(5e-3);
  });

  it("aneinanderstoßende Formen: keine Fuge an der gemeinsamen Kante, Teile außerhalb zählen nicht", () => {
    // a: x 0,2…0,6371, b: x 0,6371…1,3 (ragt über den Rand), beide über die ganze Höhe.
    // Die gemeinsame Kante liegt nicht auf einer Zell- oder Teilzellgrenze. Vereinigung im Gebiet: 0,8.
    const xs = 0.6371;
    const a = shape({ kind: "rect", width: xs - 0.2, height: 2 }, { x: (xs + 0.2) / 2, y: 0.5 });
    const b = shape({ kind: "rect", width: 1.3 - xs, height: 2 }, { x: (xs + 1.3) / 2, y: 0.5 });
    expect(rel(solidArea([a, b], 64), 0.8)).toBeLessThan(1e-12);
    // gedreht (gemeinsame Kante schräg): weiterhin keine Fuge
    const c = shape({ kind: "rect", width: 1, height: 2 }, { x: 0.3, y: 0.5, rotation: 0.3 });
    const d = shape(
      { kind: "rect", width: 1, height: 2 },
      { x: 0.3 + Math.cos(0.3), y: 0.5 + Math.sin(0.3), rotation: 0.3 },
    );
    expect(rel(solidArea([c, d], 64), 1)).toBeLessThan(1e-12);
  });

  it("verdeckte Teile zählen einmal: obere Form über unterer", () => {
    // b liegt ganz auf a (beide achsparallel, Kanten nicht zellbündig) → Fläche = Fläche von a
    const a = shape({ kind: "rect", width: 0.413, height: 2 }, { x: 0.5, y: 0.5 });
    const b = shape({ kind: "rect", width: 0.2017, height: 2 }, { x: 0.43, y: 0.5 });
    expect(rel(solidArea([a, b], 64), 0.413)).toBeLessThan(1e-12);
  });

  it("Gesamtbilanz", () => {
    // Größter gemessener relativer Flächenfehler der Fälle oben (Ausgabe mit --silent=false)
    console.log(`größter relativer Flächenfehler (≥ 10 Zellen): ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(5e-3);
  });
});
