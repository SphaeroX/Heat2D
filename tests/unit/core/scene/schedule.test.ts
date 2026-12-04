// Zeitprofile und Thermistor im Szenendokument (Task_35): Auswertung exakt an Stützstellen, linear dazwischen,
// konstant davor/danach, periodisch; Prüfung beim Laden mit Pfad; Rundreise. Orakel: Aufarbeitung
// docs/research/Task_35-waermetropfer-thermistor.md, Abschnitt 4.
import { describe, expect, it } from "vitest";
import { scheduleValue, thermistorFactor } from "../../../../src/core/scene/schedule";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { decodeScene, SceneValidationError } from "../../../../src/core/scene/validate";
import { scene, shape } from "../../sim/raster/helpers";

describe("Zeitprofil", () => {
  const s = {
    points: [
      [10, 1],
      [20, 0.5],
      [40, 2],
    ] as [number, number][],
  };
  it("trifft die Stützstellen exakt", () => {
    for (const [t, v] of s.points) expect(scheduleValue(s, t)).toBe(v);
  });
  it("linear dazwischen, konstant davor und danach", () => {
    expect(scheduleValue(s, 15)).toBeCloseTo(0.75, 15);
    expect(scheduleValue(s, 30)).toBeCloseTo(1.25, 15);
    expect(scheduleValue(s, 0)).toBe(1);
    expect(scheduleValue(s, 1000)).toBe(2);
  });
  it("periodisch mit der Periode des letzten Zeitpunkts", () => {
    const p = {
      points: [
        [0, 0],
        [5, 10],
        [10, 0],
      ] as [number, number][],
      periodic: true,
    };
    expect(scheduleValue(p, 15)).toBe(10);
    expect(scheduleValue(p, 22.5)).toBeCloseTo(5, 12);
    expect(scheduleValue(p, 30)).toBe(0);
  });
  it("eine Stützstelle = konstant", () => {
    expect(scheduleValue({ points: [[3, 7]] }, 100)).toBe(7);
  });
});

describe("Thermistor-Faktor", () => {
  it("1 + α(T − T₀), nach unten bei 0 begrenzt", () => {
    expect(thermistorFactor({ alpha: -0.02, reference: 300 }, 310)).toBeCloseTo(0.8, 15);
    expect(thermistorFactor({ alpha: 0.01, reference: 300 }, 320)).toBeCloseTo(1.2, 15);
    expect(thermistorFactor({ alpha: -0.02, reference: 300 }, 400)).toBe(0);
    expect(thermistorFactor(undefined, 400)).toBe(1);
  });
});

describe("Szenenformat", () => {
  function doc(): SceneDocument {
    return scene({
      shapes: [
        shape(
          { kind: "rect", width: 0.1, height: 0.1 },
          { x: 0.3, y: 0.3 },
          {
            role: {
              kind: "heater",
              power: 50,
              thermistor: { alpha: -0.01, reference: 320 },
              schedule: {
                points: [
                  [0, 1],
                  [60, 0],
                ],
                periodic: true,
              },
            },
          },
        ),
        shape(
          { kind: "rect", width: 0.1, height: 0.1 },
          { x: 0.6, y: 0.6 },
          {
            role: {
              kind: "fixed",
              temperature: 300,
              schedule: {
                points: [
                  [0, 300],
                  [100, 350],
                ],
              },
            },
          },
        ),
      ],
    });
  }
  it("Rundreise", () => {
    const d = doc();
    expect(parseScene(serializeScene(d))).toEqual(d);
  });
  it("prüft Zeitpunkte, Werte und Bezugstemperatur mit Pfad", () => {
    const bad = (mut: (o: { shapes: { role: Record<string, unknown> }[] }) => void, path: RegExp) => {
      const o = JSON.parse(JSON.stringify(doc()));
      mut(o);
      try {
        decodeScene(o);
        throw new Error("nicht abgelehnt");
      } catch (e) {
        expect(e).toBeInstanceOf(SceneValidationError);
        expect((e as Error).message).toMatch(path);
      }
    };
    bad((o) => {
      (o.shapes[0] as { role: { schedule: { points: number[][] } } }).role.schedule.points = [
        [5, 1],
        [5, 2],
      ];
    }, /shapes\[0\]\.role\.schedule\.points\[1\]/);
    bad((o) => {
      (o.shapes[0] as { role: { schedule: { points: number[][] } } }).role.schedule.points = [];
    }, /shapes\[0\]\.role\.schedule\.points/);
    bad((o) => {
      (o.shapes[0] as { role: { thermistor: { reference: number } } }).role.thermistor.reference = -1;
    }, /shapes\[0\]\.role\.thermistor\.reference/);
    bad((o) => {
      (o.shapes[1] as { role: { schedule: { points: number[][] } } }).role.schedule.points = [[0, -5]];
    }, /shapes\[1\]\.role\.schedule\.points\[0\]/);
    bad((o) => {
      (o.shapes[0] as { role: { schedule: { points: number[][]; periodic: boolean } } }).role.schedule = {
        points: [[0, 1]],
        periodic: true,
      };
    }, /shapes\[0\]\.role\.schedule/);
  });
});
