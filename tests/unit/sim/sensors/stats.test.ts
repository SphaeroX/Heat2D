import { describe, expect, it } from "vitest";
import { SensorLog } from "../../../../src/sim/sensors/log";
import { sensorStatistics } from "../../../../src/sim/sensors/stats";

// Task_29: Mittel-/Extremwerte eines Sensors für den Bericht. Orakel: zeitgewichtetes Mittel analytisch
// (Trapez ist für stückweise lineare Verläufe exakt), unabhängig von ungleichmäßigen Zeiten und der
// Halbierung des Verlaufs.

function log(times: number[], values: number[], cap = 4096) {
  const l = new SensorLog(cap);
  l.setColumns(["s"]);
  for (const [i, t] of times.entries()) l.push(t, [values[i] as number]);
  return l;
}

describe("sensorStatistics", () => {
  it("lineare Rampe mit ungleichmäßigen Zeitpunkten: Mittel exakt (a + b)/2, Extremwerte mit Zeitpunkt", () => {
    const ts = [0, 0.3, 1.7, 2, 5.5, 9, 10];
    const l = log(
      ts,
      ts.map((t) => 20 + 3 * t),
    );
    const s = sensorStatistics(l, "s");
    expect(s?.mean).toBeCloseTo((20 + 50) / 2, 12);
    expect(s?.min).toBe(20);
    expect(s?.tMin).toBe(0);
    expect(s?.max).toBe(50);
    expect(s?.tMax).toBe(10);
    expect(s?.samples).toBe(7);
    expect(s?.t0).toBe(0);
    expect(s?.t1).toBe(10);
  });

  it("Zeitfenster schneidet mit linearer Interpolation zu", () => {
    const l = log([0, 10], [0, 100]);
    const s = sensorStatistics(l, "s", [2, 6]);
    expect(s?.mean).toBeCloseTo(40, 12);
    expect(s?.t0).toBe(2);
    expect(s?.t1).toBe(6);
  });

  it("stückweise konstant (Treppe aus Paaren) und NaN-Lücken unterbrechen das Integral", () => {
    // 0…1 s: 10, 1…3 s: 40 (Sprung bei t = 1 als zwei Stützstellen dicht beieinander)
    const l = log([0, 1, 1 + 1e-12, 3], [10, 10, 40, 40]);
    expect(sensorStatistics(l, "s")?.mean).toBeCloseTo((10 * 1 + 40 * 2) / 3, 9);
    const g = log([0, 1, 2, 3, 4], [1, 1, Number.NaN, 5, 5]);
    // gültige Abschnitte 0…1 (Mittel 1) und 3…4 (Mittel 5) → (1 + 5)/2
    const s = sensorStatistics(g, "s");
    expect(s?.mean).toBeCloseTo(3, 12);
    expect(s?.samples).toBe(4);
  });

  it("Halbierung des Verlaufs (Überlauf) lässt das Mittel einer Rampe exakt", () => {
    const n = 100;
    const ts = Array.from({ length: n }, (_, i) => i * 0.1 + (i % 3) * 0.01);
    const l = log(
      ts,
      ts.map((t) => 2 * t - 1),
      16,
    );
    expect(l.times().length).toBeLessThan(n);
    const t1 = ts[n - 1] as number;
    expect(sensorStatistics(l, "s")?.mean).toBeCloseTo((-1 + (2 * t1 - 1)) / 2, 12);
  });

  it("leer oder unbekannte Spalte → null, ein Wert → dieser Wert", () => {
    expect(sensorStatistics(log([], []), "s")).toBeNull();
    expect(sensorStatistics(log([1], [7]), "x")).toBeNull();
    expect(sensorStatistics(log([1], [7]), "s")?.mean).toBe(7);
  });
});
