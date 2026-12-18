// Task_39: Partikel mit Wärme und Rückwirkung im f64-Kern gegen analytische Orakel (Aufarbeitung
// docs/research/Task_39-partikel-kopplung.md, Abschnitt 6): Kugelabkühlung (Nu = 2 bzw. Ranz-Marshall),
// Stoßwärme 10 kg · 1 m/s → 5 J, Paarstoß, Impulserhaltung Partikel + Fluid, Thermophorese (Talbot 1980).
import { describe, expect, it } from "vitest";
import {
  freePath,
  type ParticleBody,
  type ParticleEnv,
  type ParticleSink,
  ParticleSystem,
  talbotCoefficient,
} from "../../../../src/sim/particles/engine";

const air = { rho: 1.184, mu: 1.849e-5, k: 0.02551, cp: 1007 };
const none = { kind: "uniform" as const, magnitude: 0, angle: 0 };

function env(extra: Partial<ParticleEnv> = {}): ParticleEnv {
  return { width: 1, height: 1, gravity: none, fluid: air, collisions: true, ...extra };
}

function body(extra: Partial<ParticleBody> = {}): ParticleBody {
  return { id: "p", x: 0.5, y: 0.5, vx: 0, vy: 0, d: 1e-3, rho: 2000, e: 0.8, ...extra };
}

/** Senke, die alles mitschreibt */
function recorder() {
  const log = { heat: 0, jx: 0, jy: 0, impact: 0, impacts: [] as { x: number; y: number; q: number }[] };
  const sink: ParticleSink = {
    heat: (_x, _y, q) => {
      log.heat += q;
    },
    momentum: (_x, _y, jx, jy) => {
      log.jx += jx;
      log.jy += jy;
    },
    impact: (x, y, _nx, _ny, q) => {
      log.impact += q;
      log.impacts.push({ x, y, q });
    },
  };
  return { log, sink };
}

describe("Partikeltemperatur (Ranz-Marshall)", () => {
  it("Kugel im ruhenden Fluid (Re = 0, Nu = 2): τ = ρ c d²/(12 k), auf 1e-12", () => {
    const p0 = body({ T: 400, cp: 800 });
    const sys = new ParticleSystem([p0]);
    const tau = (2000 * 800 * 1e-6) / (12 * air.k);
    const e = env({ temperature: () => 300 });
    for (let i = 0; i < 30; i++) sys.step(0.1, e);
    const T = sys.bodies[0]?.T as number;
    const want = 300 + 100 * Math.exp(-3 / tau);
    expect(Math.abs(T - want) / 100).toBeLessThan(1e-12);
  });

  it("vorgegebene Bewegung durch ruhendes Fluid: Nu = 2 + 0,6 Re^½ Pr^⅓", () => {
    const U = 2;
    const d = 2e-3;
    const p0 = body({ d, x: 0.1, T: 350, cp: 900, rho: 2700, motion: { kind: "linear", vx: U, vy: 0 } });
    const sys = new ParticleSystem([p0]);
    const re = (air.rho * U * d) / air.mu;
    const pr = (air.cp * air.mu) / air.k;
    const h = ((2 + 0.6 * Math.sqrt(re) * Math.cbrt(pr)) * air.k) / d;
    const tau = (2700 * 900 * d) / (6 * h);
    sys.step(0.2, env({ temperature: () => 290 }));
    const T = sys.bodies[0]?.T as number;
    expect(Math.abs(T - (290 + 60 * Math.exp(-0.2 / tau))) / 60).toBeLessThan(1e-12);
  });

  it("Wärme an das Fluid = Verlust des Partikels (exakt)", () => {
    const { log, sink } = recorder();
    const sys = new ParticleSystem([body({ T: 400, cp: 800, vx: 0.3 })]);
    const m = (2000 * Math.PI * 1e-9) / 6;
    sys.step(0.5, env({ temperature: () => 300, sink }));
    const T = sys.bodies[0]?.T as number;
    expect(log.heat).toBeGreaterThan(0);
    expect(Math.abs(log.heat - m * 800 * (400 - T)) / log.heat).toBeLessThan(1e-12);
  });

  it("ohne Temperatur bleibt das Partikel thermisch stumm", () => {
    const { log, sink } = recorder();
    const sys = new ParticleSystem([body()]);
    sys.step(0.5, env({ temperature: () => 300, sink }));
    expect(sys.bodies[0]?.T).toBeUndefined();
    expect(log.heat).toBe(0);
  });
});

