// Task_41: Verschatter im Sonnenlöser gegen die Orakel der Aufarbeitung (docs/research/Task_41-verschatter.md, 3):
// Schattenlänge b + h/tan β und fehlende Leistung b sin β + h cos β, lineare Skalierung mit 1 − τ, Durchzug einer
// Wolke mit analytischen Zeitpunkten (Wiedereintritt), Verschatter außerhalb des Gebiets, Bilanz < 1e-10.
import { describe, expect, it } from "vitest";
import { shadesAt } from "../../../../src/core/scene/shades";
import type { Material, SceneDocument, Shape, SunShade } from "../../../../src/core/scene/types";
import { buildRadiationModel, type RadiationModel } from "../../../../src/sim/radiation/model";
import { sunDeposit } from "../../../../src/sim/sun/beam";
import { MAT, scene, shape } from "../raster/helpers";

const deg = Math.PI / 180;
const env = { type: "environment" as const };
const black: Material = { name: "Schwarz", k: 1, rho: 1000, cp: 1000, phase: "solid", solarAbsorptance: 1 };
const mirror: Material = { ...black, name: "Spiegel", solarAbsorptance: 0.1, solarSpecular: 1 };

function sunScene(shapes: Shape[], shades?: SunShade[]): { doc: SceneDocument; model: RadiationModel } {
  const doc: SceneDocument = {
    ...scene({ domain: { width: 1, height: 1 }, grid: { nx: 100, ny: 100 }, shapes }),
    materials: { ...(MAT as Record<string, Material>), black, mirror },
    radiation: { boundary: { west: env, east: env, south: env, north: env } },
    ...(shades ? { sunShades: shades } : {}),
  };
  const model = buildRadiationModel(doc, { patchCells: 2, rays: 32 });
  if (!model) throw new Error("kein Modell");
  return { doc, model };
}

const ground = shape({ kind: "rect", width: 1, height: 0.05 }, { x: 0.5, y: 0.025 }, { material: "black" });
const sumIn = (m: RadiationModel, S: Float64Array, x0: number, x1: number, y0: number, y1: number) => {
  let s = 0;
  for (let j = 0; j < m.ny; j++)
    for (let i = 0; i < m.nx; i++) {
      const x = (i + 0.5) * m.dx;
      const y = (j + 0.5) * m.dy;
      if (x > x0 && x < x1 && y > y0 && y < y1) s += S[j * m.nx + i] as number;
    }
  return s;
};
const total = (r: ReturnType<typeof sunDeposit>) =>
  r.S.reduce((a, b) => a + b, 0) + r.transmittedOut + r.reflectedOut + r.electric + r.shaded;

const box = (tau: number, x = 0.4, y = 0.5, b = 0.1, h = 0.2): SunShade => ({
  id: "V1",
  name: "V1",
  kind: "custom",
  x,
  y,
  width: b,
  height: h,
  transmittance: tau,
});

