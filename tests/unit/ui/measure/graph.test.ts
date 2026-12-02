import { describe, expect, it } from "vitest";
import type { Sensor } from "../../../../src/core/scene/types";
import { SensorLog } from "../../../../src/sim/sensors/log";
import { buildGraph, formatSpan, niceTicks, timeWindow } from "../../../../src/ui/measure/graph";

// Task_09: Graph-Modell ohne DOM – Achsen mit runden Teilstrichen, Zeitfenster, Umrechnung in
// Anzeigeeinheiten, zwei Achsen (Temperatur links, Leistung rechts).

describe("niceTicks", () => {
  it("runde Teilstriche (1-2-5), die den Bereich einschließen", () => {
    const r = niceTicks(21.3, 68.9, 4);
    expect(r.ticks).toEqual([20, 40, 60, 80]);
    expect(r.lo).toBe(20);
    expect(r.hi).toBe(80);
    expect(niceTicks(0.012, 0.047, 4).ticks).toEqual([0.01, 0.02, 0.03, 0.04, 0.05]);
  });
  it("konstanter Wert bekommt einen kleinen Bereich um ihn herum", () => {
    const r = niceTicks(20, 20, 4);
    expect(r.lo).toBeLessThan(20);
    expect(r.hi).toBeGreaterThan(20);
  });
});

describe("Zeitfenster", () => {
  it("live: Ende = letzte Zeit, Anfang = Ende − Spanne bzw. erster Wert bei „alles“", () => {
    expect(timeWindow(10, 500, "all", null)).toEqual([10, 500]);
    expect(timeWindow(10, 500, 60, null)).toEqual([440, 500]);
    expect(timeWindow(10, 30, 60, null)).toEqual([-30, 30]);
    expect(timeWindow(10, 500, 60, [100, 200])).toEqual([100, 200]);
  });
  it("Zeitspannen lesbar (s, min, h, d)", () => {
    expect(formatSpan(45, "de")).toBe("45 s");
    expect(formatSpan(300, "de")).toBe("5 min");
    expect(formatSpan(5400, "de")).toBe("1,5 h");
    expect(formatSpan(5400, "en")).toBe("1.5 h");
    expect(formatSpan(3 * 86400, "de")).toBe("3 d");
    expect(formatSpan(0.25, "de")).toBe("0,25 s");
  });
});

describe("buildGraph", () => {
  const sensors: Sensor[] = [
    { id: "T1", name: "a", kind: "thermometer", x: 0, y: 0 },
    { id: "Q1", name: "b", kind: "heatFlux", x: 0, y: 0, length: 1, angle: 0 },
  ];
  function log() {
    const l = new SensorLog(100);
    l.setColumns(["T1", "Q1"]);
    for (let k = 0; k <= 10; k++) l.push(k, [293.15 + k, 2 * k]);
    return l;
  }

  it("Temperatur in °C an der linken, Leistung an der rechten Achse; Punkte im Zeichenbereich", () => {
    const g = buildGraph({
      log: log(),
      sensors,
      units: { temperature: "°C", power: "W/m", depth: 1 },
      width: 600,
      height: 136,
      range: "all",
      frozen: null,
      padding: { left: 28, right: 28, top: 6, bottom: 14 },
    });
    expect(g.t0).toBe(0);
    expect(g.t1).toBe(10);
    expect(g.left?.unit).toBe("°C");
    expect(g.left?.ticks[0]).toBeLessThanOrEqual(20);
    expect(g.left?.ticks.at(-1)).toBeGreaterThanOrEqual(30);
    expect(g.right?.unit).toBe("W/m");
    const t = g.series.find((s) => s.id === "T1");
    const q = g.series.find((s) => s.id === "Q1");
    expect(t?.axis).toBe("left");
    expect(q?.axis).toBe("right");
    expect(t?.color).toBe(1);
    expect(q?.color).toBe(2);
    // erster Punkt T1: x = linker Rand, y entspricht 20 °C auf der linken Achse
    const [x0, y0] = (t?.points[0] ?? [0, 0]) as [number, number];
    expect(x0).toBeCloseTo(28, 9);
    const L = g.left as NonNullable<typeof g.left>;
    expect(y0).toBeCloseTo(6 + (1 - (20 - L.lo) / (L.hi - L.lo)) * (136 - 6 - 14), 9);
    const [x1] = (t?.points.at(-1) ?? [0, 0]) as [number, number];
    expect(x1).toBeCloseTo(600 - 28, 9);
  });

  it("Kelvin und W (über die Tiefe); ohne Leistungssensoren keine rechte Achse", () => {
    const g = buildGraph({
      log: log(),
      sensors,
      units: { temperature: "K", power: "W", depth: 2 },
      width: 300,
      height: 100,
      range: "all",
      frozen: null,
      padding: { left: 0, right: 0, top: 0, bottom: 0 },
    });
    expect(g.left?.unit).toBe("K");
    expect(g.left?.ticks[0]).toBeLessThanOrEqual(293.15);
    expect(g.right?.hi).toBeGreaterThanOrEqual(40);
    const only = buildGraph({
      log: log(),
      sensors: sensors.slice(0, 1),
      units: { temperature: "°C", power: "W/m", depth: 1 },
      width: 300,
      height: 100,
      range: "all",
      frozen: null,
      padding: { left: 0, right: 0, top: 0, bottom: 0 },
    });
    expect(only.right).toBeNull();
    expect(only.series).toHaveLength(1);
  });

  it("leerer Verlauf: keine Serien", () => {
    const l = new SensorLog(10);
    l.setColumns(["T1"]);
    const g = buildGraph({
      log: l,
      sensors: sensors.slice(0, 1),
      units: { temperature: "°C", power: "W/m", depth: 1 },
      width: 100,
      height: 50,
      range: "all",
      frozen: null,
      padding: { left: 0, right: 0, top: 0, bottom: 0 },
    });
    expect(g.empty).toBe(true);
  });
});
