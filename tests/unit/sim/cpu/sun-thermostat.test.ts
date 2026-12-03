// Task_17 über den CPU-Rechenkern (Szene → Rasterung → f64-Löser): Thermostat am konzentrierten Kupferblock
// (Bi ≈ 5·10⁻³) gegen die Formeln der Aufarbeitung 6.1/6.2; Sonne auf eine schwarze Platte: Zufuhr α·G·Projektion
// in der Bilanz. Orakel: docs/research/Task_17-sonne-thermostat.md.
import { describe, expect, it } from "vitest";
import { sceneSensors } from "../../../../src/core/scene/sensors";
import type { Material, SceneDocument, Thermostat } from "../../../../src/core/scene/types";
import { CpuEngine } from "../../../../src/sim/cpu/engine";
import { MAT, scene, shape } from "../raster/helpers";

const L = 0.05;
const H_RANGE = 10;
const TA = 278.15;
const P = 100;
const copper = MAT.copper as Material;
const C = copper.rho * copper.cp * L * L;
const R = 1 / (H_RANGE * 4 * L);
const TAU = R * C;

function block(th: Thermostat): SceneDocument {
  const robin = { type: "robin" as const, h: H_RANGE, Tinf: TA };
  return {
    ...scene({
      domain: { width: L, height: L },
      grid: { nx: 16, ny: 16 },
      background: { material: "copper" },
      initialTemperature: TA,
      boundary: { west: robin, east: robin, south: robin, north: robin },
      shapes: [
        shape(
          { kind: "rect", width: L, height: L },
          { x: L / 2, y: L / 2 },
          { role: { kind: "heater", power: P, thermostat: th } },
        ),
      ],
    }),
    sensors: [{ id: "T1", name: "Block", kind: "thermometer", x: L / 2, y: L / 2 }],
  };
}

async function run(doc: SceneDocument, tEnd: number, onFrame: (t: number, T: number) => void) {
  const e = new CpuEngine();
  await e.setScene(doc, true);
  e.setProbe(sceneSensors(doc).map((s) => s as never));
  let t = 0;
  while (t < tEnd) {
    const f = await e.frame({ steps: 1000, arrows: null });
    if (!f) throw new Error("keine Szene");
    t = f.time;
    onFrame(t, f.sensors[0] as number);
  }
  return e;
}

describe("Thermostat im CPU-Rechenkern", () => {
  it("Zweipunkt: Block bleibt im Band 20 °C ± 0,5 K plus Abtastüberschwingen (Bildgrenze 10 s)", async () => {
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    await run(block({ sensor: "T1", mode: "onOff", setpoint: 293.15, hysteresis: 1 }), 6 * TAU, (t, T) => {
      if (t > 2 * TAU) {
        lo = Math.min(lo, T);
        hi = Math.max(hi, T);
      }
    });
    // Überschwingen je Richtung ≤ (Abstand zum Endwert)·(1 − e^(−θ/τ)), θ = zwei Bilder à 10 s
    const k = 1 - Math.exp(-20 / TAU);
    expect(hi).toBeLessThan(293.65 + (TA + P * R - 293.65) * k + 0.02);
    expect(lo).toBeGreaterThan(292.65 - (292.65 - TA) * k - 0.02);
    expect(hi - lo).toBeGreaterThan(0.9);
  }, 60_000);

  it("PI: erreicht den Sollwert ohne bleibende Abweichung", async () => {
    let last = 0;
    await run(block({ sensor: "T1", mode: "pi", setpoint: 293.15, kp: 0.2, ti: TAU }), 8 * TAU, (_t, T) => {
      last = T;
    });
    expect(Math.abs(last - 293.15)).toBeLessThan(0.02);
  }, 60_000);
});

describe("Sonne im CPU-Rechenkern", () => {
  it("schwarze Platte unter senkrechter Sonne: Zufuhr = G·w (Bilanzterm), Bilanz geschlossen", async () => {
    const black: Material = {
      name: "Schwarz",
      k: 50,
      rho: 7800,
      cp: 500,
      phase: "solid",
      solarAbsorptance: 1,
    };
    const doc: SceneDocument = {
      ...scene({
        domain: { width: 1, height: 1 },
        grid: { nx: 64, ny: 64 },
        shapes: [
          shape({ kind: "rect", width: 0.5, height: 0.05 }, { x: 0.5, y: 0.3 }, { material: "black" }),
        ],
      }),
      materials: { ...(MAT as Record<string, Material>), black },
      sun: { kind: "angle", angle: Math.PI / 2, irradiance: 800 },
    };
    const e = new CpuEngine();
    await e.setScene(doc, true);
    e.setProbe([]);
    let f = await e.frame({ steps: 20, arrows: null });
    for (let k = 0; k < 5; k++) f = await e.frame({ steps: 20, arrows: null });
    if (!f?.energy) throw new Error("keine Bilanz");
    const rad = f.energy.supplied.radiation ?? 0;
    expect(Math.abs(rad / (800 * 0.5 * f.energy.time) - 1)).toBeLessThan(1e-6);
    expect(Math.abs(f.energy.imbalance)).toBeLessThan(1e-9 * Math.abs(f.energy.supplied.total));
    expect(f.sun?.ready).toBe(true);
  });
});

describe("Zeitgrenzen je Bild", () => {
  it("auch lange Leitungsschritte (Ziegel, grobe Zellen) werden auf die Thermostatgrenze von 10 s gekürzt", async () => {
    const brick: Material = { name: "Ziegel", k: 0.7, rho: 1800, cp: 840, phase: "solid" };
    const doc: SceneDocument = {
      ...block({ sensor: "T1", mode: "onOff", setpoint: 293.15, hysteresis: 1 }),
      domain: { width: 2, height: 2 },
      materials: { ...(MAT as Record<string, Material>), copper: brick },
    };
    const e = new CpuEngine();
    await e.setScene(doc, true);
    e.setProbe(sceneSensors(doc).map((s) => s as never));
    let last = 0;
    for (let k = 0; k < 5; k++) {
      const f = await e.frame({ steps: 1000, arrows: null });
      if (!f) throw new Error("keine Szene");
      expect(f.time - last).toBeLessThanOrEqual(10 + 1e-9);
      last = f.time;
    }
  });
});
