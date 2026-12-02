import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { maxStableDt, stepExplicit } from "../../../../src/sim/ref/explicit";
import { createProblem } from "../../../../src/sim/ref/problem";
import { erf, order } from "./helpers/oracles";

// Orakel: T(x,t) = T_s + (T_i − T_s)·erf(x / (2√(αt))) (Carslaw & Jaeger; Aufarbeitung Abschnitt 7.2).
// Start mit der exakten Lösung bei t0 > 0, Vergleich bei t1; Δt ∝ Δx² → Gesamtordnung 2.

const K = 1.5; // W/(m·K)
const RHO_CP = 3e6; // J/(m³·K)
const ALPHA = K / RHO_CP;
const LENGTH = 0.05; // m
const T_S = 100;
const T_I = 20;
// α = 5e-7 m²/s: 2√(α t1) = 1 cm → erfc(5 cm / 1 cm) ≈ 1,5e-12, Gebiet wirkt halbunendlich
const T0 = 10; // s (Profilbreite 2√(α t0) ≈ 4,5 mm)
const T1 = 50; // s

function exact(x: number, t: number): number {
  return T_S + (T_I - T_S) * erf(x / (2 * Math.sqrt(ALPHA * t)));
}

function maxError(nx: number): number {
  const dx = LENGTH / nx;
  const pr = createProblem({
    nx,
    ny: 1,
    dx,
    dy: dx,
    k: K,
    rhoCp: RHO_CP,
    bc: { west: { type: "dirichlet", T: T_S } },
  });
  const c = buildCoefficients(pr);
  let T = new Float64Array(nx);
  for (let i = 0; i < nx; i++) T[i] = exact((i + 0.5) * dx, T0);
  const dtMax = maxStableDt(c);
  // Δt = 0,4·Δt_max (r = αΔt/Δx² ≈ 0,13); r = 1/6 wäre die Sonderwahl, bei der sich der führende
  // Raum- und Zeitfehler von FTCS aufheben (scheinbare Ordnung 4) – hier bewusst vermieden.
  const steps = Math.ceil((T1 - T0) / (0.4 * dtMax));
  const dt = (T1 - T0) / steps;
  let next = new Float64Array(nx);
  for (let s = 0; s < steps; s++) {
    stepExplicit(c, T, dt, next);
    [T, next] = [next, T];
  }
  let err = 0;
  for (let i = 0; i < nx; i++) err = Math.max(err, Math.abs((T[i] ?? 0) - exact((i + 0.5) * dx, T1)));
  return err;
}

describe("Halbunendlicher Körper mit Temperatursprung", () => {
  it("stimmt mit der erf-Lösung überein und konvergiert mit Ordnung 2", () => {
    const errs = [50, 100, 200, 400].map(maxError);
    // feinstes Gitter: Fehler klein gegen ΔT = 80 K
    expect(errs[3]).toBeLessThan(1e-3);
    for (let m = 0; m < errs.length - 1; m++) {
      const p = order(errs[m] ?? 0, errs[m + 1] ?? 1);
      expect(p).toBeGreaterThan(1.8);
      expect(p).toBeLessThan(2.3);
    }
  });
});
