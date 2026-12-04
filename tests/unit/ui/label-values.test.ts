import { describe, expect, it } from "vitest";
import type { Annotation, SceneDocument } from "../../../src/core/scene/types";
import {
  labelPower,
  labelsNeedTemperature,
  labelTexts,
  shapeMeanTemperatures,
} from "../../../src/ui/label-values";
import { sampleScene } from "../core/scene/fixtures";

// Task_34: Werte für Beschriftungen. Orakel: Feld mit bekannter Belegung (T = T_ref + θ), Mittel von Hand;
// Leistung = Heizleistung × Stellgröße des Thermostaten.

function field(d: SceneDocument, fill: (x: number, y: number) => number) {
  const { nx, ny } = d.grid;
  const theta = new Float32Array(nx * ny);
  const dx = d.domain.width / nx;
  const dy = d.domain.height / ny;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) theta[j * nx + i] = fill((i + 0.5) * dx, (j + 0.5) * dy);
  return { nx, ny, tRef: 300, theta, dx, dy };
}

describe("shapeMeanTemperatures", () => {
  it("Mittel über die Zellen in der Form: gleichförmig 5 K über T_ref → 305 K; Gradient symmetrisch um den Mittelpunkt", () => {
    const d = sampleScene();
    const m = shapeMeanTemperatures(
      d,
      field(d, () => 5),
      ["s1", "s2"],
    );
    expect(m.get("s1")).toBeCloseTo(305, 5);
    expect(m.get("s2")).toBeCloseTo(305, 5);
    // θ = 100·(x − 0,05): die Ellipse s2 (Mitte x = 0,05) ist symmetrisch → Mittel 300 K
    const g = shapeMeanTemperatures(
      d,
      field(d, (x) => 100 * (x - 0.05)),
      ["s2"],
    );
    expect(g.get("s2")).toBeCloseTo(300, 4);
  });

  it("Form ohne Zellmittelpunkt: Wert der Zelle am Formmittelpunkt", () => {
    const d: SceneDocument = {
      ...sampleScene(),
      shapes: [
        {
          id: "k",
          name: "klein",
          geometry: { kind: "rect", width: 0.001, height: 0.001 },
          transform: { x: 0.0125, y: 0.0125, rotation: 0 },
          material: "copper",
          role: { kind: "none" },
        },
      ],
    };
    // Zelle (2, 2) hat θ = 7
    const m = shapeMeanTemperatures(
      d,
      field(d, (x, y) => (Math.floor(x / 0.005) === 2 && Math.floor(y / 0.005) === 2 ? 7 : 0)),
      ["k"],
    );
    expect(m.get("k")).toBeCloseTo(307, 5);
  });
});

describe("Beschriftungstexte", () => {
  const fmt = {
    temperature: (k: number) => `${(k - 273.15).toFixed(1)} °C`,
    power: (w: number) => `${w.toFixed(1)} W/m`,
  };
  const labels: Annotation[] = [
    { id: "N1", kind: "label", shape: "s2", template: "{name}: {T}, {P}", size: 0.004 },
    { id: "N2", kind: "label", shape: "s1", template: "{name}", size: 0.004 },
    { id: "N3", kind: "label", shape: "weg", template: "{name}", size: 0.004 },
  ];
  it("Leistung: Heizung 12,5 W/m, mit Thermostat × Stellgröße; andere Rollen ohne Leistung", () => {
    const d = sampleScene();
    expect(labelPower(d, "s2", [])).toBe(12.5);
    expect(labelPower(d, "s2", [{ shape: "s2", output: 0.4 }])).toBeCloseTo(5, 12);
    expect(labelPower(d, "s1", [])).toBeUndefined();
  });

  it("Texte je Beschriftung; Bedarf an Temperaturen nur bei {T}", () => {
    const d = { ...sampleScene(), annotations: labels };
    const temps = new Map([["s2", 303.15]]);
    const m = labelTexts(d, temps, [], fmt);
    expect(m.get("N1")).toBe("Heizung: 30.0 °C, 12.5 W/m");
    expect(m.get("N2")).toBe("Platte");
    expect(m.has("N3")).toBe(false);
    expect(labelsNeedTemperature(d)).toEqual(["s2"]);
    expect(labelsNeedTemperature(sampleScene())).toEqual([]);
  });
});
