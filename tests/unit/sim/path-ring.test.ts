// Physik-Orakel Pfadform (Task_23, Aufarbeitung 8.3): stationäre radiale Leitung durch einen Kreisring als
// Pfadform mit Loch (zwei Vier-Bogen-Konturen). Lehrbuchlösung der Zylinderwand (Incropera/DeWitt, Kap. 3.3):
// T(r) = T₁ + (T₂ − T₁)·ln(r/r₁)/ln(r₂/r₁), Q′ = 2πk(T₁ − T₂)/ln(r₂/r₁). Ganzer Szenenpfad: Rasterung →
// Zusammenbau → f64-MGPCG (stationär).
import { describe, expect, it } from "vitest";
import { pathFromEllipse } from "../../../src/core/scene/path";
import type { SceneDocument, Shape } from "../../../src/core/scene/types";
import { assembleProblem } from "../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import { maxStableDt, stepExplicit } from "../../../src/sim/ref/explicit";
import { solveSteady } from "../../../src/sim/ref/implicit";
import { scene, shape } from "./raster/helpers";

const L = 0.12;
const C = 0.06;
const R1 = 0.02;
const R2 = 0.05;
const K = 50;
const T1 = 353.15;
const T2 = 293.15;
const Q_EXACT = (2 * Math.PI * K * (T1 - T2)) / Math.log(R2 / R1);
const T_MID = T1 + ((T2 - T1) * Math.log(0.035 / R1)) / Math.log(R2 / R1);

function ringScene(n: number, ringAs: "path" | "ellipse"): SceneDocument {
  const ring: Shape =
    ringAs === "path"
      ? shape(
          {
            kind: "path",
            contours: [
              ...pathFromEllipse(2 * R2, 2 * R2).contours,
              ...pathFromEllipse(2 * R1, 2 * R1).contours,
            ],
          },
          { x: C, y: C },
          { material: "steel" },
        )
      : shape({ kind: "ellipse", width: 2 * R2, height: 2 * R2 }, { x: C, y: C }, { material: "steel" });
  return scene({
    domain: { width: L, height: L },
    grid: { nx: n, ny: n },
    shapes: [
      shape(
        { kind: "rect", width: L, height: L },
        { x: C, y: C },
        { material: "steel", role: { kind: "fixed", temperature: T2 } },
      ),
      ring,
      // heiße Scheibe: beim Pfad-Ring dieselbe Bézier-Kontur wie das Loch (deckt es exakt). Ein echter Kreis
      // ließe einen Spalt ≤ 2,7·10⁻⁴·r₁ der kalten Fläche frei; die Randzellen bekämen eine gemischte feste
      // Temperatur (Σφ·T_fix/Σφ) knapp unter T₁ und fielen aus der Q′-Zählung unten heraus.
      shape(
        ringAs === "path"
          ? pathFromEllipse(2 * R1, 2 * R1)
          : { kind: "ellipse", width: 2 * R1, height: 2 * R1 },
        { x: C, y: C },
        { material: "steel", role: { kind: "fixed", temperature: T1 } },
      ),
    ],
  });
}

function solve(doc: SceneDocument) {
  const a = assembleProblem(doc, rasterizeScene(doc));
  const c = buildCoefficients(a.problem);
  const T = solveSteady(c, { tol: 1e-11, multigrid: {}, initial: a.T0 }).T;
  const { nx, ny, dx, dy } = c.grid;
  // Q′: Wärmestrom aus den Zellen fester Temperatur T₁ in die freien Nachbarn (W/m)
  const hot = (p: number) => c.fixed[p] === 1 && Math.abs((c.fixedT[p] as number) - T1) < 1e-9;
  const free = (p: number) => c.fixed[p] !== 1;
  let Q = 0;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = j * nx + i;
      if (i + 1 < nx) {
        const g = c.gx[j * (nx - 1) + i] as number;
        if (hot(p) && free(p + 1)) Q += g * ((T[p] as number) - (T[p + 1] as number));
        if (hot(p + 1) && free(p)) Q += g * ((T[p + 1] as number) - (T[p] as number));
      }
      if (j + 1 < ny) {
        const g = c.gy[p] as number;
        if (hot(p) && free(p + nx)) Q += g * ((T[p] as number) - (T[p + nx] as number));
        if (hot(p + nx) && free(p)) Q += g * ((T[p + nx] as number) - (T[p] as number));
      }
    }
  // T(r = 0,035 m): bilinear aus den Zellmitten, Mittel über 8 Winkel
  const at = (x: number, y: number) => {
    const u = x / dx - 0.5;
    const v = y / dy - 0.5;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const t = (ii: number, jj: number) => T[jj * nx + ii] as number;
    return (
      (1 - fu) * (1 - fv) * t(i, j) +
      fu * (1 - fv) * t(i + 1, j) +
      (1 - fu) * fv * t(i, j + 1) +
      fu * fv * t(i + 1, j + 1)
    );
  };
  let Tm = 0;
  for (let k = 0; k < 8; k++) {
    const a8 = (2 * Math.PI * (k + 0.5)) / 8;
    Tm += at(C + 0.035 * Math.cos(a8), C + 0.035 * Math.sin(a8)) / 8;
  }
  return { Q, Tm };
}

