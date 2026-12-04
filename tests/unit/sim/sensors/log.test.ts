import { describe, expect, it } from "vitest";
import type { Sensor } from "../../../../src/core/scene/types";
import { sensorCsv } from "../../../../src/sim/sensors/csv";
import { downsampleMinMax, SensorLog } from "../../../../src/sim/sensors/log";

// Task_09: Zeitreihen der Sensoren (begrenzter Speicher), Darstellung (Downsampling) und CSV-Export.

describe("SensorLog", () => {
  it("speichert Zeilen je Zeitpunkt; neue Sensoren haben vorher NaN, entfernte verschwinden", () => {
    const log = new SensorLog(100);
    log.setColumns(["T1"]);
    log.push(0, [290]);
    log.push(1, [291]);
    log.setColumns(["T1", "Q1"]);
    log.push(2, [292, 5]);
    expect(Array.from(log.times())).toEqual([0, 1, 2]);
    expect(Array.from(log.column("T1") ?? [])).toEqual([290, 291, 292]);
    const q = Array.from(log.column("Q1") ?? []);
    expect(q[0]).toBeNaN();
    expect(q[2]).toBe(5);
    log.setColumns(["Q1"]);
    expect(log.column("T1")).toBeNull();
    expect(log.columns).toEqual(["Q1"]);
  });

  it("gleiche Zeit (Pause) ersetzt die letzte Zeile, frühere Zeit beginnt neu", () => {
    const log = new SensorLog(100);
    log.setColumns(["T1"]);
    log.push(5, [1]);
    log.push(5, [2]);
    expect(log.length).toBe(1);
    expect(log.column("T1")?.[0]).toBe(2);
    log.push(1, [3]);
    expect(Array.from(log.times())).toEqual([1]);
  });

  it("begrenzter Speicher: halbiert beim Überlauf und behält den ganzen Zeitraum (Anfang und Ende)", () => {
    const log = new SensorLog(64);
    log.setColumns(["T1"]);
    for (let k = 0; k <= 10_000; k++) log.push(k * 0.1, [Math.sin(k * 0.001)]);
    expect(log.length).toBeLessThanOrEqual(64);
    expect(log.length).toBeGreaterThan(16);
    const t = log.times();
    expect(t[0]).toBe(0);
    expect(t[t.length - 1]).toBeCloseTo(1000, 9);
    // annähernd gleichmäßig verteilt: größter Abstand ≤ 2 × kleinster
    const gaps = Array.from(t.subarray(1)).map((v, i) => v - (t[i] as number));
    expect(Math.max(...gaps.slice(0, -1))).toBeLessThanOrEqual(2 * Math.min(...gaps.slice(0, -1)) + 1e-9);
    // Werte gehören zu ihren Zeiten
    log.times().forEach((tt, i) => {
      expect(log.column("T1")?.[i]).toBeCloseTo(Math.sin(Math.round(tt * 10) * 0.001), 12);
    });
  });
});

describe("downsampleMinMax", () => {
  it("reduziert auf höchstens 2 Punkte je Pixelspalte und behält Minimum und Maximum", () => {
    const n = 100_000;
    const t = Float64Array.from({ length: n }, (_, i) => i);
    const v = Float64Array.from({ length: n }, (_, i) => (i === 54_321 ? 99 : Math.sin(i / 1000)));
    const pts = downsampleMinMax(t, v, 0, n - 1, 200);
    expect(pts.length).toBeLessThanOrEqual(2 * 200 + 2);
    expect(Math.max(...pts.map((p) => p[1]))).toBe(99);
    expect(Math.min(...pts.map((p) => p[1]))).toBeCloseTo(-1, 3);
    // zeitlich geordnet
    for (let i = 1; i < pts.length; i++)
      expect((pts[i] as [number, number])[0]).toBeGreaterThanOrEqual((pts[i - 1] as [number, number])[0]);
  });

  it("nur der sichtbare Zeitraum (plus je ein Punkt davor/danach für den Linienanschluss), NaN wird übersprungen", () => {
    const t = Float64Array.from([0, 1, 2, 3, 4, 5]);
    const v = Float64Array.from([0, Number.NaN, 2, 3, 4, 5]);
    const pts = downsampleMinMax(t, v, 2.5, 3.5, 100);
    expect(pts.map((p) => p[0])).toEqual([2, 3, 4]);
  });
});

