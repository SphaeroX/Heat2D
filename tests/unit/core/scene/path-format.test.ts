// Pfadformen im Dokument (Task_23): Dateiformat ohne Versionssprung, Prüfung mit Pfadangabe, Teilen-Link,
// Fläche und Hülle über die gemeinsamen Geometriefunktionen.
import { describe, expect, it } from "vitest";
import { localBox, shapeArea, shapeBounds } from "../../../../src/core/scene/geometry";
import { K_CIRCLE, pathFromEllipse } from "../../../../src/core/scene/path";
import {
  parseScene,
  SCENE_VERSION,
  SceneFormatError,
  serializeScene,
} from "../../../../src/core/scene/serialize";
import { decodeShareFragment, encodeShareFragment } from "../../../../src/core/scene/share";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";
import { sampleScene } from "./fixtures";

const ring: Shape = {
  id: "p1",
  name: "Ring",
  geometry: {
    kind: "path",
    contours: [
      pathFromEllipse(0.04, 0.04).contours[0] as never,
      pathFromEllipse(0.02, 0.02).contours[0] as never,
    ],
  },
  transform: { x: 0.1, y: 0.05, rotation: 0.2 },
  material: "copper",
  role: { kind: "heater", power: 10 },
};

function withPath(shape: Shape = ring): SceneDocument {
  const d = sampleScene();
  return { ...d, shapes: [...d.shapes, shape] };
}

function rejectAt(doc: unknown, path: string, msg: RegExp) {
  try {
    parseScene(JSON.stringify(doc));
  } catch (e) {
    expect(e).toBeInstanceOf(SceneFormatError);
    expect((e as SceneFormatError).path).toBe(path);
    expect((e as SceneFormatError).message).toMatch(msg);
    return;
  }
  throw new Error("nicht abgelehnt");
}

describe("Pfadform im Dateiformat", () => {
  it("Rundreise ohne Versionssprung, Knoten mit 2 und 6 Zahlen", () => {
    const doc = withPath({
      ...ring,
      geometry: {
        kind: "path",
        contours: [
          [
            [0, 0],
            [0.02, 0, 0, 0, 0, 0.01],
            [0, 0.02, 0.01, 0, 0, 0],
          ],
        ],
      },
    });
    const text = serializeScene(doc);
    expect(JSON.parse(text).version).toBe(SCENE_VERSION);
    expect(SCENE_VERSION).toBe(1);
    expect(parseScene(text)).toEqual(doc);
  });

  it("Teilen-Link: Rundreise", async () => {
    const doc = withPath();
    expect(await decodeShareFragment(await encodeShareFragment(doc))).toEqual(doc);
  });

  it("weist ungültige Pfade mit Pfadangabe ab", () => {
    const f = JSON.parse(serializeScene(withPath()));
    const i = f.scene.shapes.length - 1;
    f.scene.shapes[i].geometry.contours[1][2] = [0, 0, 1];
    rejectAt(f, `scene.shapes[${i}].geometry.contours[1][2]`, /2 oder 6/);
    const g = JSON.parse(serializeScene(withPath()));
    g.scene.shapes[i].geometry.contours = [
      [
        [0, 0],
        [0.02, 0.02],
        [0.02, 0],
        [0, 0.02],
      ],
    ];
    rejectAt(g, `scene.shapes[${i}].geometry.contours[0]`, /überschneid/);
    const h = JSON.parse(serializeScene(withPath()));
    h.scene.shapes[i].geometry.kind = "spline";
    rejectAt(h, `scene.shapes[${i}].geometry.kind`, /path/);
    const k = JSON.parse(serializeScene(withPath()));
    k.scene.shapes[i].geometry.extra = 1;
    rejectAt(k, `scene.shapes[${i}].geometry.extra`, /unbekannt/);
  });
});

describe("Fläche und Hülle", () => {
  it("Ring: Fläche (r₂² − r₁²)·A(k), Hülle aus exakter Kurvenhülle", () => {
    const Ak = 2 + (12 * K_CIRCLE) / 5 - (3 * K_CIRCLE * K_CIRCLE) / 5;
    expect(shapeArea(ring)).toBeCloseTo((0.02 ** 2 - 0.01 ** 2) * Ak, 15);
    const b = shapeBounds({ ...ring, transform: { x: 0.1, y: 0.05, rotation: 0 } });
    expect(b.x0).toBeCloseTo(0.08, 15);
    expect(b.x1).toBeCloseTo(0.12, 15);
    expect(localBox(ring.geometry)).toEqual({ x0: -0.02, y0: -0.02, x1: 0.02, y1: 0.02 });
  });

  it("localBox für Rechteck, Ellipse und Polygon", () => {
    expect(localBox({ kind: "rect", width: 2, height: 1 })).toEqual({ x0: -1, y0: -0.5, x1: 1, y1: 0.5 });
    expect(localBox({ kind: "ellipse", width: 2, height: 4 })).toEqual({ x0: -1, y0: -2, x1: 1, y1: 2 });
    expect(
      localBox({
        kind: "polygon",
        points: [
          [0, -1],
          [3, 0],
          [1, 2],
        ],
      }),
    ).toEqual({ x0: 0, y0: -1, x1: 3, y1: 2 });
  });
});
