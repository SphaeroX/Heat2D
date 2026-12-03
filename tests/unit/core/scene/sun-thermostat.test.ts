// Sonne, solare Stoffwerte und Thermostat im Szenendokument (Task_17): Rundreise, Prüfung mit Pfad,
// Auflösung der solaren Stoffwerte (eigener Wert → Bibliothek → Standard), Kommando mit Undo.
import { describe, expect, it } from "vitest";
import { libraryMaterial, materialSolar, toSceneMaterial } from "../../../../src/core/materials/library";
import { applyCommand } from "../../../../src/core/scene/commands";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { decodeScene, SceneValidationError } from "../../../../src/core/scene/validate";
import { MAT, scene, shape } from "../../sim/raster/helpers";

function doc(): SceneDocument {
  const heater = shape(
    { kind: "rect", width: 0.1, height: 0.1 },
    { x: 0.3, y: 0.3 },
    {
      role: {
        kind: "heater",
        power: 100,
        thermostat: { sensor: "T1", mode: "onOff", setpoint: 293.15, hysteresis: 1 },
      },
    },
  );
  return {
    ...scene({
      shapes: [heater],
      materials: {
        ...MAT,
        glass: {
          name: "Glas",
          k: 1,
          rho: 2500,
          cp: 800,
          phase: "solid",
          solarAbsorptance: 0.09,
          solarTransmittance: 0.83,
        },
      } as SceneDocument["materials"],
    }),
    sensors: [{ id: "T1", name: "Raum", kind: "thermometer", x: 0.6, y: 0.6 }],
    sun: { kind: "angle", angle: 0.6, irradiance: 800 },
  };
}

function rejects(d: unknown, path: string, reason: RegExp): void {
  try {
    decodeScene(d);
  } catch (e) {
    expect(e).toBeInstanceOf(SceneValidationError);
    expect((e as SceneValidationError).path).toBe(path);
    expect((e as SceneValidationError).reason).toMatch(reason);
    return;
  }
  throw new Error("keine Ausnahme");
}

describe("Sonne und Thermostat im Szenendokument", () => {
  it("Rundreise (Winkel- und Ortsangabe, PI-Thermostat)", () => {
    const d = doc();
    expect(parseScene(serializeScene(d))).toEqual(d);
    const loc: SceneDocument = {
      ...d,
      sun: {
        kind: "location",
        start: "2026-06-21T10:00:00Z",
        latitude: 0.9166,
        longitude: 0.234,
        planeAzimuth: Math.PI,
        dni: 800,
        dayCourse: true,
      },
    };
    expect(parseScene(serializeScene(loc))).toEqual(loc);
    const pi = JSON.parse(JSON.stringify(d));
    pi.shapes[0].role.thermostat = { sensor: "T1", mode: "pi", setpoint: 294, kp: 0.5, ti: 600 };
    expect(decodeScene(pi).shapes[0]?.role).toEqual(pi.shapes[0].role);
  });

  it("prüft Werte mit Pfad", () => {
    const base = doc();
    const b1 = JSON.parse(JSON.stringify(base));
    b1.sun.angle = 3.5;
    rejects(b1, "scene.sun.angle", /0.*π|Pi|zwischen/);
    const b2 = JSON.parse(JSON.stringify(base));
    b2.materials.glass.solarTransmittance = 0.95;
    rejects(b2, "scene.materials.glass", /α.*τ|≤ 1/);
    const b3 = JSON.parse(JSON.stringify(base));
    b3.shapes[0].role.thermostat.sensor = "X9";
    rejects(b3, "scene.shapes[0].role.thermostat.sensor", /Sensor/);
    const b4 = JSON.parse(JSON.stringify(base));
    b4.sensors = [{ id: "T1", name: "q", kind: "heatFlux", x: 0.5, y: 0.5, length: 0.1, angle: 0 }];
    rejects(b4, "scene.shapes[0].role.thermostat.sensor", /Temperatur/);
    const b5 = JSON.parse(JSON.stringify(base));
    b5.shapes[0].role.thermostat.hysteresis = 0;
    rejects(b5, "scene.shapes[0].role.thermostat.hysteresis", />/);
    const b6 = JSON.parse(JSON.stringify(base));
    b6.sun = { kind: "location", latitude: 0, longitude: 0, planeAzimuth: 0, dni: 800, dayCourse: false };
    rejects(b6, "scene.sun.start", /fehlt/);
    const b7 = JSON.parse(JSON.stringify(base));
    b7.sun = {
      kind: "location",
      start: "gestern",
      latitude: 0,
      longitude: 0,
      planeAzimuth: 0,
      dni: 800,
      dayCourse: false,
    };
    rejects(b7, "scene.sun.start", /ISO|Zeit/);
  });

  it("solare Stoffwerte: eigener Wert, sonst Bibliothek, sonst α = 0,6 / τ = 0; Fluide durchsichtig", () => {
    const g = libraryMaterial("soda-lime-glass");
    if (!g) throw new Error("Glas fehlt");
    const m = toSceneMaterial(g, "de");
    expect(materialSolar("soda-lime-glass", m)).toEqual({ absorptance: 0.09, transmittance: 0.83 });
    expect(materialSolar("x", { ...MAT.pvc, phase: "solid" })).toEqual({
      absorptance: 0.6,
      transmittance: 0,
    });
    expect(materialSolar("x", { ...MAT.pvc, phase: "solid", solarAbsorptance: 0.3 })).toEqual({
      absorptance: 0.3,
      transmittance: 0,
    });
    expect(materialSolar("air", { ...MAT.air, phase: "fluid" })).toEqual({
      absorptance: 0,
      transmittance: 1,
    });
  });

  it("Sonne als Szenenkommando mit Undo", () => {
    const d = scene({ shapes: [] });
    const on = applyCommand(d, {
      type: "updateScene",
      changes: { sun: { kind: "angle", angle: 1, irradiance: 500 } },
    });
    expect(on.doc.sun).toEqual({ kind: "angle", angle: 1, irradiance: 500 });
    expect(applyCommand(on.doc, on.inverse).doc.sun).toBeUndefined();
    const off = applyCommand(on.doc, { type: "updateScene", changes: { sun: null } });
    expect(off.doc.sun).toBeUndefined();
  });
});
