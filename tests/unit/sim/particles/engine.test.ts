// Task_38: f64-Partikelkern gegen analytische Orakel (Aufarbeitung docs/research/Task_38-partikel-bewegung.md,
// Abschnitt 6). Nie gegen die eigene Ausgabe: Stokes-Formel, Fixpunkt von Schiller-Naumann (hier per Bisektion
// gelöst), Wurfparabel, Stoßzahl, Impuls-/Energieerhaltung, Abstand zu Körpern, Quellenzählung, Kreisbahn.
import { describe, expect, it } from "vitest";
import {
  type FeederSpec,
  feederBirth,
  type ParticleBody,
  type ParticleEnv,
  ParticleSystem,
  schillerNaumann,
} from "../../../../src/sim/particles/engine";

const G = 9.80665;
const water = { rho: 998.2, mu: 1.002e-3 };

function env(extra: Partial<ParticleEnv> = {}): ParticleEnv {
  return {
    width: 1,
    height: 1,
    gravity: { kind: "uniform", magnitude: G, angle: 0 },
    fluid: null,
    collisions: true,
    ...extra,
  };
}

function body(extra: Partial<ParticleBody> = {}): ParticleBody {
  return { id: "p", x: 0.5, y: 0.5, vx: 0, vy: 0, d: 0.002, rho: 2500, e: 0.8, ...extra };
}

describe("Widerstand und Sinken", () => {
  it("Stokes-Sinkgeschwindigkeit (Re_p ≪ 1) innerhalb 1 %", () => {
    const d = 20e-6;
    const rho = 2500;
    const vt = ((rho - water.rho) * G * d * d) / (18 * water.mu);
    const sys = new ParticleSystem([body({ d, rho, y: 0.9 })]);
    sys.step(0.1, env({ fluid: water }));
    const p = sys.bodies[0] as ParticleBody;
    expect(p.vx).toBe(0);
    expect(Math.abs(-p.vy - vt) / vt).toBeLessThan(0.01);
  });

  it("Endgeschwindigkeit = Fixpunkt von Schiller-Naumann (1e-9)", () => {
    const d = 0.5e-3;
    const rho = 2500;
    const gp = G * (1 - water.rho / rho);
    const tau = (rho * d * d) / (18 * water.mu);
    // Fixpunkt v = τ·g'/f(Re(v)) unabhängig per Bisektion
    let lo = 0;
    let hi = tau * gp;
    for (let i = 0; i < 200; i++) {
      const v = (lo + hi) / 2;
      const re = (water.rho * v * d) / water.mu;
      const r = (tau * gp) / (1 + 0.15 * re ** 0.687) - v;
      if (r > 0) lo = v;
      else hi = v;
    }
    const vt = (lo + hi) / 2;
    const sys = new ParticleSystem([body({ d, rho, y: 0.9 })]);
    for (let i = 0; i < 200; i++) sys.step(0.01, env({ fluid: water, height: 10 }));
    const p = sys.bodies[0] as ParticleBody;
    expect(Math.abs(-p.vy - vt) / vt).toBeLessThan(1e-9);
  });

  it("Annäherung an die Endgeschwindigkeit: 1 − e^(−t/τ) bei festem f (Stokes-Grenzfall)", () => {
    const d = 10e-6;
    const rho = 2000;
    const gp = G * (1 - water.rho / rho);
    const tau = (rho * d * d) / (18 * water.mu);
    const sys = new ParticleSystem([body({ d, rho, y: 0.5 })]);
    const t = tau; // eine Zeitkonstante
    sys.step(t, env({ fluid: water }));
    const p = sys.bodies[0] as ParticleBody;
    // f ≈ 1 (Re ~ 1e-6); Abweichung f − 1 ≈ 0,15·Re^0,687 ~ 1e-5 relativ
    const expected = tau * gp * (1 - Math.exp(-1));
    expect(Math.abs(-p.vy - expected) / expected).toBeLessThan(1e-4);
  });

  it("leichter als das Fluid: Partikel steigt", () => {
    const sys = new ParticleSystem([body({ rho: 500, d: 1e-4 })]);
    sys.step(0.5, env({ fluid: water }));
    expect((sys.bodies[0] as ParticleBody).vy).toBeGreaterThan(0);
  });

  it("strömendes Fluid zieht das Partikel mit (gewichtslos: v → u)", () => {
    const sys = new ParticleSystem([body({ d: 1e-4, rho: 1000 })]);
    const e = env({
      fluid: water,
      gravity: { kind: "uniform", magnitude: 0, angle: 0 },
      velocity: (_x, _y, out) => {
        out[0] = 0.01;
        out[1] = 0;
      },
    });
    sys.step(1, e);
    expect((sys.bodies[0] as ParticleBody).vx).toBeCloseTo(0.01, 9);
  });

  it("Schiller-Naumann-Faktor und Newton-Bereich", () => {
    expect(schillerNaumann(0)).toBe(1);
    expect(schillerNaumann(100)).toBeCloseTo(1 + 0.15 * 100 ** 0.687, 12);
    expect(schillerNaumann(2000)).toBeCloseTo((0.44 * 2000) / 24, 12);
  });
});

