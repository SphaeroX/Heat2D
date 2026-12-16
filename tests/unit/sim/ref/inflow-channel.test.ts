// Task_63: Kanal mit Einlass 20 °C bei T_b = 0 °C (f64). Orakel:
// - Randposten West je Schritt = Δt·ρc_p·T_ein·ΣF (einströmende Enthalpie), Zellbilanz Σ C·ΔT = zugeführt;
// - stationär mit Heizleistung P: flussgewichtete Austrittstemperatur T_aus = T_ein + P/(ρc_p·ΣF) (ṁ c_p ΔT);
// - Skalar mit Einströmwert je Seite: zugeströmte Menge Σ ε V w = Σ Δt·w_West·ΣF_West, solange die Front den
//   Auslass nicht erreicht; Schranken min/max über Anfangsfeld und Einströmwerte;
// - ohne Einströmwerte je Seite bitgleich zum Bezugswert;
// - Wärmestromsensor auf dem Einlass: Enthalpiestrom ρc_p ΣF (T_ein − T_ref).
import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { flowProblemFromScene } from "../../../../src/sim/flow-scene";
import { inflowTemperature } from "../../../../src/sim/inflow";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import {
  COUPLED_DT_FACTOR,
  type ConvectionParams,
  type CoupledState,
  coupledTimeStep,
  faceFluxes,
  stepCoupled,
} from "../../../../src/sim/ref/convection";
import { maxStableDt } from "../../../../src/sim/ref/explicit";
import { buildFlowGeometry, createFlowState } from "../../../../src/sim/ref/flow";
import { compileSensors, evaluateSensorsCpu } from "../../../../src/sim/sensors/program";

const TB = 273.15;
const TIN = 293.15;
const NX = 40;
const NY = 10;
const W = 0.4;
const H = 0.1;
const P = 20; // W/m

