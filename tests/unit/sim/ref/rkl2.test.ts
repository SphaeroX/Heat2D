import { describe, expect, it } from "vitest";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { energyBalance, storedEnergy } from "../../../../src/sim/ref/energy";
import { maxStableDt, StabilityError, stepExplicit } from "../../../../src/sim/ref/explicit";
import { createProblem } from "../../../../src/sim/ref/problem";
import {
  rkl2Coefficients,
  rkl2MaxDt,
  rkl2Stages,
  stepRkl2,
  stepRkl2Balanced,
} from "../../../../src/sim/ref/rkl2";
import { rng } from "./helpers/oracles";

// Orakel: docs/research/Task_05-gpu-waermeleitung-rkl2.md, Abschnitte 2 und 6.

/** Legendre-Polynom P_s(x) per Bonnet-Rekursion – unabhängig von der Stufenrekursion des Lösers. */
function legendre(s: number, x: number): number {
  let p0 = 1;
  let p1 = x;
  if (s === 0) return p0;
  for (let j = 1; j < s; j++) {
    const p2 = ((2 * j + 1) * x * p1 - j * p0) / (j + 1);
    p0 = p1;
    p1 = p2;
  }
  return p1;
}

/** Stabilitätspolynom R_s(z) = a_s + b_s P_s(1 + w1 z) aus den Formeln der Quelle. */
function amplification(s: number, z: number): number {
  const b = (s * s + s - 2) / (2 * s * (s + 1));
  const w1 = 4 / (s * s + s - 2);
  return 1 - b + b * legendre(s, 1 + w1 * z);
}

function sineModeProblem(nx: number, ny: number, L: number, alpha: number) {
  const rhoCp = 2e6;
  const pr = createProblem({
    nx,
    ny,
    dx: L / nx,
    dy: L / ny,
    k: alpha * rhoCp,
    rhoCp,
    bc: {
      west: { type: "dirichlet", T: 0 },
      east: { type: "dirichlet", T: 0 },
      south: { type: "dirichlet", T: 0 },
      north: { type: "dirichlet", T: 0 },
    },
  });
  const T = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      T[j * nx + i] = Math.sin((Math.PI * (i + 0.5)) / nx) * Math.sin((Math.PI * (j + 0.5)) / ny);
    }
  }
  const dx = L / nx;
  const dy = L / ny;
  const lambdaH =
    ((4 * alpha) / (dx * dx)) * Math.sin(Math.PI / (2 * nx)) ** 2 +
    ((4 * alpha) / (dy * dy)) * Math.sin(Math.PI / (2 * ny)) ** 2;
  return { c: buildCoefficients(pr), T, lambdaH };
}

function maxAbs(a: ArrayLike<number>): number {
  let m = 0;
  for (let k = 0; k < a.length; k++) m = Math.max(m, Math.abs(a[k] as number));
  return m;
}