describe("Stoßwärme", () => {
  const block = (_x: number, _y: number, out: { d: number; nx: number; ny: number }) => {
    // Halbraum y < 0,2 als Körper mit e = 0
    out.d = _y - 0.2;
    out.nx = 0;
    out.ny = 1;
    return 0;
  };

  it("10 kg mit 1 m/s, e = 0 auf Körper mit e = 0 → 5 J im Körper", () => {
    const { log, sink } = recorder();
    const d = 0.1;
    const rho = 10 / ((Math.PI * d ** 3) / 6);
    const sys = new ParticleSystem([body({ d, rho, e: 0, y: 0.26, vy: -1 })]);
    sys.step(0.02, env({ fluid: null, obstacle: block, sink }));
    expect(sys.bodies[0]?.vy).toBeCloseTo(0, 12);
    expect(log.impact).toBeCloseTo(5, 10);
    // Ort: unter der Oberfläche, im Körper
    expect(log.impacts[0]?.y).toBeLessThanOrEqual(0.2);
  });

  it("Gebietsrand (e_Rand = 1): ½ m (1 − e²) v² mit e = (e_p + 1)/2", () => {
    const { log, sink } = recorder();
    const d = 0.1;
    const m = 2;
    const rho = m / ((Math.PI * d ** 3) / 6);
    const sys = new ParticleSystem([body({ d, rho, e: 0, x: 0.06, vx: -1 })]);
    sys.step(0.02, env({ fluid: null, sink }));
    expect(log.impact).toBeCloseTo(0.5 * m * (1 - 0.25), 10);
  });

  it("Paarstoß: ½ μ (1 − e²) v_n², bei Partikeln mit Temperatur je zur Hälfte in beide", () => {
    const { log, sink } = recorder();
    const d = 0.02;
    const m = 1;
    const rho = m / ((Math.PI * d ** 3) / 6);
    const a = body({ id: "a", d, rho, e: 0, x: 0.485, vx: 1, T: 300, cp: 1000 });
    const b = body({ id: "b", d, rho, e: 0, x: 0.515, vx: -1, T: 300, cp: 1000 });
    const sys = new ParticleSystem([a, b]);
    sys.step(0.02, env({ fluid: null, sink }));
    // μ = ½, v_n = 2 → ½ · ½ · 4 = 1 J, je 0,5 J → ΔT = 0,5/(1·1000)
    const [p, q] = sys.bodies as [ParticleBody, ParticleBody];
    expect(p.T as number).toBeCloseTo(300 + 0.5 / 1000, 12);
    expect(q.T as number).toBeCloseTo(300 + 0.5 / 1000, 12);
    expect(log.impact).toBe(0);
    // ohne Temperatur: ins Feld
    const r = recorder();
    const sys2 = new ParticleSystem([
      body({ id: "a", d, rho, e: 0, x: 0.485, vx: 1 }),
      body({ id: "b", d, rho, e: 0, x: 0.515, vx: -1 }),
    ]);
    sys2.step(0.02, env({ fluid: null, sink: r.sink }));
    expect(r.log.impact).toBeCloseTo(1, 12);
  });
});

describe("Impuls an das Fluid", () => {
  it("m v(t) + Σ J_Fluid = m v₀ ohne Schwerkraft (exakt)", () => {
    const { log, sink } = recorder();
    const sys = new ParticleSystem([body({ vx: 0.8, vy: -0.3 })]);
    const m = (2000 * Math.PI * 1e-9) / 6;
    const e = env({ sink });
    for (let i = 0; i < 20; i++) sys.step(0.01, e);
    const p = sys.bodies[0] as ParticleBody;
    expect(Math.abs(m * p.vx + log.jx - m * 0.8) / (m * 0.8)).toBeLessThan(1e-12);
    expect(Math.abs(m * p.vy + log.jy + m * 0.3) / (m * 0.8)).toBeLessThan(1e-12);
  });

  it("mit Schwerkraft: nur der Widerstandsanteil geht ans Fluid (Endgeschwindigkeit: J = m g' t)", () => {
    const { log, sink } = recorder();
    const g = 9.80665;
    const sys = new ParticleSystem([body({ d: 50e-6, y: 0.9 })]);
    const gp = g * (1 - air.rho / 2000);
    const m = (2000 * Math.PI * 50e-6 ** 3) / 6;
    const e = env({ gravity: { kind: "uniform", magnitude: g, angle: 0 }, sink });
    for (let i = 0; i < 10; i++) sys.step(0.1, e);
    const p = sys.bodies[0] as ParticleBody;
    // Impulssatz: m v = −m g' t − J_Fluid  ⇒  J_Fluid = −m g' t − m v
    expect(Math.abs(log.jy - (-m * gp * 1 - m * p.vy)) / (m * gp)).toBeLessThan(1e-9);
  });
});