describe("Kreisring als Pfadform: stationäre radiale Leitung", () => {
  const fine = solve(ringScene(256, "path"));
  const coarse = solve(ringScene(128, "path"));
  const ell = solve(ringScene(256, "ellipse"));
  console.log(
    `Kreisring: Q′ 128² ${coarse.Q.toFixed(1)}, 256² ${fine.Q.toFixed(1)}, Ellipsen ${ell.Q.toFixed(1)}, exakt ${Q_EXACT.toFixed(1)} W/m; T(35 mm) ${fine.Tm.toFixed(3)} K (exakt ${T_MID.toFixed(3)} K)`,
  );

  it("Sollwerte des Orakels", () => {
    expect(Q_EXACT).toBeCloseTo(20571.6, 1);
    expect(T_MID).toBeCloseTo(316.506, 3);
  });

  it("Q′ = 2πkΔT/ln(r₂/r₁) innerhalb 2 %", () => {
    expect(Math.abs(fine.Q / Q_EXACT - 1)).toBeLessThan(0.02);
  });

  it("T(r = 35 mm) innerhalb 0,3 K (Mittel über 8 Winkel)", () => {
    expect(Math.abs(fine.Tm - T_MID)).toBeLessThan(0.3);
  });

  it("Konvergenz: Fehler von Q′ sinkt von 128² auf 256² um mindestens Faktor 1,5", () => {
    expect(Math.abs(coarse.Q - Q_EXACT) / Math.abs(fine.Q - Q_EXACT)).toBeGreaterThanOrEqual(1.5);
  });

  it("Pfad-Ring = Ellipsen-Ring (bestehende Geometrie) innerhalb 0,1 %", () => {
    expect(Math.abs(fine.Q / ell.Q - 1)).toBeLessThan(1e-3);
  });
});

describe("Energiebilanz Freiformquelle", () => {
  it("Pfadform mit Loch als Wärmequelle 100 W/m im adiabaten Gebiet: ΔE = P·t (rel. < 1·10⁻¹²)", () => {
    const src = shape(
      {
        kind: "path",
        contours: [
          [
            [-0.03, 0, 0, -0.02, 0, 0.02],
            [0, 0.03, -0.02, 0, 0.015, 0],
            [0.035, 0],
            [0, -0.025, 0.02, 0, -0.01, 0.005],
          ],
          ...pathFromEllipse(0.02, 0.012).contours,
        ],
      },
      { x: C, y: C, rotation: 0.4 },
      { material: "steel", role: { kind: "heater", power: 100 } },
    );
    const doc = scene({ domain: { width: L, height: L }, grid: { nx: 64, ny: 64 }, shapes: [src] });
    const a = assembleProblem(doc, rasterizeScene(doc));
    const c = buildCoefficients(a.problem);
    // explizit (exakt bis auf Rundung); Zuwachs direkt als Σ C·(T − T₀) ohne Auslöschung
    const dt = maxStableDt(c);
    const steps = 400;
    let T = Float64Array.from(a.T0);
    let next = new Float64Array(T.length);
    for (let s = 0; s < steps; s++) {
      stepExplicit(c, T, dt, next);
      [T, next] = [next, T];
    }
    let gain = 0;
    for (let p = 0; p < T.length; p++)
      gain += (c.cap[p] as number) * ((T[p] as number) - (a.T0[p] as number));
    expect(Math.abs(gain / (100 * dt * steps) - 1)).toBeLessThan(1e-12);
  });
});
