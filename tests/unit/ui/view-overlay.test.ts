import { describe, expect, it } from "vitest";
import type { RadiationGeometry, ViewData } from "../../../src/ui/runtime";
import { buildOverlayModel, energyLegendUnit, energyOf } from "../../../src/ui/view-overlay";

// Task_33: Zusammenbau der Zusatzansichten aus den Laufzeitdaten. Orakel: einfache Felder mit bekannter
// Lösung (gleichförmiger Wärmestrom → waagrechte Linien, gleichförmige Strömung → gleiche Pfeile),
// Energiedichte von Hand.

const extrasOff = {
  energy: false,
  fluxLines: false,
  velocityArrows: false,
  rulers: false,
  grid: false,
  viewFactors: false,
  sunRays: false,
};

function data(nx: number, ny: number, over: Partial<ViewData> = {}): ViewData {
  return {
    nx,
    ny,
    tRef: 300,
    theta: new Float32Array(nx * ny),
    dx: 0.01,
    dy: 0.01,
    rhoCp: null,
    flux: null,
    flow: null,
    ...over,
  };
}

describe("buildOverlayModel", () => {
  const domain = { width: 0.2, height: 0.1 };
  it("alles aus: leeres Modell", () => {
    const m = buildOverlayModel({
      domain,
      extras: extrasOff,
      data: data(20, 10),
      rad: null,
      sunBeta: null,
      gridStep: 0.01,
      pxPerM: 4000,
    });
    expect(m.fluxLines).toBeNull();
    expect(m.velocity).toBeNull();
    expect(m.viewFactors).toBeNull();
    expect(m.sunRays).toBeNull();
    expect(m.grid).toBeNull();
    expect(m.rulers).toBe(false);
  });

  it("gleichförmiger Wärmestrom in +x: waagrechte Linien in Metern, im Gebiet", () => {
    const d = data(20, 10, { flux: { qxAt: () => 100, qyAt: () => 0 } });
    const m = buildOverlayModel({
      domain,
      extras: { ...extrasOff, fluxLines: true },
      data: d,
      rad: null,
      sunBeta: null,
      gridStep: null,
      pxPerM: 4000,
    });
    expect(m.fluxLines?.length ?? 0).toBeGreaterThan(0);
    for (const l of m.fluxLines ?? []) {
      const y0 = l[0]?.[1] as number;
      for (const [x, y] of l) {
        expect(y).toBeCloseTo(y0, 12);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(0.2 + 1e-12);
      }
      // Laufrichtung = Stromrichtung
      expect((l[l.length - 1]?.[0] as number) > (l[0]?.[0] as number)).toBe(true);
    }
  });

  it("Wärmestromlinien nur, wo |q| ≥ 1 % des größten Betrags (kein Rundungsrauschen)", () => {
    // linke Hälfte 100 W/m² nach +y, rechte Hälfte Rauschen 10⁻³ W/m² nach +x
    const d = data(20, 10, {
      flux: { qxAt: (fx) => (fx < 10 ? 0 : 1e-3), qyAt: (fx) => (fx < 10 ? 100 : 0) },
    });
    const m = buildOverlayModel({
      domain,
      extras: { ...extrasOff, fluxLines: true },
      data: d,
      rad: null,
      sunBeta: null,
      gridStep: null,
      pxPerM: 4000,
    });
    expect(m.fluxLines?.length ?? 0).toBeGreaterThan(0);
    for (const l of m.fluxLines ?? []) for (const [x] of l) expect(x).toBeLessThanOrEqual(0.1 + 1e-12);
  });

  it("gleichförmige Strömung: Pfeile gleich, Bezug = Betrag, Abstand ≈ 32 px", () => {
    const nx = 20;
    const ny = 10;
    const u = new Float64Array((nx + 1) * ny).fill(0.3);
    const v = new Float64Array(nx * (ny + 1)).fill(-0.4);
    const m = buildOverlayModel({
      domain,
      extras: { ...extrasOff, velocityArrows: true },
      data: data(nx, ny, { flow: { u, v } }),
      rad: null,
      sunBeta: null,
      gridStep: null,
      pxPerM: 1600, // 16 px je Zelle → 2 Zellen Abstand
    });
    const vel = m.velocity;
    expect(vel).not.toBeNull();
    expect(vel?.spacing).toBeCloseTo(0.02, 12);
    expect(vel?.ref).toBeCloseTo(0.5, 12);
    expect(vel?.arrows.length).toBe(10 * 5);
    for (const a of vel?.arrows ?? []) {
      expect(a.u).toBeCloseTo(0.3, 12);
      expect(a.v).toBeCloseTo(-0.4, 12);
    }
    expect(vel?.arrows[0]?.x).toBeCloseTo(0.01, 12);
  });

  it("Raster und Lineale aus den Schaltern, Sichtfaktoren und Sonne nur mit Geometrie", () => {
    const rad: RadiationGeometry = {
      patches: [
        { x0: 0, y0: 0, x1: 0, y1: 0.1, nx: 1, ny: 0 },
        { x0: 0.2, y0: 0.1, x1: 0.2, y1: 0, nx: -1, ny: 0 },
      ] as unknown as RadiationGeometry["patches"],
      vf: {
        n: 2,
        rowPtr: Uint32Array.from([0, 1, 2]),
        col: Uint32Array.from([1, 0]),
        val: Float64Array.from([0.3, 0.3]),
      } as unknown as RadiationGeometry["vf"],
      domain,
    };
    const all = { ...extrasOff, grid: true, rulers: true, viewFactors: true, sunRays: true };
    const m = buildOverlayModel({
      domain,
      extras: all,
      data: null,
      rad,
      sunBeta: null,
      gridStep: 0.01,
      pxPerM: 4000,
    });
    expect(m.grid).toBe(0.01);
    expect(m.rulers).toBe(true);
    expect(m.viewFactors?.length).toBe(1);
    expect(m.sunRays).toBeNull(); // Sonne unter dem Horizont bzw. ohne Sonne
    const none = buildOverlayModel({
      domain,
      extras: all,
      data: null,
      rad: null,
      sunBeta: 1,
      gridStep: 0.01,
      pxPerM: 4000,
    });
    expect(none.viewFactors).toBeNull();
    expect(none.sunRays).toBeNull();
  });
});

