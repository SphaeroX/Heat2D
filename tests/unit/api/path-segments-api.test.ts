// shape.add mit Segmentliste (Task_72): Skripte legen gemischte Umrisse aus Linien- und Spline-Abschnitten an.
// Orakel: Fläche eines Rechtecks mit Halbkreis-Kappe (2 + π/2) bis auf eine Schranke, reiner Linienumriss
// exakt (Rechteckfläche), Kontur = pathFromSegments (in tests/unit/core/scene/mixed-path.test.ts geprüft).
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { localToWorld } from "../../../src/core/scene/geometry";
import { pathFromSegments } from "../../../src/core/scene/mixed-path";
import { pathArea } from "../../../src/core/scene/path";
import type { PathNode } from "../../../src/core/scene/types";
import { FakeHost } from "./fake-host";

const setup = () => {
  const host = new FakeHost();
  return { host, api: new HeatApi(host) };
};

describe("shape.add mit segments", () => {
  it("Rechteck mit glatter Spline-Kappe: Pfadform, Fläche nahe 0,02·0,01 + π/2·0,01²", async () => {
    const { api, host } = setup();
    // Kappe als Halbkreis mit Radius 10 mm über einem 20 × 10 mm Rechteck, Einheiten als Text
    const r = await api.call("shape.add", {
      kind: "path",
      segments: [
        {
          type: "line",
          smooth: true,
          points: [
            ["10 mm", "20 mm"],
            ["10 mm", "10 mm"],
            ["30 mm", "10 mm"],
            ["30 mm", "20 mm"],
          ],
        },
        {
          type: "spline",
          smooth: true,
          points: [
            ["20 mm", "30 mm"],
            ["10 mm", "20 mm"],
          ],
        },
      ],
    });
    expect(r).toMatchObject({ ok: true });
    const s = host.doc().shapes.at(-1);
    if (s?.geometry.kind !== "path") throw new Error("kein Pfad");
    const want = 0.02 * 0.01 + (Math.PI / 2) * 0.01 ** 2;
    expect(Math.abs(pathArea(s.geometry) - want) / want).toBeLessThan(2e-3);
    const c = (s.geometry.contours[0] as PathNode[]).map((n) => localToWorld(s.transform, [n[0], n[1]]));
    const ref = pathFromSegments([
      {
        type: "line",
        smooth: true,
        points: [
          [0.01, 0.02],
          [0.01, 0.01],
          [0.03, 0.01],
          [0.03, 0.02],
        ],
      },
      {
        type: "spline",
        smooth: true,
        points: [
          [0.02, 0.03],
          [0.01, 0.02],
        ],
      },
    ]);
    c.forEach((p, i) => {
      expect(p[0]).toBeCloseTo((ref[i] as PathNode)[0], 12);
      expect(p[1]).toBeCloseTo((ref[i] as PathNode)[1], 12);
    });
  });

  it("reiner Linienumriss: Fläche exakt", async () => {
    const { api, host } = setup();
    await api.call("shape.add", {
      kind: "path",
      segments: [
        {
          type: "line",
          points: [
            [0, 0],
            [0.04, 0],
            [0.04, 0.02],
            [0, 0.02],
          ],
        },
      ],
    });
    const s = host.doc().shapes.at(-1);
    if (s?.geometry.kind !== "path") throw new Error("kein Pfad");
    expect(pathArea(s.geometry)).toBeCloseTo(0.0008, 15);
  });

  it("Fehler: falscher Typ, zu wenige Punkte, Selbstüberschneidung → invalid_params an segments", async () => {
    const { api } = setup();
    for (const segments of [
      [
        {
          type: "arc",
          points: [
            [0, 0],
            [1, 0],
            [0, 1],
          ],
        },
      ],
      [
        {
          type: "line",
          points: [
            [0, 0],
            [0.01, 0],
          ],
        },
      ],
      [
        {
          type: "line",
          points: [
            [0, 0],
            [0.02, 0.02],
            [0.02, 0],
            [0, 0.02],
          ],
        },
      ],
      "kaputt",
    ]) {
      const r = await api.call("shape.add", { kind: "path", segments });
      expect(r, JSON.stringify(segments)).toMatchObject({ ok: false, error: { code: "invalid_params" } });
      expect((r as { error: { path: string } }).error.path).toMatch(/^segments/);
    }
  });

  it("contours und segments zugleich → invalid_params", async () => {
    const { api } = setup();
    const r = await api.call("shape.add", {
      kind: "path",
      contours: [
        [
          [0, 0],
          [0.01, 0],
          [0, 0.01],
        ],
      ],
      segments: [
        {
          type: "line",
          points: [
            [0, 0],
            [0.01, 0],
            [0, 0.01],
          ],
        },
      ],
    });
    expect(r).toMatchObject({ ok: false, error: { code: "invalid_params" } });
  });
});
