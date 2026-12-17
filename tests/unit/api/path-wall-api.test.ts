// shape.add mit offener Segmentliste als Wand (Task_75): closed: false, thickness, align, cap. Orakel analytisch:
// L-Winkel mit Gehrung, mittig (L₁ + L₂)·t; Strecke rechts = Rechteck unterhalb der Linie; Kontur = Kern
// wallFromSegments (gegen analytische Flächen in tests/unit/core/scene/wall.test.ts geprüft); Fehler als
// invalid_params.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { localToWorld } from "../../../src/core/scene/geometry";
import { pathArea } from "../../../src/core/scene/path";
import type { PathNode } from "../../../src/core/scene/types";
import { defaultWallThickness, wallTolerance } from "../../../src/core/scene/wall";
import { FakeHost } from "./fake-host";

const setup = () => {
  const host = new FakeHost();
  return { host, api: new HeatApi(host) };
};

describe("shape.add: offene Linie als Wand", () => {
  it("L-Winkel (Einheiten als Text), Dicke 4 mm, mittig: Fläche (L₁ + L₂)·t, Rückgabe overlap/thin", async () => {
    const { api, host } = setup();
    const r = await api.call("shape.add", {
      kind: "path",
      closed: false,
      thickness: "4 mm",
      segments: [
        {
          type: "line",
          points: [
            ["20 mm", "20 mm"],
            ["120 mm", "20 mm"],
            ["120 mm", "70 mm"],
          ],
        },
      ],
    });
    expect(r).toMatchObject({ ok: true, value: { overlap: false, thin: false } });
    const s = host.doc().shapes.at(-1);
    if (s?.geometry.kind !== "path") throw new Error("kein Pfad");
    expect(Math.abs(pathArea(s.geometry) / (0.15 * 0.004) - 1)).toBeLessThan(1e-9);
  });

  it("rechts, runde Enden, Standarddicke: Rechteck unterhalb der Linie + Halbkreise", async () => {
    const { api, host } = setup();
    const r = await api.call("shape.add", {
      kind: "path",
      closed: false,
      align: "right",
      cap: "round",
      segments: [
        {
          type: "line",
          points: [
            [0.02, 0.05],
            [0.12, 0.05],
          ],
        },
      ],
    });
    expect(r).toMatchObject({ ok: true });
    const s = host.doc().shapes.at(-1);
    if (s?.geometry.kind !== "path") throw new Error("kein Pfad");
    const t = defaultWallThickness(host.doc());
    // runde Enden als einbeschriebene Polygone mit Sehnenhöhe ≤ wallTolerance: Fehlbetrag ≤ 2π·(t/2)·tol
    const exact = 0.1 * t + Math.PI * (t / 2) ** 2;
    const miss = exact - pathArea(s.geometry);
    expect(miss).toBeGreaterThanOrEqual(-1e-15);
    expect(miss).toBeLessThanOrEqual(2 * Math.PI * (t / 2) * wallTolerance(host.doc()));
    const ys = (s.geometry.contours[0] as PathNode[]).map((n) => localToWorld(s.transform, [n[0], n[1]])[1]);
    expect(Math.max(...ys)).toBeCloseTo(0.05, 12);
    expect(Math.min(...ys)).toBeCloseTo(0.05 - t, 12);
  });

  it("Fehler → invalid_params: Wandparameter ohne closed: false, closed: false ohne segments, ein Punkt, Dicke ≤ 0", async () => {
    const { api } = setup();
    const line = [
      {
        type: "line",
        points: [
          [0, 0],
          [0.1, 0],
        ],
      },
    ];
    for (const p of [
      { kind: "path", thickness: 0.01, segments: line },
      {
        kind: "path",
        closed: false,
        contours: [
          [
            [0, 0],
            [0.1, 0],
            [0.1, 0.1],
          ],
        ],
      },
      { kind: "path", closed: false, segments: [{ type: "line", points: [[0, 0]] }] },
      { kind: "path", closed: false, thickness: 0, segments: line },
      { kind: "rect", closed: false, width: 0.1, height: 0.1 },
    ]) {
      const r = await api.call("shape.add", p);
      expect(r, JSON.stringify(p)).toMatchObject({ ok: false, error: { code: "invalid_params" } });
    }
  });
});
