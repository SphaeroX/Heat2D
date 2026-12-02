import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { summarizeBalance } from "../../../../src/sim/balance";
import { CpuEngine } from "../../../../src/sim/cpu/engine";
import { MODES } from "../../../../src/sim/modes";
import { CpuRasterBackend, SceneCompiler } from "../../../../src/sim/raster/compiler";
import { SingularProblemError } from "../../../../src/sim/ref/implicit";
import { RefHeatSolver } from "../../../../src/sim/ref-solver";
import { sampleScene } from "../../core/scene/fixtures";

// Task_12: Rechenkern des CPU-Modus (läuft im Worker, hier direkt in Node getestet). Orakel: der
// f64-Referenzlöser selbst (bitgleich) und analytische Lösungen (1D-Wand: T linear, q = kΔT/L).

/** 1D-Wand: k = 2 W/(m·K), Dirichlet 300 K (West) / 280 K (Ost), oben/unten adiabat. */
function wall(nx = 20, ny = 10): SceneDocument {
  return {
    name: "Wand",
    domain: { width: 0.1, height: 0.05 },
    grid: { nx, ny },
    initialTemperature: 290,
    background: { material: "m" },
    boundary: {
      west: { type: "dirichlet", T: 300 },
      east: { type: "dirichlet", T: 280 },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: { m: { name: "M", k: 2, rho: 1000, cp: 1000, phase: "solid" } },
    shapes: [],
    sensors: [
      { id: "T1", name: "", kind: "thermometer", x: 0.03, y: 0.02 },
      { id: "Q1", name: "", kind: "heatFlux", x: 0.05, y: 0.025, length: 0.04, angle: 0 },
    ],
  };
}

async function reference(doc: SceneDocument) {
  const r = await new SceneCompiler(new CpuRasterBackend()).compile(doc);
  const s = new RefHeatSolver(r.problem, { tRef: r.tRef });
  s.setTemperature(r.T0);
  return { s, r };
}

describe("CpuEngine", () => {
  it("Szene übernehmen: Gitter, Anfangsfeld (θ = T − T_ref) und Feldstatistik", async () => {
    const doc = sampleScene();
    const eng = new CpuEngine();
    const info = await eng.setScene(doc, true);
    expect(info.grid).toEqual({ nx: 40, ny: 20 });
    expect(info.heaters.length).toBe(1);
    const f = await eng.frame({ steps: 0, arrows: null });
    if (!f) throw new Error("kein Bild");
    const { r } = await reference(doc);
    expect(f.nx).toBe(40);
    expect(f.tRef).toBe(r.tRef);
    let mn = Number.POSITIVE_INFINITY;
    let mx = Number.NEGATIVE_INFINITY;
    for (let p = 0; p < r.T0.length; p++) {
      expect(f.theta[p]).toBeCloseTo((r.T0[p] as number) - r.tRef, 4);
      mn = Math.min(mn, r.T0[p] as number);
      mx = Math.max(mx, r.T0[p] as number);
    }
    expect(f.field.minK).toBe(mn);
    expect(f.field.maxK).toBe(mx);
    expect(Number.isNaN(f.field.qMax)).toBe(true);
    expect(f.time).toBe(0);
    expect(f.stepCount).toBe(0);
  });

  it("Schritte im Modus Interaktiv sind bitgleich zum Referenzlöser (RKL2, 27·Δt_pos), Bilanz exakt", async () => {
    const doc = sampleScene();
    const eng = new CpuEngine();
    await eng.setScene(doc, true);
    const f = await eng.frame({ steps: 3, arrows: null });
    if (!f) throw new Error("kein Bild");
    const { s } = await reference(doc);
    s.setTimeStep(s.dtPos * MODES.interactive.stepFactor);
    s.step(3);
    const T = await s.readTemperature();
    expect(f.plan?.scheme).toBe("rkl2");
    expect(f.plan?.dt).toBe(s.dtPos * 27);
    expect(f.stepCount).toBe(3);
    expect(f.time).toBeCloseTo(3 * s.dtPos * 27, 12);
    for (let p = 0; p < T.length; p++) expect(f.theta[p]).toBe(Math.fround((T[p] as number) - f.tRef));
    const e = f.energy;
    if (!e) throw new Error("keine Bilanz");
    const b = summarizeBalance(e);
    expect(b.relError).toBeLessThan(1e-9);
    expect(f.computeMs).toBeGreaterThanOrEqual(0);
  });

  it("Modus Genau: Teilschritt 4·Δt_pos (RKL2 s = 4)", async () => {
    const eng = new CpuEngine();
    eng.setMode("accurate");
    await eng.setScene(sampleScene(), true);
    const f = await eng.frame({ steps: 1, arrows: null });
    expect(f?.plan?.stages).toBe(4);
    expect((f?.plan?.dt ?? 0) / (f?.plan?.dtPos ?? 1)).toBeCloseTo(4, 12);
  });

  it("Szenenänderung bei gleichem Gitter: Feld bleibt, Zeit läuft weiter; Laden setzt auf t = 0", async () => {
    const doc = sampleScene();
    const eng = new CpuEngine();
    await eng.setScene(doc, true);
    const a = await eng.frame({ steps: 4, arrows: null });
    const moved: SceneDocument = {
      ...doc,
      shapes: doc.shapes.map((s) =>
        s.id === "s1" ? { ...s, transform: { ...s.transform, x: s.transform.x + 0.01 } } : s,
      ),
    };
    await eng.setScene(moved, false);
    const b = await eng.frame({ steps: 0, arrows: null });
    expect(b?.time).toBeCloseTo(a?.time ?? Number.NaN, 12);
    expect(b?.stepCount).toBe(4);
    // Feld außerhalb der Scheibe unverändert (nicht auf T₀ zurückgesetzt)
    const p = 2 * 40 + 38;
    expect(b?.theta[p]).toBe(a?.theta[p]);
    await eng.setScene(moved, true);
    const c = await eng.frame({ steps: 0, arrows: null });
    expect(c?.time).toBe(0);
    expect(c?.stepCount).toBe(0);
  });

  it("nur Sensoren geändert: keine neue Rasterung, Bilanz läuft weiter", async () => {
    const doc = wall();
    const eng = new CpuEngine();
    await eng.setScene(doc, true);
    await eng.frame({ steps: 5, arrows: null });
    const info = await eng.setScene({ ...doc, sensors: [] }, false);
    expect(info.physicsChanged).toBe(false);
    const f = await eng.frame({ steps: 0, arrows: null });
    expect(f?.energy?.steps).toBe(5);
  });

  it("Gitterwechsel: neues Gitter mit Anfangsfeld", async () => {
    const doc = wall();
    const eng = new CpuEngine();
    await eng.setScene(doc, true);
    await eng.frame({ steps: 2, arrows: null });
    const info = await eng.setScene({ ...doc, grid: { nx: 10, ny: 5 } }, false);
    expect(info.grid).toEqual({ nx: 10, ny: 5 });
    const f = await eng.frame({ steps: 0, arrows: null });
    expect(f?.theta.length).toBe(50);
    expect(f?.time).toBe(0);
    expect(f?.theta[25]).toBeCloseTo(0, 6); // T₀ = 290 K = T_ref
  });

  it("stationär lösen: 1D-Wand – Thermometer linear, Wärmestrom und Pfeile = kΔT/L (analytisch)", async () => {
    const eng = new CpuEngine();
    eng.setProbe(wall().sensors ?? []);
    await eng.setScene(wall(), true);
    const progress: number[] = [];
    const res = await eng.solveSteady({ tol: 1e-10, onProgress: (p) => progress.push(p) });
    expect(res.converged).toBe(true);
    expect(progress.length).toBeGreaterThan(1);
    expect(progress.at(-1)).toBe(1);
    const win = { s: 2, a0: 0, b0: 0, na: 10, nb: 5 };
    const f = await eng.frame({ steps: 0, arrows: win });
    if (!f) throw new Error("kein Bild");
    // T(x) = 300 − 200·x, q = 2·20/0,1 = 400 W/m², Linie 0,04 m → 16 W/m
    expect(f.sensors[0]).toBeCloseTo(300 - 200 * 0.03, 5);
    expect(f.sensors[1]).toBeCloseTo(400 * 0.04, 4);
    const arrows = f.arrows;
    if (!arrows) throw new Error("keine Pfeile");
    expect(arrows.length).toBe(4 * 50);
    for (let k = 0; k < 50; k++) {
      expect(arrows[4 * k]).toBe(((k % 10) + 0.5) * 2);
      expect(arrows[4 * k + 1]).toBe((Math.floor(k / 10) + 0.5) * 2);
      expect(arrows[4 * k + 2]).toBeCloseTo(400, 2);
      // q_y = 0 bis auf die Löser-Toleranz (hier η = 1e-10)
      expect(Math.abs(arrows[4 * k + 3] as number)).toBeLessThan(1e-6 * 400);
    }
    expect(f.field.qMax).toBeCloseTo(400, 2);
    expect(f.field.minK).toBeGreaterThan(280);
    expect(f.field.maxK).toBeLessThan(300);
  });

  it("stationär lösen rückgängig (Abbruch nach Ende im Worker): Feld und Zeit wie vorher", async () => {
    const eng = new CpuEngine();
    await eng.setScene(wall(), true);
    const a = await eng.frame({ steps: 3, arrows: null });
    await eng.solveSteady({});
    eng.restoreBeforeSteady();
    const b = await eng.frame({ steps: 0, arrows: null });
    expect(b?.time).toBeCloseTo(a?.time ?? Number.NaN, 12);
    expect(Array.from(b?.theta ?? [])).toEqual(Array.from(a?.theta ?? []));
  });

  it("stationär lösen ohne Verankerung wirft SingularProblemError", async () => {
    const doc = wall();
    const eng = new CpuEngine();
    await eng.setScene(
      {
        ...doc,
        boundary: {
          west: { type: "adiabatic" },
          east: { type: "adiabatic" },
          south: { type: "adiabatic" },
          north: { type: "adiabatic" },
        },
      },
      true,
    );
    await expect(eng.solveSteady({})).rejects.toBeInstanceOf(SingularProblemError);
  });

  it("Reset: Anfangsfeld der aktuellen Szene, t = 0", async () => {
    const eng = new CpuEngine();
    await eng.setScene(wall(), true);
    const a = await eng.frame({ steps: 0, arrows: null });
    await eng.frame({ steps: 5, arrows: null });
    eng.reset();
    const b = await eng.frame({ steps: 0, arrows: null });
    expect(b?.time).toBe(0);
    expect(Array.from(b?.theta ?? [])).toEqual(Array.from(a?.theta ?? []));
  });

  it("ohne Szene kein Bild", async () => {
    expect(await new CpuEngine().frame({ steps: 1, arrows: null })).toBeNull();
  });
});
