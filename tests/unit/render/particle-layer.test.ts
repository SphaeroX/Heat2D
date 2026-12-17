import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../src/core/scene/types";
import {
  drawParticles,
  exportParticleFrame,
  PARTICLE_SVG_MAX,
  particleCount,
  particleDots,
} from "../../../src/render/particle-layer";
import { PARTICLE_STRIDE, type ParticleView } from "../../../src/sim/particles/runner";

// Task_67: Partikel als Canvas-2D statt bis zu 5000 SVG-Kreisen. Orakel: Lage = worldToScreen der Partikellage aus
// ParticleRunner.view() (Bildschirm x = ox + x·s, y = oy − y·s), Radius = max(1,5 px, d/2·s), Stil wie die
// SVG-Klassen in editor.css (frei: Kern gefüllt, Rand Halo 1 px; vorgegeben: hohl, Rand Kern 1,5 px; mit Wärme
// Rand 2,5 px), Zeichenreihenfolge = Partikelreihenfolge (wie die SVG-Kreise).

function view(rows: [number, number, number, number][], T?: number[]): ParticleView {
  const data = new Float32Array(PARTICLE_STRIDE * rows.length);
  rows.forEach(([x, y, d, kind], k) => {
    data.set([x, y, 0, 0, d, kind], PARTICLE_STRIDE * k);
  });
  return {
    ids: rows.map((_, k) => `P${k}`),
    data,
    ...(T ? { T: Float64Array.from(T) } : {}),
  };
}

type Call = { op: string; args: unknown[]; fill: string; stroke: string; width: number };
function fakeCtx() {
  const calls: Call[] = [];
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    beginPath() {
      calls.push(this.rec("beginPath", []));
    },
    arc(...a: unknown[]) {
      calls.push(this.rec("arc", a));
    },
    fill() {
      calls.push(this.rec("fill", []));
    },
    stroke() {
      calls.push(this.rec("stroke", []));
    },
    rec(op: string, args: unknown[]): Call {
      return {
        op,
        args,
        fill: String(this.fillStyle),
        stroke: String(this.strokeStyle),
        width: this.lineWidth,
      };
    },
  };
  return { ctx, calls };
}

const frame = { ox: 10, oy: 500, scale: 1000 };
const style = { ink: "#ffffff", halo: "#000000" };
const doc = { particles: [], feeders: [] } as unknown as SceneDocument;

