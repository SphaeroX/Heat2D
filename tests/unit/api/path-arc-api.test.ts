// shape.add mit Bogen-Abschnitten (Task_73): { type: "arc", through, to } bzw. tangential { type: "arc", to }.
// Orakel: Halbkreis aus Durchmesser + Bogen – Fläche zwischen π r²/2 und (1 + 2,9·10⁻⁴)·π r²/2 (Bézier-Näherung
// liegt nur außen, docs/research/Task_73-kreisbogen.md); Kontur = pathFromSegments (in
// tests/unit/core/scene/mixed-path-arc.test.ts geprüft); Fehlerfälle als invalid_params an segments.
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

describe("shape.add mit Bogen-Abschnitten", () => {
  it("Halbkreis (Einheiten als Text): Fläche ≈ π r²/2, Kontur = pathFromSegments", async () => {
    const { api, host } = setup();
    const r = await api.call("shape.add", {
      kind: "path",
      segments: [
        {
          type: "line",
          points: [
            ["10 mm", "10 mm"],
            ["30 mm", "10 mm"],
          ],
        },
        { type: "arc", through: ["20 mm", "20 mm"], to: ["10 mm", "10 mm"] },
      ],
    });
    expect(r).toMatchObject({ ok: true });
    const s = host.doc().shapes.at(-1);
    if (s?.geometry.kind !== "path") throw new Error("kein Pfad");
    const half = (Math.PI * 0.01 ** 2) / 2;
    const a = pathArea(s.geometry);
    expect(a).toBeGreaterThanOrEqual(half * (1 - 1e-12));
    expect(a).toBeLessThanOrEqual(half * (1 + 2.9e-4));
    const ref = pathFromSegments([
      {
        type: "line",
        points: [
          [0.01, 0.01],
          [0.03, 0.01],
        ],
      },
      { type: "arc", through: [0.02, 0.02], to: [0.01, 0.01] },
    ]);
    const c = (s.geometry.contours[0] as PathNode[]).map((n) => localToWorld(s.transform, [n[0], n[1]]));
    expect(c).toHaveLength(ref.length);
    c.forEach((p, i) => {
      expect(p[0]).toBeCloseTo((ref[i] as PathNode)[0], 12);
      expect(p[1]).toBeCloseTo((ref[i] as PathNode)[1], 12);
    });
  });

  it("tangentialer Bogen: Rechteck mit runder Ecke", async () => {
    const { api, host } = setup();
    const r = await api.call("shape.add", {
      kind: "path",
      segments: [
        {
          type: "line",
          points: [
            [0, 0],
            [0.03, 0],
            [0.03, 0.01],
          ],
        },
        { type: "arc", to: [0.02, 0.02] },
        { type: "line", points: [[0, 0.02]] },
      ],
    });
    expect(r).toMatchObject({ ok: true });
    const s = host.doc().shapes.at(-1);
    if (s?.geometry.kind !== "path") throw new Error("kein Pfad");
    // Viertelkreis r = 10 mm um (20 mm | 10 mm) statt der Ecke: 0,03·0,02 − (1 − π/4)·0,01²
    const want = 0.03 * 0.02 - (1 - Math.PI / 4) * 0.01 ** 2;
    expect(Math.abs(pathArea(s.geometry) - want)).toBeLessThan(2.9e-4 * (Math.PI / 4) * 0.01 ** 2);
  });

  it("Fehler → invalid_params an segments: Bogen zuerst, ohne to, unbekannter Schlüssel, über 359°", async () => {
    const { api } = setup();
    const p = (deg: number) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    for (const segments of [
      [{ type: "arc", to: [1, 1] }],
      [
        {
          type: "line",
          points: [
            [0, 0],
            [1, 0],
          ],
        },
        { type: "arc", through: [0.5, 0.5] },
      ],
      [
        {
          type: "line",
          points: [
            [0, 0],
            [1, 0],
          ],
        },
        { type: "arc", to: [0, 1], points: [[1, 1]] },
      ],
      [
        {
          type: "line",
          points: [
            [0, 0],
            [1, 0],
          ],
        },
        { type: "arc", to: ["x", 1] },
      ],
      [
        { type: "line", points: [p(0), p(-30)] },
        { type: "arc", through: p(150), to: p(-30.5) },
      ],
    ]) {
      const r = await api.call("shape.add", { kind: "path", segments });
      expect(r, JSON.stringify(segments)).toMatchObject({ ok: false, error: { code: "invalid_params" } });
      expect((r as { error: { path: string } }).error.path).toMatch(/^segments/);
    }
  });
});