describe("ballistisch und Stöße", () => {
  it("schiefer Wurf ohne Fluid folgt der Parabel (1e-12)", () => {
    const sys = new ParticleSystem([body({ x: 0.1, y: 0.1, vx: 1, vy: 3 })]);
    let t = 0;
    for (let i = 0; i < 10; i++) {
      sys.step(0.02, env({ height: 10, width: 10 }));
      t += 0.02;
    }
    const p = sys.bodies[0] as ParticleBody;
    expect(Math.abs(p.x - (0.1 + t))).toBeLessThan(1e-12);
    expect(Math.abs(p.y - (0.1 + 3 * t - 0.5 * G * t * t))).toBeLessThan(1e-12);
    expect(Math.abs(p.vy - (3 - G * t))).toBeLessThan(1e-12);
  });

  it("Aufprall am Boden: Rückprall mit e·v (Wand e = 1, Material-e über Körper)", () => {
    const r = 0.001;
    const sys = new ParticleSystem([body({ y: r, vy: -2, e: 0.5 })]);
    sys.step(1e-4, env({ gravity: { kind: "uniform", magnitude: 0, angle: 0 } }));
    const p = sys.bodies[0] as ParticleBody;
    // Rand: e = (e_p + e_Rand)/2 = (0,5 + 1)/2
    expect(p.vy).toBeCloseTo(0.75 * 2, 9);
    expect(p.y).toBeGreaterThanOrEqual(r - 1e-12);
  });

  it("Aufprall auf einen Körper mit Material-Stoßzahl", () => {
    const r = 0.001;
    const e = env({
      gravity: { kind: "uniform", magnitude: 0, angle: 0 },
      // Halbraum y < 0,4 als Körper mit e = 0,6
      obstacle: (_x, y, out) => {
        out.d = y - 0.4;
        out.nx = 0;
        out.ny = 1;
        return 0.6;
      },
    });
    const sys = new ParticleSystem([body({ y: 0.4 + r, vy: -1, e: 0.8 })]);
    sys.step(1e-4, e);
    const p = sys.bodies[0] as ParticleBody;
    expect(p.vy).toBeCloseTo(0.7, 9);
    expect(p.y).toBeGreaterThanOrEqual(0.4 + r - 1e-12);
  });

  it("zentraler elastischer Stoß: Impuls und Energie exakt (1e-12)", () => {
    const a = body({ id: "a", x: 0.4, y: 0.5, vx: 1, d: 0.02, rho: 1000, e: 1 });
    const b = body({ id: "b", x: 0.42, y: 0.5, vx: -0.5, d: 0.02, rho: 3000, e: 1 });
    const m = (p: ParticleBody) => (p.rho * Math.PI * p.d ** 3) / 6;
    const P0 = m(a) * a.vx + m(b) * b.vx;
    const E0 = 0.5 * m(a) * a.vx ** 2 + 0.5 * m(b) * b.vx ** 2;
    const sys = new ParticleSystem([a, b]);
    sys.step(1e-3, env({ gravity: { kind: "uniform", magnitude: 0, angle: 0 } }));
    const [p, q] = sys.bodies as [ParticleBody, ParticleBody];
    const P1 = m(p) * p.vx + m(q) * q.vx;
    const E1 = 0.5 * m(p) * p.vx ** 2 + 0.5 * m(q) * q.vx ** 2;
    expect(Math.abs(P1 - P0)).toBeLessThan(1e-12 * Math.abs(m(a)));
    expect(Math.abs(E1 - E0) / E0).toBeLessThan(1e-12);
    expect(p.vx).toBeLessThan(0);
  });

  it("ohne Stöße untereinander laufen Partikel durcheinander", () => {
    const a = body({ id: "a", x: 0.4, vx: 1, d: 0.02 });
    const b = body({ id: "b", x: 0.42, vx: -1, d: 0.02 });
    const sys = new ParticleSystem([a, b]);
    sys.step(1e-3, env({ gravity: { kind: "uniform", magnitude: 0, angle: 0 }, collisions: false }));
    expect((sys.bodies[0] as ParticleBody).vx).toBe(1);
  });

  it("viele Partikel fallen auf einen Kreis: nie tiefer als r im Körper", () => {
    const R = 0.15;
    const e = env({
      obstacle: (x, y, out) => {
        const dx = x - 0.5;
        const dy = y - 0.3;
        const L = Math.hypot(dx, dy);
        out.d = L - R;
        out.nx = dx / L;
        out.ny = dy / L;
        return 0.5;
      },
    });
    const ps: ParticleBody[] = [];
    for (let i = 0; i < 60; i++)
      ps.push(body({ id: `p${i}`, x: 0.3 + (i % 20) * 0.02, y: 0.7 + Math.floor(i / 20) * 0.03, d: 0.01 }));
    const sys = new ParticleSystem(ps);
    let minGap = Number.POSITIVE_INFINITY;
    for (let k = 0; k < 400; k++) {
      sys.step(1 / 120, e);
      for (const p of sys.bodies) minGap = Math.min(minGap, Math.hypot(p.x - 0.5, p.y - 0.3) - R - p.d / 2);
    }
    expect(minGap).toBeGreaterThanOrEqual(-1e-9);
    for (const p of sys.bodies) {
      expect(p.y).toBeGreaterThanOrEqual(p.d / 2 - 1e-12);
      expect(p.x).toBeGreaterThanOrEqual(p.d / 2 - 1e-12);
      expect(p.x).toBeLessThanOrEqual(1 - p.d / 2 + 1e-12);
    }
  });

  it("radiale Schwerkraft zieht zum Mittelpunkt", () => {
    const sys = new ParticleSystem([body({ x: 0.8, y: 0.5 })]);
    sys.step(0.01, env({ gravity: { kind: "radial", magnitude: G, x: 0.5, y: 0.5 } }));
    const p = sys.bodies[0] as ParticleBody;
    expect(p.vx).toBeCloseTo(-G * 0.01, 12);
    expect(p.vy).toBe(0);
  });

  it("offene Seite: Partikel verlassen das Gebiet und entfallen", () => {
    const sys = new ParticleSystem([body({ x: 0.999, vx: 5 })]);
    sys.step(0.01, env({ open: { east: true }, gravity: { kind: "uniform", magnitude: 0, angle: 0 } }));
    expect(sys.bodies).toHaveLength(0);
  });
});

