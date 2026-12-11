// Task_55: Stellgrößen-Bindung – jede Bindung ändert genau ihr Zielfeld (geprüft mit diffScenes, unabhängig von der
// Bindung), gesperrte Formen und unpassende Ziele werden vorab abgelehnt, ungültige Kandidaten (Validierung, Körper
// ganz außerhalb des Gebiets) als ungültig gemeldet; Auflösung r je Stellgröße nach Aufarbeitung Abschnitt 8.1.
import { describe, expect, it } from "vitest";
import {
  applyBindings,
  type Binding,
  BindingError,
  checkBinding,
  currentValue,
  defaultResolution,
  InvalidCandidate,
} from "../../../../src/core/optimize/bindings";
import { diffScenes } from "../../../../src/core/project/diff";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { scene, shape } from "../../sim/raster/helpers";

function fixture(): SceneDocument {
  const a = shape({ kind: "rect", width: 0.2, height: 0.1 }, { x: 0.3, y: 0.4 }, { id: "a", name: "A" });
  const b = shape({ kind: "ellipse", width: 0.1, height: 0.1 }, { x: 0.6, y: 0.4 }, { id: "b", name: "B" });
  const heater = shape(
    {
      kind: "polygon",
      points: [
        [-0.05, -0.05],
        [0.05, -0.05],
        [0, 0.05],
      ],
    },
    { x: 0.5, y: 0.8 },
    { id: "h", name: "Heizer", role: { kind: "heater", power: 10 } },
  );
  const fixed = shape(
    { kind: "rect", width: 0.05, height: 0.05 },
    { x: 0.8, y: 0.8 },
    {
      id: "f",
      name: "Fest",
      role: { kind: "fixed", temperature: 350 },
    },
  );
  const box = shape(
    { kind: "rect", width: 0.3, height: 0.2 },
    { x: 0.5, y: 0.15 },
    {
      id: "c",
      name: "Topf",
      material: "steel",
      container: { wallThickness: 0.02, fill: { material: "pvc", level: 0.5 } },
    },
  );
  const path = shape(
    {
      kind: "path",
      contours: [
        [
          [-0.05, -0.02],
          [0.05, -0.02],
          [0.07, 0, 0, -0.01, 0, 0.01],
          [0.05, 0.02],
          [-0.05, 0.02],
        ],
      ],
    },
    { x: 0.2, y: 0.8 },
    { id: "p", name: "Pfad" },
  );
  return scene({
    domain: { width: 1, height: 1 },
    grid: { nx: 50, ny: 100 },
    shapes: [a, b, heater, fixed, box, path],
    boundary: {
      west: { type: "dirichlet", T: 300 },
      east: { type: "robin", h: 10, Tinf: 290 },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
  });
}

/** δ = min(Δx, Δy)/4 = min(0,02; 0,01)/4 */
const DELTA = 0.01 / 4;

function only(base: SceneDocument, next: SceneDocument) {
  const d = diffScenes(base, next);
  return {
    shapes: d.shapes.map((s) => ({
      id: s.id,
      kinds: s.changes.map((c) => (c.kind === "property" ? c.field : c.kind)),
    })),
    scene: d.scene.map((s) => s.field),
    objects: d.objects.length,
    sensors: d.sensors.length,
  };
}

describe("Bindung ändert genau ihr Zielfeld", () => {
  const cases: [string, Binding, number, ReturnType<typeof only>][] = [
    [
      "x (zwei Formen, gemeinsamer Versatz)",
      { kind: "x", shapes: ["a", "b"] },
      0.35,
      {
        shapes: [
          { id: "a", kinds: ["moved"] },
          { id: "b", kinds: ["moved"] },
        ],
        scene: [],
        objects: 0,
        sensors: 0,
      },
    ],
    [
      "y",
      { kind: "y", shapes: ["a"] },
      0.5,
      { shapes: [{ id: "a", kinds: ["moved"] }], scene: [], objects: 0, sensors: 0 },
    ],
    [
      "Breite (Rechteck)",
      { kind: "width", shape: "a" },
      0.25,
      {
        shapes: [{ id: "a", kinds: ["geometry"] }],
        scene: [],
        objects: 0,
        sensors: 0,
      },
    ],
    [
      "Höhe (Polygon)",
      { kind: "height", shape: "h" },
      0.2,
      {
        shapes: [{ id: "h", kinds: ["geometry"] }],
        scene: [],
        objects: 0,
        sensors: 0,
      },
    ],
    [
      "Breite (Pfad)",
      { kind: "width", shape: "p" },
      0.22,
      {
        shapes: [{ id: "p", kinds: ["geometry"] }],
        scene: [],
        objects: 0,
        sensors: 0,
      },
    ],
    [
      "Drehung",
      { kind: "rotation", shape: "a" },
      0.3,
      { shapes: [{ id: "a", kinds: ["rotated"] }], scene: [], objects: 0, sensors: 0 },
    ],
    [
      "Skalierung",
      { kind: "scale", shape: "b" },
      1.5,
      { shapes: [{ id: "b", kinds: ["geometry"] }], scene: [], objects: 0, sensors: 0 },
    ],
    [
      "Leistung",
      { kind: "power", shape: "h" },
      25,
      { shapes: [{ id: "h", kinds: ["role"] }], scene: [], objects: 0, sensors: 0 },
    ],
    [
      "feste Temperatur",
      { kind: "temperature", shape: "f" },
      360,
      {
        shapes: [{ id: "f", kinds: ["role"] }],
        scene: [],
        objects: 0,
        sensors: 0,
      },
    ],
    [
      "Wanddicke",
      { kind: "wall", shape: "c" },
      0.03,
      {
        shapes: [{ id: "c", kinds: ["container"] }],
        scene: [],
        objects: 0,
        sensors: 0,
      },
    ],
    [
      "Füllstand",
      { kind: "fillLevel", shape: "c" },
      0.8,
      {
        shapes: [{ id: "c", kinds: ["container"] }],
        scene: [],
        objects: 0,
        sensors: 0,
      },
    ],
    [
      "Material (Auswahlliste)",
      { kind: "material", shapes: ["a"], options: ["copper", "pvc"] },
      1,
      {
        shapes: [{ id: "a", kinds: ["material"] }],
        scene: [],
        objects: 0,
        sensors: 0,
      },
    ],
    [
      "Rand h",
      { kind: "boundary", side: "east", field: "h" },
      25,
      { shapes: [], scene: ["boundary.east"], objects: 0, sensors: 0 },
    ],
    [
      "Rand T∞",
      { kind: "boundary", side: "east", field: "Tinf" },
      280,
      {
        shapes: [],
        scene: ["boundary.east"],
        objects: 0,
        sensors: 0,
      },
    ],
    [
      "Rand T (Dirichlet)",
      { kind: "boundary", side: "west", field: "T" },
      310,
      {
        shapes: [],
        scene: ["boundary.west"],
        objects: 0,
        sensors: 0,
      },
    ],
    [
      "Materialwert k",
      { kind: "materialValue", material: "pvc", field: "k" },
      0.3,
      {
        shapes: [],
        scene: ["materials.pvc"],
        objects: 0,
        sensors: 0,
      },
    ],
  ];
  for (const [name, b, v, want] of cases)
    it(name, () => {
      const base = fixture();
      checkBinding(base, b);
      const next = applyBindings(base, [b], [v]);
      expect(only(base, next)).toEqual(want);
      // der Wert kommt an: aktuelle Lesung = gesetzter Wert (Skalierung: Faktor zur Ausgangsszene, dort immer 1)
      if (b.kind !== "scale") expect(currentValue(next, b)).toBeCloseTo(v, 12);
      // die Ausgangsszene bleibt unverändert
      expect(base).toEqual(fixture());
    });

  it("Werte im Einzelnen", () => {
    const base = fixture();
    const n = applyBindings(
      base,
      [
        { kind: "x", shapes: ["a", "b"] },
        { kind: "width", shape: "a" },
        { kind: "height", shape: "h" },
        { kind: "scale", shape: "p" },
        { kind: "boundary", side: "east", field: "h" },
      ],
      [0.35, 0.25, 0.2, 2, 25],
    );
    const s = (id: string) => n.shapes.find((x) => x.id === id) as Shape;
    expect(s("a").transform.x).toBeCloseTo(0.35, 15);
    expect(s("b").transform.x).toBeCloseTo(0.65, 15);
    expect(s("a").geometry).toEqual({ kind: "rect", width: 0.25, height: 0.1 });
    // Polygon: lokale v-Koordinaten × 2 (Höhe 0,1 → 0,2), u unverändert
    expect(s("h").geometry).toEqual({
      kind: "polygon",
      points: [
        [-0.05, -0.1],
        [0.05, -0.1],
        [0, 0.1],
      ],
    });
    // Pfad × 2: Knoten und Griffe
    expect(s("p").geometry).toEqual({
      kind: "path",
      contours: [
        [
          [-0.1, -0.04],
          [0.1, -0.04],
          [0.14, 0, 0, -0.02, 0, 0.02],
          [0.1, 0.04],
          [-0.1, 0.04],
        ],
      ],
    });
    expect(n.boundary.east).toEqual({ type: "robin", h: 25, Tinf: 290 });
  });
});

describe("Ablehnung vorab", () => {
  const lockedScene = (lock: Shape["locked"]) => {
    const d = fixture();
    (d.shapes[0] as Shape).locked = lock;
    return d;
  };
  it("gesperrte Formen: Lage, Größe, Drehung", () => {
    expect(() => checkBinding(lockedScene({ position: true }), { kind: "x", shapes: ["b", "a"] })).toThrow(
      /gesperrt/,
    );
    expect(() => checkBinding(lockedScene({ size: true }), { kind: "width", shape: "a" })).toThrow(
      BindingError,
    );
    expect(() => checkBinding(lockedScene({ size: true }), { kind: "scale", shape: "a" })).toThrow(
      BindingError,
    );
    expect(() => checkBinding(lockedScene({ rotation: true }), { kind: "rotation", shape: "a" })).toThrow(
      BindingError,
    );
    // andere Sperrstufen stören nicht
    expect(() => checkBinding(lockedScene({ rotation: true }), { kind: "x", shapes: ["a"] })).not.toThrow();
  });
  it("unpassende Ziele", () => {
    const d = fixture();
    expect(() => checkBinding(d, { kind: "x", shapes: ["zz"] })).toThrow(/zz/);
    expect(() => checkBinding(d, { kind: "power", shape: "a" })).toThrow(BindingError);
    expect(() => checkBinding(d, { kind: "temperature", shape: "h" })).toThrow(BindingError);
    expect(() => checkBinding(d, { kind: "wall", shape: "a" })).toThrow(BindingError);
    expect(() => checkBinding(d, { kind: "fillLevel", shape: "a" })).toThrow(BindingError);
    expect(() => checkBinding(d, { kind: "boundary", side: "south", field: "h" })).toThrow(BindingError);
    expect(() => checkBinding(d, { kind: "boundary", side: "west", field: "Tinf" })).toThrow(BindingError);
    expect(() => checkBinding(d, { kind: "materialValue", material: "nope", field: "k" })).toThrow(
      BindingError,
    );
    expect(() => checkBinding(d, { kind: "material", shapes: ["a"], options: ["copper", "nope"] })).toThrow(
      /nope/,
    );
    expect(() => checkBinding(d, { kind: "material", shapes: ["a"], options: [] })).toThrow(BindingError);
  });
});

describe("ungültige Kandidaten", () => {
  it("Validierung schlägt fehl → InvalidCandidate mit Grund", () => {
    const d = fixture();
    expect(() => applyBindings(d, [{ kind: "wall", shape: "c" }], [0.2])).toThrow(InvalidCandidate);
    expect(() => applyBindings(d, [{ kind: "materialValue", material: "pvc", field: "k" }], [-1])).toThrow(
      InvalidCandidate,
    );
    expect(() => applyBindings(d, [{ kind: "width", shape: "a" }], [0])).toThrow(InvalidCandidate);
  });
  it("Körper ganz außerhalb des Gebiets → ungültig; teilweise außerhalb bleibt gültig", () => {
    const d = fixture();
    expect(() => applyBindings(d, [{ kind: "x", shapes: ["a"] }], [1.2])).toThrow(/außerhalb/);
    expect(() => applyBindings(d, [{ kind: "x", shapes: ["a"] }], [0.95])).not.toThrow();
  });
});

describe("Auflösung r (Abschnitt 8.1)", () => {
  const d = fixture();
  it("Lage, Breite, Höhe, Wand: δ = ¼ der kleineren Zellweite", () => {
    for (const b of [
      { kind: "x", shapes: ["a"] },
      { kind: "y", shapes: ["a"] },
      { kind: "width", shape: "a" },
      { kind: "height", shape: "a" },
      { kind: "wall", shape: "c" },
    ] as Binding[])
      expect(defaultResolution(d, b, 0, 1)).toBeCloseTo(DELTA, 15);
  });
  it("Skalierung: δ / halbe größte Abmessung", () => {
    expect(defaultResolution(d, { kind: "scale", shape: "a" }, 0.5, 2)).toBeCloseTo(DELTA / 0.1, 15);
  });
  it("Drehung: δ / größter Konturabstand, mindestens 0,25°", () => {
    expect(defaultResolution(d, { kind: "rotation", shape: "a" }, 0, 1)).toBeCloseTo(
      Math.max(DELTA / Math.hypot(0.1, 0.05), (0.25 * Math.PI) / 180),
      15,
    );
    // kleiner Körper: Untergrenze 0,25°
    const small = fixture();
    (small.shapes[0] as Shape).geometry = { kind: "rect", width: 1, height: 1 };
    expect(defaultResolution(small, { kind: "rotation", shape: "a" }, 0, 1)).toBeCloseTo(
      (0.25 * Math.PI) / 180,
      15,
    );
  });
  it("Füllstand: δ / Hohlraumhöhe", () => {
    expect(defaultResolution(d, { kind: "fillLevel", shape: "c" }, 0, 1)).toBeCloseTo(
      DELTA / (0.2 - 0.04),
      15,
    );
  });
  it("Leistung, feste Temperatur, h, T∞, Materialwert: (hi − lo)/256", () => {
    for (const b of [
      { kind: "power", shape: "h" },
      { kind: "temperature", shape: "f" },
      { kind: "boundary", side: "east", field: "h" },
      { kind: "materialValue", material: "pvc", field: "cp" },
    ] as Binding[])
      expect(defaultResolution(d, b, 10, 30)).toBeCloseTo(20 / 256, 15);
  });
  it("aktuelle Werte", () => {
    expect(currentValue(d, { kind: "x", shapes: ["b", "a"] })).toBe(0.6);
    expect(currentValue(d, { kind: "scale", shape: "a" })).toBe(1);
    expect(currentValue(d, { kind: "wall", shape: "c" })).toBe(0.02);
    expect(currentValue(d, { kind: "fillLevel", shape: "c" })).toBe(0.5);
    expect(currentValue(d, { kind: "material", shapes: ["a"], options: ["pvc", "copper"] })).toBe(1);
    expect(currentValue(d, { kind: "boundary", side: "west", field: "T" })).toBe(300);
  });
});
