// Task_39: Gesamtbilanz Partikel + Feld im CPU-Rechenkern (f64-Referenzlöser). Orakel: Energieerhaltung –
// gespeicherte Feldenergie ändert sich genau um die gebuchten Posten „Partikel“ und „mechanische Arbeit“
// (adiabate Box), der Posten plus der offene Rest ist genau die abgegebene Wärme der Partikel
// (Σ m c_p ΔT / d) bzw. die Stoßwärme; ohne `particleCoupling` bleibt das Feld unberührt.
import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { CpuEngine } from "../../../../src/sim/cpu/engine";

function box(coupled: boolean): SceneDocument {
  return {
    name: "Kugel in Luft",
    domain: { width: 0.05, height: 0.05 },
    grid: { nx: 25, ny: 25 },
    initialTemperature: 300,
    background: { material: "air" },
    boundary: {
      west: { type: "adiabatic" },
      east: { type: "adiabatic" },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: {
      air: { name: "Luft", k: 0.0262, rho: 1.184, cp: 1007, phase: "fluid", mu: 1.849e-5 },
    },
    shapes: [],
    sensors: [],
    particles: [
      {
        id: "P1",
        name: "Kugel",
        x: 0.025,
        y: 0.006,
        vy: -0.4,
        diameter: 0.004,
        density: 2500,
        temperature: 500,
        specificHeat: 800,
      },
    ],
    ...(coupled ? { particleCoupling: true } : {}),
  };
}

async function run(doc: SceneDocument, frames: number) {
  const eng = new CpuEngine();
  await eng.setScene(doc, true);
  const f0 = await eng.frame({ steps: 0, arrows: null });
  let f = f0;
  for (let i = 0; i < frames; i++) f = await eng.frame({ steps: 5, arrows: null });
  if (!f || !f0) throw new Error("kein Bild");
  return { f0, f };
}

describe("gekoppelte Bilanz (CPU, f64)", () => {
  it("Feld + Partikel schließen; Posten = abgegebene Wärme − offener Rest", async () => {
    const { f0, f } = await run(box(true), 40);
    const e0 = f0.particleEnergy;
    const e = f.particleEnergy;
    const r = f.energy;
    if (!e0 || !e || !r) throw new Error("Bilanz fehlt");
    const s = r.supplied;
    expect(f.time).toBeGreaterThan(0);
    // Partikel hat abgegeben, Stoß am Boden hat Wärme erzeugt
    expect(e.heat).toBeGreaterThan(0);
    expect(e.mech).toBeGreaterThan(0);
    // abgegebene Wärme = Abnahme der inneren Energie der Partikel (exakt bis auf Rundung)
    expect(Math.abs(e0.internal - e.internal - e.heat) / e.heat).toBeLessThan(1e-9);
    // gebuchte Posten + offener Rest = abgegeben
    const booked = (s.particles ?? 0) + (s.mechanical ?? 0);
    expect(Math.abs(booked + e.pending - (e.heat + e.mech)) / (e.heat + e.mech)).toBeLessThan(1e-9);
    // adiabate Box: Feldenergie ändert sich genau um die Posten
    expect(Math.abs(r.storedChange - booked) / booked).toBeLessThan(1e-9);
    expect(Math.abs(r.imbalance) / booked).toBeLessThan(1e-9);
  });

  it("ohne particleCoupling: Partikel kühlt ab, Feld bleibt bei 300 K (Einwegkopplung)", async () => {
    const { f0, f } = await run(box(false), 10);
    expect(f.particleEnergy?.internal as number).toBeLessThan(f0.particleEnergy?.internal as number);
    expect(f.particleEnergy?.heat).toBe(0);
    expect(f.field.minK).toBe(300);
    expect(f.field.maxK).toBe(300);
  });
});
