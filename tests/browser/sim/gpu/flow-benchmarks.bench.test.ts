import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { summarizeAdapter } from "../../../../src/sim/gpu/detect";
import { GpuFlowSolver } from "../../../../src/sim/gpu/flow";
import { MODES } from "../../../../src/sim/modes";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import {
  boxMomentum,
  boxSurfaceForce,
  flowProblemFromFields,
  openFlowProblem,
  streamExtremum,
  streamFunction,
  upCrossings,
} from "../../../../src/sim/ref/flow-analysis";
import { requireDevice } from "../../helpers/gpu";

// Strömungs-Benchmarks (Task_13) im Modus „Genau“ gegen veröffentlichte Werte
// (docs/research/Task_13-stroemung-projektion.md, Abschnitt 4):
// - Deckelgetriebener Hohlraum Re = 1000: |ψ|min = 0,1189366 (Botella & Peyret 1998, über Erturk et al.), 1 %.
// - DFG 2D-2 (Re = 100): St = 0,30188 (2 %), C_D,max = 3,2200 (3 %) (FEATFLOW-Feinstlösung);
//   offizielle Intervalle Schäfer & Turek 1996: St ∈ [0,295; 0,305], C_D,max ∈ [3,22; 3,24], C_L,max ∈ [0,99; 1,01].
// Laufzeit auf der Entwicklungs-GPU je Fall ≈ 1–3 min. Software-Adapter: nur Hohlraum Re = 100 grob
// (Ghia 0,1034, 3 %), weil die vollen Fälle dort Stunden dauern würden.

const BOTELLA_PSI = 0.1189366;
const GHIA_RE100_PSI = 0.1034;
const DFG_ST = 0.30188;
const DFG_CD_MAX = 3.22;

let device: GPUDevice;
let software = false;
beforeAll(async () => {
  const r = await requireDevice();
  device = r.device;
  software = summarizeAdapter(r.adapter).isFallback;
});
afterAll(() => device?.destroy());

const cfg = MODES.accurate.flow;

async function cavity(
  n: number,
  Re: number,
  tEnd: number,
): Promise<{ psi: number; x: number; y: number; ms: number }> {
  const h = 1 / n;
  const pr = openFlowProblem({ nx: n, ny: n, dx: h, dy: h }, 1, 1 / Re, {
    west: { type: "wall" },
    east: { type: "wall" },
    south: { type: "wall" },
    north: { type: "wall", velocity: 1 },
  });
  const gpu = GpuFlowSolver.create(device, pr);
  gpu.setTimeControl({ cfl: cfg.cfl });
  gpu.setPressureSolver({ tol: cfg.pressureTol, iterations: cfg.pressureIterations });
  const t0 = performance.now();
  let c = await gpu.readClock();
  while (c.time < tEnd) {
    gpu.step(1000);
    c = await gpu.readClock();
    expect(c.failed).toBe(false);
  }
  const st = await gpu.readState();
  const e = streamExtremum(gpu.geometry, streamFunction(gpu.geometry, st.u), "min");
  const ms = (performance.now() - t0) / c.steps;
  const stats = await gpu.readPressureStats();
  console.log(
    `[flow-bench] Hohlraum ${n}² Re ${Re}: t = ${c.time.toFixed(1)}, ${c.steps} Teilschritte, |ψ|min = ${(-e.value).toFixed(6)} bei (${e.x.toFixed(4)}; ${e.y.toFixed(4)}), ${ms.toFixed(2)} ms/Teilschritt, Druck η_max ${stats.worstEta.toExponential(2)}, verfehlt ${stats.failed}`,
  );
  gpu.destroy();
  return { psi: -e.value, x: e.x, y: e.y, ms };
}

