// Hygrometer (Task_61): über ein Rechteck (Lage wie Bereichsmittel) gemittelte Temperatur (alle Zellen) und Feuchte w
// (nur Zellen mit Fluid) → relative Feuchte, Wasserbeladung oder Taupunkt. Orakel: Feuchteformeln (Tabelle 7.5),
// Überlappungsgewichte von Hand; Szene, Einheiten und Größen.
import { describe, expect, it } from "vitest";
import { formatSensorValue } from "../../../../src/core/format/measure";
import { nextSensorId, sensorQuantity } from "../../../../src/core/scene/sensors";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import { fromUnit, toUnit } from "../../../../src/core/units/units";
import { dewPoint, mixingRatio, relativeHumidity, specificHumidity } from "../../../../src/sim/humidity";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { createProblem } from "../../../../src/sim/ref/problem";
import { compileSensors, evaluateSensorsCpu, SENSOR_KIND } from "../../../../src/sim/sensors/program";
import { scene } from "../raster/helpers";

const K = 273.15;

function coef(nx: number, ny: number) {
  return buildCoefficients(
    createProblem({
      nx,
      ny,
      dx: 0.1,
      dy: 0.1,
      k: new Float64Array(nx * ny).fill(1),
      rhoCp: new Float64Array(nx * ny).fill(1),
    }),
  );
}

describe("Hygrometer", () => {
  const qb = specificHumidity(2 + K, 0.8);
  const q50 = specificHumidity(21 + K, 0.5);

  it("rel. Feuchte, Wasserbeladung, Taupunkt aus den Mitteln über das Rechteck", () => {
    const c = coef(4, 1);
    const T = Float64Array.from([21 + K, 21 + K, 11 + K, 5 + K]);
    // Zelle 3 ohne Fluid (NaN)
    const w = Float64Array.from([q50 - qb, q50 - qb, 0, Number.NaN]);
    const rect = { x: 0.15, y: 0.05, width: 0.3, height: 0.1 }; // x ∈ [0, 0.3]: Zellen 0, 1, 2 je Gewicht 1
    const prog = compileSensors(
      [
        { kind: "hygrometer", ...rect },
        { kind: "hygrometer", ...rect, measure: "mixingRatio" },
        { kind: "hygrometer", ...rect, measure: "dewPoint" },
        { kind: "hygrometer", x: 0.36, y: 0.05, width: 0.06, height: 0.1 },
      ],
      c.grid,
    );
    expect(prog.kinds[0]).toBe(SENSOR_KIND.hygrometer);
    const v = evaluateSensorsCpu(prog, c, T, undefined, { humidity: { w, qb, pressure: 101325 } });
    const Tm = (21 + 21 + 11) / 3 + K;
    const qm = qb + (2 * (q50 - qb)) / 3;
    expect(v[0]).toBeCloseTo(relativeHumidity(Tm, qm), 12);
    expect(v[1]).toBeCloseTo(mixingRatio(qm), 14);
    expect(v[2]).toBeCloseTo(dewPoint(qm), 10);
    expect(v[3]).toBeNaN(); // nur die Zelle ohne Fluid
    expect(evaluateSensorsCpu(prog, c, T)[0]).toBeNaN(); // ohne Feuchte kein Wert
  });

  it("Szene: Typ hygrometer mit ID-Präfix H, Messgröße je Sensor, Rundreise und Prüfung", () => {
    const doc = scene({
      shapes: [],
      sensors: [
        { id: "H1", name: "Raum", kind: "hygrometer", x: 0.1, y: 0.1, width: 0.05, height: 0.05 },
        {
          id: "H2",
          name: "x",
          kind: "hygrometer",
          x: 0.1,
          y: 0.1,
          width: 0.05,
          height: 0.05,
          measure: "mixingRatio",
        },
      ],
    });
    expect(nextSensorId(doc, "hygrometer")).toBe("H3");
    expect(sensorQuantity(doc.sensors?.[0] as never)).toBe("fraction");
    expect(sensorQuantity(doc.sensors?.[1] as never)).toBe("moisture");
    expect(sensorQuantity({ kind: "hygrometer", measure: "dewPoint" })).toBe("temperature");
    expect(parseScene(serializeScene(doc)).sensors).toEqual(doc.sensors);
    expect(() =>
      parseScene(serializeScene({ ...doc, sensors: [{ ...doc.sensors?.[0], measure: "nass" } as never] })),
    ).toThrow(/measure/);
  });

  it("Einheiten: Wasserbeladung in g/kg, Anzeige", () => {
    expect(toUnit(0.007712, "moisture", "g/kg")).toBeCloseTo(7.712, 12);
    expect(fromUnit(7.712, "moisture", "g/kg")).toBeCloseTo(0.007712, 15);
    const u = { temperature: "°C" as const, power: "W/m" as const, depth: 1 };
    expect(formatSensorValue({ kind: "hygrometer", measure: "mixingRatio" }, 0.007712, u, "de")).toMatch(
      /7,71.*g\/kg/,
    );
    expect(formatSensorValue({ kind: "hygrometer" }, 0.5, u, "de")).toMatch(/50.*%/);
    expect(formatSensorValue({ kind: "hygrometer", measure: "dewPoint" }, 283.33, u, "de")).toMatch(
      /10,2.*°C/,
    );
  });
});
