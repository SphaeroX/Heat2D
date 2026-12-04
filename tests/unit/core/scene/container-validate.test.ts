import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { dissolveContainer, expandShape } from "../../../../src/core/scene/container";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import { decodeShareFragment, encodeShareFragment } from "../../../../src/core/scene/share";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { decodeScene, SceneValidationError } from "../../../../src/core/scene/validate";
import { sampleScene } from "./fixtures";

// Task_31: Formatfeld `container` und `flow.fluid` (Aufarbeitung 2.2, 4.1): optional, kein Versionssprung,
// Prüfung mit Pfad im Fehler, Rundreise Datei/Teilen-Link, Auflösen als eine Undo-Stufe.

function base(): SceneDocument {
  const d = sampleScene();
  return {
    ...d,
    materials: { ...d.materials, water: { name: "Wasser", k: 0.6, rho: 998, cp: 4184, phase: "fluid" } },
    shapes: [
      {
        id: "pot",
        name: "Topf",
        geometry: { kind: "rect", width: 0.06, height: 0.04 },
        transform: { x: 0.1, y: 0.05, rotation: 0 },
        material: "copper",
        role: { kind: "none" },
        container: { wallThickness: 0.003, fill: { material: "water", level: 0.6, initialTemperature: 350 } },
      },
    ],
  };
}

function withContainer(patch: (s: Record<string, unknown>) => void): unknown {
  const d = structuredClone(base()) as unknown as { shapes: Record<string, unknown>[] };
  patch(d.shapes[0] as Record<string, unknown>);
  return d;
}

function errorOf(v: unknown): SceneValidationError {
  try {
    decodeScene(v);
  } catch (e) {
    if (e instanceof SceneValidationError) return e;
    throw e;
  }
  throw new Error("keine Ablehnung");
}

const set = (k: string, v: unknown) => (s: Record<string, unknown>) => {
  (s.container as Record<string, unknown>)[k] = v;
};

