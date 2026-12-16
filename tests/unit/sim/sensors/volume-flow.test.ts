// Volumenstrom-Liniensensor (Task_59): Q = ∫ u·n ds (m²/s je Meter Tiefe), Zusatzwert Q⁺ = ∫ max(u·n, 0) ds.
// Orakel: gleichförmige Kanalströmung (exakt U·H), Gegenstrom (Q⁺ − Q⁻ = Q), Linie auf einer Zellfläche = Summe
// der Flächenflüsse (diskret exakt), ruhendes Fluid (0), Szene/Einheiten. Aufarbeitung Task_59, Abschnitt 6.
import { describe, expect, it } from "vitest";
import { formatSensorValue } from "../../../../src/core/format/measure";
import { nextSensorId, sensorQuantity } from "../../../../src/core/scene/sensors";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import { fromUnit, toUnit } from "../../../../src/core/units/units";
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

describe("Volumenstrom-Sensor", () => {
  it("gleichförmige Strömung: Q = U·H exakt, Q⁺ = Q, Richtung der Normalen", () => {
    const nx = 10;
    const ny = 8;
    const c = coef(nx, ny, 0.1, 0.05);
    const H = ny * 0.05;
    const u = new Float64Array((nx + 1) * ny).fill(0.3);
    const v = new Float64Array(nx * (ny + 1)).fill(-0.2);
    const T = new Float64Array(nx * ny);
    const prog = compileSensors(
      [
        { kind: "volumeFlow", x: 0.43, y: H / 2, length: H, angle: 0 },
        { kind: "volumeFlow", x: 0.43, y: H / 2, length: H, angle: Math.PI },
        { kind: "volumeFlow", x: 0.5, y: 0.2, length: 0.6, angle: Math.PI / 2 },
      ],
      c.grid,
    );
    const out = evaluateSensorsCpu(prog, c, T, { u, v });
    const plus = sensorDirections(out);
    expect(out[0]).toBeCloseTo(0.3 * H, 13);
    expect(plus?.[0]).toBeCloseTo(0.3 * H, 13);
    expect(out[1]).toBeCloseTo(-0.3 * H, 13);
    expect(plus?.[1]).toBe(0);
    expect(out[2]).toBeCloseTo(-0.2 * 0.6, 13);
  });

  it("Gegenstrom: oben +U, unten −U → Q = 0, Q⁺ = U·H/2", () => {
    const nx = 8;
    const ny = 16;
    const dy = 0.01;
    const c = coef(nx, ny, 0.02, dy);
    const u = new Float64Array((nx + 1) * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i <= nx; i++) u[uIndex(nx, i, j)] = j < ny / 2 ? -0.1 : 0.1;
    const v = new Float64Array(nx * (ny + 1));
    // Linie genau auf der Zellfläche x = 4·dx über die ganze Höhe: diskreter Fluss der Flächen
    const prog = compileSensors([{ kind: "volumeFlow", x: 0.08, y: 0.08, length: 0.16, angle: 0 }], c.grid);
    const out = evaluateSensorsCpu(prog, c, new Float64Array(nx * ny), { u, v });
    expect(Math.abs(out[0] as number)).toBeLessThan(1e-15);
    // Q⁺: die Mittelpunktregel mischt die zwei Zeilen an der Scherschicht linear (½·U·dy/2 weniger)
    expect(sensorDirections(out)?.[0]).toBeCloseTo(0.1 * 0.08 - 0.1 * dy * 0.25, 13);
  });

  it("Linie auf einer Zellfläche misst Σ u·Δy der Flächen exakt (beliebiges Profil)", () => {
    const nx = 6;
    const ny = 10;
    const dy = 0.02;
    const c = coef(nx, ny, 0.03, dy);
    const u = new Float64Array((nx + 1) * ny);
    let exact = 0;
    for (let j = 0; j < ny; j++) {
      const val = Math.sin(1.7 * j) + 0.3 * j;
      u[uIndex(nx, 3, j)] = val;
      exact += val * dy;
    }
    const v = new Float64Array(nx * (ny + 1));
    const prog = compileSensors([{ kind: "volumeFlow", x: 0.09, y: 0.1, length: 0.2, angle: 0 }], c.grid);
    const out = evaluateSensorsCpu(prog, c, new Float64Array(nx * ny), { u, v });
    expect(out[0]).toBeCloseTo(exact, 13);
  });

  it("ohne Strömungsfeld 0, außerhalb des Gebiets NaN", () => {
    const c = coef(4, 4, 0.1, 0.1);
    const prog = compileSensors(
      [
        { kind: "volumeFlow", x: 0.2, y: 0.2, length: 0.2, angle: 0 },
        { kind: "volumeFlow", x: 5, y: 5, length: 0.2, angle: 0 },
      ],
      c.grid,
    );
    const out = evaluateSensorsCpu(prog, c, new Float64Array(16));
    expect(out[0]).toBe(0);
    expect(Number.isNaN(out[1])).toBe(true);
  });

  it("Szene: Typ volumeFlow mit ID-Präfix V, Größe Volumenstrom, Rundreise", () => {
    const doc = scene({
      shapes: [],
      sensors: [{ id: "V1", name: "Fenster", kind: "volumeFlow", x: 0.1, y: 0.1, length: 0.2, angle: 0 }],
    });
    expect(nextSensorId(doc, "volumeFlow")).toBe("V2");
    expect(sensorQuantity("volumeFlow")).toBe("volumeFlow");
    expect(parseScene(serializeScene(doc)).sensors).toEqual(doc.sensors);
    expect(() =>
      parseScene(serializeScene({ ...doc, sensors: [{ ...doc.sensors?.[0], length: -1 } as never] })),
    ).toThrow(/length/);
  });

  it("Einheiten: m²/s und m³/h über die Tiefe", () => {
    expect(toUnit(0.25, "volumeFlow", "m³/h", { depth: 2 })).toBeCloseTo(1800, 10);
    expect(fromUnit(1800, "volumeFlow", "m³/h", { depth: 2 })).toBeCloseTo(0.25, 14);
    expect(
      formatSensorValue("volumeFlow", 0.25, { temperature: "°C", power: "W/m", depth: 1 }, "de"),
    ).toMatch(/0,25.*m²\/s/);
  });
});