describe("RKL2-Koeffizienten", () => {
  it("s = 3 stimmt mit den Zahlenwerten der Quelle überein (Vaidya et al. 2017, Anhang A)", () => {
    const k = rkl2Coefficients(3);
    const expectClose = (a: number | undefined, b: number) => expect(a).toBeCloseTo(b, 14);
    expectClose(k.mu[2], 3 / 2);
    expectClose(k.mu[3], 25 / 12);
    expectClose(k.muTilde[1], 2 / 15);
    expectClose(k.muTilde[2], 3 / 5);
    expectClose(k.muTilde[3], 5 / 6);
    expectClose(k.nu[2], -1 / 2);
    expectClose(k.nu[3], -5 / 6);
    expectClose(k.gammaTilde[2], -2 / 5);
    expectClose(k.gammaTilde[3], -5 / 9);
    expectClose(k.w1, 2 / 5);
  });

  it("Bilanzgewichte β summieren sich zu 1 (konstante Leistung → ΔE = τP)", () => {
    for (const s of [2, 3, 7, 20, 64]) {
      const { beta } = rkl2Coefficients(s);
      expect(beta).toHaveLength(s);
      expect(beta.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    }
  });

  it("Stufenzahl aus τ/Δt_pos: kleinste s ≥ 2 mit (s²+s−2)/4 ≥ τ/Δt_pos", () => {
    expect(rkl2MaxDt(2, 1)).toBe(1);
    expect(rkl2MaxDt(10, 0.5)).toBeCloseTo(27 / 2, 14);
    for (const ratio of [0.3, 1, 1.0001, 2.5, 2.6, 27, 100, 409.5, 1e4]) {
      const s = rkl2Stages(ratio, 1);
      expect(s).toBeGreaterThanOrEqual(2);
      expect(rkl2MaxDt(s, 1)).toBeGreaterThanOrEqual(ratio);
      if (s > 2) expect(rkl2MaxDt(s - 1, 1)).toBeLessThan(ratio);
    }
  });

  it("s = 1 ist Euler vorwärts (μ̃₁ = 1, β = [1], Grenze Δt_pos); ungültige s werden abgelehnt", () => {
    const e = rkl2Coefficients(1);
    expect(e.muTilde[1]).toBe(1);
    expect(e.beta).toEqual([1]);
    expect(rkl2MaxDt(1, 0.25)).toBe(0.25);
    expect(() => rkl2Coefficients(0)).toThrow(RangeError);
    expect(() => rkl2Coefficients(2.5)).toThrow(RangeError);
  });
});

describe("RKL2-Schritt (f64)", () => {
  it("Fourier-Eigenmode: ein Schritt multipliziert mit R_s(−τλ_h) (Legendre-Orakel, rel. < 1e-12)", () => {
    const { c, T, lambdaH } = sineModeProblem(24, 16, 0.1, 1e-4);
    const dtPos = maxStableDt(c);
    for (const s of [2, 3, 6, 15]) {
      for (const frac of [0.3, 1]) {
        const tau = rkl2MaxDt(s, dtPos) * frac;
        const out = stepRkl2(c, T, tau, s);
        const g = amplification(s, -tau * lambdaH);
        let err = 0;
        for (let p = 0; p < T.length; p++)
          err = Math.max(err, Math.abs((out[p] as number) - g * (T[p] as number)));
        expect(err / maxAbs(T)).toBeLessThan(1e-12);
      }
    }
  });

  it("zweite Ordnung in der Zeit: Fehler gegen exp(−λ_h t) fällt mit τ² (feste s)", () => {
    const { c, T, lambdaH } = sineModeProblem(32, 32, 0.1, 1e-4);
    const dtPos = maxStableDt(c);
    const tEnd = 40 * dtPos;
    const errs: number[] = [];
    for (const n of [4, 8, 16]) {
      const tau = tEnd / n;
      let a = Float64Array.from(T);
      for (let k = 0; k < n; k++) a = stepRkl2(c, a, tau, 8);
      const exact = Math.exp(-lambdaH * tEnd);
      let e = 0;
      for (let p = 0; p < T.length; p++)
        e = Math.max(e, Math.abs((a[p] as number) - exact * (T[p] as number)));
      errs.push(e);
    }
    const o1 = Math.log2((errs[0] as number) / (errs[1] as number));
    const o2 = Math.log2((errs[1] as number) / (errs[2] as number));
    expect(o1).toBeGreaterThan(1.8);
    expect(o2).toBeGreaterThan(1.8);
  });

  it("Stabilitätsintervall τ|λ| ≤ (s²+s−2)/2: |R_s| ≤ 1 und R_s > 0 darin; dahinter verlässt das Legendre-Argument [−1, 1]", () => {
    for (const s of [2, 3, 4, 10, 11, 40]) {
      const zLim = -(s * s + s - 2) / 2;
      const w1 = 4 / (s * s + s - 2);
      // im ganzen Intervall beschränkt und positiv (Aufarbeitung 2.4)
      for (let k = 0; k <= 400; k++) {
        const g = amplification(s, (zLim * k) / 400);
        expect(g).toBeGreaterThan(0);
        expect(g).toBeLessThanOrEqual(1 + 1e-12);
      }
      expect(1 + w1 * zLim).toBeCloseTo(-1, 12);
      expect(Math.abs(legendre(s, 1 + w1 * zLim * 1.02))).toBeGreaterThan(1);
      // gerade s: |R_s| > 1 unmittelbar jenseits der Grenze; ungerade s erst weiter außen
      if (s % 2 === 0) expect(amplification(s, zLim * 1.02)).toBeGreaterThan(1);
      else expect(Math.abs(amplification(s, zLim * 3))).toBeGreaterThan(1);
    }
  });

  it("stabil an der Grenze τ = Δt_pos·(s²+s−2)/4: heterogenes k, Dirichlet/Robin, Zufallsdaten, 500 Schritte", () => {
    const nx = 24;
    const ny = 20;
    const r = rng(7);
    const k = Float64Array.from({ length: nx * ny }, () => 10 ** (r() * 4 - 2));
    const rhoCp = Float64Array.from({ length: nx * ny }, () => 1e5 + r() * 3e6);
    const c = buildCoefficients(
      createProblem({
        nx,
        ny,
        dx: 1e-3,
        dy: 1.5e-3,
        k,
        rhoCp,
        bc: {
          west: { type: "dirichlet", T: 0 },
          south: { type: "robin", h: 1e4, Tinf: 0 },
        },
      }),
    );
    const dtPos = maxStableDt(c);
    const T0 = Float64Array.from({ length: nx * ny }, () => r() * 2 - 1);
    for (const s of [2, 5, 17]) {
      let a = Float64Array.from(T0);
      for (let n = 0; n < 500; n++) a = stepRkl2(c, a, rkl2MaxDt(s, dtPos), s);
      expect(maxAbs(a)).toBeLessThanOrEqual(maxAbs(T0));
    }
  });

  it("wirft StabilityError jenseits der Grenze", () => {
    const { c, T } = sineModeProblem(8, 8, 0.1, 1e-4);
    const dtPos = maxStableDt(c);
    expect(() => stepRkl2(c, T, rkl2MaxDt(4, dtPos) * 1.001, 4)).toThrow(StabilityError);
  });

  it("monoton bei Kupfer/Luft: keine neuen Extrema (s bis 40, Aufarbeitung 2.4)", () => {
    const nx = 48;
    const ny = 48;
    const k = new Float64Array(nx * ny);
    const rhoCp = new Float64Array(nx * ny);
    const T0 = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const cu = i >= 14 && i < 34 && j >= 20 && j < 28;
        k[j * nx + i] = cu ? 401 : 0.026;
        rhoCp[j * nx + i] = cu ? 3.45e6 : 1200;
        T0[j * nx + i] = i < 24 ? 1 : 0;
      }
    }
    const c = buildCoefficients(createProblem({ nx, ny, dx: 1e-3, dy: 1e-3, k, rhoCp }));
    const dtPos = maxStableDt(c);
    for (const s of [2, 5, 13, 40]) {
      let a = Float64Array.from(T0);
      for (let n = 0; n < 30; n++) a = stepRkl2(c, a, rkl2MaxDt(s, dtPos), s);
      expect(Math.min(...a)).toBeGreaterThanOrEqual(-1e-12);
      expect(Math.max(...a)).toBeLessThanOrEqual(1 + 1e-12);
    }
  });

  it("feste Zellen bleiben exakt auf T_fix", () => {
    const nx = 10;
    const ny = 6;
    const fixed = new Uint8Array(nx * ny);
    fixed[2 * nx + 3] = 1;
    const c = buildCoefficients(
      createProblem({ nx, ny, dx: 1e-3, dy: 1e-3, k: 5, rhoCp: 1e6, fixed, fixedT: 350 }),
    );
    const T = new Float64Array(nx * ny).fill(300);
    T[2 * nx + 3] = 350;
    const out = stepRkl2(c, T, rkl2MaxDt(6, maxStableDt(c)), 6);
    expect(out[2 * nx + 3]).toBe(350);
    expect(out[2 * nx + 4]).toBeGreaterThan(300);
  });
});

