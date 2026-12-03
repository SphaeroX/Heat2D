// Anfahren aus ruhender Luft mit großem Temperaturunterschied (Befund Task_17, Beispiel „Haus in der Sonne“):
// Ohne Strömung liefert die CFL-Bedingung keine Grenze, Δt = 0,8·Δt_pos ≈ 10 s; der Auftrieb beschleunigt die
// Luft in diesem Schritt weit über CFL ½ hinaus, das Verfahren explodiert. Mit dem Beschleunigungskriterium
// Δt ≤ √(CFL·h/|a|max) bleibt das Feld nach dem Maximumprinzip zwischen Rand- und Anfangstemperatur.
import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { type CoupledState, coupledTimeStep, GRAVITY, stepCoupled } from "../../../../src/sim/ref/convection";
import { maxStableDt } from "../../../../src/sim/ref/explicit";
import { buildFlowGeometry, createFlowState } from "../../../../src/sim/ref/flow";
import { openFlowProblem } from "../../../../src/sim/ref/flow-analysis";
import { createProblem } from "../../../../src/sim/ref/problem";

describe("Anfahren gekoppelter Konvektion aus der Ruhe", () => {
  it("Luftraum 2,5 × 1,25 m, 4-cm-Zellen, kalter Robin-Rand (−13 K): bleibt beschränkt", () => {
    const nx = 64;
    const ny = 32;
    const dx = 0.039;
    const T0 = 291.15;
    const Tinf = 278.15;
    const heat = createProblem({
      nx,
      ny,
      dx,
      dy: dx,
      k: 0.026,
      rhoCp: 1.2 * 1005,
      bc: { north: { type: "robin", h: 10, Tinf }, west: { type: "robin", h: 10, Tinf } },
    });
    const walls = { type: "wall" as const };
    const flow = openFlowProblem({ nx, ny, dx, dy: dx }, 1.2, 1.8e-5, {
      west: walls,
      east: walls,
      south: walls,
      north: walls,
    });
    const coef = buildCoefficients(heat);
    const geo = buildFlowGeometry(flow);
    const st: CoupledState = {
      flow: createFlowState(geo),
      T: new Float64Array(nx * ny).fill(T0),
      time: 0,
      steps: 0,
    };
    const params = { cf: 1.2 * 1005, gBeta: GRAVITY / T0, tb: T0 };
    const dtMax = 0.8 * maxStableDt(coef);
    let first = 0;
    for (let s = 0; s < 1500; s++) {
      const dt = coupledTimeStep(flow, geo, st, params, 0.5, dtMax);
      if (s === 0) first = dt;
      stepCoupled(coef, flow, geo, st, dt, params);
    }
    // ruhend startet der erste Schritt mit der vollen Grenze (noch keine Kraft), danach greift das Kriterium
    expect(first).toBeCloseTo(dtMax, 9);
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const v of st.T) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    expect(lo).toBeGreaterThan(Tinf - 1e-6);
    expect(hi).toBeLessThan(T0 + 1e-6);
    expect(st.time).toBeGreaterThan(60);
  }, 120_000);
});
