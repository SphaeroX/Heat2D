// Task_25: Muster der Materialdarstellung – Periode in Zweierstufen (12–24 CSS-px), stetige Kachelränder,
// Lesbarkeit der Doppelstrich-Muster über allen Farbskalen (Aufarbeitung Abschnitt 2 und 8.5), Zeichenliste
// mit lokaler Abbildung (Muster drehen und wandern mit dem Körper).
import { describe, expect, it } from "vitest";
import { contrastRatio, TEXTURES } from "../../../src/core/materials/appearance";
import { buildLut, COLORMAP_NAMES, COLORMAPS } from "../../../src/render/colormap";
import { materialDrawList } from "../../../src/render/material-layer";
import {
  MATERIAL_STYLE,
  patternPeriod,
  patternPrimitives,
  tileAspect,
} from "../../../src/render/material-patterns";
import { MAX_ZOOM, MIN_ZOOM } from "../../../src/ui/editor/viewport";
import { sampleScene } from "../core/scene/fixtures";

const hex = (r: number, g: number, b: number) =>
  `#${[r, g, b]
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

describe("Musterperiode", () => {
  it("Bildschirmperiode in [12, 24) CSS-px, nur Zweierstufen von P₀ = max(B, H)/64", () => {
    const domain = { width: 0.3, height: 0.1 };
    const fit = 1200 / 0.3;
    const p0 = 0.3 / 64;
    for (let z = MIN_ZOOM; z <= MAX_ZOOM; z *= 1.07) {
      const scale = fit * z;
      const p = patternPeriod(domain, scale);
      const px = p * scale;
      expect(px).toBeGreaterThanOrEqual(12 - 1e-9);
      expect(px).toBeLessThan(24);
      const k = Math.log2(p / p0);
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9);
    }
  });
});

describe("Kachelprimitive", () => {
  it("jede Textur liefert Linien bzw. Punkte in Kacheleinheiten; Linien an den Kachelrändern stetig", () => {
    for (const t of TEXTURES) {
      const prims = patternPrimitives(t);
      const [aw, ah] = tileAspect(t);
      if (t === "none" || t === "plain") {
        expect(prims).toEqual([]);
        continue;
      }
      expect(prims.length).toBeGreaterThan(0);
      // Endpunkte auf einem Kachelrand setzen sich periodisch fort: der gefaltete Punkt ist Endpunkt einer
      // anderen Linie oder liegt auf einer Linie (Stoß an einer Fuge)
      const segs: [number, number, number, number][] = [];
      const ends: [number, number][] = [];
      for (const p of prims) {
        if (p.kind !== "line") continue;
        for (let i = 0; i + 1 < p.pts.length; i++) {
          const [x0, y0] = p.pts[i] as [number, number];
          const [x1, y1] = p.pts[i + 1] as [number, number];
          segs.push([x0, y0, x1, y1]);
        }
        ends.push(p.pts[0] as [number, number], p.pts.at(-1) as [number, number]);
      }
      const fold = (v: number, size: number) => (Math.abs(v - size) < 1e-9 ? 0 : v);
      const onSeg = ([x, y]: [number, number]) =>
        segs.some(([x0, y0, x1, y1]) => {
          const dx = x1 - x0;
          const dy = y1 - y0;
          const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)));
          return Math.hypot(x0 + t * dx - x, y0 + t * dy - y) < 1e-9;
        });
      const edge = (v: number, size: number) => Math.abs(v) < 1e-9 || Math.abs(v - size) < 1e-9;
      for (const e of ends) {
        if (!edge(e[0], aw) && !edge(e[1], ah)) continue;
        const f: [number, number] = [fold(e[0], aw), fold(e[1], ah)];
        const twins = ends.filter(
          (q) => Math.abs(fold(q[0], aw) - f[0]) < 1e-9 && Math.abs(fold(q[1], ah) - f[1]) < 1e-9,
        );
        expect(twins.length >= 2 || onSeg(f), `${t} ${e}`).toBe(true);
      }
    }
  });
});

describe("Lesbarkeit über allen Farbskalen", () => {
  it("Doppelstrich: max(Kontrast Kern, Kontrast Halo) ≥ 1,5 für alle 256 Einträge; Kern-Deckkraft ≤ 0,42", () => {
    const { coreAlpha, haloAlpha } = MATERIAL_STYLE;
    expect(coreAlpha).toBeLessThanOrEqual(0.42);
    for (const name of COLORMAP_NAMES) {
      const lut = buildLut(COLORMAPS[name]);
      for (let k = 0; k < 256; k++) {
        const r = lut[4 * k] as number;
        const g = lut[4 * k + 1] as number;
        const b = lut[4 * k + 2] as number;
        const base = hex(r, g, b);
        const core = hex(r + (255 - r) * coreAlpha, g + (255 - g) * coreAlpha, b + (255 - b) * coreAlpha);
        const halo = hex(r * (1 - haloAlpha), g * (1 - haloAlpha), b * (1 - haloAlpha));
        expect(
          Math.max(contrastRatio(core, base), contrastRatio(halo, base)),
          `${name}[${k}]`,
        ).toBeGreaterThanOrEqual(1.5);
      }
    }
  });
});

describe("Zeichenliste", () => {
  it("je Form in Zeichenreihenfolge: Farbe, Textur, Abbildung lokal → Bildschirm (mit dpr)", () => {
    const doc = sampleScene();
    const view = { ox: 10, oy: 500, scale: 2000 };
    const list = materialDrawList(doc, view, 2);
    expect(list.map((e) => e.id)).toEqual(doc.shapes.map((s) => s.id));
    const s = doc.shapes[0] as (typeof doc.shapes)[number];
    const e = list[0] as (typeof list)[number];
    // Punkt (u, v) lokal → Bildschirm über die Matrix = worldToScreen(localToWorld) · dpr
    const [a, b, c, d, tx, ty] = e.matrix;
    const u = 0.01;
    const v = -0.004;
    const co = Math.cos(s.transform.rotation);
    const si = Math.sin(s.transform.rotation);
    const wx = s.transform.x + co * u - si * v;
    const wy = s.transform.y + si * u + co * v;
    expect(a * u + c * v + tx).toBeCloseTo(2 * (view.ox + wx * view.scale), 9);
    expect(b * u + d * v + ty).toBeCloseTo(2 * (view.oy - wy * view.scale), 9);
    expect(e.color).toMatch(/^#[0-9A-F]{6}$/);
    expect(e.contours.length).toBeGreaterThan(0);
    expect(e.period).toBeCloseTo(patternPeriod(doc.domain, view.scale), 12);
  });
});