describe("RKL2-Energiebilanz (Aufarbeitung 2.5)", () => {
  it("ΔE = τ Σ β_k P(Y_k) exakt, alle Randarten, feste Zellen, Quellen (rel. < 1e-12)", () => {
    const nx = 18;
    const ny = 14;
    const r = rng(3);
    const n = nx * ny;
    const fixed = new Uint8Array(n);
    fixed[5 * nx + 6] = 1;
    fixed[5 * nx + 7] = 1;
    const pr = createProblem({
      nx,
      ny,
      dx: 2e-3,
      dy: 1e-3,
      k: Float64Array.from({ length: n }, () => 0.5 + r() * 100),
      rhoCp: Float64Array.from({ length: n }, () => 1e6 + r() * 2e6),
      q: Float64Array.from({ length: n }, () => r() * 1e5),
      fixed,
      fixedT: 360,
      bc: {
        west: { type: "dirichlet", T: 280 },
        east: { type: "robin", h: 50, Tinf: 300 },
        south: { type: "neumann", qIn: 2e3 },
        north: { type: "adiabatic" },
      },
    });
    const c = buildCoefficients(pr);
    const T = Float64Array.from({ length: n }, (_, p) => (fixed[p] ? 360 : 290 + r() * 30));
    for (const s of [2, 9]) {
      const tau = rkl2MaxDt(s, maxStableDt(c));
      const res = stepRkl2Balanced(c, T, tau, s);
      // Bezug 300 K: vermeidet Auslöschung der großen Absolutenergien in der Messung von ΔE
      const dE = storedEnergy(c, res.T, 300) - storedEnergy(c, T, 300);
      const sup = res.supplied;
      const scale =
        Math.abs(sup.west) +
        Math.abs(sup.east) +
        Math.abs(sup.south) +
        Math.abs(sup.fixed) +
        Math.abs(sup.source);
      expect(Math.abs(dE - sup.total) / scale).toBeLessThan(1e-12);
      expect(sup.total).toBeCloseTo(sup.west + sup.east + sup.south + sup.north + sup.source + sup.fixed, 6);
      expect(sup.north).toBe(0);
      // Quelle zeitlich konstant: τ Σ qV der freien Zellen
      let qv = 0;
      for (let p = 0; p < n; p++) if (!fixed[p]) qv += c.source[p] as number;
      expect(sup.source).toBeCloseTo(tau * qv, 6);
      // gleiche Werte wie stepRkl2
      expect([...res.T]).toEqual([...stepRkl2(c, T, tau, s)]);
    }
  });

  it("s = 1 (explizit) reproduziert stepExplicit und energyBalance", () => {
    const nx = 9;
    const ny = 7;
    const pr = createProblem({
      nx,
      ny,
      dx: 1e-3,
      dy: 1e-3,
      k: 20,
      rhoCp: 2e6,
      bc: { west: { type: "dirichlet", T: 400 }, east: { type: "robin", h: 30, Tinf: 290 } },
    });
    const c = buildCoefficients(pr);
    const T = new Float64Array(nx * ny).fill(300);
    const dt = maxStableDt(c);
    const res = stepRkl2Balanced(c, T, dt, 1);
    const ref = stepExplicit(c, T, dt);
    expect([...res.T]).toEqual([...ref]);
    const bal = energyBalance(c, T, ref, dt, "explicit");
    expect(res.supplied.west).toBeCloseTo(bal.west, 9);
    expect(res.supplied.east).toBeCloseTo(bal.east, 9);
  });
});