describe("energyOf", () => {
  it("e = ρc_p·(T − T_anfang), Bereich 1-2-5", () => {
    const d = data(2, 1, {
      theta: Float32Array.from([10, 0]),
      tRef: 290,
      rhoCp: Float64Array.from([4e6, 1e6]),
    });
    // T = 300 und 290, Anfang 295 → e = 2e7 und −5e6
    const r = energyOf(d, 295);
    expect(r?.e[0]).toBeCloseTo(2e7, 0);
    expect(r?.e[1]).toBeCloseTo(-5e6, 0);
    expect(r?.range).toEqual({ min: -5e6, max: 2e7 });
    expect(energyOf(data(2, 1), 295)).toBeNull();
  });
});

describe("energyLegendUnit", () => {
  it("kJ/m³ bis 1 MJ/m³, darüber MJ/m³", () => {
    expect(energyLegendUnit(5e5)).toEqual({ factor: 1e-3, unit: "kJ/m³" });
    expect(energyLegendUnit(2e7)).toEqual({ factor: 1e-6, unit: "MJ/m³" });
  });
});

describe("pointerReadout", () => {
  it("Energie der Zelle, |u| bilinear, |q| aus dem Wärmestrom am Punkt", async () => {
    const { pointerReadout } = await import("../../../src/ui/view-overlay");
    const nx = 4;
    const ny = 2;
    const u = new Float64Array((nx + 1) * ny).fill(0.3);
    const v = new Float64Array(nx * (ny + 1)).fill(0.4);
    const d = data(nx, ny, {
      theta: Float32Array.from([0, 0, 0, 0, 0, 2, 0, 0]),
      rhoCp: new Float64Array(8).fill(1e6),
      flux: { qxAt: () => 30, qyAt: () => -40 },
      flow: { u, v },
    });
    // Punkt (0,015 m; 0,015 m) liegt in Zelle (1, 1): θ = 2, Anfang = T_ref → e = 2 MJ/m³
    const r = pointerReadout(d, [0.015, 0.015], 300);
    expect(r.energy).toBeCloseTo(2e6, 6);
    expect(r.speed).toBeCloseTo(0.5, 12);
    expect(r.flux).toBeCloseTo(50, 12);
    const none = pointerReadout(data(nx, ny), [0.015, 0.015], 300);
    expect(none).toEqual({ energy: null, speed: null, flux: null });
    expect(pointerReadout(d, [1, 1], 300)).toEqual({ energy: null, speed: null, flux: null });
  });
});
