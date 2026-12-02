// Anemometer (Task_15): Geschwindigkeitsbetrag und Richtung an einem Punkt aus dem MAC-Feld (bilinear je
// Komponente). Orakel: gleichförmiges Feld (exakt), Poiseuille-Profil im Kanal (analytisch, < 1 %),
// ruhendes Fluid ohne Strömungsfeld (0). Szene: Typ „anemometer“ mit ID-Präfix U, Größe Geschwindigkeit.
import { describe, expect, it } from "vitest";
import { nextSensorId, sensorQuantity } from "../../../../src/core/scene/sensors";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { uIndex } from "../../../../src/sim/ref/flow";
import { createProblem } from "../../../../src/sim/ref/problem";
import { compileSensors, evaluateSensorsCpu, sensorDirections } from "../../../../src/sim/sensors/program";
import { scene } from "../raster/helpers";

function coef(nx: number, ny: number, dx: number, dy: number) {
  return buildCoefficients(
    createProblem({
      nx,
      ny,
      dx,
      dy,
      k: new Float64Array(nx * ny).fill(1),
      rhoCp: new Float64Array(nx * ny).fill(1),
    }),
  );
}

describe("Anemometer", () => {
  it("misst ein gleichförmiges Feld exakt (Betrag und Richtung)", () => {
    const nx = 10;
    const ny = 8;
    const c = coef(nx, ny, 0.1, 0.1);
    const u = new Float64Array((nx + 1) * ny).fill(0.3);
    const v = new Float64Array(nx * (ny + 1)).fill(-0.4);
    const prog = compileSensors([{ kind: "anemometer", x: 0.37, y: 0.52 }], c.grid);
    const T = new Float64Array(nx * ny).fill(300);
    const out = evaluateSensorsCpu(prog, c, T, { u, v });
    expect(out[0]).toBeCloseTo(0.5, 14);
    expect(sensorDirections(out)?.[0]).toBeCloseTo(Math.atan2(-0.4, 0.3), 14);
  });

  it("misst das Poiseuille-Profil im Kanal auf < 1 %", () => {
    const nx = 20;
    const ny = 32;
    const H = 0.1;
    const dy = H / ny;
    const c = coef(nx, ny, 0.01, dy);
    const Umax = 0.2;
    const u = new Float64Array((nx + 1) * ny);
    for (let j = 0; j < ny; j++) {
      const y = (j + 0.5) * dy;
      for (let i = 0; i <= nx; i++) u[uIndex(nx, i, j)] = (4 * Umax * y * (H - y)) / (H * H);
    }
    const v = new Float64Array(nx * (ny + 1));
    const ys = [0.013, 0.031, 0.05, 0.072];
    const prog = compileSensors(
      ys.map((y) => ({ kind: "anemometer" as const, x: 0.1, y })),
      c.grid,
    );
    const out = evaluateSensorsCpu(prog, c, new Float64Array(nx * ny), { u, v });
    ys.forEach((y, k) => {
      const exact = (4 * Umax * y * (H - y)) / (H * H);
      expect(Math.abs((out[k] as number) - exact) / exact).toBeLessThan(0.01);
    });
  });

  it("ohne Strömungsfeld (ruhendes Fluid): 0", () => {
    const c = coef(4, 4, 0.1, 0.1);
    const prog = compileSensors([{ kind: "anemometer", x: 0.2, y: 0.2 }], c.grid);
    expect(evaluateSensorsCpu(prog, c, new Float64Array(16))[0]).toBe(0);
  });

  it("Szene: Typ anemometer mit Präfix U, Größe Geschwindigkeit, Rundreise", () => {
    const doc = scene({ shapes: [] });
    expect(nextSensorId(doc, "anemometer")).toBe("U1");
    expect(sensorQuantity("anemometer")).toBe("velocity");
    const withSensor = {
      ...doc,
      sensors: [{ id: "U1", name: "Luft", kind: "anemometer" as const, x: 0.5, y: 0.5 }],
    };
    expect(parseScene(serializeScene(withSensor)).sensors?.[0]).toEqual(withSensor.sensors[0]);
  });
});
