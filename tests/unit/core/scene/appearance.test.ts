// Task_25: Darstellungsfelder `color`/`texture` am Szenenmaterial – Format ohne Versionssprung, Prüfung mit
// Pfad, Teilen-Link, unveränderte Bibliothekserkennung und bitgleiche Physik (Aufarbeitung Abschnitt 8.1/8.2).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assignLibraryMaterial } from "../../../../src/core/materials/assign";
import { libraryMaterial, matchLibrary, toSceneMaterial } from "../../../../src/core/materials/library";
import { physicsUnchanged } from "../../../../src/core/scene/sensors";
import { parseScene, SceneFormatError, serializeScene } from "../../../../src/core/scene/serialize";
import { decodeShareFragment, encodeShareFragment } from "../../../../src/core/scene/share";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { compileShapes } from "../../../../src/sim/raster/shapes";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { maxStableDt, stepExplicit } from "../../../../src/sim/ref/explicit";
import { sampleScene } from "./fixtures";

const colored = (): SceneDocument => {
  const d = sampleScene();
  return {
    ...d,
    materials: {
      ...d.materials,
      copper: {
        ...(d.materials.copper as SceneDocument["materials"][string]),
        color: "#c87533",
        texture: "brushed",
      },
      pvc: { ...(d.materials.pvc as SceneDocument["materials"][string]), texture: "dots" },
    },
  };
};

const reject = (mutate: (m: Record<string, unknown>) => void) => {
  const raw = JSON.parse(serializeScene(sampleScene()));
  mutate(raw.scene.materials.copper);
  try {
    parseScene(JSON.stringify(raw));
  } catch (e) {
    return e as SceneFormatError;
  }
  throw new Error("nicht abgelehnt");
};

describe("Format: color/texture", () => {
  it("Rundreise verlustfrei, Version bleibt 1", () => {
    const d = colored();
    const text = serializeScene(d);
    expect(JSON.parse(text).version).toBe(1);
    expect(parseScene(text)).toEqual(d);
  });

  it("ungültige Werte mit Pfad", () => {
    for (const bad of ["#12345", "rot", "#GGGGGG"]) {
      const e = reject((m) => {
        m.color = bad;
      });
      expect(e).toBeInstanceOf(SceneFormatError);
      expect(e.path).toBe("scene.materials.copper.color");
    }
    const t = reject((m) => {
      m.texture = "marmor";
    });
    expect(t.path).toBe("scene.materials.copper.texture");
  });

  it("alle Beispielszenen: Speichern fügt keine Darstellungsfelder hinzu und ist byteweise stabil", () => {
    const dir = join(__dirname, "../../../../src/core/scene/examples");
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json"))) {
      const saved = serializeScene(parseScene(readFileSync(join(dir, f), "utf8")));
      expect(saved, f).not.toMatch(/"(color|texture)"/);
      expect(serializeScene(parseScene(saved)), f).toBe(saved);
    }
  });

  it("Teilen-Link überträgt die Felder", async () => {
    const d = colored();
    expect(await decodeShareFragment(await encodeShareFragment(d))).toEqual(d);
  });
});

describe("Bibliothekserkennung unverändert", () => {
  const cu = toSceneMaterial(
    libraryMaterial("copper") as NonNullable<ReturnType<typeof libraryMaterial>>,
    "de",
  );

  it("umgefärbtes Kupfer bleibt Kupfer", () => {
    expect(matchLibrary("copper", { ...cu, color: "#123456", texture: "brick" })?.id).toBe("copper");
  });

  it("assignLibraryMaterial verwendet ein umgefärbtes Bibliotheksmaterial wieder", () => {
    const d = sampleScene();
    const doc: SceneDocument = { ...d, materials: { ...d.materials, copper: { ...cu, color: "#123456" } } };
    const cmd = assignLibraryMaterial(
      doc,
      { kind: "shape", id: "s2" },
      libraryMaterial("copper") as NonNullable<ReturnType<typeof libraryMaterial>>,
      "de",
    );
    expect(JSON.stringify(cmd)).not.toContain('"setMaterial"');
  });
});

describe("Physik bitgleich bei reiner Darstellungsänderung", () => {
  const a = sampleScene();
  const b = colored();

  it("physicsUnchanged: Farbe/Textur ja, k nein", () => {
    expect(physicsUnchanged(a, b)).toBe(true);
    const c = colored();
    const cu = c.materials.copper as SceneDocument["materials"][string];
    expect(physicsUnchanged(b, { ...c, materials: { ...c.materials, copper: { ...cu, k: cu.k + 1 } } })).toBe(
      false,
    );
  });

  it("compileShapes, Rasterfelder und Temperatur nach 100 Schritten byteweise gleich", () => {
    const bytes = (x: ArrayBufferView) => Array.from(new Uint8Array(x.buffer, x.byteOffset, x.byteLength));
    const ca = compileShapes(a);
    const cb = compileShapes(b);
    expect(JSON.stringify(ca)).toBe(JSON.stringify(cb));
    expect(bytes(rasterizeScene(a).data)).toEqual(bytes(rasterizeScene(b).data));
    const run = (doc: SceneDocument) => {
      const p = assembleProblem(doc, rasterizeScene(doc));
      const c = buildCoefficients(p.problem);
      const dt = maxStableDt(c);
      let T = Float64Array.from(p.T0);
      let next = new Float64Array(T.length);
      for (let s = 0; s < 100; s++) {
        stepExplicit(c, T, dt, next);
        [T, next] = [next, T];
      }
      return T;
    };
    expect(bytes(run(a))).toEqual(bytes(run(b)));
  });
});