describe("CSV-Export", () => {
  const sensors: Sensor[] = [
    { id: "T1", name: "Kern", kind: "thermometer", x: 0, y: 0 },
    { id: "Q1", name: 'Wand "Nord", innen', kind: "heatFlux", x: 0, y: 0, length: 1, angle: 0 },
    { id: "M1", name: "Bereich", kind: "areaMean", x: 0, y: 0, width: 1, height: 1 },
  ];
  function filled() {
    const log = new SensorLog(100);
    log.setColumns(["T1", "Q1", "M1"]);
    log.push(0, [293.15, Number.NaN, 300]);
    log.push(12.5, [344.55, 7.25, 301.125]);
    return log;
  }

  it("Kopfzeile mit Einheiten, Werte in Anzeigeeinheiten (°C, W/m), Punkt als Dezimaltrenner", () => {
    const csv = sensorCsv(filled(), sensors, { temperature: "°C", power: "W/m", depth: 1 });
    const lines = csv.trimEnd().split("\n");
    expect(lines[0]).toBe('t (s),T1 Kern (°C),"Q1 Wand ""Nord"", innen (W/m)",M1 Bereich (°C)');
    const row0 = (lines[1] as string).split(",").map(Number);
    expect(row0[0]).toBe(0);
    expect(row0[1]).toBeCloseTo(20, 9); // 293,15 K
    expect(lines[1]?.split(",")[2]).toBe(""); // NaN → leer
    expect(row0[3]).toBeCloseTo(26.85, 9);
    const row1 = (lines[2] as string).split(",");
    expect(Number(row1[0])).toBe(12.5);
    expect(Number(row1[1])).toBeCloseTo(71.4, 9);
    expect(Number(row1[2])).toBe(7.25);
    expect(Number(row1[3])).toBeCloseTo(27.975, 9);
  });

  it("Kelvin und Leistung in W über die Szenentiefe", () => {
    const csv = sensorCsv(filled(), sensors, { temperature: "K", power: "W", depth: 2.5 });
    const lines = csv.trimEnd().split("\n");
    expect(lines[0]).toContain("T1 Kern (K)");
    expect(lines[0]).toContain("(W)");
    const row1 = (lines[2] as string).split(",");
    expect(Number(row1[1])).toBeCloseTo(344.55, 9);
    expect(Number(row1[2])).toBeCloseTo(7.25 * 2.5, 9);
  });
});

describe("SensorLog.truncateAfter (Task_26)", () => {
  it("lässt Zeilen ≤ t unverändert, entfernt spätere; Weiterrechnen ergibt den ununterbrochenen Verlauf", () => {
    const run = (log: SensorLog, from: number, to: number) => {
      for (let i = from; i <= to; i++) log.push(i * 0.5, [Math.sin(i), i]);
    };
    const ref = new SensorLog(64);
    ref.setColumns(["a", "b"]);
    run(ref, 0, 40);
    const log = new SensorLog(64);
    log.setColumns(["a", "b"]);
    run(log, 0, 30);
    const before = Array.from(log.times());
    log.truncateAfter(10);
    expect(Array.from(log.times())).toEqual(before.filter((t) => t <= 10));
    run(log, 21, 40);
    expect(Array.from(log.times())).toEqual(Array.from(ref.times()));
    expect(Array.from(log.column("a") ?? [])).toEqual(Array.from(ref.column("a") ?? []));
  });
});