describe("Schatten eines Verschatters", () => {
  it("undurchsichtig: Schatten von b + h/tan β, fehlende Leistung b sin β + h cos β", () => {
    const beta = 60 * deg;
    const free = sunScene([ground]);
    const r0 = sunDeposit(free.doc, free.model, beta);
    const { doc, model } = sunScene([ground], [box(0)]);
    const r = sunDeposit(doc, model, beta);
    expect(r0.shaded).toBe(0);
    const g0 = sumIn(free.model, r0.S, 0, 1, 0, 0.05);
    const g = sumIn(model, r.S, 0, 1, 0, 0.05);
    expect(g0 - g).toBeCloseTo(0.1 * Math.sin(beta) + 0.2 * Math.cos(beta), 10);
    expect(r.shaded).toBeCloseTo(0.1 * Math.sin(beta) + 0.2 * Math.cos(beta), 10);
    // Schattenkanten auf dem Boden (y = 0,05): x = x_c − (y_c − 0,05)/tan β der Ecken
    const xs = [
      [0.35, 0.4],
      [0.45, 0.4],
      [0.45, 0.6],
      [0.35, 0.6],
    ].map(([x, y]) => (x as number) - ((y as number) - 0.05) / Math.tan(beta));
    const a = Math.min(...xs);
    const b = Math.max(...xs);
    expect(b - a).toBeCloseTo(0.1 + 0.2 / Math.tan(beta), 12);
    const full = 0.01 * Math.sin(beta);
    for (let i = 0; i < 100; i++) {
      const x0 = i * 0.01;
      const x1 = x0 + 0.01;
      const v = r.S[4 * 100 + i] as number;
      if (x0 >= a && x1 <= b) expect(v).toBeCloseTo(0, 12);
      else if (x1 <= a || (x0 >= b && x1 < 0.99)) expect(v).toBeCloseTo(full, 12);
    }
    expect(Math.abs(r.inflow - total(r)) / r.inflow).toBeLessThan(1e-10);
  });

  it("Durchlässigkeit skaliert die fehlende Leistung linear mit 1 − τ", () => {
    const beta = 60 * deg;
    const free = sunScene([ground]);
    const g0 = sumIn(free.model, sunDeposit(free.doc, free.model, beta).S, 0, 1, 0, 0.05);
    const opaque = 0.1 * Math.sin(beta) + 0.2 * Math.cos(beta);
    for (const tau of [0.25, 0.5, 0.9]) {
      const { doc, model } = sunScene([ground], [box(tau)]);
      const r = sunDeposit(doc, model, beta);
      expect(g0 - sumIn(model, r.S, 0, 1, 0, 0.05)).toBeCloseTo((1 - tau) * opaque, 10);
    }
  });

  it("Verschatter oberhalb des Gebiets wirkt (Strahl bis zur Sonne verlängert)", () => {
    const free = sunScene([ground]);
    const g0 = sumIn(free.model, sunDeposit(free.doc, free.model, 90 * deg).S, 0, 1, 0, 0.05);
    const { doc, model } = sunScene([ground], [box(0.5, 0.5, 1.3, 0.2, 0.1)]);
    const r = sunDeposit(doc, model, 90 * deg);
    expect(g0 - sumIn(model, r.S, 0, 1, 0, 0.05)).toBeCloseTo(0.5 * 0.2, 10);
  });

  it("Bilanz < 1e-10 mit Verschattern, Ellipsen und Spiegel bei mehreren Sonnenständen", () => {
    const m = shape(
      { kind: "rect", width: 0.2, height: 0.02 },
      { x: 0.7, y: 0.3, rotation: 0.3 },
      { material: "mirror" },
    );
    const shades: SunShade[] = [
      { ...box(0.3), kind: "cloud", x: 0.3, y: 0.8, width: 0.3, height: 0.1 },
      { ...box(0.6), id: "V2", name: "V2", kind: "tree", x: 0.2, y: 0.3, width: 0.15, height: 0.2 },
      { ...box(0), id: "V3", name: "V3", x: 0.6, y: 0.6 },
    ];
    const { doc, model } = sunScene([ground, m], shades);
    for (const b of [25, 60, 90, 135]) {
      const r = sunDeposit(doc, model, b * deg);
      expect(Math.abs(r.inflow - total(r)) / r.inflow).toBeLessThan(1e-10);
      expect(r.shaded).toBeGreaterThan(0);
    }
  });
});

describe("Durchzug einer Wolke", () => {
  it("absorbierte Leistung der Platte L − (1 − τ)·Überlappung zu analytischen Zeitpunkten", () => {
    const plate = shape(
      { kind: "rect", width: 0.4, height: 0.05 },
      { x: 0.5, y: 0.025 },
      { material: "black" },
    );
    const cloud: SunShade = { ...box(0.2, 0, 0.8, 0.2, 0.05), velocity: { x: 0.1, y: 0 } };
    const { doc, model } = sunScene([plate], [cloud]);
    const overlap = (xc: number) => Math.max(0, Math.min(xc + 0.1, 0.7) - Math.max(xc - 0.1, 0.3));
    // Lage: −0,1 + mod(0,1 t + 0,1; 1,2)
    for (const [t, xc] of [
      [0, 0],
      [3, 0.3],
      [5, 0.5],
      [6.5, 0.65],
      [11, -0.1],
      [15, 0.3],
    ] as const) {
      const r = sunDeposit(shadesAt(doc, t), model, 90 * deg);
      const got = sumIn(model, r.S, 0.29, 0.71, 0, 0.05);
      expect(got, `t = ${t}`).toBeCloseTo(0.4 - 0.8 * overlap(xc), 10);
    }
  });
});
