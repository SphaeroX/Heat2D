// Task_16, Akzeptanz: Neuberechnung der Sichtfaktoren (Stücke + Strahlen + Nachbehandlung) einer typischen
// Szene < 100 ms im Modus Interaktiv. Szene „Heizkörper unter dem Fenster“ (Raum mit Luft) bei 256² und
// 512², alle Seiten offen. Messwerte: `npx vitest run --project unit tests/unit/sim/radiation/cost.bench.test.ts --silent=false`.
import { describe, expect, it } from "vitest";
import heiz from "../../../../src/core/scene/examples/heizkoerper-fenster.json?raw";
import { parseScene } from "../../../../src/core/scene/serialize";
import { buildRadiationModel, RADIATION_MODES } from "../../../../src/sim/radiation/model";
import { defaultRadiation } from "../../../../src/ui/editor/radiation";

describe("Kosten der Sichtfaktoren", () => {
  for (const n of [256, 512]) {
    it(`Heizkörper-Szene ${n}², Interaktiv: < 100 ms`, () => {
      const d0 = parseScene(heiz);
      const doc = { ...d0, grid: { nx: n, ny: n }, radiation: defaultRadiation() };
      buildRadiationModel(doc, RADIATION_MODES.interactive); // Aufwärmen (JIT)
      const times: number[] = [];
      let m = null;
      for (let k = 0; k < 3; k++) {
        const t0 = performance.now();
        m = buildRadiationModel(doc, RADIATION_MODES.interactive);
        times.push(performance.now() - t0);
      }
      const best = Math.min(...times);
      console.log(
        `[Strahlung] ${n}²: ${m?.patches.length} Stücke, ${best.toFixed(1)} ms (Median ${[...times].sort((a, b) => a - b)[1]?.toFixed(1)} ms)`,
      );
      expect(best).toBeLessThan(100);
    });
  }
});
