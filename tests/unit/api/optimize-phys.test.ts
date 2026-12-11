// Task_55: physikalische Orakel des Optimierers (Aufarbeitung, Abschnitt 10.2) – über die ganze Kette
// optimize.run → Bindung → case.run (stationär, „Genau“) am kopflosen f64-Rechenkern → Kennwert der
// Vergleichstabelle. Orakel sind analytische Lösungen (eindimensionale Wand bzw. Stab mit Quelle, Fourier-Reihe im
// Rechteck), nie die eigene Ausgabe. Budgets und Toleranzen aus der Aufarbeitung (gemessen × 1,5 Reserve).
// Die Szenen der Aufarbeitung sind quasi-eindimensional bzw. grob (Körper 0,8–4 Zellen über die schmalste
// Ausdehnung); im Modus „Genau“ steht die Genauigkeitsampel dort auf Rot (Kriterium Auflösung). Gerechnet wird
// deshalb mit „trotzdem werten“ (countRed) – die Orakelwerte und Toleranzen bleiben unverändert; der
// Standard (rote Ampel zählt nicht) ist im letzten Test belegt.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import type { OptimizeState } from "../../../src/api/optimize-run";
import type { Material, SceneDocument } from "../../../src/core/scene/types";

const mat = (name: string, k: number): Material => ({ name, k, rho: 1000, cp: 1000, phase: "solid" });
const adiabatic = { type: "adiabatic" } as const;

async function run(
  doc: SceneDocument,
  params: Record<string, unknown>,
  countRed = true,
): Promise<OptimizeState> {
  const host = new HeadlessHost(doc);
  const api = new HeatApi(host);
  host.attach(api);
  await host.ready();
  expect(await api.call("case.setRunSettings", { kind: "steady", mode: "accurate" })).toMatchObject({
    ok: true,
  });
  const r = await api.call("optimize.run", { countRed, ...params });
  expect(r, JSON.stringify(r).slice(0, 400)).toMatchObject({ ok: true });
  return (r as { value: OptimizeState }).value;
}
const bestOf = (s: OptimizeState) =>
  s.evaluations.find((e) => e.n === s.best) as OptimizeState["evaluations"][number];

// ------------------------------------------------------------------ A: Dämmdicke für einen Soll-Wärmestrom
// ebene Wand: Q(d) = ΔT·H / ((W − d)/k₁ + d/k₂ + 1/h); Q = 1 W/m ⇔ d* = (ΔT·H/Q − W/k₁ − 1/h)/(1/k₂ − 1/k₁)
const A = { W: 0.3, H: 0.1, k1: 1.0, k2: 0.04, Tw: 293.15, h: 25, Tinf: 263.15 };
const sceneA = (): SceneDocument => ({
  name: "A",
  domain: { width: A.W, height: A.H },
  grid: { nx: 60, ny: 4 },
  initialTemperature: 283.15,
  background: { material: "wand" },
  boundary: {
    west: { type: "dirichlet", T: A.Tw },
    east: { type: "robin", h: A.h, Tinf: A.Tinf },
    south: adiabatic,
    north: adiabatic,
  },
  materials: { wand: mat("Wand", A.k1), daemm: mat("Dämmung", A.k2) },
  shapes: [
    {
      id: "D",
      name: "Dämmung",
      geometry: { kind: "rect", width: 0.05, height: 2 * A.H },
      transform: { x: A.W / 2, y: A.H / 2, rotation: 0 },
      material: "daemm",
      role: { kind: "none" },
    },
  ],
  sensors: [{ id: "Q1", name: "Q", kind: "heatFlux", x: 0.02, y: A.H / 2, length: A.H, angle: 0 }],
});

