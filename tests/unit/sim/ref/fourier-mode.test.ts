import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { maxStableDt, stepExplicit } from "../../../../src/sim/ref/explicit";
import { stepImplicit } from "../../../../src/sim/ref/implicit";
import { type BoundaryCondition, createProblem } from "../../../../src/sim/ref/problem";
import { order } from "./helpers/oracles";

// Orakel (Aufarbeitung Abschnitt 7.3): sin-Mode bei Dirichlet 0 bzw. cos-Mode bei adiabaten Rändern
// ist exakte Eigenfunktion des diskreten Operators mit
//   λ_h = (4α/dx²) sin²(π dx/(2Lx)) + (4α/dy²) sin²(π dy/(2Ly));  kontinuierlich λ = απ²(1/Lx² + 1/Ly²).

const K = 0.8;
const RHO_CP = 2e6;
const ALPHA = K / RHO_CP;
const LX = 0.1;
const LY = 0.06;

type Mode = "sin" | "cos";

function setup(nx: number, ny: number, mode: Mode) {
  const dx = LX / nx;
  const dy = LY / ny;
  const bc: BoundaryCondition = mode === "sin" ? { type: "dirichlet", T: 0 } : { type: "adiabatic" };
  const pr = createProblem({
    nx,
    ny,
    dx,
    dy,
    k: K,
    rhoCp: RHO_CP,
    bc: { west: bc, east: bc, south: bc, north: bc },
  });
  const T = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * dx;
      const y = (j + 0.5) * dy;
      T[j * nx + i] =
        mode === "sin"
          ? Math.sin((Math.PI * x) / LX) * Math.sin((Math.PI * y) / LY)
          : Math.cos((Math.PI * x) / LX);
    }
  }
  const lambdaH =
    mode === "sin"
      ? ((4 * ALPHA) / (dx * dx)) * Math.sin((Math.PI * dx) / (2 * LX)) ** 2 +
        ((4 * ALPHA) / (dy * dy)) * Math.sin((Math.PI * dy) / (2 * LY)) ** 2
      : ((4 * ALPHA) / (dx * dx)) * Math.sin((Math.PI * dx) / (2 * LX)) ** 2;
  const lambda =
    mode === "sin" ? ALPHA * Math.PI ** 2 * (1 / LX ** 2 + 1 / LY ** 2) : ALPHA * (Math.PI / LX) ** 2;
  return { c: buildCoefficients(pr), T, lambdaH, lambda };
}

function maxRelDiff(a: Float64Array, b: Float64Array): number {
  let m = 0;
  let s = 0;
  for (let p = 0; p < a.length; p++) {
    m = Math.max(m, Math.abs((a[p] ?? 0) - (b[p] ?? 0)));
    s = Math.max(s, Math.abs(b[p] ?? 0));
  }
  return m / s;
}

describe("Abklingen einer Fourier-Mode", () => {
  for (const mode of ["sin", "cos"] as const) {
    it(`${mode}: ein expliziter Schritt = (1 − Δt λ_h)·T`, () => {
      const { c, T, lambdaH } = setup(20, 12, mode);
      const dt = 0.9 * maxStableDt(c);
      const next = stepExplicit(c, T, dt);
      const expected = T.map((v) => (1 - dt * lambdaH) * v);
      expect(maxRelDiff(next, expected)).toBeLessThan(1e-12);
    });

    it(`${mode}: ein impliziter Schritt = T / (1 + Δt λ_h), auch bei großem Δt`, () => {
      const { c, T, lambdaH } = setup(20, 12, mode);
      for (const dt of [1, 100, 1e4]) {
        const { T: next } = stepImplicit(c, T, dt, { tol: 1e-14 });
        const expected = T.map((v) => v / (1 + dt * lambdaH));
        expect(maxRelDiff(next, expected)).toBeLessThan(1e-10);
      }
    });
  }

  it("gemessene Abklingrate → kontinuierlicher Wert mit Ordnung 2", () => {
    const tEnd = 20; // s, ≈ 0,4/λ
    // nx : ny = 5 : 3 = LX : LY → quadratische Zellen, Δt/Δx² konstant über die Verfeinerung
    const errs = [10, 20, 40, 80].map((n) => {
      const { c, T: t0, lambda } = setup(n, (n * 3) / 5, "sin");
      const steps = Math.ceil(tEnd / (0.5 * maxStableDt(c)));
      const dt = tEnd / steps;
      let T = Float64Array.from(t0);
      let next = new Float64Array(T.length);
      for (let s = 0; s < steps; s++) {
        stepExplicit(c, T, dt, next);
        [T, next] = [next, T];
      }
      // Amplitude über das Skalarprodukt mit der Ausgangsmode (Mode bleibt exakt erhalten)
      let num = 0;
      let den = 0;
      for (let p = 0; p < T.length; p++) {
        num += (T[p] ?? 0) * (t0[p] ?? 0);
        den += (t0[p] ?? 0) ** 2;
      }
      const rate = -Math.log(num / den) / tEnd;
      return Math.abs(rate / lambda - 1);
    });
    expect(errs[3]).toBeLessThan(2e-3);
    for (let m = 0; m < errs.length - 1; m++) {
      expect(order(errs[m] ?? 0, errs[m + 1] ?? 1)).toBeGreaterThan(1.9);
    }
  });
});