describe("Strömungs-Benchmarks (Modus Genau)", () => {
  it("deckelgetriebener Hohlraum Re = 1000: |ψ|min innerhalb 1 % von Botella & Peyret", async () => {
    if (software) {
      const r = await cavity(48, 100, 12);
      expect(Math.abs(r.psi - GHIA_RE100_PSI) / GHIA_RE100_PSI).toBeLessThan(0.03);
      console.log("[flow-bench] Software-Adapter: nur Re = 100 auf 48² geprüft");
      return;
    }
    const r = await cavity(256, 1000, 40);
    const err = Math.abs(r.psi - BOTELLA_PSI) / BOTELLA_PSI;
    console.log(`[flow-bench] Abweichung gegen Botella & Peyret: ${(100 * err).toFixed(2)} %`);
    expect(err).toBeLessThan(0.01);
    // Lage des Hauptwirbels (Botella & Peyret: 0,5308; 0,5652) auf ±2 Zellen
    expect(Math.abs(r.x - 0.5308)).toBeLessThan(2 / 256);
    expect(Math.abs(r.y - 0.5652)).toBeLessThan(2 / 256);
  }, 900_000);

  it("DFG-Zylinder 2D-2 (Re = 100): St innerhalb 2 %, C_D,max innerhalb 3 %", async () => {
    if (software) {
      console.log(
        "[flow-bench] Software-Adapter: DFG 2D-2 übersprungen (Laufzeit), nur auf Hardware geprüft",
      );
      return;
    }
    // Kanal 2,2 × 0,41 m, Zylinder D = 0,1 m bei (0,2; 0,2), ρ = 1, ν = 10⁻³, U_mean = 1 (parabolisch)
    const h = 0.41 / 164;
    const nx = 880;
    const ny = 164;
    const fields = rasterizeScene({
      name: "DFG 2D-2",
      domain: { width: nx * h, height: ny * h },
      grid: { nx, ny },
      initialTemperature: 293.15,
      background: { material: "f" },
      boundary: {
        west: { type: "adiabatic" },
        east: { type: "adiabatic" },
        south: { type: "adiabatic" },
        north: { type: "adiabatic" },
      },
      materials: {
        f: { name: "Fluid", k: 1, rho: 1, cp: 1, phase: "fluid" },
        s: { name: "Zylinder", k: 1, rho: 1, cp: 1, phase: "solid" },
      },
      shapes: [
        {
          id: "c",
          name: "Zylinder",
          geometry: { kind: "ellipse", width: 0.1, height: 0.1 },
          transform: { x: 0.2, y: 0.2, rotation: 0 },
          material: "s",
          role: { kind: "none" },
        },
      ],
    });
    const pr = flowProblemFromFields(fields, 1, 1e-3, {
      west: { type: "inlet", velocity: 1, profile: "parabolic" },
      east: { type: "outlet" },
      south: { type: "wall" },
      north: { type: "wall" },
    });
    const gpu = GpuFlowSolver.create(device, pr);
    gpu.setTimeControl({ cfl: cfg.cfl });
    gpu.setPressureSolver({ tol: cfg.pressureTol, iterations: cfg.pressureIterations });
    // Kontrollvolumen [0,1; 0,3]² (Aufarbeitung 5.2); Zeilen r0…r1 werden zurückgelesen
    const box = { i0: 40, i1: 120, j0: 40, j1: 120 };
    const r0 = box.j0 - 1;
    const r1 = box.j1 + 1;
    const lbox = { ...box, j0: box.j0 - r0, j1: box.j1 - r0 };
    const lgeo = { ...gpu.geometry, ny: r1 - r0 };
    const ts: number[] = [];
    const M: [number, number][] = [];
    const S: [number, number][] = [];
    const t0 = performance.now();
    let steps = 0;
    for (;;) {
      gpu.step(10);
      const c = await gpu.readClock();
      expect(c.failed).toBe(false);
      const st = await gpu.readRows(r0, r1);
      ts.push(c.time);
      M.push(boxMomentum(pr, lgeo, st.u, st.v, lbox));
      S.push(boxSurfaceForce(pr, lgeo, st.u, st.v, st.p, lbox));
      steps = c.steps;
      if (c.time > 10) break;
    }
    const msPerStep = (performance.now() - t0) / steps;
    const cd: number[] = [];
    const cl: number[] = [];
    const tt: number[] = [];
    for (let k = 1; k + 1 < ts.length; k++) {
      const dtt = (ts[k + 1] as number) - (ts[k - 1] as number);
      const m1 = M[k + 1] as [number, number];
      const m0 = M[k - 1] as [number, number];
      const s = S[k] as [number, number];
      // C = 2F/(ρ U_mean² D) mit ρ = U_mean = 1, D = 0,1
      cd.push((2 * (-(m1[0] - m0[0]) / dtt + s[0])) / 0.1);
      cl.push((2 * (-(m1[1] - m0[1]) / dtt + s[1])) / 0.1);
      tt.push(ts[k] as number);
    }
    const up = upCrossings(tt, cl).filter((t) => t > 6);
    expect(up.length).toBeGreaterThanOrEqual(5);
    const per = up.slice(-5);
    const T = ((per[per.length - 1] as number) - (per[0] as number)) / (per.length - 1);
    const St = 0.1 / T;
    const window = (a: number, b: number) =>
      tt.map((t, i) => [t, i] as const).filter(([t]) => t >= a && t < b);
    const maxIn = (arr: number[], a: number, b: number) =>
      Math.max(...window(a, b).map(([, i]) => arr[i] as number));
    const p0 = per[0] as number;
    const cdMax = maxIn(cd, p0, Infinity);
    const clMax = maxIn(cl, p0, Infinity);
    // eingeschwungen: C_D,max der beiden letzten Perioden
    const cdA = maxIn(cd, per[2] as number, per[3] as number);
    const cdB = maxIn(cd, per[3] as number, per[4] as number);
    console.log(
      `[flow-bench] DFG 2D-2 (880×164, D/h = 40): St = ${St.toFixed(5)} (${((100 * (St - DFG_ST)) / DFG_ST).toFixed(2)} %), C_D,max = ${cdMax.toFixed(4)} (${((100 * (cdMax - DFG_CD_MAX)) / DFG_CD_MAX).toFixed(2)} %), C_L,max = ${clMax.toFixed(4)}, ${steps} Teilschritte, ${msPerStep.toFixed(2)} ms/Teilschritt inkl. Auswertung`,
    );
    expect(Math.abs(cdA - cdB) / cdB).toBeLessThan(0.005);
    expect(Math.abs(St - DFG_ST) / DFG_ST).toBeLessThan(0.02);
    expect(Math.abs(cdMax - DFG_CD_MAX) / DFG_CD_MAX).toBeLessThan(0.03);
    gpu.destroy();
  }, 1_200_000);
});