// ------------------------------------------------------------------ B: Lage einer Quelle zwischen zwei Robin-Rändern
// Stab mit Linienquelle der Breite w an s: T_max(s) und T_mean(s) analytisch (Aufarbeitung, Abschnitt 10.2)
const B = { L: 0.2, H: 0.05, k: 1, w: 0.01, P: 10, h1: 10, h2: 50, Tinf: 293.15 };
const sceneB = (): SceneDocument => ({
  name: "B",
  domain: { width: B.L, height: B.H },
  grid: { nx: 80, ny: 4 },
  initialTemperature: B.Tinf,
  background: { material: "a" },
  boundary: {
    west: { type: "robin", h: B.h1, Tinf: B.Tinf },
    east: { type: "robin", h: B.h2, Tinf: B.Tinf },
    south: adiabatic,
    north: adiabatic,
  },
  materials: { a: mat("A", B.k) },
  shapes: [
    {
      id: "Hz",
      name: "Heizer",
      geometry: { kind: "rect", width: B.w, height: 2 * B.H },
      transform: { x: 0.15, y: B.H / 2, rotation: 0 },
      material: "a",
      role: { kind: "heater", power: B.P },
    },
  ],
  sensors: [],
});
const RB = B.L / B.k + 1 / B.h1 + 1 / B.h2;
const maxB = (s: number) => {
  const R1 = 1 / B.h1 + s / B.k;
  return B.Tinf + (B.P / B.H) * ((R1 * (RB - R1)) / RB) * (1 - B.w / (2 * B.k * RB));
};
const meanB = (s: number) => {
  const c = (B.L * (1 + (B.h2 * B.L) / (2 * B.k))) / (B.k * (1 + B.h2 / B.h1) + B.h2 * B.L);
  const v = (B.k * c) / B.h1 + c * s - (s * s) / (2 * B.k);
  return B.Tinf + (B.P / B.H / B.L) * (v - (B.w * B.w) / (24 * B.k));
};

// ------------------------------------------------------------------ C: Lage (x, y) einer Quelle im Rechteck
// vier Dirichlet-Ränder: T_mean(x, y) − T₀ = P/(a·b) · (v(x, y) − w²/(24k)), v aus der Doppel-Fourier-Reihe;
// Maximum in der Mitte
const C = { a: 0.12, b: 0.08, k: 1, w: 0.01, P: 20, T0: 293.15 };
const sceneC = (): SceneDocument => ({
  name: "C",
  domain: { width: C.a, height: C.b },
  grid: { nx: 48, ny: 32 },
  initialTemperature: C.T0,
  background: { material: "a" },
  boundary: {
    west: { type: "dirichlet", T: C.T0 },
    east: { type: "dirichlet", T: C.T0 },
    south: { type: "dirichlet", T: C.T0 },
    north: { type: "dirichlet", T: C.T0 },
  },
  materials: { a: mat("A", C.k) },
  shapes: [
    {
      id: "Hz",
      name: "Heizer",
      geometry: { kind: "rect", width: C.w, height: C.w },
      transform: { x: 0.03, y: 0.06, rotation: 0 },
      material: "a",
      role: { kind: "heater", power: C.P },
    },
  ],
  sensors: [],
});
function meanC(x: number, y: number): number {
  let s = 0;
  for (let m = 1; m < 400; m += 2)
    for (let n = 1; n < 400; n += 2)
      s +=
        (Math.sin((m * Math.PI * x) / C.a) * Math.sin((n * Math.PI * y) / C.b)) /
        (m * n * ((m * m) / (C.a * C.a) + (n * n) / (C.b * C.b)));
  const v = (16 / (Math.PI ** 4 * C.k)) * s;
  // endliche Quellenbreite: Korrektur −w²/(24k) wie in der Aufarbeitung
  return C.T0 + (C.P / (C.a * C.b)) * (v - (C.w * C.w) / (24 * C.k));
}

const xB = { target: { kind: "x", shapes: ["Hz"] }, lo: 0.02, hi: 0.18 };

describe("Orakel A: Dämmdicke trifft den Soll-Wärmestrom", () => {
  it("d* = 0,110833 m auf 1,25 mm, |Q − 1 W/m| ≤ 0,015, ≤ 20 Auswertungen", async () => {
    const dStar = ((A.Tw - A.Tinf) * A.H - A.W / A.k1 - 1 / A.h) / (1 / A.k2 - 1 / A.k1);
    expect(dStar).toBeCloseTo(0.110833, 6);
    const s = await run(sceneA(), {
      variables: [{ target: { kind: "width", shape: "D" }, lo: 0.02, hi: 0.25 }],
      objective: { key: "sensor.Q1", sense: "target", target: 1.0 },
      budget: 20,
    });
    expect(s.variables[0]?.steps).toBe(184);
    expect(s.evaluations.length).toBeLessThanOrEqual(20);
    const b = bestOf(s);
    expect(Math.abs((b.x[0] as number) - dStar)).toBeLessThanOrEqual(0.00125);
    expect(Math.abs((b.value as number) - 1)).toBeLessThanOrEqual(0.015);
  });
});

