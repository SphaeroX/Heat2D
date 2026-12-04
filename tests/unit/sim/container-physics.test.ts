// Physik-Orakel Behälter (Task_31, Aufarbeitung docs/research/Task_31-behaelter-fuellung.md 6.2, 6.3).
// A: stationäre radiale Leitung im Messingring, Wärmequelle in der Wasserfüllung: durch jeden Kreis im Ring
//    fließt genau P, also T(r_a) − T(r_b) = P·ln(r_b/r_a)/(2πk) (Lehrbuch Zylinderwand, Incropera/DeWitt 3.3).
// B: konzentrierte Kapazität (Bi = 0,015): Behälter = Gebiet, Robin-Ränder, T̄ − T∞ = (T₀ − T∞)·exp(−t/τ),
//    τ = C′/(h·U) mit C′ = Σ ρc_p·A über Wand und Füllung.
// Ganzer Szenenpfad: Zerlegung → Rasterung → Zusammenbau → f64-Referenzlöser.
import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../src/core/scene/types";
import { assembleProblem } from "../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import { solveSteady, stepImplicit } from "../../../src/sim/ref/implicit";
import { MAT, scene, shape } from "./raster/helpers";

const BRASS = { name: "Messing", k: 120, rho: 8440, cp: 377, phase: "solid" as const };
const WATER = { name: "Wasser", k: 0.59801, rho: 998.21, cp: 4184.1, phase: "fluid" as const };
const T_INF = 293.15;

describe("Orakel A: Kreisring mit Wärmequelle in der Füllung (stationär)", () => {
  const L = 0.12;
  const C = 0.06;
  const P = 10_000;
  const WANT = (P * Math.log(0.045 / 0.03)) / (2 * Math.PI * BRASS.k);

  function ring(n: number): SceneDocument {
    return scene({
      domain: { width: L, height: L },
      grid: { nx: n, ny: n },
      materials: { ...MAT, brass: BRASS, water: WATER },
      shapes: [
        shape(
          { kind: "rect", width: L, height: L },
          { x: C, y: C },
          { material: "brass", role: { kind: "fixed", temperature: T_INF } },
        ),
        shape(
          { kind: "ellipse", width: 0.1, height: 0.1 },
          { x: C, y: C },
          {
            material: "brass",
            container: {
              wallThickness: 0.025,
              fill: { material: "water", role: { kind: "heater", power: P } },
            },
          },
        ),
      ],
    });
  }

  function dT(n: number): number[] {
    const d = ring(n);
    const a = assembleProblem(d, rasterizeScene(d));
    const c = buildCoefficients(a.problem);
    const T = solveSteady(c, { tol: 1e-11, multigrid: {}, initial: a.T0 }).T;
    const h = L / n;
    const at = (x: number, y: number) => {
      const u = x / h - 0.5;
      const v = y / h - 0.5;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const fu = u - i;
      const fv = v - j;
      const t = (ii: number, jj: number) => T[jj * n + ii] as number;
      return (
        (1 - fu) * (1 - fv) * t(i, j) +
        fu * (1 - fv) * t(i + 1, j) +
        (1 - fu) * fv * t(i, j + 1) +
        fu * fv * t(i + 1, j + 1)
      );
    };
    return [0, 90, 45, 137].map((deg) => {
      const a8 = (deg * Math.PI) / 180;
      const T30 = at(C + 0.03 * Math.cos(a8), C + 0.03 * Math.sin(a8));
      const T45 = at(C + 0.045 * Math.cos(a8), C + 0.045 * Math.sin(a8));
      return T30 - T45;
    });
  }

  const fine = dT(200);
  const coarse = dT(100);
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  console.log(
    `Behälter-Kreisring: ΔT 100² ${mean(coarse).toFixed(4)} K, 200² ${mean(fine).toFixed(4)} K (einzeln ${fine.map((v) => v.toFixed(4)).join(", ")}), exakt ${WANT.toFixed(5)} K`,
  );

  it("Sollwert 5,37765 K", () => {
    expect(WANT).toBeCloseTo(5.37765, 4);
  });

  // Erreicht (Nachrechnung beim Start): Mittel −1,6 / −0,45 / −0,31 % bei 100² / 200² / 400²; einzelne
  // Strahlen −7,7…+4,6 / −2,8…+2,0 / −1,5…+0,9 % (Treppenrand des festen Außenkörpers, Ordnung ≈ 1).
  // Die 1 % der Aufarbeitung gelten deshalb für das Mittel, je Strahl 3,5 % bei 200².
  it("200² (0,6 mm): Mittel innerhalb 1 %, jeder Strahl innerhalb 3,5 %", () => {
    expect(Math.abs(mean(fine) / WANT - 1)).toBeLessThan(0.01);
    for (const v of fine) expect(Math.abs(v / WANT - 1)).toBeLessThan(0.035);
  });

  it("Konvergenz: Fehler des Mittels und größter Strahlfehler sinken von 100² auf 200² (Faktor ≥ 1,5)", () => {
    expect(Math.abs(mean(coarse) - WANT) / Math.abs(mean(fine) - WANT)).toBeGreaterThanOrEqual(1.5);
    const worst = (v: number[]) => Math.max(...v.map((x) => Math.abs(x - WANT)));
    expect(worst(coarse) / worst(fine)).toBeGreaterThanOrEqual(1.5);
  });
});

