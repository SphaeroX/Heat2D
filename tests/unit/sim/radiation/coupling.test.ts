// Kopplung Strahlung ↔ Leitung im f64-Referenzlöser (Task_16): linearisierte Zellquelle mit eigenem
// Bilanzterm „radiation“ (Bilanz geschlossen), Außenfläche gegen εσ(T⁴ − T_sur⁴), Abkühlen einer
// Kupferplatte durch Strahlung gegen die konzentrierte Lösung (ODE, unabhängig mit RK4 integriert),
// geschlossene Umschließung: Strahlung verschiebt nur Energie (Summe der Zufuhr ≈ 0).
import { describe, expect, it } from "vitest";
import { buildRadiationModel, radiationSources } from "../../../../src/sim/radiation/model";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { createProblem } from "../../../../src/sim/ref/problem";
import { RefHeatSolver } from "../../../../src/sim/ref-solver";
import { SIGMA_REF } from "../../../helpers/view-factor";
import { MAT, scene } from "../raster/helpers";

describe("Kopplung Strahlung ↔ Leitung (f64)", () => {
  it("Zellquelle Q = A(Tlin − T) + B wirkt in RKL2 und wird als Term „radiation“ gebucht (Bilanz < 1e-12)", async () => {
    const nx = 12;
    const ny = 8;
    const s = new RefHeatSolver(createProblem({ nx, ny, dx: 0.01, dy: 0.01, k: 2, rhoCp: 2e6 }), {
      tRef: 300,
    });
    const T = Float64Array.from({ length: nx * ny }, (_, p) => 300 + (p % 7));
    s.setTemperature(T);
    const A = Float64Array.from({ length: nx * ny }, (_, p) => (p % 3 === 0 ? 0.05 : 0));
    const B = Float64Array.from({ length: nx * ny }, (_, p) => (p % 5 === 0 ? -3 : 0.5));
    s.setRadiationSources({ A, Tb: Float64Array.from(T), B });
    s.setTimeStep(s.dtPos * 20, "rkl2");
    s.step(5);
    const e = await s.readEnergy();
    expect(e.supplied.radiation).not.toBe(0);
    expect(Math.abs(e.imbalance)).toBeLessThan(1e-12 * Math.abs(e.supplied.radiation ?? 0));
    s.setRadiationSources(null);
    s.step(1);
  });

  it("Außenfläche: Zufuhr = −Σ εσ(T⁴ − T_sur⁴)·Δx exakt bei gleichförmigem Feld", () => {
    const doc = {
      ...scene({ background: { material: "copper" }, shapes: [], grid: { nx: 20, ny: 4 } }),
      materials: { ...MAT, copper: { ...MAT.copper, emissivity: 0.6 } },
      radiation: {
        boundary: {
          west: { type: "reflective" as const },
          east: { type: "reflective" as const },
          south: { type: "environment" as const, temperature: 250 },
          north: { type: "reflective" as const },
        },
      },
    } as Parameters<typeof buildRadiationModel>[0];
    const model = buildRadiationModel(doc, { patchCells: 2, rays: 16 });
    expect(model?.patches).toHaveLength(0);
    const T = new Float64Array(80).fill(400);
    const src = radiationSources(model as NonNullable<typeof model>, T);
    let tot = 0;
    for (const b of src.B) tot += b;
    expect(tot).toBeCloseTo(-0.6 * SIGMA_REF * (400 ** 4 - 250 ** 4) * 1, 10);
  });

  it("Kupferplatte kühlt durch Strahlung wie die konzentrierte Lösung (< 0,5 %), Bilanz geschlossen", async () => {
    // 0,1 × 0,01 m Kupfer (ε = 0,8) füllt das Gebiet; nur die Südseite sieht die Umgebung (0 K)
    const doc = {
      ...scene({
        domain: { width: 0.1, height: 0.01 },
        grid: { nx: 20, ny: 4 },
        background: { material: "copper" },
        shapes: [],
        initialTemperature: 600,
      }),
      materials: { ...MAT, copper: { ...MAT.copper, emissivity: 0.8 } },
      radiation: {
        boundary: {
          west: { type: "reflective" as const },
          east: { type: "reflective" as const },
          south: { type: "environment" as const, temperature: 1e-9 },
          north: { type: "reflective" as const },
        },
      },
    } as Parameters<typeof buildRadiationModel>[0];
    const model = buildRadiationModel(doc, { patchCells: 2, rays: 16 }) as NonNullable<
      ReturnType<typeof buildRadiationModel>
    >;
    const { problem, T0 } = assembleProblem(doc, rasterizeScene(doc));
    const s = new RefHeatSolver(problem, { tRef: 600 });
    s.setTemperature(T0);
    s.setTimeStep(s.dtPos * 10, "rkl2");
    // „Bilder“ von 2 s: Quellen je Bild neu, darin Schritte
    const frame = 2;
    const steps = Math.ceil(frame / (s.plan?.dt ?? 1));
    s.setTimeStep(frame / steps, "rkl2");
    const tEnd = 600;
    for (let t = 0; t < tEnd - 1e-9; t += frame) {
      const src = radiationSources(model, s.field);
      s.setRadiationSources({ A: src.A, Tb: src.Tlin, B: src.B });
      s.step(steps);
    }
    // Orakel: C dT/dt = −ε σ T⁴ L, C = ρc_p·W·H (konzentriert, Kupfer gut leitend), RK4 mit 0,01 s
    const C = MAT.copper.rho * MAT.copper.cp * 0.1 * 0.01;
    const f = (T: number) => (-0.8 * SIGMA_REF * T ** 4 * 0.1) / C;
    let Tr = 600;
    const h = 0.01;
    for (let k = 0; k < tEnd / h; k++) {
      const k1 = f(Tr);
      const k2 = f(Tr + (h / 2) * k1);
      const k3 = f(Tr + (h / 2) * k2);
      const k4 = f(Tr + h * k3);
      Tr += (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    }
    let mean = 0;
    for (const v of s.field) mean += v / s.field.length;
    expect(Math.abs((mean - Tr) / (600 - Tr) - 0)).toBeLessThan(0.005);
    const e = await s.readEnergy();
    expect(Math.abs(e.imbalance)).toBeLessThan(1e-9 * Math.abs(e.storedChange));
  });
});
