import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { stepImplicit } from "../../../../src/sim/ref/implicit";
import { createProblem } from "../../../../src/sim/ref/problem";

// Regression gegen den Energy2D-Fehler „Endtemperatur hängt vom Zeitschritt ab“
// (IFI: 24 statt 20 °C bei Δt > 0,1 s). Orakel: Energieerhaltung in der adiabaten Box,
//   T_eq = (C1 V1 T1 + C2 V2 T2) / (C1 V1 + C2 V2)   (Aufarbeitung Abschnitt 7.5).

const NX = 20;
const NY = 10;
const DX = 1e-4; // 2 mm × 1 mm
const K1 = 50; // Stahl-ähnlich
const C1 = 3.6e6;
const K2 = 0.5; // Kunststoff-ähnlich
const C2 = 1.5e6;
const T1 = 80;
const T2 = 10;
const SPLIT = 7; // Körper 1: Spalten 0..6, Körper 2: 7..19

describe("Zwei sich berührende Körper", () => {
  const k = new Float64Array(NX * NY);
  const rhoCp = new Float64Array(NX * NY);
  const t0 = new Float64Array(NX * NY);
  for (let p = 0; p < k.length; p++) {
    const first = p % NX < SPLIT;
    k[p] = first ? K1 : K2;
    rhoCp[p] = first ? C1 : C2;
    t0[p] = first ? T1 : T2;
  }
  const c = buildCoefficients(createProblem({ nx: NX, ny: NY, dx: DX, dy: DX, k, rhoCp }));
  const v1 = SPLIT * NY;
  const v2 = (NX - SPLIT) * NY;
  const tEq = (C1 * v1 * T1 + C2 * v2 * T2) / (C1 * v1 + C2 * v2);

  // Zeitkonstante ≈ L²/α2 ≈ (1,3 mm)²/(3,3e-7 m²/s) ≈ 5 s → 200 s Endzeit reichen für 1e-8 K
  it.each([0.01, 0.1, 1, 10, 100, 1000])("Endtemperatur unabhängig von Δt = %f s", (dt) => {
    const steps = Math.max(12, Math.ceil(200 / dt));
    let T = t0;
    for (let s = 0; s < steps; s++) T = stepImplicit(c, T, dt, { tol: 1e-13 }).T;
    let maxDev = 0;
    for (let p = 0; p < T.length; p++) maxDev = Math.max(maxDev, Math.abs((T[p] ?? 0) - tEq));
    expect(maxDev).toBeLessThan(1e-8);
  });
});