describe("vorgegebene Bewegung", () => {
  it("Kreisbahn x = c + R·(cos, sin)(φ₀ + ωt) (1e-12), unbeeinflusst von Schwerkraft", () => {
    const sys = new ParticleSystem([
      body({ x: 0.7, y: 0.5, motion: { kind: "rotation", cx: 0.5, cy: 0.5, omega: 2 } }),
    ]);
    for (let i = 0; i < 7; i++) sys.step(0.1, env());
    const p = sys.bodies[0] as ParticleBody;
    expect(Math.abs(p.x - (0.5 + 0.2 * Math.cos(1.4)))).toBeLessThan(1e-12);
    expect(Math.abs(p.y - (0.5 + 0.2 * Math.sin(1.4)))).toBeLessThan(1e-12);
  });

  it("lineare Bewegung; stößt freie Partikel ab, bleibt selbst unbeeinflusst", () => {
    const k = body({ id: "k", x: 0.3, y: 0.5, d: 0.02, motion: { kind: "linear", vx: 1, vy: 0 } });
    const f = body({ id: "f", x: 0.321, y: 0.5, d: 0.02, e: 1 });
    const sys = new ParticleSystem([k, f]);
    sys.step(0.002, env({ gravity: { kind: "uniform", magnitude: 0, angle: 0 } }));
    const [a, b] = sys.bodies as [ParticleBody, ParticleBody];
    expect(Math.abs(a.x - 0.302)).toBeLessThan(1e-12);
    expect(a.vx).toBe(1);
    expect(b.vx).toBeGreaterThan(1.5);
  });

  it("Zurücksetzen stellt den Anfangszustand her", () => {
    const sys = new ParticleSystem([body({ vx: 1 })]);
    sys.step(0.1, env());
    sys.reset();
    expect(sys.bodies[0]).toMatchObject({ x: 0.5, y: 0.5, vx: 1, vy: 0 });
    expect(sys.time).toBe(0);
  });
});

