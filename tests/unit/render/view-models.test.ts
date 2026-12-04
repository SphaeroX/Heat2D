// Task_33, reine Rechenfunktionen der neuen Ansichten: Energiedichte, Feldlinien (Wärmestromlinien),
// Geschwindigkeitspfeile, Linealmarken. Orakel: ρc_pΔT, analytische Flussfelder (ebene Wand, Zylinder),
// MAC-Interpolation der Sensoren (velocityAt), 1-2-5-Reihe.
import { describe, expect, it } from "vitest";
import {
  energyDensity,
  energyRange,
  rulerTicks,
  sunRays,
  traceFieldLines,
  velocityArrows,
  viewFactorLines,
} from "../../../src/render/view-models";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import { createProblem } from "../../../src/sim/ref/problem";
import { fluxSampler, velocityAt } from "../../../src/sim/sensors/program";

describe("Energiedichte", () => {
  it("ρc_p·(T − T_ref) je Zelle, Bereich mit 1-2-5-Grenzen über alle Zellen", () => {
    const rhoCp = new Float64Array([1e6, 2e6, 3.4e6, 1200]);
    const theta = new Float32Array([1, -2, 0.5, 30]); // T − T_solver
    const e = energyDensity(theta, rhoCp, 5); // T_ref_scene − T_solver = 5
    expect(Array.from(e)).toEqual([1e6 * -4, 2e6 * -7, 3.4e6 * -4.5, 1200 * 25].map((x) => Math.fround(x)));
    const r = energyRange(e);
    expect(r.min).toBeLessThanOrEqual(-14e6);
    expect(r.max).toBeGreaterThanOrEqual(30000);
    expect(energyRange(new Float32Array([0, 0]))).toEqual({ min: -1, max: 1 });
  });
});

describe("Feldlinien", () => {
  it("ebene Wand (FV-Flüsse): Geraden senkrecht zu den Isothermen", () => {
    const nx = 20;
    const ny = 10;
    const pr = createProblem({
      nx,
      ny,
      dx: 0.01,
      dy: 0.01,
      k: new Float64Array(nx * ny).fill(2),
      rhoCp: new Float64Array(nx * ny).fill(1e6),
      bc: { west: { type: "dirichlet", T: 350 }, east: { type: "dirichlet", T: 300 } },
    });
    const c = buildCoefficients(pr);
    // stationäre Lösung: linear zwischen den Randwerten (Zellmitten)
    const T = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) T[j * nx + i] = 350 - (50 * (i + 0.5)) / nx;
    const s = fluxSampler(c, T);
    const lines = traceFieldLines((x, y) => [s.qxAt(x, y), s.qyAt(x, y)], nx, ny, { seedsX: 4, seedsY: 3 });
    expect(lines.length).toBe(12);
    for (const l of lines) {
      expect(l.length).toBeGreaterThan(10);
      for (const p of l)
        expect(Math.abs((p[1] as number) - (l[0] as [number, number])[1])).toBeLessThan(1e-9);
      // Richtung von heiß nach kalt (+x)
      expect((l[l.length - 1] as [number, number])[0]).toBeGreaterThan((l[0] as [number, number])[0]);
    }
  });

  it("Zylinder (analytisch q ∝ r̂/r): radiale Geraden", () => {
    const cx = 16;
    const cy = 16;
    const f = (x: number, y: number): [number, number] => {
      const r2 = (x - cx) ** 2 + (y - cy) ** 2;
      return [(x - cx) / r2, (y - cy) / r2];
    };
    const lines = traceFieldLines(f, 32, 32, { seedsX: 5, seedsY: 5 });
    let n = 0;
    for (const l of lines)
      for (const p of l) {
        const s = l[Math.floor(l.length / 2)] as [number, number];
        const cross = (s[0] - cx) * ((p[1] as number) - cy) - (s[1] - cy) * ((p[0] as number) - cx);
        expect(Math.abs(cross)).toBeLessThanOrEqual(1e-6 * Math.hypot(s[0] - cx, s[1] - cy) * 32);
        n++;
      }
    expect(n).toBeGreaterThan(200);
  });

  it("Abbruch an Stillstand und an Sperrzellen", () => {
    const lines = traceFieldLines(() => [0, 0], 8, 8, { seedsX: 2, seedsY: 2 });
    for (const l of lines) expect(l.length).toBe(1);
    const blocked = traceFieldLines(() => [1, 0], 10, 4, { seedsX: 1, seedsY: 1, inside: (x) => x < 7 });
    for (const p of blocked[0] ?? []) expect(p[0]).toBeLessThan(7);
  });
});

