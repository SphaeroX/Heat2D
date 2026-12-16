// Task_59: „Fenster geht zur Zeit t auf“ im f64-Löser. Erst geschlossener Raum (Fluidtasche ohne Verbindung zum
// Auslass, Aufarbeitung 1.3 Punkt 5), dann wird die Scheibe gelöscht: neue Rasterung und neues Strömungsproblem,
// Temperaturfeld bleibt, Geschwindigkeit beginnt bei 0. Erwartet: endliche Felder, Austausch setzt ein (kalte Luft
// strömt unten in den Raum), Volumenstrom durch die Öffnung Q⁺ ≈ Q⁻ (Massenerhaltung).
import { describe, expect, it } from "vitest";
import { addAirMass } from "../../../src/core/scene/air-mass";
import { applyCommand } from "../../../src/core/scene/commands";
import type { SceneDocument } from "../../../src/core/scene/types";
import { flowProblemFromScene } from "../../../src/sim/flow-scene";
import { assembleProblem } from "../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import {
  COUPLED_DT_FACTOR,
  type CoupledState,
  coupledTimeStep,
  GRAVITY,
  stepCoupled,
} from "../../../src/sim/ref/convection";
import { maxStableDt } from "../../../src/sim/ref/explicit";
import { buildFlowGeometry, createFlowState } from "../../../src/sim/ref/flow";
import { compileSensors, evaluateSensorsCpu, sensorDirections } from "../../../src/sim/sensors/program";

const T_OUT = 275.15;
const T_IN = 294.15;
const BETA = 1 / 293.15;

function base(): SceneDocument {
  const doc: SceneDocument = {
    name: "Fenster",
    domain: { width: 1.2, height: 0.6 },
    grid: { nx: 48, ny: 24 },
    initialTemperature: T_OUT,
    background: { material: "air" },
    boundary: {
      west: { type: "adiabatic" },
      east: { type: "adiabatic" },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: {
      air: { name: "Luft", k: 0.0259, rho: 1.2, cp: 1006, phase: "fluid", mu: 1.81e-5, beta: BETA },
      wall: { name: "Wand", k: 0.5, rho: 1000, cp: 1000, phase: "solid" },
      glass: { name: "Glas", k: 1, rho: 2500, cp: 750, phase: "solid" },
    },
    shapes: [
      // Wand x = 0,4…0,45 m mit Öffnung y = 0,2…0,45 m, darin die Scheibe
      {
        id: "w1",
        name: "Wand unten",
        geometry: { kind: "rect", width: 0.05, height: 0.2 },
        transform: { x: 0.425, y: 0.1, rotation: 0 },
        material: "wall",
        role: { kind: "none" },
        initialTemperature: T_IN,
      },
      {
        id: "w2",
        name: "Wand oben",
        geometry: { kind: "rect", width: 0.05, height: 0.15 },
        transform: { x: 0.425, y: 0.525, rotation: 0 },
        material: "wall",
        role: { kind: "none" },
        initialTemperature: T_IN,
      },
      {
        id: "pane",
        name: "Scheibe",
        geometry: { kind: "rect", width: 0.05, height: 0.25 },
        transform: { x: 0.425, y: 0.325, rotation: 0 },
        material: "glass",
        role: { kind: "none" },
        initialTemperature: 285,
      },
    ],
    flow: {
      boundary: {
        west: { type: "outlet" },
        east: { type: "wall" },
        south: { type: "wall" },
        north: { type: "wall" },
      },
    },
  };
  return applyCommand(
    doc,
    addAirMass(doc, {
      geometry: { kind: "rect", width: 0.75, height: 0.6 },
      transform: { x: 0.825, y: 0.3, rotation: 0 },
      temperature: T_IN,
      name: "Raumluft",
    }),
  ).doc;
}

function setup(doc: SceneDocument, T?: Float64Array) {
  const fields = rasterizeScene(doc);
  const asm = assembleProblem(doc, fields);
  const coef = buildCoefficients(asm.problem);
  const pr = flowProblemFromScene(doc, fields);
  if (!pr) throw new Error("keine Strömung");
  const geo = buildFlowGeometry(pr);
  const st: CoupledState = {
    flow: createFlowState(geo),
    T: T ?? Float64Array.from(asm.T0),
    time: 0,
    steps: 0,
  };
  return { coef, pr, geo, st };
}

const params = { cf: 1.2 * 1006, gBeta: GRAVITY * BETA, tb: T_OUT };

function run(s: ReturnType<typeof setup>, seconds: number) {
  const dtc = COUPLED_DT_FACTOR * maxStableDt(s.coef);
  const t1 = s.st.time + seconds;
  while (s.st.time < t1) {
    const dt = Math.min(coupledTimeStep(s.pr, s.geo, s.st, params, 0.5, dtc), t1 - s.st.time);
    stepCoupled(s.coef, s.pr, s.geo, s.st, dt, params);
  }
}

describe("Fenster öffnet bei laufender Rechnung (Task_59)", () => {
  it("geschlossen: Raum ist eine abgeschlossene Fluidtasche, Rechnung bleibt endlich", () => {
    const s = setup(base());
    expect(s.geo.singular).toBe(false);
    run(s, 2);
    expect(s.st.T.every(Number.isFinite)).toBe(true);
    expect(s.st.flow.u.every(Number.isFinite)).toBe(true);
  });

  it("Scheibe gelöscht: Austausch setzt ein, Q⁺ ≈ Q⁻ in der Öffnung, Raum kühlt unten", () => {
    const closed = setup(base());
    run(closed, 1);
    const open = applyCommand(base(), { type: "deleteShape", id: "pane" }).doc;
    const s = setup(open, closed.st.T);
    run(s, 4);
    expect(s.st.T.every(Number.isFinite)).toBe(true);
    const prog = compileSensors(
      [{ kind: "volumeFlow", x: 0.425, y: 0.325, length: 0.25, angle: 0 }],
      s.coef.grid,
    );
    const out = evaluateSensorsCpu(prog, s.coef, s.st.T, s.st.flow);
    const qPlus = sensorDirections(out)?.[0] as number;
    const net = out[0] as number;
    const qMinus = qPlus - net;
    expect(qPlus).toBeGreaterThan(1e-3); // warme Luft strömt oben hinaus
    expect(Math.abs(net)).toBeLessThan(0.05 * qPlus);
    expect(qMinus).toBeGreaterThan(0.9 * qPlus);
    // Bodenzone des Raums (x = 0,5…1,2 m, y < 0,05 m) ist kälter als die Anfangstemperatur
    const nx = 48;
    let cold = 0;
    for (let i = 21; i < nx; i++) cold = Math.max(cold, T_IN - (s.st.T[i] as number));
    expect(cold).toBeGreaterThan(1);
  });
});
