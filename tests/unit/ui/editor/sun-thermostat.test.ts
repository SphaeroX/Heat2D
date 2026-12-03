// Editor-Vorgaben für Sonne und Thermostat (Task_17): Standardwerte der Aufarbeitung (Zweipunkt 20 °C/1 K,
// PI K_p = 0,5 1/K, T_i = 600 s), Moduswechsel behält Sensor und Sollwert, nur Temperatursensoren wählbar.
import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { defaultSun, temperatureSensors, thermostatWithMode } from "../../../../src/ui/editor/sun-thermostat";
import { scene } from "../../sim/raster/helpers";

describe("Sonne und Thermostat im Editor", () => {
  it("Sonne: Winkel 45°, 800 W/m²; Ort: Berlin 21. Juni 10 UTC, Süd-Ausrichtung des Schnitts, Tagesgang an", () => {
    expect(defaultSun("angle")).toEqual({ kind: "angle", angle: Math.PI / 4, irradiance: 800 });
    const l = defaultSun("location");
    expect(l.kind).toBe("location");
    if (l.kind === "location") {
      expect(l.start).toBe("2026-06-21T10:00:00Z");
      expect(l.dayCourse).toBe(true);
      expect(l.dni).toBe(800);
    }
  });

  it("Thermostat: Vorgaben je Modus, Sensor und Sollwert bleiben beim Wechsel", () => {
    const on = thermostatWithMode("onOff", undefined, "T1");
    expect(on).toEqual({ sensor: "T1", mode: "onOff", setpoint: 293.15, hysteresis: 1 });
    const pi = thermostatWithMode("pi", { ...on, setpoint: 295 }, "T1");
    expect(pi).toEqual({ sensor: "T1", mode: "pi", setpoint: 295, kp: 0.5, ti: 600 });
    expect(thermostatWithMode("pi", pi, "T1")).toBe(pi);
  });

  it("nur Thermometer und Bereichsmittel regeln", () => {
    const doc: SceneDocument = {
      ...scene({ shapes: [] }),
      sensors: [
        { id: "T1", name: "a", kind: "thermometer", x: 0, y: 0 },
        { id: "Q1", name: "b", kind: "heatFlux", x: 0, y: 0, length: 1, angle: 0 },
        { id: "M1", name: "c", kind: "areaMean", x: 0, y: 0, width: 1, height: 1 },
      ],
    };
    expect(temperatureSensors(doc).map((s) => s.id)).toEqual(["T1", "M1"]);
  });
});