function channel(opts: { heater?: boolean; tin?: number } = {}): SceneDocument {
  return {
    name: "Kanal",
    domain: { width: W, height: H },
    grid: { nx: NX, ny: NY },
    initialTemperature: TB,
    background: { material: "air" },
    boundary: {
      west: { type: "adiabatic" },
      east: { type: "adiabatic" },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: {
      air: { name: "Luft", k: 0.0259, rho: 1.2, cp: 1006, phase: "fluid", mu: 1.81e-5, beta: 1 / 293.15 },
      block: { name: "Block", k: 1, rho: 1000, cp: 10, phase: "solid" },
    },
    shapes: opts.heater
      ? [
          {
            id: "h",
            name: "Heizer",
            geometry: { kind: "rect", width: 0.04, height: 0.02 },
            transform: { x: 0.15, y: 0.05, rotation: 0 },
            material: "block",
            role: { kind: "heater", power: P },
          },
        ]
      : [],
    flow: {
      boundary: {
        west: { type: "inlet", velocity: 0.05, ...(opts.tin !== undefined ? { temperature: opts.tin } : {}) },
        east: { type: "outlet" },
        south: { type: "wall" },
        north: { type: "wall" },
      },
    },
  };
}

function setup(doc: SceneDocument) {
  const fields = rasterizeScene(doc);
  const asm = assembleProblem(doc, fields);
  const coef = buildCoefficients(asm.problem);
  const pr = flowProblemFromScene(doc, fields);
  if (!pr) throw new Error("keine Strömung");
  const geo = buildFlowGeometry(pr);
  const st: CoupledState = { flow: createFlowState(geo), T: Float64Array.from(asm.T0), time: 0, steps: 0 };
  const tin = inflowTemperature(doc);
  // erzwungene Strömung (gβ = 0): stationär erreichbar, Auftrieb nicht Gegenstand dieses Tests
  const params: ConvectionParams = { cf: 1.2 * 1006, gBeta: 0, tb: TB, ...(tin ? { tin } : {}) };
  const dtc = COUPLED_DT_FACTOR * maxStableDt(coef);
  return { coef, pr, geo, st, params, dtc };
}
type Run = ReturnType<typeof setup>;

function step(s: Run) {
  const dt = coupledTimeStep(s.pr, s.geo, s.st, s.params, 0.5, s.dtc);
  const T0 = s.st.T;
  const acc = stepCoupled(s.coef, s.pr, s.geo, s.st, dt, s.params);
  return { dt, T0, acc };
}

function westInflow(s: Run): number {
  const { fu } = faceFluxes(s.geo, s.st.flow.u, s.st.flow.v);
  let f = 0;
  for (let j = 0; j < NY; j++) f += fu[j * (NX + 1)] as number;
  return f;
}

describe("Einlass mit eigener Temperatur (Task_63, f64)", () => {
  it("Randposten West = Δt·ρc_p·T_ein·ΣF, Zellbilanz Σ C·ΔT = zugeführt", () => {
    const s = setup(channel({ tin: TIN }));
    for (let n = 0; n < 30; n++) {
      const { dt, T0, acc } = step(s);
      const F = westInflow(s);
      expect(F).toBeGreaterThan(0);
      expect(Math.abs(acc.boundary.west - dt * s.params.cf * TIN * F)).toBeLessThan(
        1e-12 * acc.boundary.west,
      );
      let dE = 0;
      for (let p = 0; p < T0.length; p++)
        dE += (s.coef.cap[p] as number) * ((s.st.T[p] as number) - (T0[p] as number));
      expect(Math.abs(dE - acc.supplied)).toBeLessThan(1e-9 * Math.abs(acc.boundary.west));
    }
    // der Kanal erwärmt sich vom Einlass her
    expect(s.st.T[(NY / 2) * NX] as number).toBeGreaterThan(TB + 1);
  });

  it("stationär: T_aus = T_ein + P/(ρc_p·ΣF) auf 1e-9", () => {
    const s = setup(channel({ tin: TIN, heater: true }));
    let last = Infinity;
    for (let n = 0; n < 20000 && last > 1e-13; n++) {
      const { T0 } = step(s);
      last = 0;
      for (let p = 0; p < T0.length; p++)
        last = Math.max(last, Math.abs((s.st.T[p] as number) - (T0[p] as number)));
    }
    const { fu } = faceFluxes(s.geo, s.st.flow.u, s.st.flow.v);
    let F = 0;
    let FT = 0;
    for (let j = 0; j < NY; j++) {
      const f = fu[j * (NX + 1) + NX] as number;
      F += f;
      FT += f * (s.st.T[j * NX + NX - 1] as number);
    }
    const dT = P / (s.params.cf * F);
    expect(dT).toBeGreaterThan(0.1);
    expect(Math.abs(FT / F - (TIN + dT))).toBeLessThan(1e-9 * dT);
  });

  it("ohne Einströmwert je Seite bitgleich; mit T_ein = T_b an allen Seiten ebenfalls", () => {
    const a = setup(channel());
    expect(a.params.tin).toBeUndefined();
    const b = setup(channel());
    b.params.tin = { west: TB, east: TB, south: TB, north: TB };
    for (let n = 0; n < 20; n++) {
      step(a);
      step(b);
    }
    expect(Array.from(b.st.T)).toEqual(Array.from(a.st.T));
  });

  it("Wärmestromsensor auf dem Einlass: Enthalpiestrom ρc_p·ΣF·(T_ein − T_ref)", () => {
    const s = setup(channel({ tin: TIN }));
    for (let n = 0; n < 5; n++) step(s);
    const { fu, fv } = faceFluxes(s.geo, s.st.flow.u, s.st.flow.v);
    const prog = compileSensors([{ kind: "heatFlux", x: 0, y: H / 2, length: H, angle: 0 }], s.coef.grid);
    const tin = s.params.tin;
    if (!tin) throw new Error("tin fehlt");
    const v = evaluateSensorsCpu(prog, s.coef, s.st.T, s.st.flow, {
      advection: { fu, fv, cf: s.params.cf, tin, tRef: TB },
    });
    const want = s.params.cf * westInflow(s) * (TIN - TB);
    expect(Math.abs((v.parts?.[1] as number) - want)).toBeLessThan(1e-9 * want);
  });
});

describe("Skalar mit Einströmwert je Seite (Task_63, f64)", () => {
  const WIN = { west: 0.002, east: -0.001, south: 0.5, north: 0.5 };

  it("zugeströmte Menge = Σ Δt·w_West·ΣF_West (1e-12), Schranken", () => {
    const s = setup(channel());
    const n = NX * NY;
    s.st.scalars = [{ w: new Float64Array(n), D: 2.4e-5, win: WIN }];
    let want = 0;
    for (let k = 0; k < 12; k++) {
      const { dt } = step(s);
      want += dt * WIN.west * westInflow(s);
    }
    const sc = s.st.scalars[0];
    if (!sc) throw new Error("Skalar fehlt");
    // Front hat den Auslass nicht erreicht: am Ostrand noch exakt 0, also kein Abfluss
    for (let j = 0; j < NY; j++) expect(sc.w[j * NX + NX - 1]).toBe(0);
    const vol = (W / NX) * (H / NY);
    let m = 0;
    for (let p = 0; p < n; p++) m += vol * (sc.w[p] as number);
    expect(Math.abs(m - want)).toBeLessThan(1e-12 * want);
    // Schranken über längere Zeit: Ost strömt aus (−0,001 wirkt nicht), Wände führen nichts zu
    for (let k = 0; k < 300; k++) step(s);
    let lo = Infinity;
    let hi = -Infinity;
    for (const x of sc.w) {
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    expect(lo).toBeGreaterThanOrEqual(-1e-18);
    expect(hi).toBeLessThanOrEqual(WIN.west * (1 + 1e-12));
    expect(hi).toBeGreaterThan(0.9 * WIN.west);
  });
});