describe("Quellen", () => {
  const feeder: FeederSpec = {
    id: "F",
    x: 0.5,
    y: 0.9,
    width: 0.2,
    angle: -Math.PI / 2,
    rate: 10,
    speed: 0,
    d: 0.002,
    rho: 1000,
    e: 0.8,
    max: 500,
  };

  it("Anzahl floor(rate·t), Geburtsort auf der Strecke (goldener Schnitt)", () => {
    const sys = new ParticleSystem([], [feeder]);
    const e = env({ gravity: { kind: "uniform", magnitude: 0, angle: 0 } });
    for (let i = 0; i < 13; i++) sys.step(0.1 + 1e-9, e);
    expect(sys.bodies).toHaveLength(Math.floor(10 * 1.3));
    for (const [k, p] of sys.bodies.entries()) {
      const b = feederBirth(feeder, k + 1);
      // Richtung −y: quer dazu ist x; s_k = (frac(kφ) − ½)·b
      const phi = (1 + Math.sqrt(5)) / 2;
      const s = (((k + 1) * phi) % 1) - 0.5;
      expect(b.x).toBeCloseTo(0.5 + s * 0.2, 12);
      expect(p.x).toBeCloseTo(b.x, 12);
      expect(p.y).toBeCloseTo(0.9, 12);
    }
  });

  it("Höchstzahl je Quelle", () => {
    const sys = new ParticleSystem([], [{ ...feeder, max: 5 }]);
    sys.step(2, env({ gravity: { kind: "uniform", magnitude: 0, angle: 0 } }));
    expect(sys.bodies).toHaveLength(5);
  });

  it("Partikel fliegen mit speed in Richtung angle los", () => {
    const sys = new ParticleSystem([], [{ ...feeder, speed: 2, rate: 1 }]);
    sys.step(1.001, env({ gravity: { kind: "uniform", magnitude: 0, angle: 0 } }));
    const p = sys.bodies[0] as ParticleBody;
    expect(p.vy).toBeCloseTo(-2, 12);
    expect(Math.abs(p.vx)).toBeLessThan(1e-12);
    expect(p.y).toBeCloseTo(0.9 - 2 * 0.001, 9);
  });
});
