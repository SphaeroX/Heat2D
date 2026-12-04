// Task_40: Spiegelnde Reflexion, Heliostat und Photovoltaik im Sonnenlöser gegen die Orakel der Aufarbeitung
// (docs/research/Task_40-spiegel-heliostat.md, 4): Bildquelle am ebenen Spiegel (Leistung und Lage), Parabel
// konzentriert im Brennpunkt, Heliostat-Normale = Winkelhalbierende und trifft das Ziel, Photovoltaik
// entnimmt η·α, Bilanz < 1e-10 mit Mehrfachreflexion.
import { describe, expect, it } from "vitest";
import type { Material, SceneDocument, Shape } from "../../../../src/core/scene/types";
import { buildRadiationModel, type RadiationModel } from "../../../../src/sim/radiation/model";
import { heliostatNormal, sunDeposit } from "../../../../src/sim/sun/beam";
import { MAT, scene, shape } from "../raster/helpers";

const deg = Math.PI / 180;
const env = { type: "environment" as const };

function solid(name: string, alpha: number, extra: Partial<Material> = {}): Material {
  return { name, k: 1, rho: 1000, cp: 1000, phase: "solid", solarAbsorptance: alpha, ...extra };
}

const mats = {
  mirror: solid("Spiegel", 0, { solarSpecular: 1 }),
  mirror95: solid("Spiegel 95", 0.05, { solarSpecular: 1 }),
  black: solid("Schwarz", 1),
  black2: solid("Schwarz 2", 1),
  grey: solid("Grau", 0),
};

function sunScene(n: number, shapes: Shape[]): { doc: SceneDocument; model: RadiationModel } {
  const doc: SceneDocument = {
    ...scene({ domain: { width: 1, height: 1 }, grid: { nx: n, ny: n }, shapes }),
    materials: { ...(MAT as Record<string, Material>), ...mats },
    radiation: { boundary: { west: env, east: env, south: env, north: env } },
  };
  const model = buildRadiationModel(doc, { patchCells: 2, rays: 64 });
  if (!model) throw new Error("kein Modell");
  return { doc, model };
}

/** Summe und S-gewichteter Schwerpunkt der Zellen mit Mitte im Rechteck */
function region(m: RadiationModel, S: Float64Array, x0: number, x1: number, y0: number, y1: number) {
  let s = 0;
  let sy = 0;
  for (let j = 0; j < m.ny; j++)
    for (let i = 0; i < m.nx; i++) {
      const x = (i + 0.5) * m.dx;
      const y = (j + 0.5) * m.dy;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const v = S[j * m.nx + i] as number;
      s += v;
      sy += v * y;
    }
  return { sum: s, cy: sy / s };
}

const total = (r: ReturnType<typeof sunDeposit>) =>
  r.S.reduce((a, b) => a + b, 0) + r.transmittedOut + r.reflectedOut + r.electric;

describe("spiegelnde Reflexion", () => {
  it("ebener Spiegel, um 22,5° gekippt, Sonne senkrecht: Bildquelle unter 45° trifft das Ziel mit L·cos 22,5°", () => {
    const L = 0.2;
    const h = 0.004;
    const th = -22.5 * deg;
    const mirror = shape(
      { kind: "rect", width: L, height: h },
      { x: 0.3, y: 0.2, rotation: th },
      { material: "mirror" },
    );
    const target = shape(
      { kind: "rect", width: 0.04, height: 0.7 },
      { x: 0.85, y: 0.6 },
      { material: "black" },
    );
    const { doc, model } = sunScene(200, [mirror, target]);
    const r = sunDeposit(doc, model, 90 * deg);
    expect(Math.abs(r.inflow - total(r)) / r.inflow).toBeLessThan(1e-10);
    const all = region(model, r.S, 0.83, 0.87, 0.25, 0.95);
    // direkt auf die Oberseite 0,04, gespiegelt die Projektion des Spiegels
    expect(Math.abs(all.sum - (0.04 + L * Math.cos(th))) / (0.04 + L * Math.cos(th))).toBeLessThan(1e-6);
    // Lage: Mittel der Bildstrahlen auf der Zielfläche x = 0,83
    const n = [-Math.sin(th), Math.cos(th)];
    let my = 0;
    const K = 1000;
    for (let k = 0; k < K; k++) {
      const u = ((k + 0.5) / K - 0.5) * L;
      const x0 = 0.3 + u * Math.cos(th) + (h / 2) * (n[0] as number);
      const y0 = 0.2 + u * Math.sin(th) + (h / 2) * (n[1] as number);
      my += (y0 + (0.83 - x0)) / K;
    }
    const refl = region(model, r.S, 0.83, 0.87, 0.25, 0.93);
    expect(Math.abs(refl.cy - my)).toBeLessThan(0.005);
  });

  it("Parabelrinne konzentriert senkrechtes Licht im Brennpunkt (> 95 % der gespiegelten Leistung)", () => {
    const f = 0.25;
    const y0 = 0.1;
    const a = 0.35;
    const N = 70;
    const inner: [number, number][] = [];
    for (let k = 0; k <= N; k++) {
      const x = -a + (2 * a * k) / N;
      inner.push([x, y0 + (x * x) / (4 * f)]);
    }
    const outer = inner.map(([x, y]) => [x, y - 0.01] as [number, number]);
    const pts = [...outer, ...inner.reverse()];
    const trough = shape({ kind: "polygon", points: pts }, { x: 0.5, y: 0 }, { material: "mirror95" });
    const tube = shape(
      { kind: "ellipse", width: 0.04, height: 0.04 },
      { x: 0.5, y: y0 + f },
      { material: "black" },
    );
    const { doc, model } = sunScene(200, [trough, tube]);
    const r = sunDeposit(doc, model, 90 * deg);
    expect(Math.abs(r.inflow - total(r)) / r.inflow).toBeLessThan(1e-10);
    const got = region(model, r.S, 0.47, 0.53, y0 + f - 0.03, y0 + f + 0.03).sum;
    const direct = 0.04;
    const mirrored = 0.95 * (2 * a - 0.04);
    expect(got - direct).toBeGreaterThan(0.95 * mirrored);
  });

  it("zwei parallele Spiegel (Mehrfachreflexion): Bilanz < 1e-10", () => {
    const m1 = shape(
      { kind: "rect", width: 0.02, height: 0.6 },
      { x: 0.3, y: 0.5 },
      { material: "mirror95" },
    );
    const m2 = shape(
      { kind: "rect", width: 0.02, height: 0.6 },
      { x: 0.7, y: 0.5 },
      { material: "mirror95" },
    );
    const floor = shape(
      { kind: "rect", width: 1, height: 0.05 },
      { x: 0.5, y: 0.025 },
      { material: "black" },
    );
    const { doc, model } = sunScene(100, [m1, m2, floor]);
    for (const b of [70, 80, 89]) {
      const r = sunDeposit(doc, model, b * deg);
      expect(Math.abs(r.inflow - total(r)) / r.inflow).toBeLessThan(1e-10);
    }
  });

  it("ohne solarSpecular unverändert (diffus): gleicher Spiegel ohne Feld legt nichts aufs Ziel", () => {
    const plain = shape(
      { kind: "rect", width: 0.2, height: 0.004 },
      { x: 0.3, y: 0.2, rotation: -22.5 * deg },
      { material: "grey" },
    );
    const target = shape(
      { kind: "rect", width: 0.04, height: 0.7 },
      { x: 0.85, y: 0.6 },
      { material: "black" },
    );
    const doc0 = sunScene(100, [plain, target]);
    const r = sunDeposit(doc0.doc, doc0.model, 90 * deg);
    expect(r.electric).toBe(0);
    // nur diffus über Sichtfaktoren: deutlich weniger als die gespiegelte Projektion
    expect(region(doc0.model, r.S, 0.83, 0.87, 0.25, 0.93).sum).toBeLessThan(0.1);
  });
});

