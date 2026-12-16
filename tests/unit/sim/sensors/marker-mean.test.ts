// Markierungs-Mittel (Task_60): flächengewichteter Mittelwert des Markierungsanteils c (0…1) über ein Rechteck,
// nur über Zellen mit Fluid (Zellen ohne Fluid tragen NaN). Orakel: Handrechnung der Überlappungsgewichte,
// Szene/Einheiten. Aufarbeitung Task_59, Abschnitt 5.
import { describe, expect, it } from "vitest";
import { formatSensorValue } from "../../../../src/core/format/measure";
import { nextSensorId, sensorQuantity } from "../../../../src/core/scene/sensors";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import { fromUnit, toUnit } from "../../../../src/core/units/units";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { createProblem } from "../../../../src/sim/ref/problem";
import { compileSensors, evaluateSensorsCpu, SENSOR_KIND } from "../../../../src/sim/sensors/program";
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

describe("Markierungs-Mittel", () => {
  it("überlappungsgewichtetes Mittel über Fluidzellen; NaN-Zellen (kein Fluid) zählen nicht", () => {
    const nx = 4;
    const ny = 2;
    const c = coef(nx, ny, 0.1, 0.1);
    const T = new Float64Array(nx * ny).fill(300);
    // Zeile 0: 0, 1, 0.5, NaN; Zeile 1: 1, 1, 0, 0
    const m = Float64Array.from([0, 1, 0.5, Number.NaN, 1, 1, 0, 0]);
    // Rechteck x ∈ [0.05, 0.4], y ∈ [0, 0.1] → Gewichte 0.5, 1, 1, (1 ohne Fluid)
    const prog = compileSensors(
      [
        { kind: "markerMean", x: 0.225, y: 0.05, width: 0.35, height: 0.1 },
        { kind: "markerMean", x: 0.2, y: 0.1, width: 0.4, height: 0.2 },
        { kind: "markerMean", x: 0.36, y: 0.05, width: 0.06, height: 0.1 },
      ],
      c.grid,
    );
    expect(prog.kinds[0]).toBe(SENSOR_KIND.markerMean);
    const v = evaluateSensorsCpu(prog, c, T, undefined, { marker: m });
    expect(v[0]).toBeCloseTo((0.5 * 0 + 1 * 1 + 1 * 0.5) / 2.5, 14);
    expect(v[1]).toBeCloseTo((0 + 1 + 0.5 + 1 + 1 + 0 + 0) / 7, 14);
    expect(v[2]).toBeNaN(); // nur die Zelle ohne Fluid
    // ohne Markierungsfeld kein Wert
    expect(evaluateSensorsCpu(prog, c, T)[0]).toBeNaN();
  });

  it("Szene: Typ markerMean mit ID-Präfix A, Größe Anteil, Rundreise", () => {
    const doc = scene({
      shapes: [],
      sensors: [{ id: "A1", name: "Raum", kind: "markerMean", x: 0.1, y: 0.1, width: 0.2, height: 0.1 }],
    });
    expect(nextSensorId(doc, "markerMean")).toBe("A2");
    expect(sensorQuantity("markerMean")).toBe("fraction");
    expect(parseScene(serializeScene(doc)).sensors).toEqual(doc.sensors);
    expect(() =>
      parseScene(serializeScene({ ...doc, sensors: [{ ...doc.sensors?.[0], width: 0 } as never] })),
    ).toThrow(/width/);
  });

  it("Einheiten: Anteil 0…1 und Prozent", () => {
    expect(toUnit(0.375, "fraction", "%")).toBeCloseTo(37.5, 12);
    expect(fromUnit(37.5, "fraction", "%")).toBeCloseTo(0.375, 14);
    expect(
      formatSensorValue("markerMean", 0.375, { temperature: "°C", power: "W/m", depth: 1 }, "de"),
    ).toMatch(/37,5.*%/);
  });
});
