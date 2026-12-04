import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import {
  DEFAULT_GRAVITY,
  GRAVITY_PRESETS,
  gravityDirection,
  gravityLength,
  sceneGravity,
} from "../../../../src/core/scene/gravity";
import { physicsUnchanged } from "../../../../src/core/scene/sensors";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import { decodeShareFragment, encodeShareFragment } from "../../../../src/core/scene/share";
import { decodeScene, SceneValidationError } from "../../../../src/core/scene/validate";
import { sampleScene } from "./fixtures";

// Task_32, Szenenfeld `gravity` (Aufarbeitung docs/research/Task_32-schwerkraft.md, 1, 3, 5): optional, Standard
// Erde nach −y, Rundreise Datei/Link, Prüfung mit Pfad, Richtung und Länge in Schwerkraftrichtung.

function errorPath(v: unknown): string {
  try {
    decodeScene(v);
  } catch (e) {
    if (e instanceof SceneValidationError) return e.path;
    throw e;
  }
  throw new Error("keine Ablehnung");
}

describe("Szenenfeld gravity", () => {
  it("fehlt → Erde, 0° (−y); Voreinstellungen mit Quelle", () => {
    const d = sampleScene();
    expect(d.gravity).toBeUndefined();
    expect(sceneGravity(d)).toEqual(DEFAULT_GRAVITY);
    expect(DEFAULT_GRAVITY).toEqual({ kind: "uniform", magnitude: 9.80665, angle: 0 });
    expect(GRAVITY_PRESETS.map((p) => [p.id, p.magnitude])).toEqual([
      ["earth", 9.80665],
      ["moon", 1.62],
      ["mars", 3.71],
      ["zero", 0],
    ]);
  });

  it("Richtung: 0° = (0, −1), 90° = (1, 0) gegen den Uhrzeigersinn", () => {
    expect(gravityDirection({ kind: "uniform", magnitude: 1, angle: 0 })).toEqual({ x: 0, y: -1 });
    const d = gravityDirection({ kind: "uniform", magnitude: 1, angle: Math.PI / 2 });
    expect(d.x).toBeCloseTo(1, 15);
    expect(d.y).toBeCloseTo(0, 15);
  });

  it("Länge in Schwerkraftrichtung: 0° → Höhe exakt, 90° → Breite, radial → halbe kleinere Seite", () => {
    const dom = { width: 0.3, height: 0.1 };
    expect(gravityLength(DEFAULT_GRAVITY, dom)).toBe(0.1);
    expect(gravityLength({ kind: "uniform", magnitude: 1, angle: Math.PI / 2 }, dom)).toBeCloseTo(0.3, 15);
    expect(gravityLength({ kind: "uniform", magnitude: 1, angle: Math.PI / 6 }, dom)).toBeCloseTo(
      0.3 * 0.5 + 0.1 * Math.cos(Math.PI / 6),
      15,
    );
    expect(gravityLength({ kind: "radial", magnitude: 1, x: 0, y: 0 }, dom)).toBe(0.05);
  });

  it("Rundreise Datei und Teilen-Link; updateScene mit Inversem, null entfernt", async () => {
    for (const g of [
      { kind: "uniform" as const, magnitude: 1.62, angle: 0.5 },
      { kind: "radial" as const, magnitude: 3, x: 0.05, y: 0.02 },
    ]) {
      const d = { ...sampleScene(), gravity: g };
      expect(parseScene(serializeScene(d))).toEqual(d);
      expect((await decodeShareFragment(await encodeShareFragment(d))).gravity).toEqual(g);
    }
    const d = sampleScene();
    const r = applyCommand(d, {
      type: "updateScene",
      changes: { gravity: { kind: "uniform", magnitude: 0, angle: 0 } },
    });
    expect(r.doc.gravity?.magnitude).toBe(0);
    expect(applyCommand(r.doc, r.inverse).doc).toEqual(d);
    const off = applyCommand(r.doc, { type: "updateScene", changes: { gravity: null } });
    expect(off.doc.gravity).toBeUndefined();
    // physikalisch wirksam (Verlaufsgrenze Task_26)
    expect(physicsUnchanged(d, r.doc)).toBe(false);
  });

  it("abgelehnt mit Pfad: negativer Betrag, unbekannte Art, unbekanntes Feld, fehlendes Zentrum", () => {
    const bad = (g: unknown) => errorPath({ ...JSON.parse(JSON.stringify(sampleScene())), gravity: g });
    expect(bad({ kind: "uniform", magnitude: -1, angle: 0 })).toBe("scene.gravity.magnitude");
    expect(bad({ kind: "spiral", magnitude: 1 })).toBe("scene.gravity.kind");
    expect(bad({ kind: "uniform", magnitude: 1, angle: 0, z: 1 })).toBe("scene.gravity.z");
    expect(bad({ kind: "radial", magnitude: 1, x: 0 })).toBe("scene.gravity.y");
    expect(bad({ kind: "uniform", magnitude: 1, angle: Number.NaN })).toBe("scene.gravity.angle");
  });
});
