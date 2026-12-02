// Strömung im Szenendokument (Task_13): optionales Feld `flow` mit Rändern je Seite, Viskosität μ an
// Materialien, Einheiten, Rundreise, Prüfung mit Pfad, Physik-Änderungserkennung.
import { describe, expect, it } from "vitest";
import kanal from "../../../../src/core/scene/examples/kanal-hindernis.json?raw";
import kupfer from "../../../../src/core/scene/examples/kupferstab.json?raw";
import { physicsUnchanged } from "../../../../src/core/scene/sensors";
import { parseScene, SCENE_UNITS, serializeScene } from "../../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { decodeScene, SceneValidationError } from "../../../../src/core/scene/validate";
import { sampleScene } from "./fixtures";

function withFlow(): SceneDocument {
  const d = sampleScene();
  return {
    ...d,
    materials: {
      ...d.materials,
      air: { name: "Luft", k: 0.026, rho: 1.2, cp: 1005, phase: "fluid", mu: 1.8e-5 },
    },
    background: { material: "air" },
    flow: {
      boundary: {
        west: { type: "inlet", velocity: 0.2, profile: "parabolic" },
        east: { type: "outlet" },
        south: { type: "wall" },
        north: { type: "wall", velocity: 0.1 },
      },
    },
  };
}

function rejects(doc: unknown, path: string, reason: RegExp): void {
  try {
    decodeScene(doc);
  } catch (e) {
    expect(e).toBeInstanceOf(SceneValidationError);
    expect((e as SceneValidationError).path).toBe(path);
    expect((e as SceneValidationError).reason).toMatch(reason);
    return;
  }
  throw new Error("nicht abgelehnt");
}

describe("Strömung im Szenendokument", () => {
  it("nimmt Strömungsränder und μ an und übersteht die Rundreise", () => {
    const d = withFlow();
    const back = parseScene(serializeScene(d));
    expect(back).toEqual(d);
    expect(back.flow?.boundary.west).toEqual({ type: "inlet", velocity: 0.2, profile: "parabolic" });
    expect(back.materials.air?.mu).toBe(1.8e-5);
  });

  it("schreibt die Einheiten von μ und Geschwindigkeit, liest ältere Dateien ohne sie", () => {
    expect(SCENE_UNITS.viscosity).toBe("Pa·s");
    expect(SCENE_UNITS.velocity).toBe("m/s");
    expect(() => parseScene(kupfer)).not.toThrow();
    const f = JSON.parse(serializeScene(withFlow()));
    f.units.velocity = "km/h";
    expect(() => parseScene(JSON.stringify(f))).toThrow(/units\.velocity/);
  });

  it("lehnt fehlerhafte Strömungsangaben mit Pfad ab", () => {
    const d = withFlow();
    rejects(
      { ...d, flow: { boundary: { ...d.flow?.boundary, east: { type: "fan" } } } },
      "scene.flow.boundary.east.type",
      /wall/,
    );
    rejects(
      { ...d, flow: { boundary: { ...d.flow?.boundary, west: { type: "inlet", velocity: -1 } } } },
      "scene.flow.boundary.west.velocity",
      /> 0/,
    );
    rejects(
      {
        ...d,
        flow: { boundary: { ...d.flow?.boundary, west: { type: "inlet", velocity: 1, profile: "spitz" } } },
      },
      "scene.flow.boundary.west.profile",
      /uniform/,
    );
    rejects({ ...d, flow: { boundary: d.flow?.boundary, extra: 1 } }, "scene.flow.extra", /unbekannt/);
    rejects(
      { ...d, materials: { ...d.materials, air: { ...d.materials.air, mu: 0 } } },
      "scene.materials.air.mu",
      /> 0/,
    );
  });

  it("Änderungen an Strömungsrändern oder μ sind Physik-Änderungen", () => {
    const d = withFlow();
    const e = {
      ...d,
      flow: {
        boundary: {
          ...(d.flow?.boundary as NonNullable<SceneDocument["flow"]>["boundary"]),
          east: { type: "slip" as const },
        },
      },
    };
    expect(physicsUnchanged(d, e)).toBe(false);
    const { flow: _f, ...noFlow } = d;
    expect(physicsUnchanged(d, noFlow)).toBe(false);
  });

  it("Beispielszene „Kanal mit Hindernis“ ist gültig und hat Einlass, Auslass und ein Fluid mit μ", () => {
    const doc = parseScene(kanal);
    expect(doc.flow?.boundary.west.type).toBe("inlet");
    expect(doc.flow?.boundary.east.type).toBe("outlet");
    const bg = doc.materials[doc.background.material];
    expect(bg?.phase).toBe("fluid");
    expect(bg?.mu).toBeGreaterThan(0);
    expect(doc.shapes.some((s) => doc.materials[s.material]?.phase === "solid")).toBe(true);
  });
});
