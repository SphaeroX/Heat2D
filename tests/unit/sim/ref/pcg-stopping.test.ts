// Task_58: Abbruchkriterium des f64-PCG bei großem konstantem Anteil in x (Temperaturen in Kelvin, Metall,
// feines Gitter). Orakel: analytische Lösungen (1D-Stab mit Endquelle und Robin-Rand, Schichtwand) und
// solveSteady mit tol 1e-12 – nie die GPU. Aufarbeitung: docs/research/Task_58-abbruchkriterium.md.
import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { storedEnergy } from "../../../../src/sim/ref/energy";
import { solveSteady, stepImplicit } from "../../../../src/sim/ref/implicit";
import { solvePcg } from "../../../../src/sim/ref/pcg";
import { createProblem } from "../../../../src/sim/ref/problem";
import { rng } from "./helpers/oracles";

/**
 * 1D-Stab aus n Zellen, Flächenleitwert G zwischen Nachbarn, links adiabat mit Quelle Q in Zelle 0, rechts
 * Robin-Leitwert A zur Umgebung (Zuwachsform, Bezug Umgebungstemperatur). Exakt (Reihenschaltung, das
 * FV-Schema ist für konstanten Fluss exakt): x_i = Q/A + Q·(n − 1 − i)/G.
 */
function rod(n: number, G: number, A: number, Q: number) {
  const diag = new Float64Array(n);
  for (let i = 0; i < n; i++) diag[i] = (i > 0 ? G : 0) + (i < n - 1 ? G : 0) + (i === n - 1 ? A : 0);
  const apply = (v: Float64Array, out: Float64Array) => {
    for (let i = 0; i < n; i++) {
      let s = (diag[i] as number) * (v[i] as number);
      if (i > 0) s -= G * (v[i - 1] as number);
      if (i < n - 1) s -= G * (v[i + 1] as number);
      out[i] = s;
    }
  };
  /** Beträge der Flussanteile je Zeile: Σ G|v_i − v_N| + A|v_i| */
  const fluxMagnitude = (v: Float64Array, out: Float64Array) => {
    for (let i = 0; i < n; i++) {
      let s = i === n - 1 ? A * Math.abs(v[i] as number) : 0;
      if (i > 0) s += G * Math.abs((v[i] as number) - (v[i - 1] as number));
      if (i < n - 1) s += G * Math.abs((v[i] as number) - (v[i + 1] as number));
      out[i] = s;
    }
  };
  const b = new Float64Array(n);
  b[0] = Q;
  const exact = Float64Array.from({ length: n }, (_, i) => Q / A + (Q * (n - 1 - i)) / G);
  return { diag, apply, fluxMagnitude, b, exact, w: new Float64Array(n).fill(1) };
}

describe("solvePcg: Abbruch bei großem konstantem Anteil (Task_58)", () => {
  // n = 2000, Abfall entlang des Stabs ≈ Anhebung über die Umgebung: nach der Konstantenkorrektur ist x
  // gleichförmig Q/A, der alte Rückwärtsfehler η ≈ A/(√2·G·√n) ≈ 8·10⁻⁶ liegt schon unter 1e-5.
  const n = 2000;
  const G = 1;
  const A = 1 / n;
  const Q = 1;

  it("1D-Stab, tol 1e-5 mit Deflation: Profil auf 1e-3·ΔT, nicht gleichförmig, > 0 Iterationen", () => {
    const s = rod(n, G, A, Q);
    const x = new Float64Array(n);
    const r = solvePcg(s.apply, s.diag, s.b, x, {
      tol: 1e-5,
      deflation: s.w,
      fluxMagnitude: s.fluxMagnitude,
    });
    const dT = s.exact[0] as number; // Anhebung am heißen Ende über die Umgebung
    let err = 0;
    for (let i = 0; i < n; i++) err = Math.max(err, Math.abs((x[i] as number) - (s.exact[i] as number)));
    expect(r.iterations).toBeGreaterThan(0);
    expect((x[0] as number) - (x[n - 1] as number)).toBeGreaterThan(0.5 * (n - 1) * (Q / G));
    expect(err).toBeLessThanOrEqual(1e-3 * dT);
  });

  it("ohne Flussangabe unverändert: gleiches Ergebnis und gleiche Iterationszahl wie bisher (bitgleich)", () => {
    // Gut konditioniertes Problem (Robin stark): altes und neues Kriterium halten an derselben Stelle.
    const s = rod(200, 1, 1, 1);
    const x1 = new Float64Array(200);
    const x2 = new Float64Array(200);
    const r1 = solvePcg(s.apply, s.diag, s.b, x1, { tol: 1e-10, deflation: s.w });
    const r2 = solvePcg(s.apply, s.diag, s.b, x2, {
      tol: 1e-10,
      deflation: s.w,
      fluxMagnitude: s.fluxMagnitude,
    });
    expect(r2.iterations).toBe(r1.iterations);
    expect(r2.relativeResidual).toBe(r1.relativeResidual);
    expect(Array.from(x2)).toEqual(Array.from(x1));
  });
});

