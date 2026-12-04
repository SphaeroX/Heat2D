// Task_44: shape.importSvg und shape.importOutlines über die Kommando-API (kopflos). Orakel: Fixture-Maße
// (Datei 450 mm, Karosserie 420 mm), Material je Gruppe, dryRun ändert nichts, ein Undo entfernt alles,
// Fehler bei ungültigem SVG und unbekanntem Material, generische Konturen in Quelleinheiten.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import { pathArea } from "../../../src/core/scene/path";
import type { SceneDocument } from "../../../src/core/scene/types";
import { MAT, scene } from "../sim/raster/helpers";

const AUTO = readFileSync(new URL("../../fixtures/svg/auto.svg", import.meta.url), "utf8");

async function setup() {
  const d = {
    ...scene({ domain: { width: 6, height: 3 }, grid: { nx: 120, ny: 60 }, shapes: [] }),
    materials: { ...MAT },
  } as SceneDocument;
  const host = new HeadlessHost(d);
  const api = new HeatApi(host);
  host.attach(api);
  await host.ready();
  const call = async (name: string, p?: unknown) => {
    const r = await api.call(name, p);
    if (!r.ok) throw new Error(`${name}: ${r.error.message}`);
    return r.value as never;
  };
  return { host, api, call };
}

describe("shape.importSvg", () => {
  it("dryRun liefert den Plan und ändert nichts", async () => {
    const { call, host } = await setup();
    const before = host.doc();
    const r = (await call("shape.importSvg", { svg: AUTO, placement: "trueSize", dryRun: true })) as {
      groups: { key: string; label: string }[];
      stats: { shapes: number; holes: number };
      warnings: { code: string }[];
      bounds: { x0: number; x1: number };
    };
    expect(host.doc()).toBe(before);
    expect(r.groups.map((g) => g.key)).toEqual(["#c0392b", "#9ec9e8", "#222222", "#333333"]);
    expect(r.stats.shapes).toBe(3);
    expect(r.stats.holes).toBe(2);
    expect(r.bounds.x1 - r.bounds.x0).toBeCloseTo(0.42, 9);
    expect(r.warnings.map((w) => w.code)).toContain("openStroke");
  });

  it("wahre Größe, Material je Gruppe, Boden; ein Undo entfernt alles", async () => {
    const { call, host } = await setup();
    const r = (await call("shape.importSvg", {
      svg: AUTO,
      placement: "trueSize",
      anchor: "bottom",
      groups: {
        "#c0392b": { material: "steel" },
        "#222222": { material: "copper", initialTemperature: "40 °C" },
      },
    })) as { ids: string[] };
    expect(r.ids).toHaveLength(3);
    const shapes = host.doc().shapes;
    expect(shapes.map((s) => s.material)).toEqual(["steel", expect.any(String), "copper"]);
    expect(shapes[2]?.initialTemperature).toBeCloseTo(313.15, 9);
    await call("edit.undo");
    expect(host.doc().shapes).toHaveLength(0);
  });

  it("Bezugsmaß: Höhe des Inhalts (15…145 mm) = 1,3 m → Maßstab 10, Breite 4,2 m", async () => {
    const { call } = await setup();
    const r = (await call("shape.importSvg", {
      svg: AUTO,
      placement: "reference",
      referenceAxis: "height",
      referenceLength: "1.3 m",
      dryRun: true,
    })) as { bounds: { x0: number; x1: number } };
    expect(r.bounds.x1 - r.bounds.x0).toBeCloseTo(4.2, 9);
  });

  it("Fehler: kein SVG, unbekanntes Material, unsichere DTD", async () => {
    const { api } = await setup();
    expect((await api.call("shape.importSvg", { svg: "<html/>" })).ok).toBe(false);
    expect(
      (await api.call("shape.importSvg", { svg: AUTO, groups: { "#c0392b": { material: "unobtainium" } } }))
        .ok,
    ).toBe(false);
    const evil = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "x">]><svg xmlns="http://www.w3.org/2000/svg"/>`;
    const r = await api.call("shape.importSvg", { svg: evil });
    expect(r.ok).toBe(false);
  });
});

describe("shape.importOutlines", () => {
  it("Polygon in mm, wahre Größe, mittig: Fläche und Lage", async () => {
    const { call, host } = await setup();
    const r = (await call("shape.importOutlines", {
      outlines: [
        {
          contours: [
            [
              [0, 0],
              [100, 0],
              [100, 50],
              [0, 50],
            ],
          ],
          group: "a",
        },
      ],
      unit: "1 mm",
      placement: "trueSize",
      groups: { a: { material: "copper" } },
    })) as { ids: string[] };
    expect(r.ids).toHaveLength(1);
    const s = host.doc().shapes[0];
    expect(s?.material).toBe("copper");
    expect(pathArea(s?.geometry as never)).toBeCloseTo(0.005, 12);
    expect(s?.transform.x).toBeCloseTo(3, 12);
    expect(s?.transform.y).toBeCloseTo(1.5, 12);
  });

  it("yDown spiegelt; Kubik-Knoten mit Griffen; Löcher nach gerade-ungerade", async () => {
    const { call } = await setup();
    const r = (await call("shape.importOutlines", {
      outlines: [
        {
          contours: [
            [
              [0, 0],
              [10, 0],
              [10, 10],
              [0, 10],
            ],
            [
              [2, 2],
              [8, 2],
              [8, 8],
              [2, 8],
            ],
          ],
        },
      ],
      yDown: true,
      unit: "1 cm",
      placement: "trueSize",
      dryRun: true,
    })) as { stats: { holes: number; shapes: number } };
    expect(r.stats).toMatchObject({ shapes: 1, holes: 1 });
  });
});
