import { describe, expect, it } from "vitest";
import type { Shape } from "../../../../src/core/scene/types";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { RefHeatSolver } from "../../../../src/sim/ref-solver";
import { rng, scene, shape } from "./helpers";

// Wärmequellen: Leistung P (W/m) wird unabhängig von Auflösung, Lage, Drehung, Verdeckung und
// Überdeckung durch feste Körper exakt eingespeist (Orakel: P selbst und die Energiebilanz des Lösers).

describe("Wärmequellen und feste Körper", () => {
  it("Σ q·V über freie Zellen = P (rel. < 1e-12) für zufällige Lage, Drehung, Auflösung", () => {
    const r = rng(21);
    for (let t = 0; t < 30; t++) {
      const P = 1 + 200 * r();
      const n = 16 + Math.floor(100 * r());
      const kind = (["rect", "ellipse", "polygon"] as const)[t % 3] ?? "rect";
      const geometry: Shape["geometry"] =
        kind === "polygon"
          ? ({
              kind,
              points: [
                [-0.1, -0.05],
                [0.12, -0.02],
                [0.0, 0.11],
              ],
            } as const)
          : { kind, width: 0.02 + 0.3 * r(), height: 0.02 + 0.3 * r() };
      const heater = shape(
        geometry,
        { x: r(), y: r(), rotation: 6 * r() },
        { role: { kind: "heater", power: P } },
      );
      // teilweise verdeckt von einer späteren Form und teilweise von einem festen Körper überdeckt
      const cover = shape({ kind: "rect", width: 0.2, height: 0.2 }, { x: r(), y: r() }, { material: "pvc" });
      const fixed = shape(
        { kind: "ellipse", width: 0.15, height: 0.15 },
        { x: r(), y: r() },
        { role: { kind: "fixed", temperature: 300 } },
      );
      const doc = scene({ shapes: [heater, cover, fixed], grid: { nx: n, ny: n } });
      const { problem, heaters } = assembleProblem(doc, rasterizeScene(doc));
      const V = (1 / n) * (1 / n);
      let injected = 0;
      for (let p = 0; p < problem.q.length; p++) {
        if (problem.fixed[p] === 1) expect(problem.q[p]).toBe(0);
        else injected += (problem.q[p] as number) * V;
      }
      const rep = heaters[0];
      if (rep && rep.area > 0) {
        expect(Math.abs(injected / P - 1)).toBeLessThan(1e-12);
        expect(Math.abs(rep.injected / P - 1)).toBeLessThan(1e-12);
      } else {
        // Quelle ganz verdeckt oder außerhalb: nichts eingespeist, Bericht sagt es
        expect(injected).toBe(0);
        expect(rep?.injected).toBe(0);
      }
    }
  });

  it("Energiebilanz des Referenzlösers: zugeführte Quellenergie = P·t (rel. < 1e-12)", async () => {
    const P = 25;
    const heater = shape(
      { kind: "ellipse", width: 0.137, height: 0.071 },
      { x: 0.41, y: 0.57, rotation: 0.3 },
      { role: { kind: "heater", power: P } },
    );
    for (const n of [20, 37, 64]) {
      const doc = scene({ shapes: [heater], grid: { nx: n, ny: n } });
      const { problem, T0, tRef } = assembleProblem(doc, rasterizeScene(doc));
      const s = new RefHeatSolver(problem, { tRef });
      s.setTemperature(T0);
      const plan = s.setTimeStep(s.dtPos * 0.9, "explicit");
      s.step(50);
      const e = await s.readEnergy();
      expect(Math.abs(e.supplied.source / (P * 50 * plan.dt) - 1)).toBeLessThan(1e-12);
    }
  });

  it("mehrere Quellen: jede speist ihre eigene Leistung ein; ganz außerhalb liegende Quelle meldet 0", () => {
    const a = shape(
      { kind: "rect", width: 0.3, height: 0.2 },
      { x: 0.3, y: 0.3 },
      { role: { kind: "heater", power: 10 } },
    );
    const b = shape(
      { kind: "ellipse", width: 0.3, height: 0.2 },
      { x: 0.45, y: 0.35 },
      { role: { kind: "heater", power: -4 } },
    );
    const out = shape(
      { kind: "rect", width: 0.1, height: 0.1 },
      { x: 3, y: 3 },
      { role: { kind: "heater", power: 7 } },
    );
    const doc = scene({ shapes: [a, b, out], grid: { nx: 41, ny: 41 } });
    const { heaters, problem } = assembleProblem(doc, rasterizeScene(doc));
    expect(heaters.map((h) => h.id)).toEqual([a.id, b.id, out.id]);
    expect(heaters[0]?.injected).toBeCloseTo(10, 11);
    expect(heaters[1]?.injected).toBeCloseTo(-4, 11);
    expect(heaters[2]?.injected).toBe(0);
    expect(heaters[2]?.area).toBe(0);
    const V = 1 / 41 / 41;
    const total = Array.from(problem.q).reduce((s, q) => s + q * V, 0);
    expect(total).toBeCloseTo(6, 11);
  });

  it("feste Körper: Zellen mit Volumenanteil ≥ 1/2 sind Dirichlet-Zellen mit T_fix; T₀ dort = T_fix", () => {
    const h = 1 / 20;
    // x 4,6h…9,6h, y 5h…9h: Spalte 4 mit Anteil 0,4 ist frei, Spalten 5…8 voll, Spalte 9 mit 0,6 fest
    const f = shape(
      { kind: "rect", width: 5 * h, height: 4 * h },
      { x: 7.1 * h, y: 7 * h },
      { role: { kind: "fixed", temperature: 333.15 } },
    );
    const doc = scene({ shapes: [f], grid: { nx: 20, ny: 20 } });
    const { problem, T0 } = assembleProblem(doc, rasterizeScene(doc));
    let count = 0;
    for (let p = 0; p < 400; p++) {
      if (problem.fixed[p] === 1) {
        count++;
        expect(problem.fixedT[p]).toBeCloseTo(333.15, 10);
        expect(T0[p]).toBeCloseTo(333.15, 10);
      }
    }
    expect(count).toBe(5 * 4);
  });
});
