import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { edgeNormalAngle } from "../../../../src/core/scene/outlet";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import { decodeShareFragment, encodeShareFragment } from "../../../../src/core/scene/share";
import type { FanOutlet, Geometry, SceneDocument } from "../../../../src/core/scene/types";
import { decodeScene } from "../../../../src/core/scene/validate";

// Task_30: Formatfeld `role.outlet` (Aufarbeitung 2.1–2.3): optional, ohne Versionssprung, Prüfung mit Pfad,
// Rundreise Datei und Teilen-Link, Kante bleibt bei Geometrieänderungen als Richtung erhalten.

const dir = resolve(import.meta.dirname, "../../../../src/core/scene/examples");
const fanScene = () => parseScene(readFileSync(resolve(dir, "kuehlkoerper-ventilator.json"), "utf8"));

function withFan(geometry: Geometry, outlet?: unknown): unknown {
  const doc = structuredClone(fanScene()) as unknown as {
    shapes: { role: { kind: string }; geometry: unknown }[];
  };
  const i = doc.shapes.findIndex((s) => s.role.kind === "fan");
  const s = doc.shapes[i] as { role: Record<string, unknown>; geometry: unknown };
  s.geometry = geometry;
  if (outlet !== undefined) s.role.outlet = outlet;
  return doc;
}
const fanIndex = (d: SceneDocument) => d.shapes.findIndex((s) => s.role.kind === "fan");
const rect: Geometry = { kind: "rect", width: 0.02, height: 0.04 };
const tri: Geometry = {
  kind: "polygon",
  points: [
    [0, 0],
    [0.02, 0],
    [0, 0.02],
  ],
};

describe("Formatfeld outlet", () => {
  it("Rundreise Datei und Teilen-Link mit { edge } und { angle }", async () => {
    for (const o of [{ edge: 2 }, { angle: -1.25 }] as FanOutlet[]) {
      const doc = decodeScene(withFan(rect, o));
      const text = serializeScene(doc);
      const back = parseScene(text);
      expect(back).toEqual(doc);
      expect((back.shapes[fanIndex(back)]?.role as { outlet: FanOutlet } | undefined)?.outlet).toEqual(o);
      const shared = await decodeShareFragment(`#${await encodeShareFragment(doc)}`);
      expect(serializeScene(shared)).toBe(text);
    }
  });

  it("Datei ohne outlet bleibt bytegleich, alle Beispielszenen laden", () => {
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
      const text = readFileSync(resolve(dir, f), "utf8");
      const doc = parseScene(text);
      expect(serializeScene(parseScene(serializeScene(doc))), f).toBe(serializeScene(doc));
      expect(serializeScene(doc), f).not.toMatch(/"outlet":/);
    }
  });

  it("Fehler mit Pfad", () => {
    const bad: [Geometry, unknown, RegExp][] = [
      [rect, { edge: 1, angle: 0 }, /role\.outlet.*genau eines/],
      [rect, {}, /role\.outlet.*genau eines/],
      [rect, { edge: 1.5 }, /role\.outlet\.edge/],
      [rect, { edge: 4 }, /role\.outlet\.edge/],
      [tri, { edge: -1 }, /role\.outlet\.edge/],
      [{ kind: "ellipse", width: 0.02, height: 0.02 }, { edge: 0 }, /role\.outlet\.edge.*angle/],
      [rect, { angle: Number.NaN }, /role\.outlet\.angle/],
      [rect, { angle: "1" }, /role\.outlet\.angle/],
      [rect, { edge: 0, x: 1 }, /role\.outlet\.x.*unbekannt/],
      [rect, 3, /role\.outlet.*Objekt/],
    ];
    for (const [g, o, re] of bad) expect(() => decodeScene(withFan(g, o)), JSON.stringify(o)).toThrow(re);
    expect(() => decodeScene(withFan(tri, { edge: 2 }))).not.toThrow();
  });
});

describe("Kante bei Geometrieänderung", () => {
  it("ungültig werdende Kante → { angle } mit dem alten Normalenwinkel, Undo stellt { edge } her", () => {
    const doc = decodeScene(withFan(rect, { edge: 3 }));
    const i = fanIndex(doc);
    const id = doc.shapes[i]?.id as string;
    const r = applyCommand(doc, { type: "updateShape", id, changes: { geometry: tri } });
    const role = r.doc.shapes[i]?.role as { outlet: FanOutlet };
    expect(role.outlet).toEqual({ angle: edgeNormalAngle(rect, 3) });
    const u = applyCommand(r.doc, r.inverse);
    expect(u.doc).toEqual(doc);
  });

  it("gültig bleibende Kante bleibt, Rollenwechsel mit ungültiger Kante wird abgelehnt", () => {
    const doc = decodeScene(withFan(rect, { edge: 2 }));
    const i = fanIndex(doc);
    const id = doc.shapes[i]?.id as string;
    const r = applyCommand(doc, {
      type: "updateShape",
      id,
      changes: { geometry: { kind: "rect", width: 0.05, height: 0.01 } },
    });
    expect((r.doc.shapes[i]?.role as { outlet: FanOutlet } | undefined)?.outlet).toEqual({ edge: 2 });
    expect(() =>
      applyCommand(doc, {
        type: "updateShape",
        id,
        changes: { role: { kind: "fan", speed: 1, outlet: { edge: 9 } } },
      }),
    ).toThrow(/outlet\.edge/);
  });
});
