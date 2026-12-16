// Task_59: Lock-Exchange auf der GPU (Validierungsfall „lock-exchange“): zwei Luftmassen über den Szenenpfad,
// 960 × 64, Fr = 0,574 ± 3 % (Härtel, Meiburg & Necker 2000; Aufarbeitung Task_59, 7.6). Zusätzlich die f64-Kurve
// 240 × 16 gegen die GPU im selben Gitter (Frontlage, gleiche Physik und Rasterung).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  LOCK_EXCHANGE,
  runLockExchangeGpu,
  runLockExchangeRef,
} from "../../../../src/validation/lock-exchange";
import { HARTEL_FR } from "../../../../src/validation/references";
import { requireDevice } from "../../helpers/gpu";

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

describe("Lock-Exchange GPU (Task_59)", () => {
  it("240 × 16: GPU ≈ f64 (Fr auf 2 %)", async () => {
    const gpu = await runLockExchangeGpu(device, 240, 16);
    const ref = runLockExchangeRef(240, 16);
    console.log(`Lock-Exchange 240×16: GPU Fr ${gpu.fr.toFixed(4)}, f64 ${ref.fr.toFixed(4)}`);
    expect(Math.abs(gpu.fr - ref.fr) / ref.fr).toBeLessThan(0.02);
  }, 300_000);

  it("960 × 64: Fr = 0,574 ± 3 %, T in den Anfangsgrenzen", async () => {
    const r = await runLockExchangeGpu(device, 960, 64, {}, 16);
    console.log(`Lock-Exchange 960×64: GPU Fr ${r.fr.toFixed(4)}, ${r.steps} Schritte`);
    expect(Math.abs(r.fr - HARTEL_FR) / HARTEL_FR).toBeLessThan(0.03);
    // f32-Differenzform: Schranken auf 10⁻³ K
    expect(r.tMin).toBeGreaterThan(LOCK_EXCHANGE.tCold - 1e-3);
    expect(r.tMax).toBeLessThan(LOCK_EXCHANGE.tCold + LOCK_EXCHANGE.dT + 1e-3);
  }, 600_000);
});
