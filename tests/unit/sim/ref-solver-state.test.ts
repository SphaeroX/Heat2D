// Task_26: f64-Löser sichern/zurücksetzen (Research 8.1). 40 Schritte gegen 17 + Sichern + 9 +
// Zurücksetzen + 23: Feld, Zeit, Schrittzahl und Bilanz bitgleich; auch in einer frisch erzeugten Instanz.
import { describe, expect, it } from "vitest";
import type { ConductionProblem } from "../../../src/sim/ref/problem";
import { RefHeatSolver } from "../../../src/sim/ref-solver";
import type { TimeScheme } from "../../../src/sim/solver";

function problem(): ConductionProblem {
  const nx = 24;
  const ny = 16;
  const n = nx * ny;
  const k = new Float64Array(n).fill(1);
  const rhoCp = new Float64Array(n).fill(2e6);
  const q = new Float64Array(n);
  for (let j = 4; j < 10; j++)
    for (let i = 5; i < 12; i++) {
      k[j * nx + i] = 200;
      rhoCp[j * nx + i] = 3e6;
    }
  q[8 * nx + 8] = 5e5;
  return {
    grid: { nx, ny, dx: 0.01, dy: 0.01 },
    k,
    rhoCp,
    q,
    fixed: new Uint8Array(n),
    fixedT: new Float64Array(n),
    bc: {
      west: { type: "dirichlet", T: 330 },
      east: { type: "robin", h: 15, Tinf: 290 },
      south: { type: "adiabatic" },
      north: { type: "neumann", qIn: 40 },
    },
  };
}

const bits = (a: Float64Array, b: Float64Array) =>
  a.length === b.length && new Uint8Array(a.buffer).every((x, i) => x === new Uint8Array(b.buffer)[i]);

describe("RefHeatSolver captureState/restoreState", () => {
  for (const [scheme, dtF] of [
    ["explicit", 0.9],
    ["rkl2", 20],
    ["implicit", 50],
  ] as [TimeScheme, number][]) {
    it(`${scheme}: Fortsetzung bitgleich, auch in Fremdinstanz`, async () => {
      const make = () => {
        const s = new RefHeatSolver(problem());
        s.setTimeStep(s.dtPos * dtF, scheme);
        return s;
      };
      const ref = make();
      ref.step(40);
      const a = make();
      a.step(17);
      const snap = a.captureState();
      a.step(9);
      a.restoreState(snap);
      a.step(23);
      expect(bits(await a.readTemperature(), await ref.readTemperature())).toBe(true);
      expect(Object.is(a.time, ref.time)).toBe(true);
      expect(a.stepCount).toBe(ref.stepCount);
      expect(await a.readEnergy()).toEqual(await ref.readEnergy());
      // Fremdinstanz: frische Instanz übernimmt den Schnappschuss
      const b = make();
      b.step(3);
      b.restoreState(snap);
      b.step(23);
      expect(bits(await b.readTemperature(), await ref.readTemperature())).toBe(true);
      expect(await b.readEnergy()).toEqual(await ref.readEnergy());
      // Schnappschuss ist unabhängig vom weiteren Rechnen
      expect(snap.T).not.toBe((a as unknown as { T: Float64Array }).T);
    });
  }
});