describe("Geschwindigkeitspfeile", () => {
  it("Pfeil = MAC-Interpolation an den Stützstellen ((a + ½)·s, (b + ½)·s)", () => {
    const nx = 12;
    const ny = 8;
    const u = Float64Array.from({ length: (nx + 1) * ny }, (_, k) => Math.sin(k));
    const v = Float64Array.from({ length: nx * (ny + 1) }, (_, k) => Math.cos(k));
    const a = velocityArrows(nx, ny, u, v, 3);
    expect(a.length).toBe(4 * 3); // ⌊12/3⌋ × ⌊8/3⌋ + Rest: Mitten 1,5 4,5 7,5 10,5 / 1,5 4,5 7,5
    for (const p of a) {
      const [uu, vv] = velocityAt(nx, ny, u, v, p.x, p.y);
      expect(p.u).toBe(uu);
      expect(p.v).toBe(vv);
    }
  });
});

describe("Linealmarken", () => {
  it("1-2-5-Schritte in mm/cm/m, Beschriftung in der gewählten Einheit, Abstand ≥ Mindestpixel", () => {
    const t = rulerTicks(0, 0.3, 1000, 60); // 0,3 m auf 1000 px, ≥ 60 px je Hauptmarke
    expect(t.step).toBe(0.02);
    expect(t.unit).toBe("cm");
    expect(t.ticks.slice(0, 3).map((x) => x.label)).toEqual(["0", "2", "4"]);
    const mm = rulerTicks(0, 0.01, 800, 60);
    expect(mm.unit).toBe("mm");
    expect(mm.step).toBe(0.001);
    const m = rulerTicks(0, 20, 1000, 60);
    expect(m.unit).toBe("m");
    expect(m.step).toBe(2);
    for (const x of t.ticks) expect(Math.abs(x.value / 0.02 - Math.round(x.value / 0.02))).toBeLessThan(1e-9);
    expect(t.ticks.at(-1)?.value).toBeCloseTo(0.3, 12);
    expect(rulerTicks(0, 0.003, 1000, 60, ",").ticks[1]?.label).toBe("0,2");
  });
});

describe("Sichtfaktorlinien", () => {
  it("nur Paare mit F über der Schwelle, Stärke nach F, höchstens maxLines (stärkste zuerst)", () => {
    const P = (x: number, y: number) => ({
      x0: x,
      y0: y,
      x1: x,
      y1: y + 1,
      nx: 1,
      ny: 0,
      length: 1,
      side: null,
    });
    const patches = [P(0, 0), P(1, 0), P(2, 0)];
    // CSR: 0 → 1 (0,5), 0 → 2 (0,05); 1 → 2 (0,3)
    const vf = {
      n: 3,
      rowPtr: new Uint32Array([0, 2, 3, 3]),
      col: new Uint32Array([1, 2, 2]),
      val: new Float64Array([0.5, 0.05, 0.3]),
    };
    const lines = viewFactorLines(patches, vf, { minF: 0.1, maxLines: 10 });
    expect(lines.map((l) => [l.i, l.j])).toEqual([
      [0, 1],
      [1, 2],
    ]);
    expect(lines[0]?.f).toBe(0.5);
    expect(lines[0]?.a).toEqual([0, 0.5]);
    expect(viewFactorLines(patches, vf, { minF: 0, maxLines: 1 })).toHaveLength(1);
  });
});

describe("Sonnenstrahlen", () => {
  it("Sonne von oben: Strahlen enden auf dem Körper (Schatten) oder am Boden; Schattenkante an der Körperkante", () => {
    type P = {
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      nx: number;
      ny: number;
      length: number;
      side: "west" | "east" | "south" | "north" | null;
    };
    const seg = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      nx: number,
      ny: number,
      side: P["side"] = null,
    ): P => ({
      x0,
      y0,
      x1,
      y1,
      nx,
      ny,
      length: Math.hypot(x1 - x0, y1 - y0),
      side,
    });
    const patches: P[] = [
      seg(0, 0, 1, 0, 0, 1, "south"),
      seg(1, 0, 1, 1, -1, 0, "east"),
      seg(1, 1, 0, 1, 0, -1, "north"),
      seg(0, 1, 0, 0, 1, 0, "west"),
      // Körper 0,4…0,6 × 0,4…0,6, Normalen nach außen
      seg(0.4, 0.6, 0.6, 0.6, 0, 1),
      seg(0.4, 0.4, 0.6, 0.4, 0, -1),
      seg(0.4, 0.4, 0.4, 0.6, -1, 0),
      seg(0.6, 0.4, 0.6, 0.6, 1, 0),
    ];
    const rays = sunRays(patches, { width: 1, height: 1 }, Math.PI / 2, 10);
    expect(rays).toHaveLength(10);
    for (const r of rays) {
      const x = r.a[0];
      expect(r.a[1]).toBeCloseTo(1, 5);
      if (x > 0.4 && x < 0.6) {
        expect(r.shadow).toBe(true);
        expect(r.b[1]).toBeCloseTo(0.6, 9);
      } else {
        expect(r.shadow).toBe(false);
        expect(r.b[1]).toBeCloseTo(0, 9);
      }
      expect(r.b[0]).toBeCloseTo(x, 12);
    }
  });
});