describe("Orakel B: Lage der Quelle zwischen zwei Robin-Rändern", () => {
  it("field.mean maximal: s* = 0,075 m auf 1,25 mm, Wert T∞ + 10,3083 K ± 0,005 K, ≤ 20", async () => {
    expect(meanB(0.075) - B.Tinf).toBeCloseTo(10.3083, 4);
    const s = await run(sceneB(), {
      variables: [xB],
      objective: { key: "field.mean", sense: "max" },
      budget: 20,
    });
    expect(s.variables[0]?.steps).toBe(256);
    const b = bestOf(s);
    expect(s.evaluations.length).toBeLessThanOrEqual(20);
    expect(Math.abs((b.x[0] as number) - 0.075)).toBeLessThanOrEqual(0.00125);
    expect(Math.abs((b.value as number) - meanB(0.075))).toBeLessThanOrEqual(0.005);
  });
  it("field.max maximal: s* = 0,060 m auf 2,5 mm, Wert T∞ + 15,75 K ± 0,02 K, ≤ 20", async () => {
    expect(maxB(0.06) - B.Tinf).toBeCloseTo(15.75, 2);
    const s = await run(sceneB(), {
      variables: [xB],
      objective: { key: "field.max", sense: "max" },
      budget: 20,
    });
    const b = bestOf(s);
    expect(s.evaluations.length).toBeLessThanOrEqual(20);
    expect(Math.abs((b.x[0] as number) - 0.06)).toBeLessThanOrEqual(0.0025);
    expect(Math.abs((b.value as number) - maxB(0.06))).toBeLessThanOrEqual(0.02);
  });
});

describe("Orakel C: Lage (x, y) einer Quelle im Rechteck", () => {
  it("field.mean maximal: (0,06; 0,04) auf 2,5 mm, Wert T₀ + 1,3349 K ± 0,007 K, ≤ 60", async () => {
    expect(meanC(0.06, 0.04) - C.T0).toBeCloseTo(1.3349, 3);
    const s = await run(sceneC(), {
      variables: [
        { target: { kind: "x", shapes: ["Hz"] }, lo: 0.01, hi: 0.1 },
        { target: { kind: "y", shapes: ["Hz"] }, lo: 0.01, hi: 0.07 },
      ],
      objective: { key: "field.mean", sense: "max" },
      budget: 60,
    });
    expect(s.variables.map((v) => v.steps)).toEqual([144, 96]);
    const b = bestOf(s);
    expect(s.evaluations.length).toBeLessThanOrEqual(60);
    expect(Math.abs((b.x[0] as number) - 0.06)).toBeLessThanOrEqual(0.0025);
    expect(Math.abs((b.x[1] as number) - 0.04)).toBeLessThanOrEqual(0.0025);
    expect(Math.abs((b.value as number) - meanC(0.06, 0.04))).toBeLessThanOrEqual(0.007);
  });
});

describe("Orakel D: B mit Nebenbedingung field.max ≤ T∞ + 15,5 K", () => {
  // T_max(s) ≤ T∞ + 15,5 K ⇔ s ≤ 0,039843 m oder s ≥ 0,080157 m; das freie Optimum 0,075 ist unzulässig, der
  // nähere Rand gewinnt (T_mean ist eine Parabel um 0,075)
  const sD = 0.080157;
  it("Grenze analytisch", () => {
    expect(maxB(sD) - B.Tinf).toBeCloseTo(15.5, 3);
    expect(meanB(sD)).toBeGreaterThan(meanB(0.039843));
  });
  for (const start of [0.15, 0.03])
    it(`Start ${start}: s* = 0,080157 m zulässig auf 2,5 mm, ≤ 22`, async () => {
      const s = await run(sceneB(), {
        variables: [{ ...xB, start }],
        objective: { key: "field.mean", sense: "max" },
        constraints: [{ key: "field.max", op: "<=", limit: B.Tinf + 15.5 }],
        budget: 22,
      });
      const b = bestOf(s);
      expect(s.evaluations.length).toBeLessThanOrEqual(22);
      expect(b.feasible).toBe(true);
      expect(Math.abs((b.x[0] as number) - sD)).toBeLessThanOrEqual(0.0025);
    });
});

describe("Standard: rote Genauigkeitsampel zählt nicht", () => {
  it("Szene B im Modus Genau: alle Auswertungen rot → ungültig, gekennzeichnet, Abbruchgrund infeasible", async () => {
    const s = await run(
      sceneB(),
      { variables: [xB], objective: { key: "field.mean", sense: "max" }, budget: 8 },
      false,
    );
    expect(s.evaluations.length).toBeGreaterThan(0);
    for (const e of s.evaluations) {
      expect(e.level).toBe("red");
      expect(e.invalid).toBe(true);
      expect(e.value).not.toBeNull();
    }
    expect(s.reason).toBe("infeasible");
    expect(s.warnings.some((w) => /rot/i.test(w))).toBe(true);
  });
});
