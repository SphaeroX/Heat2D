// Task_60: passiver Skalar (Markierung, später Feuchte) im f64-Referenzlöser. Orakel aus
// docs/research/Task_59-luftaustausch-feuchte.md, 7.1–7.3: diskrete Eigenform der Diffusion (Heun-Faktor),
// Sprung gegen die Kosinusreihe (Zellmittel), zweites Moment 4Dt, Advektion (Gauß/Kasten/Zustrom) – nie gegen die GPU.
import { describe, expect, it } from "vitest";
import { type ScalarGeometry, scalarDtLimit, scalarMass, stepScalar } from "../../../../src/sim/ref/scalar";

const D = 2.42e-5;

/** Offenes Rechteckgitter: alle Flächen θ = 1, alle Zellen ε = 1. */
function box(nx: number, ny: number, dx: number, dy: number): ScalarGeometry {
  return {
    nx,
    ny,
    dx,
    dy,
    tu: new Float64Array((nx + 1) * ny).fill(1),
    tv: new Float64Array(nx * (ny + 1)).fill(1),
    eps: new Float64Array(nx * ny).fill(1),
  };
}

const zeros = (n: number) => new Float64Array(n);

describe("Diffusion (7.1, 7.2)", () => {
  it("Kosinus-Eigenform: Amplitude nach 100 Heun-Schritten = (1 − z + z²/2)¹⁰⁰ auf 10⁻¹²", () => {
    const L = 0.2;
    const nx = 32;
    const ny = 4;
    const h = L / nx;
    const sg = box(nx, ny, h, h);
    let w: Float64Array = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) w[j * nx + i] = Math.cos((Math.PI * (i + 0.5) * h) / L);
    const dt = (0.2 * h * h) / D;
    const fu = zeros((nx + 1) * ny);
    const fv = zeros(nx * (ny + 1));
    for (let s = 0; s < 100; s++) w = stepScalar(sg, w, fu, fv, dt, D, 0);
    const z = ((4 * D) / (h * h)) * Math.sin((Math.PI * h) / (2 * L)) ** 2 * dt;
    const g100 = (1 - z + (z * z) / 2) ** 100;
    expect(g100).toBeCloseTo(0.824802913556624, 14);
    const amp = (w[0] as number) / Math.cos((Math.PI * 0.5 * h) / L);
    expect(Math.abs(amp - g100)).toBeLessThan(1e-12);
    for (let p = 0; p < nx * ny; p++) {
      const i = p % nx;
      expect(Math.abs((w[p] as number) - g100 * Math.cos((Math.PI * (i + 0.5) * h) / L))).toBeLessThan(1e-12);
    }
  });

  it("Sprung: Zellmittel der Kosinusreihe auf 10⁻³ bei 64 Zellen, Ordnung > 1,8, Masse 10⁻¹³", () => {
    const L = 0.2;
    const t = 20;
    const run = (nx: number) => {
      const h = L / nx;
      const sg = box(nx, 1, h, h);
      let w: Float64Array = new Float64Array(nx);
      for (let i = 0; i < nx; i++) w[i] = i < nx / 2 ? 1 : 0;
      const m0 = scalarMass(sg, w);
      const steps = Math.ceil(t / ((0.2 * h * h) / D));
      const dt = t / steps;
      for (let s = 0; s < steps; s++) w = stepScalar(sg, w, zeros(nx + 1), zeros(2 * nx), dt, D, 0);
      // Zellmittel der Kosinusreihe (flussfreie Wände; ≈ ½ − ½ erf((x − L/2)/(2√(Dt))) bis auf die Spiegelungen):
      // c = ½ + Σ a_k cos(kπx/L) e^(−Dk²π²t/L²), a_k = 2 sin(kπ/2)/(kπ)
      const avg = (x0: number, x1: number) => {
        let c = 0.5;
        for (let k = 1; k < 400; k++) {
          const a = (2 * Math.sin((k * Math.PI) / 2)) / (k * Math.PI);
          const q = (k * Math.PI) / L;
          c += (a * Math.exp(-D * q * q * t) * (Math.sin(q * x1) - Math.sin(q * x0))) / (q * (x1 - x0));
        }
        return c;
      };
      let err = 0;
      for (let i = 0; i < nx; i++) err = Math.max(err, Math.abs((w[i] as number) - avg(i * h, (i + 1) * h)));
      return { err, dm: Math.abs(scalarMass(sg, w) - m0) / m0 };
    };
    const e32 = run(32);
    const e64 = run(64);
    expect(e64.err).toBeLessThan(1e-3);
    expect(Math.log2(e32.err / e64.err)).toBeGreaterThan(1.8);
    expect(e64.dm).toBeLessThan(1e-13);
  });

  it("zweites Moment: Zuwachs von ⟨r²⟩ = 4Dt auf 10⁻⁴, Spitze σ₀²/(σ₀² + 2Dt) auf 10⁻³", () => {
    const n = 128;
    const L = 0.4;
    const h = L / n;
    const sg = box(n, n, h, h);
    const s0 = 0.02;
    let w: Float64Array = new Float64Array(n * n);
    const r2 = (p: number) => {
      const x = ((p % n) + 0.5) * h - L / 2;
      const y = (Math.floor(p / n) + 0.5) * h - L / 2;
      return x * x + y * y;
    };
    for (let p = 0; p < n * n; p++) w[p] = Math.exp(-r2(p) / (2 * s0 * s0));
    const moment = (c: Float64Array) => {
      let a = 0;
      let b = 0;
      for (let p = 0; p < n * n; p++) {
        a += r2(p) * (c[p] as number);
        b += c[p] as number;
      }
      return a / b;
    };
    const m0 = moment(w);
    const dt = (0.2 * h * h) / D;
    const fu = zeros((n + 1) * n);
    const fv = zeros(n * (n + 1));
    for (let s = 0; s < 400; s++) w = stepScalar(sg, w, fu, fv, dt, D, 0);
    const t = 400 * dt;
    expect(t).toBeCloseTo(32.28, 1);
    expect(Math.abs((moment(w) - m0) / (4 * D * t) - 1)).toBeLessThan(1e-4);
    let peak = 0;
    for (const c of w) peak = Math.max(peak, c);
    // Spitze bei r = h/√2 von der Mitte (Zellmitten), Soll im Zentrum mit der Korrektur exp(−r²/(2σ²))
    const sig2 = s0 * s0 + 2 * D * t;
    const target = ((s0 * s0) / sig2) * Math.exp(-(h * h) / 2 / (2 * sig2));
    expect(Math.abs(peak - target)).toBeLessThan(1e-3);
  });

  it("Zeitschrittgrenze: 0,8 · 1/(2D(1/Δx² + 1/Δy²))", () => {
    expect(scalarDtLimit(D, 0.01, 0.01)).toBeCloseTo((0.8 * 1e-4) / (4 * D), 15);
    expect(scalarDtLimit(0, 0.01, 0.01)).toBe(Infinity);
  });
});