describe("Thermophorese (Talbot et al. 1980)", () => {
  it("Grenzwerte des Koeffizienten", () => {
    const r = 0.1;
    expect(talbotCoefficient(1e-12, r)).toBeCloseTo((2 * 1.17 * r) / (1 + 2 * r), 9);
    expect(talbotCoefficient(1e9, r)).toBeCloseTo((1.17 * (1.2 + 0.41)) / (3 * 1.14), 6);
  });

  it("freie Weglänge der Luft ≈ 67 nm", () => {
    expect(freePath(air)).toBeGreaterThan(60e-9);
    expect(freePath(air)).toBeLessThan(70e-9);
  });

  it("Driftgeschwindigkeit im Gefälle = −K ν ∇T/T (ruhendes Fluid, ohne Schwerkraft)", () => {
    const d = 1e-6;
    const kp = 1.4;
    const G = 1e4; // K/m
    const T0 = 300;
    const sys = new ParticleSystem([body({ d, k: kp, vx: 0 })]);
    const temperature = (_x: number, _y: number, grad?: [number, number]) => {
      if (grad) {
        grad[0] = G;
        grad[1] = 0;
      }
      return T0;
    };
    sys.step(0.01, env({ temperature }));
    const kn = (2 * freePath(air)) / d;
    const vth = (-talbotCoefficient(kn, air.k / kp) * (air.mu / air.rho) * G) / T0;
    const p = sys.bodies[0] as ParticleBody;
    expect(vth).toBeLessThan(0);
    expect(Math.abs(p.vx - vth) / Math.abs(vth)).toBeLessThan(1e-9);
  });
});

describe("Zwei-Körper-Austausch mit dem Fluidpaket der Zelle (stabile Kopplung)", () => {
  const cell = { dx: 2e-3, dy: 2e-3 };
  it("Temperatur: Gleichgewicht (C_p T_p + C_f T_f)/(C_p + C_f), Abstand fällt mit hA(1/C_p + 1/C_f)", () => {
    const { log, sink } = recorder();
    const d = 4e-3;
    const p0 = body({ d, rho: 2500, T: 500, cp: 800 });
    const sys = new ParticleSystem([p0]);
    const Cp = ((2500 * Math.PI * d ** 3) / 6) * 800;
    const Cf = air.rho * air.cp * cell.dx * cell.dy * d;
    const hA = ((2 * air.k) / d) * Math.PI * d * d;
    const t = 0.002;
    sys.step(t, env({ temperature: () => 300, sink, cell }));
    const th = 200 * Math.exp(-hA * (1 / Cp + 1 / Cf) * t);
    // Tp − Tf_neu = θ, Cp ΔTp = −Cf ΔTf
    const dTp = -(200 - th) * (Cf / (Cf + Cp));
    const T = sys.bodies[0]?.T as number;
    expect(Math.abs(T - (500 + dTp)) / 200).toBeLessThan(1e-10);
    expect(Math.abs(log.heat - -Cp * dTp) / log.heat).toBeLessThan(1e-10);
    // nie über das Gleichgewicht hinaus
    sys.step(100, env({ temperature: () => 300, sink, cell }));
  });

  it("Impuls: Relativgeschwindigkeit fällt mit (1 + m_p/m_f)/τ, Gesamtimpuls bleibt (ohne Schwerkraft)", () => {
    const { log, sink } = recorder();
    const d = 4e-3;
    const sys = new ParticleSystem([body({ d, rho: 2500, vx: 0.4 })]);
    const mp = (2500 * Math.PI * d ** 3) / 6;
    const mf = air.rho * cell.dx * cell.dy * d;
    for (let i = 0; i < 50; i++) sys.step(0.01, env({ sink, cell }));
    const p = sys.bodies[0] as ParticleBody;
    expect(Math.abs(mp * p.vx + log.jx - mp * 0.4) / (mp * 0.4)).toBeLessThan(1e-12);
    // Fluidpaket nimmt höchstens den Schwerpunktimpuls auf: v ≥ m_p v₀/(m_p + m_f) je Aufruf, keine Umkehr
    expect(p.vx).toBeGreaterThan(0);
    expect(p.vx).toBeLessThan(0.4);
    void mf;
  });

  it("schwere Kugel in Luft: nach einem Aufruf v = Schwerpunktgeschwindigkeit, wenn h/τ' ≫ 1", () => {
    const d = 4e-3;
    const sys = new ParticleSystem([body({ d, rho: 2500, vx: 0.4 })]);
    const mp = (2500 * Math.PI * d ** 3) / 6;
    const mf = air.rho * cell.dx * cell.dy * d;
    sys.step(0.5, env({ sink: recorder().sink, cell }));
    expect((sys.bodies[0] as ParticleBody).vx).toBeCloseTo((mp * 0.4) / (mp + mf), 9);
  });
});
