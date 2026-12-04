// Task_35 über den CPU-Rechenkern (Szene → Rasterung → f64-Löser): Thermistor am konzentrierten Kupferblock
// (Bi ≈ 1,3·10⁻³) gegen die Einknoten-Lösung, „stationär lösen“ mit PTC, Zeitprofil der Heizung und der
// festen Temperatur, Wärmetropfer mit eigenem Bilanzposten. Orakel: docs/research/Task_35-waermetropfer-thermistor.md.
import { describe, expect, it } from "vitest";
import { sceneSensors } from "../../../../src/core/scene/sensors";
import type { Material, Role, SceneDocument } from "../../../../src/core/scene/types";
import { summarizeBalance } from "../../../../src/sim/balance";
import { CpuEngine } from "../../../../src/sim/cpu/engine";
import type { HeatBrush } from "../../../../src/sim/dynamics";
import { MAT, scene, shape } from "../raster/helpers";

const L = 0.05;
const H = 10;
const TA = 278.15;
const P = 100;
const copper = MAT.copper as Material;
const C = copper.rho * copper.cp * L * L;
const G = H * 4 * L;

function block(role: Role, robin = true): SceneDocument {
  const bc = robin ? { type: "robin" as const, h: H, Tinf: TA } : { type: "adiabatic" as const };
  return {
    ...scene({
      domain: { width: L, height: L },
      grid: { nx: 16, ny: 16 },
      background: { material: "copper" },
      initialTemperature: TA,
      boundary: { west: bc, east: bc, south: bc, north: bc },
      shapes: [shape({ kind: "rect", width: L, height: L }, { x: L / 2, y: L / 2 }, { role })],
    }),
    sensors: [{ id: "T1", name: "Block", kind: "thermometer", x: L / 2, y: L / 2 }],
  };
}

async function run(
  doc: SceneDocument,
  tEnd: number,
  onFrame: (t: number, T: number) => void,
  brush: HeatBrush | null = null,
) {
  const e = new CpuEngine();
  await e.setScene(doc, true);
  e.setProbe(sceneSensors(doc).map((s) => s as never));
  let t = 0;
  while (t < tEnd) {
    const f = await e.frame({ steps: 1000, arrows: null, brush });
    if (!f) throw new Error("keine Szene");
    t = f.time;
    onFrame(t, f.sensors[0] as number);
  }
  return e;
}

/** Einknoten-Lösung T(t) = T* + (T_i − T*) e^(−k t) (Aufarbeitung 2) */
function oracle(alpha: number, T0: number) {
  const k = (G - P * alpha) / C;
  const Ts = (P * (1 - alpha * T0) + G * TA) / (G - P * alpha);
  return { k, Ts, T: (t: number) => Ts + (TA - Ts) * Math.exp(-k * t) };
}

describe("Thermistor im CPU-Rechenkern (Einknoten-Orakel)", () => {
  it("PTC (α < 0): folgt T(t), Gleichgewicht bei halber Übertemperatur", async () => {
    const o = oracle(-0.02, TA);
    expect(o.Ts - TA).toBeCloseTo(25, 10);
    let worst = 0;
    await run(
      block({ kind: "heater", power: P, thermistor: { alpha: -0.02, reference: TA } }),
      3 / o.k,
      (t, T) => {
        worst = Math.max(worst, Math.abs(T - o.T(t)));
      },
    );
    expect(worst).toBeLessThan(0.01 * 25);
  }, 60_000);

  it("NTC (α > 0, P α < G): steigt schneller, Gleichgewicht bei doppelter Übertemperatur", async () => {
    const o = oracle(0.01, TA);
    expect(o.Ts - TA).toBeCloseTo(100, 10);
    let worst = 0;
    await run(
      block({ kind: "heater", power: P, thermistor: { alpha: 0.01, reference: TA } }),
      1 / o.k,
      (t, T) => {
        worst = Math.max(worst, Math.abs(T - o.T(t)));
      },
    );
    expect(worst).toBeLessThan(0.01 * 100);
  }, 60_000);

  it("stationär lösen mit PTC trifft T*", async () => {
    const o = oracle(-0.02, TA);
    const e = await run(
      block({ kind: "heater", power: P, thermistor: { alpha: -0.02, reference: TA } }),
      1,
      () => {},
    );
    const r = await e.solveSteady({});
    expect(r.converged).toBe(true);
    const f = await e.frame({ steps: 0, arrows: null });
    expect(Math.abs((f?.sensors[0] as number) - o.Ts)).toBeLessThan(0.05);
  }, 60_000);
});