describe("Orakel B: konzentrierte Kapazität (Behälter = Gebiet, Robin h = 1)", () => {
  const S = 0.04;
  const T0 = 353.15;
  const robin = { type: "robin" as const, h: 1, Tinf: T_INF };

  function pot(level: number): SceneDocument {
    return scene({
      domain: { width: S, height: S },
      grid: { nx: 80, ny: 80 },
      initialTemperature: T0,
      boundary: { west: robin, east: robin, south: robin, north: robin },
      materials: { ...MAT, brass: BRASS, water: WATER },
      shapes: [
        shape(
          { kind: "rect", width: S, height: S },
          { x: S / 2, y: S / 2 },
          { material: "brass", container: { wallThickness: 0.002, fill: { material: "water", level } } },
        ),
      ],
    });
  }

  const rc = (m: { rho: number; cp: number }) => m.rho * m.cp;
  const A_WALL = S * S - 0.036 * 0.036;
  const C1 = rc(BRASS) * A_WALL + rc(WATER) * 0.036 * 0.036;
  const TAU = C1 / (1 * 4 * S);

  it("Sollwerte C′ = 6380,18 J/(m·K), τ = 39 876 s", () => {
    expect(C1).toBeCloseTo(6380.18, 1);
    expect(TAU).toBeCloseTo(39876, -1);
  });

  it("gespeicherte Kapazität aus den Rasterfeldern = C′ (rel. 10⁻¹²), auch halb gefüllt mit Luft", () => {
    for (const [level, want] of [
      [1, C1],
      [0.5, rc(BRASS) * A_WALL + (rc(WATER) + rc(MAT.air)) * 0.036 * 0.018],
    ] as const) {
      const d = pot(level);
      const a = assembleProblem(d, rasterizeScene(d));
      const V = (S / 80) ** 2;
      let C = 0;
      for (const v of a.problem.rhoCp) C += v * V;
      expect(Math.abs(C / want - 1)).toBeLessThan(1e-12);
    }
  });

  it("mittlere Temperatur bei τ/2, τ, 2τ: innerhalb 1,5 % von ΔT₀ und langsamer als konzentriert", () => {
    const d = pot(1);
    const a = assembleProblem(d, rasterizeScene(d));
    const c = buildCoefficients(a.problem);
    let T = Float64Array.from(a.T0);
    const steps = 400;
    const dt = (2 * TAU) / steps;
    const V = (S / 80) ** 2;
    const mean = () => {
      let e = 0;
      for (let p = 0; p < T.length; p++) e += (a.problem.rhoCp[p] as number) * V * ((T[p] as number) - T_INF);
      return e / C1;
    };
    const seen: [number, number][] = [];
    for (let s = 1; s <= steps; s++) {
      T = stepImplicit(c, T, dt, { tol: 1e-12, multigrid: {} }).T;
      if (s === steps / 4 || s === steps / 2 || s === steps) seen.push([s * dt, mean()]);
    }
    for (const [t, m] of seen) {
      const lumped = (T0 - T_INF) * Math.exp(-t / TAU);
      console.log(
        `Behälter konzentriert: t = ${t.toFixed(0)} s, T̄ − T∞ = ${m.toFixed(4)} K, konzentriert ${lumped.toFixed(4)} K`,
      );
      expect(Math.abs(m - lumped)).toBeLessThan(0.015 * (T0 - T_INF));
      // Rückwärts-Euler (Δt = τ/200) ist ebenfalls langsamer; Vorzeichen der Abweichung wie erwartet
      expect(m).toBeGreaterThan(lumped);
    }
  }, 120_000);
});
