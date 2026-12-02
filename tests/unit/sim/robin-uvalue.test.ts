import { describe, expect, it } from "vitest";
import { libraryMaterial, toSceneMaterial } from "../../../src/core/materials/library";
import type { SceneDocument, Shape } from "../../../src/core/scene/types";
import { sceneDepth } from "../../../src/core/scene/types";
import { parseQuantity, toUnit } from "../../../src/core/units/units";
import { assembleProblem } from "../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import { powerTerms } from "../../../src/sim/ref/energy";
import { solveSteady } from "../../../src/sim/ref/implicit";

// Task_08: mehrschichtige Wand aus Bibliotheksmaterialien mit Übergangskoeffizienten (Robin) beidseitig,
// über den ganzen Szenenpfad (Dokument → Rasterung → f64-Referenzlöser, stationär). Orakel: U-Wert
// U = 1/(1/h_i + Σ d/λ + 1/h_e), Wärmestromdichte q = U·(T_i − T_e) (Incropera, Kap. 3.1, Reihenschaltung).

function mat(id: string) {
  const m = libraryMaterial(id);
  if (!m) throw new Error(`${id} fehlt in der Bibliothek`);
  return m;
}

function layerShape(id: string, x0: number, x1: number, H: number, material: string): Shape {
  return {
    id,
    name: id,
    geometry: { kind: "rect", width: x1 - x0, height: 2 * H },
    transform: { x: (x0 + x1) / 2, y: H / 2, rotation: 0 },
    material,
    role: { kind: "none" },
  };
}

/** Wand in x: Schichten [Material, Dicke m], west innen (h_i, T_i), ost außen (h_e, T_e). */
function wallScene(layers: [string, number][], hi: number, he: number, Ti: number, Te: number, nx: number) {
  const L = layers.reduce((s, [, d]) => s + d, 0);
  const H = L / 4;
  const materials: SceneDocument["materials"] = {};
  for (const [id] of layers) materials[id] = toSceneMaterial(mat(id), "de");
  const shapes: Shape[] = [];
  let x = 0;
  layers.forEach(([id, d], i) => {
    shapes.push(layerShape(`s${i}`, x, x + d, H, id));
    x += d;
  });
  const doc: SceneDocument = {
    name: "Wand",
    domain: { width: L, height: H },
    grid: { nx, ny: 3 },
    initialTemperature: 283.15,
    background: { material: layers[0]?.[0] as string },
    boundary: {
      west: { type: "robin", h: hi, Tinf: Ti },
      east: { type: "robin", h: he, Tinf: Te },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials,
    shapes,
  };
  return { doc, L, H };
}

function uValue(layers: [string, number][], hi: number, he: number): number {
  return 1 / (1 / hi + layers.reduce((s, [id, d]) => s + d / mat(id).k, 0) + 1 / he);
}

function solve(doc: SceneDocument) {
  const { problem } = assembleProblem(doc, rasterizeScene(doc));
  const c = buildCoefficients(problem);
  const { T } = solveSteady(c, { tol: 1e-14 });
  return powerTerms(c, T);
}

describe("Robin-Rand: 1D-Wand gegen den analytischen U-Wert-Fluss", () => {
  // Innenputz, Ziegel, EPS-Dämmung, Kalkzementputz außen; R_si = 0,13, R_se = 0,04 m²K/W
  const layers: [string, number][] = [
    ["lime-cement-plaster", 0.015],
    ["clay-brick", 0.24],
    ["eps", 0.12],
    ["lime-cement-plaster", 0.02],
  ];
  const hi = 1 / 0.13;
  const he = 1 / 0.04;

  it("Schichtgrenzen auf Zellkanten: q = U·ΔT (rel. < 1e-9), Fluss rein = Fluss raus", () => {
    const { doc, H } = wallScene(layers, hi, he, 293.15, 263.15, 79); // Zellweite 5 mm
    const p = solve(doc);
    const q = uValue(layers, hi, he) * 30;
    expect(Math.abs(p.west / H / q - 1)).toBeLessThan(1e-9);
    expect(Math.abs(p.east / H / -q - 1)).toBeLessThan(1e-9);
  });

  it("Schichtgrenzen mitten in Zellen (Teilzellen-Mischung): ebenfalls exakt (rel. < 1e-9)", () => {
    for (const nx of [37, 64, 101]) {
      const { doc, H } = wallScene(layers, hi, he, 293.15, 263.15, nx);
      const q = uValue(layers, hi, he) * 30;
      expect(Math.abs(solve(doc).west / H / q - 1), `nx = ${nx}`).toBeLessThan(1e-9);
    }
  });

  it("verschiedene h-Werte bis h → 0 (adiabat) und großes h (≈ Dirichlet)", () => {
    for (const [a, b] of [
      [2, 8],
      [25, 25],
      [1e4, 0.5],
    ] as const) {
      const { doc, H } = wallScene(layers, a, b, 300, 280, 79);
      const q = uValue(layers, a, b) * 20;
      expect(Math.abs(solve(doc).west / H / q - 1), `h = ${a}/${b}`).toBeLessThan(1e-9);
    }
    const { doc } = wallScene(layers, hi, 0, 300, 280, 79);
    expect(Math.abs(solve(doc).west)).toBeLessThan(1e-9);
  });

  it("Eingaben in Anzeigeeinheiten und Wandstück mit Tiefe: Leistung in W = q·H·Tiefe", () => {
    const hIn = parseQuantity("7,7 W/(m²·K)", "heatTransferCoefficient", "de") as number;
    const hOut = parseQuantity("25 W/(m²·K)", "heatTransferCoefficient", "de") as number;
    const Ti = parseQuantity("20 °C", "temperature", "de") as number;
    const Te = parseQuantity("−10 °C", "temperature", "de") as number;
    const { doc, H } = wallScene(layers, hIn, hOut, Ti, Te, 79);
    const withDepth = { ...doc, depth: 2.5 };
    const p = solve(withDepth);
    const qWm = p.west; // W je Meter Tiefe
    const watts = toUnit(qWm, "power", "W", { depth: sceneDepth(withDepth) });
    expect(Math.abs(watts / (uValue(layers, hIn, hOut) * 30 * H * 2.5) - 1)).toBeLessThan(1e-9);
  });
});