describe("solveSteady: Metall mit schwachem Robin-Rand auf feinem Gitter (Task_58)", () => {
  // 1D-Stab als Gitter n × 1: Aluminium, Δx = 0,25 mm, links Wärmestrom q_in, rechts Robin h an T∞.
  // Exakt (FV-Schema für konstanten Fluss exakt): T_i = T∞ + q·(1/h + Δx/(2k)) + q·(n − 1 − i)·Δx/k.
  const n = 4000;
  const dx = 0.25e-3;
  const k = 237;
  const h = 10;
  const Tinf = 298.15;
  const q = 2e5; // W/m²

  function exactT(i: number): number {
    return Tinf + q * (1 / h + dx / (2 * k)) + (q * (n - 1 - i) * dx) / k;
  }

  it("Interaktiv (tol 1e-5) aus T∞: Profil auf 1e-3·ΔT wie die Analytik, nicht gleichförmig", () => {
    const pr = createProblem({
      nx: n,
      ny: 1,
      dx,
      dy: dx,
      k,
      rhoCp: 2.4e6,
      bc: { west: { type: "neumann", qIn: q }, east: { type: "robin", h, Tinf } },
    });
    const c = buildCoefficients(pr);
    const r = solveSteady(c, {
      tol: 1e-5,
      multigrid: {},
      initial: new Float64Array(n).fill(Tinf),
      maxIterations: 200,
    });
    const dT = exactT(0) - Tinf;
    let err = 0;
    for (let i = 0; i < n; i++) err = Math.max(err, Math.abs((r.T[i] as number) - exactT(i)));
    expect((r.T[0] as number) - (r.T[n - 1] as number)).toBeGreaterThan(0.5 * (exactT(0) - exactT(n - 1)));
    expect(err).toBeLessThanOrEqual(1e-3 * dT);
  });

  it("implizite Schritte Interaktiv (tol 1e-5): je Schritt auf 1e-3·Änderung wie tol 1e-13", () => {
    // Gleicher Stab, Rückwärts-Euler ab T∞ mit wachsendem Δt (Leitungs-Zeitraffer im CPU-Modus)
    const pr = createProblem({
      nx: n,
      ny: 1,
      dx,
      dy: dx,
      k,
      rhoCp: 2.4e6,
      bc: { west: { type: "neumann", qIn: q }, east: { type: "robin", h, Tinf } },
    });
    const c = buildCoefficients(pr);
    let T = new Float64Array(n).fill(Tinf);
    for (const dt of [10, 100, 1000, 1e4]) {
      const got = stepImplicit(c, T, dt, { tol: 1e-5, multigrid: {} }).T;
      const ref = stepImplicit(c, T, dt, { tol: 1e-13, multigrid: {} }).T;
      let change = 0;
      let err = 0;
      for (let i = 0; i < n; i++) {
        change = Math.max(change, Math.abs((ref[i] as number) - (T[i] as number)));
        err = Math.max(err, Math.abs((got[i] as number) - (ref[i] as number)));
      }
      expect(err, `Δt = ${dt} s`).toBeLessThanOrEqual(1e-3 * change);
      T = ref;
    }
  });
});

describe("Rundungsuntergrenze bleibt (ausgelöschtes b: große Δt, adiabate Box)", () => {
  // Adiabate Box, k über vier Größenordnungen, Temperaturen in Kelvin um 300 K; Δt bis 1e9 s:
  // b = R(Tⁿ) ist klein gegen diag·δ. Muss ohne ConvergenceError durchlaufen, Energie bleibt konstant.
  function box(seed: number) {
    const nx = 24;
    const ny = 16;
    const n = nx * ny;
    const r = rng(seed);
    const k = Float64Array.from({ length: n }, () => 10 ** (-1.5 + 4 * r()));
    const rhoCp = Float64Array.from({ length: n }, () => 1e5 + 3.9e6 * r());
    const T = Float64Array.from({ length: n }, () => 290 + 20 * r());
    return { c: buildCoefficients(createProblem({ nx, ny, dx: 0.01, dy: 0.01, k, rhoCp })), T };
  }

  for (const tol of [1e-5, 1e-6, 1e-10, 1e-13]) {
    it(`tol ${tol}: Δt 0,1 s … 1e9 s ohne ConvergenceError, Energie relativ konstant < 1e-12`, () => {
      const { c, T: T0 } = box(7);
      const e0 = storedEnergy(c, T0, 300);
      let sc = 0;
      for (let p = 0; p < T0.length; p++) sc += (c.cap[p] as number) * Math.abs((T0[p] as number) - 300);
      let T = T0;
      for (const dt of [0.1, 10, 1e3, 1e5, 1e7, 1e9])
        for (const mg of [false, true]) T = stepImplicit(c, T, dt, mg ? { tol, multigrid: {} } : { tol }).T;
      expect(Math.abs(storedEnergy(c, T, 300) - e0) / sc).toBeLessThan(1e-12);
    });
  }
});
