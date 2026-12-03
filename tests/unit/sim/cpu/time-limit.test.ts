// Task_18: Zeitgrenze der Laufzeit (Planer in simulierter Zeit). Der CPU-Rechenkern läuft nie über die Grenze
// hinaus, der letzte Schritt wird verkürzt; Ereignisse feuern exakt bei k·Periode, und die Messwerte dort sind
// unabhängig davon, wie viele Schritte je Bild gerechnet werden (gleiche Schrittfolge → bitgleich).
import { describe, expect, it } from "vitest";
import { SimScheduler } from "../../../../src/api/scheduler";
import { sceneSensors } from "../../../../src/core/scene/sensors";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { CpuEngine } from "../../../../src/sim/cpu/engine";
import { splitToLimit } from "../../../../src/sim/dynamics";
import { scene, shape } from "../raster/helpers";

describe("splitToLimit", () => {
  it("volle Schritte bis zur Grenze, Rest als verkürzter Schritt", () => {
    expect(splitToLimit(0, Number.POSITIVE_INFINITY, 2, 10)).toEqual({ full: 10, rest: 0 });
    expect(splitToLimit(0, 7, 2, 10)).toEqual({ full: 3, rest: 1 });
    expect(splitToLimit(0, 6, 2, 10)).toEqual({ full: 3, rest: 0 });
    expect(splitToLimit(5, 5, 2, 10)).toEqual({ full: 0, rest: 0 });
    expect(splitToLimit(6, 5, 2, 10)).toEqual({ full: 0, rest: 0 });
    expect(splitToLimit(0, 100, 2, 4)).toEqual({ full: 4, rest: 0 });
    // Rundungsrest unterhalb der Toleranz zählt als erreicht
    const r = splitToLimit(0, 0.3, 0.1, 10);
    expect(r.full).toBe(3);
    expect(r.rest).toBe(0);
  });
});

function plate(): SceneDocument {
  return {
    ...scene({
      domain: { width: 0.1, height: 0.05 },
      grid: { nx: 32, ny: 16 },
      background: { material: "copper" },
      initialTemperature: 293.15,
      boundary: {
        west: { type: "dirichlet", T: 373.15 },
        east: { type: "adiabatic" },
        south: { type: "adiabatic" },
        north: { type: "adiabatic" },
      },
      shapes: [
        shape({ kind: "rect", width: 0.02, height: 0.02 }, { x: 0.07, y: 0.025 }, { material: "steel" }),
      ],
    }),
    sensors: [{ id: "T1", name: "Mitte", kind: "thermometer", x: 0.05, y: 0.025 }],
  };
}

async function sample(stepsPerFrame: number) {
  const doc = plate();
  const e = new CpuEngine();
  await e.setScene(doc, true);
  e.setProbe(sceneSensors(doc).map((s) => s as never));
  const sch = new SimScheduler();
  const out: { t: number; time: number; T: number }[] = [];
  let last: { time: number; T: number } = { time: 0, T: Number.NaN };
  sch.every(1.5, (t) => out.push({ t, time: last.time, T: last.T }));
  let guard = 0;
  while (out.length < 8 && guard++ < 10_000) {
    e.setTimeLimit(sch.limit);
    const f = await e.frame({ steps: stepsPerFrame, arrows: null });
    if (!f) throw new Error("keine Szene");
    last = { time: f.time, T: f.sensors[0] as number };
    sch.advance(f.time);
  }
  return out;
}

describe("CpuEngine.setTimeLimit", () => {
  it("Ereignisse exakt bei k·1,5 s, Messwerte unabhängig von den Schritten je Bild", async () => {
    const a = await sample(1);
    const b = await sample(7);
    const c = await sample(1000);
    expect(a.map((x) => x.t)).toEqual([1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12]);
    for (const s of [a, b, c]) {
      for (const x of s) expect(Math.abs(x.time - x.t)).toBeLessThan(1e-12 * x.t + 1e-12);
    }
    expect(b.map((x) => x.T)).toEqual(a.map((x) => x.T));
    expect(c.map((x) => x.T)).toEqual(a.map((x) => x.T));
    expect((a[7] as { T: number }).T).toBeGreaterThan(293.2);
  }, 60_000);

  it("an der Grenze steht die Zeit (keine Schritte), ohne Grenze läuft sie weiter", async () => {
    const doc = plate();
    const e = new CpuEngine();
    await e.setScene(doc, true);
    e.setTimeLimit(0.5);
    const f1 = await e.frame({ steps: 1000, arrows: null });
    expect(f1?.time).toBeCloseTo(0.5, 12);
    const f2 = await e.frame({ steps: 1000, arrows: null });
    expect(f2?.time).toBe(f1?.time);
    e.setTimeLimit(Number.POSITIVE_INFINITY);
    const f3 = await e.frame({ steps: 3, arrows: null });
    expect(f3?.time ?? 0).toBeGreaterThan(0.5);
  });
});
