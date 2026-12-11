// Task_55: Modell des Dialogs „Optimieren“ – Auswahl der Stellgrößen aus der Szene (nur passende Ziele), Vorschlag
// der Grenzen ± um den aktuellen Wert (im Gebiet bzw. > 0), Zielgrößen aus Feld/Körpern/Sensoren, Verlaufsgraph
// (Zielwert je Auswertung, bester bisher als Treppe), Antwortkurve und -karte der Studie.
import { describe, expect, it } from "vitest";
import type { OptimizeEntry } from "../../../src/api/optimize-run";
import type { SceneDocument } from "../../../src/core/scene/types";
import {
  historyPlot,
  objectiveChoices,
  responseCurve,
  responseMap,
  suggestRange,
  targetChoices,
} from "../../../src/ui/optimize-view";
import { scene, shape } from "../sim/raster/helpers";

function doc(): SceneDocument {
  return scene({
    domain: { width: 0.2, height: 0.1 },
    grid: { nx: 40, ny: 20 },
    shapes: [
      shape({ kind: "rect", width: 0.04, height: 0.02 }, { x: 0.05, y: 0.05 }, { id: "a", name: "Block" }),
      shape(
        { kind: "rect", width: 0.01, height: 0.01 },
        { x: 0.15, y: 0.05 },
        {
          id: "h",
          name: "Heizer",
          role: { kind: "heater", power: 10 },
          locked: { position: true },
        },
      ),
    ],
    boundary: {
      west: { type: "dirichlet", T: 300 },
      east: { type: "robin", h: 10, Tinf: 290 },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    sensors: [{ id: "T1", name: "Mitte", kind: "thermometer", x: 0.1, y: 0.05 }],
  });
}

const entry = (
  n: number,
  x: number[],
  value: number | null,
  best: number,
  invalid = false,
): OptimizeEntry => ({
  n,
  x,
  value,
  constraints: [],
  feasible: !invalid,
  invalid,
  level: "ok",
  phase: "scan",
  bestSoFar: best,
});

describe("Auswahl der Stellgrößen", () => {
  it("je Form passende Ziele; gesperrte Lage fehlt; Ränder und Materialwerte", () => {
    const keys = targetChoices(doc()).map((c) => c.id);
    expect(keys).toContain("x:a");
    expect(keys).toContain("width:a");
    expect(keys).toContain("material:a");
    expect(keys).not.toContain("power:a");
    expect(keys).toContain("power:h");
    expect(keys).not.toContain("x:h"); // Lage gesperrt
    expect(keys).toContain("rotation:h");
    expect(keys).toContain("boundary:west:T");
    expect(keys).toContain("boundary:east:h");
    expect(keys).toContain("boundary:east:Tinf");
    expect(keys).not.toContain("boundary:south:h");
    expect(keys).toContain("materialValue:copper:k");
    const mat = targetChoices(doc()).find((c) => c.id === "material:a");
    expect(mat?.binding).toEqual({ kind: "material", shapes: ["a"], options: Object.keys(doc().materials) });
  });
  it("Vorschlag der Grenzen um den aktuellen Wert", () => {
    const d = doc();
    expect(suggestRange(d, { kind: "x", shapes: ["a"] })).toEqual({ lo: 0, hi: 0.1 }); // ±25 % Gebiet, im Gebiet
    const w = suggestRange(d, { kind: "width", shape: "a" });
    expect(w.lo).toBeCloseTo(0.02, 12);
    expect(w.hi).toBeCloseTo(0.06, 12);
    expect(suggestRange(d, { kind: "power", shape: "h" })).toEqual({ lo: 5, hi: 15 });
    expect(suggestRange(d, { kind: "boundary", side: "west", field: "T" })).toEqual({ lo: 280, hi: 320 });
    expect(suggestRange(d, { kind: "rotation", shape: "a" })).toEqual({ lo: -Math.PI / 4, hi: Math.PI / 4 });
    expect(suggestRange(d, { kind: "scale", shape: "a" })).toEqual({ lo: 0.5, hi: 1.5 });
  });
});

describe("Zielgrößen", () => {
  it("Feld, Körper, Sensoren und Bilanz als Zeilen der Vergleichstabelle", () => {
    const keys = objectiveChoices(doc()).map((c) => c.key);
    expect(keys.slice(0, 3)).toEqual(["field.max", "field.mean", "field.min"]);
    expect(keys).toContain("body.a.max");
    expect(keys).toContain("body.h.mean");
    expect(keys).toContain("sensor.T1");
    expect(keys).toContain("balance.relError");
  });
});

describe("Verlaufsgraph", () => {
  it("Punkte je Auswertung, bester bisher als Treppe, ungültige unten markiert", () => {
    const p = historyPlot(
      [entry(1, [0], 5, 1), entry(2, [1], 3, 2), entry(3, [2], null, 2, true), entry(4, [3], 4, 2)],
      {
        width: 100,
        height: 50,
        sense: "min",
      },
    );
    expect(p.range).toEqual([3, 5]);
    expect(p.points.map((q) => [q.n, q.x, q.y, q.invalid])).toEqual([
      [1, 0, 0, false],
      [2, 100 / 3, 50, false],
      [3, 200 / 3, 50, true],
      [4, 100, 25, false],
    ]);
    // Treppe: 5 bis Auswertung 2, dann 3
    expect(p.best).toBe("M0 0H33.33V50H100");
  });
  it("Richtung max: größer ist oben", () => {
    const p = historyPlot([entry(1, [0], 1, 1), entry(2, [0], 2, 2)], {
      width: 10,
      height: 10,
      sense: "max",
    });
    expect(p.points.map((q) => q.y)).toEqual([10, 0]);
  });
});

describe("Antwortkurve und -karte der Studie", () => {
  it("1 Größe: Punkte nach x sortiert", () => {
    const c = responseCurve([entry(1, [0.2], 2, 1), entry(2, [0], 1, 2), entry(3, [0.1], 3, 3)], 0, {
      width: 10,
      height: 10,
    });
    expect(c.points.map((q) => [q.x, q.y])).toEqual([
      [0, 10],
      [5, 0],
      [10, 5],
    ]);
    expect(c.path).toBe("M0 10L5 0L10 5");
  });
  it("2 Größen: Zellen je Stufenkombination, Wert 0…1, Lücken für ungültige", () => {
    const m = responseMap(
      [
        entry(1, [0, 0], 1, 1),
        entry(2, [0, 1], 2, 1),
        entry(3, [1, 0], 3, 1),
        entry(4, [1, 1], null, 1, true),
      ],
      [0, 1],
    );
    expect(m.xs).toEqual([0, 1]);
    expect(m.ys).toEqual([0, 1]);
    expect(m.cells).toEqual([
      { i: 0, j: 0, t: 0, n: 1 },
      { i: 0, j: 1, t: 0.5, n: 2 },
      { i: 1, j: 0, t: 1, n: 3 },
      { i: 1, j: 1, t: null, n: 4 },
    ]);
  });
});
