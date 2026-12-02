// Abnahmeszenen Task_14 („Heizkörper unter dem Fenster“, „Kühlkörper mit Ventilator“): laufen gekoppelt stabil
// (keine NaN-Sperre), Energiebilanz geschlossen, physikalisch plausible Richtung (warme Luft steigt über dem
// Heizkörper, Ventilator treibt Luft durch den Kanal, Chip erwärmt sich).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import heaterJson from "../../../../src/core/scene/examples/heizkoerper-fenster.json?raw";
import sinkJson from "../../../../src/core/scene/examples/kuehlkoerper-ventilator.json?raw";
import { parseScene } from "../../../../src/core/scene/serialize";
import { flowProblemFromScene, sceneFans, sceneFluid } from "../../../../src/sim/flow-scene";
import { fanNodes, GpuConvection } from "../../../../src/sim/gpu/convection";
import { GpuFlowSolver } from "../../../../src/sim/gpu/flow";
import { GpuHeatSolver } from "../../../../src/sim/gpu/heat-solver";
import { MODES } from "../../../../src/sim/modes";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { COUPLED_DT_FACTOR, GRAVITY } from "../../../../src/sim/ref/convection";
import { vIndex } from "../../../../src/sim/ref/flow";
import { requireDevice } from "../../helpers/gpu";

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

async function run(json: string, simSeconds: number) {
  const doc = parseScene(json);
  const fields = rasterizeScene(doc);
  const a = assembleProblem(doc, fields);
  const fp = flowProblemFromScene(doc, fields);
  if (!fp) throw new Error("Szene ohne Strömung");
  const fl = sceneFluid(doc);
  const hs = GpuHeatSolver.create(device, a.problem, { tRef: a.tRef });
  hs.setTemperature(a.T0);
  const fs = GpuFlowSolver.create(device, fp);
  const m = MODES.interactive.flow;
  fs.setTimeControl({ cfl: m.cfl, dtMax: COUPLED_DT_FACTOR * hs.dtPos });
  fs.setPressureSolver({ tol: m.pressureTol, iterations: m.pressureIterations });
  const conv = GpuConvection.create(device, hs, fs, {
    cf: fl.rho * fl.cp,
    gBeta: GRAVITY * fl.beta,
    tb: doc.initialTemperature,
  });
  conv.setFans(fanNodes(fp.grid, sceneFans(doc)));
  await hs.readEnergy();
  const t0 = performance.now();
  for (;;) {
    conv.step(200);
    const c = await fs.readClock();
    if (c.failed) throw new Error("NaN-Sperre");
    if (c.time >= simSeconds) break;
  }
  const ms = performance.now() - t0;
  const e = await hs.readEnergy();
  const T = await hs.readTemperature();
  const st = await fs.readState();
  const clock = await fs.readClock();
  const turnover =
    Math.abs(e.supplied.west) +
    Math.abs(e.supplied.east) +
    Math.abs(e.supplied.south) +
    Math.abs(e.supplied.north) +
    Math.abs(e.supplied.fixed) +
    Math.abs(e.supplied.source);
  const relBalance = Math.abs(e.imbalance) / Math.max(turnover, 1e-300);
  const out = { doc, fp, T, st, clock, relBalance, ms };
  conv.destroy();
  fs.destroy();
  hs.destroy();
  return out;
}

describe("Abnahmeszenen Konvektion", () => {
  it("Heizkörper unter dem Fenster: stabil, Bilanz geschlossen, Auftrieb über dem Heizkörper", async () => {
    const r = await run(heaterJson, 20);
    const { nx } = r.fp.grid;
    const dx = r.fp.grid.dx;
    const dy = r.fp.grid.dy;
    // v knapp über dem Heizkörper (x = 0,16 m, y = 0,55 m) zeigt nach oben
    const i = Math.round(0.16 / dx);
    const j = Math.round(0.55 / dy);
    const v = r.st.v[vIndex(nx, i, j)] as number;
    console.log(
      `Heizkörper: t ${r.clock.time.toFixed(1)} s in ${(r.ms / 1000).toFixed(1)} s, v über dem Heizkörper ${v.toFixed(3)} m/s, Bilanz ${r.relBalance.toExponential(2)}`,
    );
    expect(r.clock.failed).toBe(false);
    expect(v).toBeGreaterThan(0.01);
    expect(r.relBalance).toBeLessThan(1e-4);
  }, 600_000);

  it("Kühlkörper mit Ventilator: stabil, Durchströmung nach Osten, Chip erwärmt sich", async () => {
    const r = await run(sinkJson, 2);
    const { nx, ny, dx, dy } = r.fp.grid;
    // Volumenstrom über den Ostrand (Auslass) positiv
    let q = 0;
    for (let jj = 0; jj < ny; jj++) q += (r.st.u[jj * (nx + 1) + nx] as number) * dy;
    const chip = r.T[Math.round(0.008 / dy) * nx + Math.round(0.12 / dx)] as number;
    console.log(
      `Kühlkörper: t ${r.clock.time.toFixed(2)} s in ${(r.ms / 1000).toFixed(1)} s, Q_Ost ${q.toFixed(4)} m²/s, Chip ${(chip - 273.15).toFixed(1)} °C, Bilanz ${r.relBalance.toExponential(2)}`,
    );
    expect(r.clock.failed).toBe(false);
    expect(q).toBeGreaterThan(0.005);
    // 40 W/m über 2 s in ≈ 1,7 kJ/(m·K) Kühlkörper-Kapazität: adiabat ≈ +0,05 K – der Chip muss sich erwärmen
    expect(chip).toBeGreaterThan(293.15 + 0.02);
    expect(r.relBalance).toBeLessThan(1e-4);
  }, 600_000);
});