describe("Partikelebene (Task_67)", () => {
  it("Lage und Radius: worldToScreen, Radius max(1,5 px, d/2·s)", () => {
    const { ctx, calls } = fakeCtx();
    const v = view([
      [0.1, 0.2, 0.01, 0],
      [0.3, 0.05, 0.001, 0],
    ]);
    const n = drawParticles(ctx, v, doc, frame, style);
    expect(n).toBe(2);
    const arcs = calls.filter((c) => c.op === "arc");
    expect(arcs).toHaveLength(2);
    const [x0, y0, r0] = (arcs[0]?.args ?? []) as number[];
    expect(x0).toBeCloseTo(10 + 0.1 * 1000, 3);
    expect(y0).toBeCloseTo(500 - 0.2 * 1000, 3);
    expect(r0).toBeCloseTo(5, 4);
    const [x1, y1, r1] = (arcs[1]?.args ?? []) as number[];
    expect(x1).toBeCloseTo(310, 3);
    expect(y1).toBeCloseTo(450, 3);
    expect(r1).toBe(1.5);
  });

  it("Stil je Art wie die SVG-Klassen, Reihenfolge erhalten", () => {
    const { ctx, calls } = fakeCtx();
    const v = view(
      [
        [0.1, 0.1, 0.004, 0],
        [0.2, 0.1, 0.004, 1],
        [0.3, 0.1, 0.004, 0],
      ],
      [Number.NaN, Number.NaN, 400],
    );
    drawParticles(ctx, v, doc, frame, style);
    const fills = calls.filter((c) => c.op === "fill");
    const strokes = calls.filter((c) => c.op === "stroke");
    expect(fills.map((c) => c.fill)).toEqual(["#ffffff", "#000000", "#ffffff"]);
    expect(strokes.map((c) => c.stroke)).toEqual(["#000000", "#ffffff", "#000000"]);
    expect(strokes.map((c) => c.width)).toEqual([1, 1.5, 2.5]);
    // je Partikel: Pfad, Kreis, Füllung, Rand – in Partikelreihenfolge
    expect(calls.map((c) => c.op).slice(0, 4)).toEqual(["beginPath", "arc", "fill", "stroke"]);
    expect((calls.filter((c) => c.op === "arc").map((c) => c.args[0]) as number[]).map(Math.round)).toEqual([
      110, 210, 310,
    ]);
  });

  it("ohne Laufzeit: Anfangslage aus dem Dokument (vorgegebene Bewegung hohl, Temperatur = Wärme)", () => {
    const d = {
      particles: [
        { id: "A", name: "A", x: 0.1, y: 0.1, diameter: 0.004, density: 1000 },
        {
          id: "B",
          name: "B",
          x: 0.2,
          y: 0.1,
          diameter: 0.004,
          density: 1000,
          motion: { velocity: { x: 1, y: 0 } },
          temperature: 400,
        },
      ],
    } as unknown as SceneDocument;
    expect(particleCount(null, d)).toBe(2);
    const { ctx, calls } = fakeCtx();
    drawParticles(ctx, null, d, frame, style);
    const strokes = calls.filter((c) => c.op === "stroke");
    expect(strokes.map((c) => c.width)).toEqual([1, 2.5]);
    expect(calls.filter((c) => c.op === "fill").map((c) => c.fill)).toEqual(["#ffffff", "#000000"]);
  });

  it("außerhalb der Zeichenfläche wird übersprungen", () => {
    const { ctx, calls } = fakeCtx();
    const v = view([
      [0.1, 0.1, 0.004, 0],
      [5, 0.1, 0.004, 0],
      [-5, 0.1, 0.004, 0],
    ]);
    const n = drawParticles(ctx, v, doc, frame, style, { width: 800, height: 600 });
    expect(n).toBe(1);
    expect(calls.filter((c) => c.op === "arc")).toHaveLength(1);
  });

  it("particleDots (SVG-Weg bis PARTICLE_SVG_MAX) liefert dieselbe Lage und denselben Radius", () => {
    expect(PARTICLE_SVG_MAX).toBeGreaterThanOrEqual(10);
    expect(PARTICLE_SVG_MAX).toBeLessThan(5000);
    const v = view([[0.1, 0.2, 0.01, 1]], [300]);
    const dots = particleDots(v, doc, frame);
    expect(dots).toHaveLength(1);
    expect(dots[0]?.cx).toBeCloseTo(110, 3);
    expect(dots[0]?.cy).toBeCloseTo(300, 3);
    expect(dots[0]?.r).toBeCloseTo(5, 4);
    expect(dots[0]).toMatchObject({ driven: true, thermal: true });
    expect(particleCount(v, doc)).toBe(1);
  });

  it("Export (PNG/Video): Feld w × h ab Zeile oy, Welt (0, 0) unten links", () => {
    const f = exportParticleFrame({ width: 0.5, height: 0.25 }, 1000, 500, 40);
    expect(f).toEqual({ ox: 0, oy: 540, scale: 2000 });
    const { ctx, calls } = fakeCtx();
    const n = drawParticles(ctx, view([[0.25, 0.125, 0.002, 0]]), doc, f, style, {
      width: 1000,
      height: 540,
    });
    expect(n).toBe(1);
    const [x, y, r] = (calls.find((c) => c.op === "arc")?.args ?? []) as number[];
    expect(x).toBeCloseTo(500, 3);
    expect(y).toBeCloseTo(290, 3);
    expect(r).toBeCloseTo(2, 4);
  });
});