describe("Formatfeld container", () => {
  it("gültig: Rundreise Datei und Teilen-Link; flow.fluid", async () => {
    const d = { ...base(), flow: { boundary: sampleFlow(), fluid: "water" } };
    expect(decodeScene(JSON.parse(JSON.stringify(d)))).toEqual(d);
    const back = parseScene(serializeScene(d));
    expect(back.shapes[0]?.container).toEqual(d.shapes[0]?.container);
    expect(back.flow?.fluid).toBe("water");
    const link = await decodeShareFragment(await encodeShareFragment(d));
    expect(link.shapes[0]?.container).toEqual(d.shapes[0]?.container);
    // Wanddicke je Seite, offen, leerer Hohlraum mit eigenem Material
    for (const c of [
      { wallThickness: { left: 0.002, right: 0.002, bottom: 0.004, top: 0.002 }, open: true },
      { wallThickness: 0.002, emptyMaterial: "water" },
      { wallThickness: 0.002, fill: { material: "water", role: { kind: "heater", power: 3 } } },
    ])
      expect(() => decodeScene(withContainer((s) => (s.container = c)))).not.toThrow();
  });

  const bad: [string, (s: Record<string, unknown>) => void, string][] = [
    ["Wand ≥ halbe Höhe", set("wallThickness", 0.02), "shapes[0].container.wallThickness"],
    ["Wand 0", set("wallThickness", 0), "shapes[0].container.wallThickness"],
    [
      "Seiten nur bei Rechtecken",
      (s) => {
        s.geometry = { kind: "ellipse", width: 0.06, height: 0.04 };
        (s.container as Record<string, unknown>).wallThickness = {
          left: 0.001,
          right: 0.001,
          bottom: 0.001,
          top: 0.001,
        };
      },
      "shapes[0].container.wallThickness",
    ],
    [
      "Ellipse t ≥ b²/a",
      (s) => {
        s.geometry = { kind: "ellipse", width: 0.06, height: 0.02 };
        (s.container as Record<string, unknown>).wallThickness = 0.004;
      },
      "shapes[0].container.wallThickness",
    ],
    [
      "open bei Ellipse",
      (s) => {
        s.geometry = { kind: "ellipse", width: 0.06, height: 0.04 };
        (s.container as Record<string, unknown>).open = true;
      },
      "shapes[0].container.open",
    ],
    [
      "level > 1",
      (s) => ((s.container as { fill: Record<string, unknown> }).fill.level = 1.2),
      "shapes[0].container.fill.level",
    ],
    [
      "unbekanntes Füllmaterial",
      (s) => ((s.container as { fill: Record<string, unknown> }).fill.material = "gold"),
      "shapes[0].container.fill.material",
    ],
    [
      "Füllung als Ventilator",
      (s) => ((s.container as { fill: Record<string, unknown> }).fill.role = { kind: "fan", speed: 1 }),
      "shapes[0].container.fill.role",
    ],
    [
      "emptyMaterial mit open",
      (s) => Object.assign(s.container as object, { open: true, emptyMaterial: "water" }),
      "shapes[0].container.emptyMaterial",
    ],
    ["unbekanntes Feld", set("lid", true), "shapes[0].container.lid"],
    ["Wand als Ventilator", (s) => (s.role = { kind: "fan", speed: 1 }), "shapes[0].container"],
  ];
  for (const [name, patch, path] of bad)
    it(`abgelehnt: ${name}`, () => {
      expect(errorOf(withContainer(patch)).path).toBe(`scene.${path}`);
    });

  it("abgeleitete IDs kollidieren nicht mit Formen oder Sensoren; Polygon mit verschwindendem Hohlraum", () => {
    const d = structuredClone(base()) as SceneDocument;
    const other = { ...(d.shapes[0] as object), id: "pot#fill", container: undefined };
    delete (other as { container?: unknown }).container;
    expect(errorOf({ ...d, shapes: [...d.shapes, other] }).path).toMatch(
      /shapes\[1\]\.id|shapes\[0\]\.container/,
    );
    expect(
      errorOf({ ...d, sensors: [{ id: "pot#empty", name: "x", kind: "thermometer", x: 0.1, y: 0.05 }] }).path,
    ).toBe("scene.sensors[0].id");
    const thin = withContainer((s) => {
      s.geometry = {
        kind: "polygon",
        points: [
          [0, 0],
          [0.06, 0],
          [0.06, 0.004],
          [0, 0.004],
        ],
      };
      (s.container as Record<string, unknown>).wallThickness = 0.0025;
    });
    expect(errorOf(thin).path).toBe("scene.shapes[0].container.wallThickness");
  });

  it("flow.fluid muss ein Fluid der Szene sein", () => {
    const d = { ...base(), flow: { boundary: sampleFlow(), fluid: "copper" } };
    expect(errorOf(JSON.parse(JSON.stringify(d))).path).toBe("scene.flow.fluid");
  });

  it("alle Beispiel- und Galeriedateien laden unverändert (bytegleiche Rundreise)", () => {
    const dir = resolve(import.meta.dirname, "../../../../src/core/scene/examples");
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json"))) {
      const text = readFileSync(resolve(dir, f), "utf8");
      const d = parseScene(text);
      expect(parseScene(serializeScene(d)), f).toEqual(d);
    }
  });
});

describe("Kommandos", () => {
  it("updateShape { container } und Inverses; null entfernt", () => {
    const d = base();
    const c = { wallThickness: 0.004 };
    const r = applyCommand(d, { type: "updateShape", id: "pot", changes: { container: c } });
    expect(r.doc.shapes[0]?.container).toEqual(c);
    const back = applyCommand(r.doc, r.inverse);
    expect(back.doc).toEqual(d);
    const off = applyCommand(d, { type: "updateShape", id: "pot", changes: { container: null } });
    expect(off.doc.shapes[0]?.container).toBeUndefined();
    expect(applyCommand(off.doc, off.inverse).doc).toEqual(d);
  });

  it("Auflösen = Batch, Teile wie die Zerlegung, Undo stellt den Behälter identisch wieder her", () => {
    const d = base();
    const cmd = dissolveContainer(d, "pot");
    if (!cmd) throw new Error("kein Kommando");
    const r = applyCommand(d, cmd);
    const parts = expandShape(d.shapes[0] as never, d);
    expect(
      r.doc.shapes.map((s) => [s.geometry, s.transform, s.material, s.role, s.initialTemperature]),
    ).toEqual(parts.map((s) => [s.geometry, s.transform, s.material, s.role, s.initialTemperature]));
    expect(r.doc.shapes.every((s) => !s.container && !s.id.includes("#"))).toBe(true);
    expect(() => decodeScene(JSON.parse(JSON.stringify(r.doc)))).not.toThrow();
    expect(applyCommand(r.doc, r.inverse).doc).toEqual(d);
  });
});

function sampleFlow() {
  return {
    west: { type: "wall" as const },
    east: { type: "wall" as const },
    south: { type: "wall" as const },
    north: { type: "wall" as const },
  };
}