describe("Advektion (7.3)", () => {
  /** 1D-Kanal: gleichförmiger Fluss U·Δy über alle u-Flächen (Einlass West, Auslass Ost). */
  const channel = (nx: number, U: number) => {
    const h = 0.01;
    const sg = box(nx, 1, h, h);
    sg.tv.fill(0);
    const fu = new Float64Array(nx + 1).fill(U * h);
    const fv = zeros(2 * nx);
    return { sg, h, fu, fv, dt: (0.5 * h) / U };
  };

  for (const [sig, tolL1] of [
    [8, 0.05],
    [16, 0.015],
  ] as const) {
    it(`Gauß σ = ${sig}h über 10σ: L1 < ${tolL1 * 100} %, Schwerpunkt auf 0,05h`, () => {
      const U = 0.5;
      const nx = 20 * sig;
      const { sg, h, fu, fv, dt } = channel(nx, U);
      const x0 = 5 * sig * h;
      const g = (x: number) => Math.exp(-((x - x0) ** 2) / (2 * (sig * h) ** 2));
      let w: Float64Array = Float64Array.from({ length: nx }, (_, i) => g((i + 0.5) * h));
      const steps = Math.round((10 * sig * h) / (U * dt));
      for (let s = 0; s < steps; s++) w = stepScalar(sg, w, fu, fv, dt, 0, 0);
      const shift = U * dt * steps;
      let l1 = 0;
      let ref = 0;
      let cm = 0;
      let m = 0;
      for (let i = 0; i < nx; i++) {
        const ex = g((i + 0.5) * h - shift);
        l1 += Math.abs((w[i] as number) - ex);
        ref += Math.abs(ex);
        cm += (i + 0.5) * h * (w[i] as number);
        m += w[i] as number;
      }
      expect(l1 / ref).toBeLessThan(tolL1);
      expect(Math.abs(cm / m - (x0 + shift))).toBeLessThan(0.05 * h);
    });
  }

  it("Kasten (Breite 16h): weder Über- noch Unterschwingen", () => {
    const { sg, fu, fv, dt } = channel(160, 1);
    let w: Float64Array = Float64Array.from({ length: 160 }, (_, i) => (i >= 20 && i < 36 ? 1 : 0));
    let max = 1;
    let min = 0;
    for (let s = 0; s < 160; s++) {
      w = stepScalar(sg, w, fu, fv, dt, 0, 0);
      for (const c of w) {
        max = Math.max(max, c);
        min = Math.min(min, c);
      }
    }
    expect(max).toBeLessThanOrEqual(1);
    expect(min).toBeGreaterThanOrEqual(-1e-12);
  });

  it("Zustrom w_in = 1: M(t) = U·H·w_in·t auf 10⁻¹², solange die Front im Gebiet ist", () => {
    const U = 0.3;
    const { sg, h, fu, fv, dt } = channel(100, U);
    let w: Float64Array = zeros(100);
    for (let s = 0; s < 80; s++) w = stepScalar(sg, w, fu, fv, dt, 0, 1);
    const expected = U * h * 1 * 80 * dt;
    expect(Math.abs(scalarMass(sg, w) - expected) / expected).toBeLessThan(1e-12);
  });
});