describe("Zeitprofile im CPU-Rechenkern", () => {
  it("Heizung mit Profil 0 → adiabater Block bleibt kalt, bis das Profil einschaltet", async () => {
    const role: Role = {
      kind: "heater",
      power: P,
      schedule: {
        points: [
          [0, 0],
          [100, 0],
          [100.5, 1],
        ],
      },
    };
    const seen: [number, number][] = [];
    await run(block(role, false), 300, (t, T) => seen.push([t, T]));
    for (const [t, T] of seen) if (t <= 100) expect(T).toBeCloseTo(TA, 9);
    // danach Leistung P: ΔT ≈ P·(t − 100)/C (Stufenbreite ≤ ein Bild à 10 s)
    const [tl, Tl] = seen[seen.length - 1] as [number, number];
    expect(Math.abs(Tl - TA - (P * (tl - 100)) / C)).toBeLessThan((P * 10.5) / C);
  }, 60_000);

  it("feste Temperatur folgt dem Profil", async () => {
    const d = block({ kind: "none" }, false);
    d.shapes.push(
      shape(
        { kind: "rect", width: L / 4, height: L / 4 },
        { x: L / 8, y: L / 8 },
        {
          role: {
            kind: "fixed",
            temperature: 300,
            schedule: {
              points: [
                [0, 300],
                [50, 350],
              ],
            },
          },
        },
      ),
    );
    d.sensors = [{ id: "T1", name: "fest", kind: "thermometer", x: L / 16, y: L / 16 }];
    const e = new CpuEngine();
    await e.setScene(d, true);
    e.setProbe(sceneSensors(d).map((s) => s as never));
    let last = 0;
    let t = 0;
    while (t < 80) {
      const before = t;
      const f = await e.frame({ steps: 1000, arrows: null });
      t = f?.time ?? 0;
      last = f?.sensors[0] as number;
      // am Bildanfang gesetzt: Wert des Profils bei `before`
      expect(last).toBeCloseTo(Math.min(350, 300 + before), 9);
    }
    expect(last).toBe(350);
  }, 60_000);
});

describe("Wärmetropfer im CPU-Rechenkern", () => {
  it("eigener Bilanzposten = P·t, Bilanz < 1e-6 relativ, heizt bzw. kühlt", async () => {
    const d = block({ kind: "none" }, true);
    let heated = 0;
    const e = await run(d, 200, (_t, T) => (heated = T), { x: L / 2, y: L / 2, radius: L / 5, power: 40 });
    const f = await e.frame({
      steps: 10,
      arrows: null,
      brush: { x: L / 2, y: L / 2, radius: L / 5, power: 40 },
    });
    const en = f?.energy;
    if (!en) throw new Error();
    expect(en.supplied.brush).toBeCloseTo(40 * en.time, 6);
    const b = summarizeBalance(en);
    expect(b.relError).toBeLessThan(1e-6);
    expect(b.brush).toBeCloseTo(40 * en.time, 6);
    expect(heated).toBeGreaterThan(TA + 0.5);
    let cooled = 0;
    await run(d, 200, (_t, T) => (cooled = T), { x: L / 2, y: L / 2, radius: L / 5, power: -40 });
    expect(cooled).toBeLessThan(TA - 0.5);
  }, 60_000);
});
