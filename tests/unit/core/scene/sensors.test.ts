import { describe, expect, it } from "vitest";
import { applyCommand, CommandError } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import { nextSensorId, physicsUnchanged, sceneSensors } from "../../../../src/core/scene/sensors";
import { parseScene, SceneFormatError, serializeScene } from "../../../../src/core/scene/serialize";
import type { Sensor } from "../../../../src/core/scene/types";
import { decodeScene, SceneValidationError } from "../../../../src/core/scene/validate";
import { deepCopy, sampleScene } from "./fixtures";

// Task_09: Sensoren als Dokumentobjekte (Thermometer, Wärmestrom durch eine Linie, Bereichsmittel).

const thermo: Sensor = { id: "T1", name: "Thermometer 1", kind: "thermometer", x: 0.05, y: 0.04 };
const flux: Sensor = {
  id: "Q1",
  name: "Wärmestrom 1",
  kind: "heatFlux",
  x: 0.1,
  y: 0.05,
  length: 0.02,
  angle: 0,
};
const area: Sensor = {
  id: "M1",
  name: "Bereich 1",
  kind: "areaMean",
  x: 0.15,
  y: 0.05,
  width: 0.02,
  height: 0.01,
};

describe("Sensoren im Dokument", () => {
  it("Szenen ohne Sensoren bleiben gültig (optionales Feld, kein Versionssprung)", () => {
    const doc = sampleScene();
    expect(sceneSensors(doc)).toEqual([]);
    expect(decodeScene(doc)).toEqual(doc);
  });

  it("Rundreise speichern/laden mit allen drei Sensortypen", () => {
    const doc = { ...sampleScene(), sensors: [thermo, flux, area] };
    const back = parseScene(serializeScene(doc));
    expect(back).toEqual(doc);
    expect(sceneSensors(back).map((s) => s.kind)).toEqual(["thermometer", "heatFlux", "areaMean"]);
  });

  it("strenge Prüfung mit Pfad: unbekannte Felder, ungültige Maße, doppelte IDs", () => {
    const bad = (sensors: unknown[]) => () => decodeScene({ ...sampleScene(), sensors });
    expect(bad([{ ...thermo, z: 1 }])).toThrow(/scene\.sensors\[0\]\.z: unbekanntes Feld/);
    expect(bad([{ ...flux, length: 0 }])).toThrow(/scene\.sensors\[0\]\.length: muss eine Zahl > 0/);
    expect(bad([{ ...area, height: -1 }])).toThrow(/scene\.sensors\[0\]\.height/);
    expect(bad([{ ...thermo, x: Number.NaN }])).toThrow(/scene\.sensors\[0\]\.x: muss eine endliche Zahl/);
    expect(bad([{ ...thermo, kind: "barometer" }])).toThrow(/scene\.sensors\[0\]\.kind/);
    expect(bad([thermo, { ...area, id: "T1" }])).toThrow(/scene\.sensors\[1\]\.id: ID „T1“ ist doppelt/);
    // gemeinsamer ID-Raum mit Formen (Kommando-API, Task_18)
    expect(bad([{ ...thermo, id: "s1" }])).toThrow(/doppelt/);
    expect(bad([{ ...thermo, id: "" }])).toThrow(/darf nicht leer/);
    expect(() => decodeScene({ ...sampleScene(), sensors: {} })).toThrow(SceneValidationError);
    expect(() =>
      parseScene(serializeScene({ ...sampleScene(), sensors: [{ ...thermo, y: "1" } as unknown as Sensor] })),
    ).toThrow(SceneFormatError);
  });

  it("addSensor/updateSensor/deleteSensor mit Inversen; Ausgangsdokument bleibt unverändert", () => {
    const doc0 = sampleScene();
    const before = deepCopy(doc0);
    const a = applyCommand(doc0, { type: "addSensor", sensor: thermo });
    expect(sceneSensors(a.doc)).toEqual([thermo]);
    const b = applyCommand(a.doc, { type: "addSensor", sensor: flux, index: 0 });
    expect(sceneSensors(b.doc).map((s) => s.id)).toEqual(["Q1", "T1"]);
    const c = applyCommand(b.doc, {
      type: "updateSensor",
      id: "Q1",
      changes: { x: 0.12, angle: Math.PI / 2 },
    });
    expect(sceneSensors(c.doc)[0]).toEqual({ ...flux, x: 0.12, angle: Math.PI / 2 });
    const d = applyCommand(c.doc, { type: "deleteSensor", id: "T1" });
    expect(sceneSensors(d.doc).map((s) => s.id)).toEqual(["Q1"]);
    // Inverse führen exakt zurück
    expect(applyCommand(d.doc, d.inverse).doc).toEqual(c.doc);
    expect(applyCommand(c.doc, c.inverse).doc).toEqual(b.doc);
    expect(applyCommand(b.doc, b.inverse).doc).toEqual(a.doc);
    const empty = applyCommand(a.doc, a.inverse).doc;
    expect(sceneSensors(empty)).toEqual([]);
    expect(doc0).toEqual(before);
  });

  it("Sensor-Kommandos verändern nur `sensors` (Formen, Ränder, Materialien bleiben dieselben Objekte)", () => {
    const doc0 = sampleScene();
    const a = applyCommand(doc0, { type: "addSensor", sensor: thermo }).doc;
    const b = applyCommand(a, { type: "updateSensor", id: "T1", changes: { x: 0.06 } }).doc;
    for (const d of [a, b]) {
      expect(d.shapes).toBe(doc0.shapes);
      expect(d.boundary).toBe(doc0.boundary);
      expect(d.materials).toBe(doc0.materials);
    }
  });

  it("ungültige Sensor-Kommandos werfen CommandError", () => {
    const doc = { ...sampleScene(), sensors: [thermo] };
    expect(() => applyCommand(doc, { type: "addSensor", sensor: thermo })).toThrow(CommandError);
    expect(() => applyCommand(doc, { type: "deleteSensor", id: "X9" })).toThrow(/X9/);
    expect(() => applyCommand(doc, { type: "updateSensor", id: "T1", changes: { length: 1 } })).toThrow(
      CommandError,
    );
    expect(() => applyCommand(doc, { type: "updateSensor", id: "T1", changes: { x: Number.NaN } })).toThrow(
      CommandError,
    );
  });

  it("Undo/Redo über die Historie", () => {
    const h = new SceneHistory(sampleScene());
    h.execute({ type: "addSensor", sensor: area });
    h.execute({ type: "updateSensor", id: "M1", changes: { width: 0.05, name: "Kern" } });
    expect(sceneSensors(h.doc)[0]).toMatchObject({ width: 0.05, name: "Kern" });
    h.undo();
    expect(sceneSensors(h.doc)[0]).toEqual(area);
    h.undo();
    expect(sceneSensors(h.doc)).toEqual([]);
    h.redo();
    h.redo();
    expect(sceneSensors(h.doc)[0]).toMatchObject({ width: 0.05, name: "Kern" });
  });

  it("nächste freie Sensor-ID je Typ (T, Q, M)", () => {
    const doc = { ...sampleScene(), sensors: [thermo, { ...thermo, id: "T3" }, flux] };
    expect(nextSensorId(doc, "thermometer")).toBe("T2");
    expect(nextSensorId(doc, "heatFlux")).toBe("Q2");
    expect(nextSensorId(doc, "areaMean")).toBe("M1");
  });

  it("Sensor-ID eindeutig gegen alle IDs der Szene (Partikelquellen F…, Sonnenblenden V…; Task_61)", () => {
    const doc = {
      ...sampleScene(),
      particleFeeders: [{ id: "F1" }, { id: "H1" }],
      sunShades: [{ id: "V1" }],
    } as unknown as Parameters<typeof nextSensorId>[0];
    const ids = [nextSensorId(doc, "hygrometer"), nextSensorId(doc, "volumeFlow")];
    expect(ids).not.toContain("F1");
    expect(ids).not.toContain("H1");
    expect(ids).not.toContain("V1");
  });

  it("physicsUnchanged: nur Sensoren oder Name geändert → Rechnung unberührt (keine Neu-Rasterung)", () => {
    const doc0 = sampleScene();
    const a = applyCommand(doc0, { type: "addSensor", sensor: thermo }).doc;
    expect(physicsUnchanged(doc0, a)).toBe(true);
    expect(physicsUnchanged(a, { ...a, name: "anders" })).toBe(true);
    // strukturell gleiche, aber neue Objekte (z. B. nach Laden) zählen ebenfalls als unverändert
    expect(physicsUnchanged(a, deepCopy(a))).toBe(true);
    const moved = applyCommand(a, { type: "transformShape", id: "s1", transform: { x: 0.11 } }).doc;
    expect(physicsUnchanged(a, moved)).toBe(false);
    expect(physicsUnchanged(a, { ...a, depth: 2 })).toBe(true); // Tiefe wirkt nur auf Anzeigen
    expect(physicsUnchanged(a, { ...a, initialTemperature: 300 })).toBe(false);
  });
});
