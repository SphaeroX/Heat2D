// Task_21: Validierungsfälle der Galerie über die Registry (Auflösung je Modus, Bewertung) auf der GPU, Modus
// „Genau“: schnelle Fälle hier; die langsamen (de Vahl Davis 10⁵/10⁶, Hohlraum, DFG, Konjugation) laufen mit
// denselben Funktionen in den *.bench-Tests.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { judge, VALIDATION_CASES } from "../../../src/validation/cases";
import { requireDevice } from "../helpers/gpu";

let device: GPUDevice;
beforeAll(async () => {
  ({ device } = await requireDevice());
});
afterAll(() => device?.destroy());

describe("Validierungsfälle (Registry, Modus Genau)", () => {
  for (const id of [
    "iso-1",
    "iso-2-points",
    "iso-2-flow",
    "hottel-parallel",
    "dvd-1e4",
    "rb-1600",
    "rb-1800",
  ]) {
    it(`${id}: grüne Ampel`, async () => {
      const c = VALIDATION_CASES.find((x) => x.id === id);
      if (!c) throw new Error(`Fall ${id} fehlt`);
      let last = 0;
      const r = await c.run({ device, mode: "accurate", onProgress: (f) => (last = f) });
      const j = judge(c, r.measured);
      console.log(`[validation] ${id}: ${r.measured} (Soll ${c.target}) ${r.detail ?? ""}`);
      expect(j.ok && r.extraOk !== false).toBe(true);
      if (c.gpu && id.startsWith("dvd")) expect(last).toBeGreaterThan(0);
    }, 300_000);
  }
});
