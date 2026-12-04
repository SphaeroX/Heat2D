// Task_44: SVG-Import als Ganzes – Rundreise Pfadform → SVG → Pfadform (Knoten bis 1e-12), Auto-Fixture mit
// Gruppen/Löchern/Bögen/Strich/Text, Teilen-Link bleibt gültig. Aufarbeitung docs/research/Task_44-svg-import.md.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../../src/core/scene/commands";
import { importCommand, planImport } from "../../../../../src/core/scene/import/outlines";
import { readSvg } from "../../../../../src/core/scene/import/svg";
import {
  type Cubic,
  pathArea,
  pathFromEllipse,
  segmentsOf,
  validatePath,
} from "../../../../../src/core/scene/path";
import type { PathNode, Shape } from "../../../../../src/core/scene/types";
import { decodeScene } from "../../../../../src/core/scene/validate";
import { scene } from "../../../sim/raster/helpers";

const fixture = (name: string) =>
  readFileSync(new URL(`../../../../fixtures/svg/${name}`, import.meta.url), "utf8");

/** Test-Hilfe: Weltkonturen → SVG-Pfaddaten (y gespiegelt) */
function toD(contours: readonly (readonly PathNode[])[]): string {
  const f = (v: number) => String(v);
  return contours
    .map((c) => {
      const segs = segmentsOf(c);
      const head = `M${f(segs[0]?.[0] as number)} ${f(-(segs[0]?.[1] as number))}`;
      return `${head} ${segs.map((s) => `C${f(s[2])} ${f(-s[3])} ${f(s[4])} ${f(-s[5])} ${f(s[6])} ${f(-s[7])}`).join(" ")} Z`;
    })
    .join(" ");
}

/** Segmente als ungeordnete Menge (Richtung egal), gerundet */
function segKeys(shapes: Shape[]): string[] {
  const out: string[] = [];
  for (const s of shapes) {
    const g = s.geometry as unknown as { contours: PathNode[][] };
    for (const c of g.contours)
      for (const k of segmentsOf(c)) {
        const w = k.map((v, i) => v + (i % 2 === 0 ? s.transform.x : s.transform.y)) as unknown as Cubic;
        const fw = w.map((v) => v.toFixed(9)).join(",");
        const bw = [w[6], w[7], w[4], w[5], w[2], w[3], w[0], w[1]].map((v) => v.toFixed(9)).join(",");
        // biome-ignore lint/complexity/useMathMinMax: Zeichenketten, lexikografischer Vergleich
        out.push(fw < bw ? fw : bw);
      }
  }
  return out.sort();
}

describe("Rundreise Pfadform → SVG → Import", () => {
  it("Kurven, Löcher und mehrere Teile bleiben bis 1e-9 gleich", () => {
    const outer: PathNode[] = [
      [0.1, 0.1],
      [0.5, 0.1, 0, 0, 0.1, 0.05],
      [0.6, 0.4],
      [0.1, 0.45, 0.05, -0.1, 0, 0],
    ];
    const hole = pathFromEllipse(0.1, 0.08).contours[0]?.map((n) =>
      n.length === 6
        ? ([n[0] + 0.3, n[1] + 0.25, n[2], n[3], n[4], n[5]] as PathNode)
        : ([n[0] + 0.3, n[1] + 0.25] as PathNode),
    ) as PathNode[];
    const island: PathNode[] = [
      [0.7, 0.7],
      [0.9, 0.7],
      [0.8, 0.9],
    ];
    const contours = [outer, hole, island];
    const ref = [
      {
        id: "r",
        name: "r",
        geometry: { kind: "path", contours },
        transform: { x: 0, y: 0, rotation: 0 },
      } as unknown as Shape,
    ];
    const src = readSvg(
      `<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="${toD(contours)}"/></svg>`,
    );
    const d = scene({ domain: { width: 1, height: 1 }, grid: { nx: 100, ny: 100 }, shapes: [] });
    const p = planImport(d, src, { placement: { mode: "matrix", m: [1, 0, 0, -1, 0, 0] }, simplify: 0 });
    const got = p.shapes.map((s) => ({ ...s, id: "x" }) as unknown as Shape);
    expect(segKeys(got)).toEqual(segKeys(ref));
  });
});

describe("Auto-Fixture", () => {
  const src = readSvg(fixture("auto.svg"));
  it("liest Gruppen, Einheit mm, ignoriert Text und offenen Strich", () => {
    expect(src.unit).toBeCloseTo(0.0254 / 96, 15);
    expect([...new Set(src.outlines.map((o) => o.group))]).toEqual([
      "#c0392b",
      "#9ec9e8",
      "#222222",
      "#333333",
    ]);
    expect(src.ignored).toEqual([{ what: "text", count: 1 }]);
  });

  it("wahre Größe (Datei 450 mm breit) auf dem Boden; Karosserie mit 2 Fenstern als Löcher; ein Undo", () => {
    const d = scene({ domain: { width: 6, height: 3 }, grid: { nx: 240, ny: 120 }, shapes: [] });
    const p = planImport(d, src, { placement: { mode: "trueSize" }, anchor: "bottom" });
    expect(p.bounds.y0).toBeCloseTo(0, 12);
    expect(p.bounds.x1 - p.bounds.x0).toBeCloseTo(0.42, 9); // Karosserie 20…440 mm
    const body = p.shapes.find((s) => s.group === "#c0392b") as unknown as {
      geometry: { contours: unknown[] };
    };
    expect(body.geometry.contours).toHaveLength(3);
    expect(p.shapes.map((s) => s.name)).toEqual(["karosserie", "Scheiben", "rad-vorn"]);
    expect(p.warnings.find((w) => w.code === "openStroke")?.count).toBe(1);
    expect(p.warnings.find((w) => w.code === "ignored")).toMatchObject({ detail: "text", count: 1 });
    for (const s of p.shapes) expect(validatePath(s.geometry)).toBeNull();
    // Rad-Fläche ≈ π·r² (Bögen mit 4/3·tan(φ/4), Fehler ≤ 10⁻³)
    const wheel = p.shapes.find((s) => s.group === "#222222") as unknown as { geometry: never };
    const r = 0.035;
    expect(Math.abs(pathArea(wheel.geometry) / (2 * Math.PI * r * r) - 1)).toBeLessThan(1e-3);
    const { command } = importCommand(d, p);
    const after = applyCommand(d, command);
    expect(after.doc.shapes).toHaveLength(3);
    expect(() => decodeScene(JSON.parse(JSON.stringify(after.doc)))).not.toThrow();
    expect(applyCommand(after.doc, after.inverse).doc).toEqual(d);
  });
});
