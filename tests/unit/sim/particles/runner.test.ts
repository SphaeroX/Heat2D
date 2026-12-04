// Task_38: Partikel einer Szene (Umgebung aus Formen, Fluid, Strömungsrändern; Mitführen mit der Zeit;
// Sensoren an Partikeln). Orakel: Abstand zum Körper ≥ r, Wurfparabel ohne Fluid, Sinkgeschwindigkeit in Wasser
// nach Schiller-Naumann (Stokes-Grenze), Kreisbahn des Trägers.
import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { ParticleRunner, particleEnv } from "../../../../src/sim/particles/runner";
import { MAT, scene, shape } from "../raster/helpers";

const G = 9.80665;

function doc(extra: Partial<SceneDocument> = {}): SceneDocument {
  return {
    ...scene({
      grid: { nx: 32, ny: 32 },
      shapes: [shape({ kind: "rect", width: 0.4, height: 0.1 }, { x: 0.5, y: 0.2 })],
    }),
    materials: { ...MAT, air: { ...MAT.air, mu: 1.81e-5 } },
    ...extra,
  } as SceneDocument;
}

describe("Umgebung aus der Szene", () => {
  it("feste Form als Hindernis: Partikel landet auf der Oberseite (Abstand ≥ r)", () => {
    const d = doc({
      background: { material: "copper" },
      particles: [{ id: "P1", name: "K", x: 0.5, y: 0.6, diameter: 0.01, density: 2000, restitution: 0 }],
    });
    // fester Hintergrund: kein Fluid ⇒ ballistisch; die Form selbst (Kupfer) ist Hindernis
    const r = new ParticleRunner();
    r.setScene(d);
    for (let k = 1; k <= 200; k++) r.advanceTo(k * 0.01);
    const p = r.body("P1");
    expect(p?.y).toBeGreaterThanOrEqual(0.25 + 0.005 - 1e-9);
    expect(p?.y).toBeLessThan(0.25 + 0.005 + 1e-3);
  });

  it("ohne Fluid ballistisch: Parabel (1e-12)", () => {
    const d = doc({
      background: { material: "copper" },
      shapes: [],
      particles: [{ id: "P1", name: "K", x: 0.1, y: 0.5, vx: 0.5, vy: 1, diameter: 0.002, density: 1000 }],
    });
    const r = new ParticleRunner();
    r.setScene(d);
    r.advanceTo(0.1);
    const p = r.body("P1");
    expect(Math.abs((p?.x ?? 0) - 0.15)).toBeLessThan(1e-12);
    expect(Math.abs((p?.y ?? 0) - (0.5 + 0.1 - 0.5 * G * 0.01))).toBeLessThan(1e-12);
  });

  it("Fluid der Szene: Widerstand mit ρ und μ des Hintergrundfluids", () => {
    const d = doc();
    const env = particleEnv(d);
    expect(env.fluid?.rho).toBe(MAT.air.rho);
    expect(env.fluid?.mu).toBe(1.81e-5);
    expect(env.obstacle).toBeDefined();
  });

  it("Strömungsränder Einlass/Auslass sind offen", () => {
    const d = doc({
      flow: {
        boundary: {
          west: { type: "inlet", velocity: 0.1 },
          east: { type: "outlet" },
          south: { type: "wall" },
          north: { type: "wall" },
        },
      },
    });
    expect(particleEnv(d).open).toEqual({ west: true, east: true, south: false, north: false });
  });

  it("Geschwindigkeitsfeld wird bilinear übernommen (gleichförmig u = 0,2)", () => {
    const nx = 4;
    const ny = 4;
    const env = particleEnv(doc(), {
      nx,
      ny,
      u: new Float64Array((nx + 1) * ny).fill(0.2),
      v: new Float64Array(nx * (ny + 1)),
    });
    const out: [number, number] = [0, 0];
    env.velocity?.(0.37, 0.61, out);
    expect(out[0]).toBeCloseTo(0.2, 15);
    expect(out[1]).toBe(0);
  });
});

describe("Mitführen", () => {
  it("ohne Partikel inaktiv; Zurücksetzen auf t = 0 stellt den Anfang her; Spulen lässt den Zustand", () => {
    const r = new ParticleRunner();
    r.setScene(doc());
    expect(r.active).toBe(false);
    expect(r.view()).toBeNull();
    const d = doc({ particles: [{ id: "P1", name: "K", x: 0.5, y: 0.8, diameter: 0.002, density: 1000 }] });
    r.setScene(d);
    r.advanceTo(0.2);
    const y1 = r.body("P1")?.y as number;
    expect(y1).toBeLessThan(0.8);
    r.advanceTo(0.1);
    expect(r.body("P1")?.y).toBe(y1);
    expect(r.time).toBeCloseTo(0.1, 15);
    r.advanceTo(0);
    expect(r.body("P1")?.y).toBe(0.8);
  });

  it("Sensor am Partikel misst an dessen Ort; Szenenänderung ohne Partikeländerung behält den Zustand", () => {
    const d = doc({
      particles: [
        {
          id: "P1",
          name: "Träger",
          x: 0.7,
          y: 0.5,
          diameter: 0.004,
          density: 1000,
          motion: { kind: "rotation", cx: 0.5, cy: 0.5, omega: 1 },
        },
      ],
      sensors: [{ id: "T1", name: "mit", kind: "thermometer", x: 0, y: 0, particle: "P1" }],
    });
    const r = new ParticleRunner();
    r.setScene(d);
    r.advanceTo(0.5);
    r.setScene({ ...d, name: "umbenannt" });
    const [s] = r.attachSensors(d.sensors ?? []);
    expect(s?.x).toBeCloseTo(0.5 + 0.2 * Math.cos(0.5), 12);
    expect(s?.y).toBeCloseTo(0.5 + 0.2 * Math.sin(0.5), 12);
    const v = r.view();
    expect(v?.ids).toEqual(["P1"]);
    expect(v?.data[5]).toBe(1);
  });
});