describe("Heliostat", () => {
  it("Normale = Winkelhalbierende von Sonne und Ziel", () => {
    for (const [b, tx, ty] of [
      [60, 0.9, 0.8],
      [30, 0.1, 0.9],
      [120, 0.5, 0.95],
    ] as const) {
      const n = heliostatNormal(b * deg, 0.4, 0.2, tx, ty);
      const s = [Math.cos(b * deg), Math.sin(b * deg)];
      const L = Math.hypot(tx - 0.4, ty - 0.2);
      const t = [(tx - 0.4) / L, (ty - 0.2) / L];
      const cs = n[0] * (s[0] as number) + n[1] * (s[1] as number);
      const ct = n[0] * (t[0] as number) + n[1] * (t[1] as number);
      expect(Math.hypot(n[0], n[1])).toBeCloseTo(1, 14);
      expect(cs).toBeCloseTo(ct, 14);
      expect(cs).toBeGreaterThan(0);
    }
  });

  it("Heliostat lenkt die Sonne bei jedem Stand auf das Ziel", () => {
    const L = 0.1;
    const helio = shape(
      { kind: "rect", width: L, height: 0.004 },
      { x: 0.5, y: 0.15 },
      { material: "mirror", heliostat: { x: 0.1, y: 0.75 } },
    );
    const target = shape(
      { kind: "ellipse", width: 0.12, height: 0.12 },
      { x: 0.1, y: 0.75 },
      { material: "black" },
    );
    // Ziel seitlich, damit es den Spiegel bei keinem Sonnenstand abschattet
    const { doc, model } = sunScene(200, [helio, target]);
    for (const b of [50, 75, 100]) {
      const r = sunDeposit(doc, model, b * deg);
      expect(Math.abs(r.inflow - total(r)) / r.inflow).toBeLessThan(1e-10);
      const got = region(model, r.S, 0.03, 0.17, 0.68, 0.82).sum;
      // direkt: Durchmesser 0,12; gespiegelt: Projektion der Spiegelfläche auf die Sonnenrichtung
      const direct = 0.12;
      const proj = L * Math.abs(Math.sin(b * deg));
      expect(got - direct).toBeGreaterThan(0.8 * proj);
    }
  });
});

describe("Photovoltaik", () => {
  it("schwarze Platte, η = 0,2: Wärme 0,8·w, elektrisch 0,2·w, Bilanz exakt", () => {
    const w = 0.4;
    const pv = shape(
      { kind: "rect", width: w, height: 0.02 },
      { x: 0.5, y: 0.3 },
      { material: "black", photovoltaic: { efficiency: 0.2 } },
    );
    const { doc, model } = sunScene(100, [pv]);
    const r = sunDeposit(doc, model, 90 * deg);
    expect(Math.abs(r.inflow - total(r)) / r.inflow).toBeLessThan(1e-10);
    expect(r.electric).toBeCloseTo(0.2 * w, 10);
    expect(r.S.reduce((a, b) => a + b, 0)).toBeCloseTo(0.8 * w, 10);
  });
});
