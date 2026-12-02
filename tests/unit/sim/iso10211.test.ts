import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseScene } from "../../../src/core/scene/serialize";
import { assembleProblem } from "../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import { solveSteady } from "../../../src/sim/ref/implicit";
import {
  bottomHeatFlow,
  CASE1_REF,
  CASE2_BOTTOM,
  CASE2_POINTS,
  CASE2_Q,
  type CellField,
  case1Analytic,
  evaluateCase1,
  evaluateCase2,
  ISO_TOL_Q,
  ISO_TOL_T,
} from "../../helpers/iso10211";

// ISO 10211:2017, Referenzfälle 1 und 2 über den ganzen Szenenpfad (JSON → Rasterung → f64-MGPCG,
// stationär). Orakel: Normsollwerte (±0,1 K, ±0,1 W/m) und für Fall 1 zusätzlich die analytische
// Reihenlösung. Aufarbeitung Task_11, Abschnitt 6.

function load(name: string) {
  return parseScene(
    readFileSync(new URL(`../../../src/core/scene/examples/${name}.json`, import.meta.url), "utf8"),
  );
}

function solveScene(name: string): CellField {
  const doc = load(name);
  const a = assembleProblem(doc, rasterizeScene(doc));
  const c = buildCoefficients(a.problem);
  const T = solveSteady(c, { tol: 1e-10, multigrid: {}, initial: a.T0 }).T;
  const { nx, ny, dx, dy } = a.problem.grid;
  return { nx, ny, dx, dy, T: T.map((v) => v - 273.15), k: a.problem.k };
}

describe("ISO 10211 Fall 1 (halbe quadratische Stütze)", () => {
  const f = solveScene("iso10211-fall1");
  const rows = evaluateCase1(f);

  it("analytische Reihenlösung reproduziert die Normwerte (Orakel-Selbstprüfung)", () => {
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 4; c++) {
        const ref = CASE1_REF[r]?.[c] as number;
        expect(Math.abs(case1Analytic(c + 1, 7 - r) - ref)).toBeLessThanOrEqual(0.05 + 1e-9);
      }
    expect(case1Analytic(4, 4)).toBeCloseTo(5, 10);
  });

  it("alle 28 Temperaturen innerhalb ±0,1 K der Norm", () => {
    let worst = 0;
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 4; c++)
        worst = Math.max(worst, Math.abs((rows[r]?.[c] as number) - (CASE1_REF[r]?.[c] as number)));
    console.log(`ISO 10211 Fall 1 (f64, ${f.nx}×${f.ny}): max. Abweichung ${worst.toFixed(4)} K`);
    expect(worst).toBeLessThanOrEqual(ISO_TOL_T);
  });

  it("alle 28 Temperaturen innerhalb 0,02 K der analytischen Lösung", () => {
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 4; c++)
        expect(Math.abs((rows[r]?.[c] as number) - case1Analytic(c + 1, 7 - r))).toBeLessThan(0.02);
  });
});

describe("ISO 10211 Fall 2 (Wärmebrücke, vier Materialien)", () => {
  const f = solveScene("iso10211-fall2");
  const v = evaluateCase2(f);

  it.each(CASE2_POINTS.map((p) => [p.name, p.ref] as const))("Punkt %s = %f °C ± 0,1 K", (name, ref) => {
    expect(Math.abs((v[name] as number) - ref)).toBeLessThanOrEqual(ISO_TOL_T);
  });

  it("Wärmestrom 9,5 W/m ± 0,1 W/m", () => {
    const q = bottomHeatFlow(f, CASE2_BOTTOM.h, CASE2_BOTTOM.tInf);
    console.log(
      `ISO 10211 Fall 2 (f64, ${f.nx}×${f.ny}): ${CASE2_POINTS.map((p) => `${p.name} ${(v[p.name] as number).toFixed(3)}`).join(", ")}, Q = ${q.toFixed(4)} W/m`,
    );
    expect(Math.abs(q - CASE2_Q)).toBeLessThanOrEqual(ISO_TOL_Q);
  });
});
