// Wärmestromsensor mit allen Übertragungsarten (Task_37): Leitung + Enthalpiestrom ρc_p·u·(T − T_ref) aus den
// advektiven Flächenflüssen (Task_14, MUSCL) + Strahlung als Nettoaustausch ℓ_i F_ij (J_i − J_j) der Paare von
// Flächenstücken, deren Verbindungsstrecke die Linie kreuzt (Task_16). Orakel: Poiseuille-Kanal (analytischer
// Enthalpiestrom), Kontrollvolumen aus vier Linien (= Summe der Zellbilanzen des Schemas), Strahlungsbilanz
// der Zellquellen. Aufarbeitung: docs/research/Task_37-waermestrom-alle-arten.md.
import { describe, expect, it } from "vitest";
import { buildRadiationModel, radiationSources } from "../../../../src/sim/radiation/model";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { advectionRate } from "../../../../src/sim/ref/convection";
import { uIndex } from "../../../../src/sim/ref/flow";
import { netHeatInflow } from "../../../../src/sim/ref/operator";
import { createProblem } from "../../../../src/sim/ref/problem";
import {
  compileSensors,
  evaluateSensorsCpu,
  type SensorSpec,
  sensorParts,
} from "../../../../src/sim/sensors/program";
import { MAT, scene, shape } from "../raster/helpers";

const NX = 20;
const NY = 16;
const W = 0.2;
const H = 0.04;
const DX = W / NX;
const DY = H / NY;
const CF = 1.2e3;
const UMEAN = 0.05;

/** Poiseuille u(y) = 6 Ū y (H − y)/H² an den x-Flächen, Volumenströme fu = u Δy, fv = 0. */
function poiseuille() {
  const fu = new Float64Array((NX + 1) * NY);
  for (let j = 0; j < NY; j++) {
    const y = (j + 0.5) * DY;
    const u = (6 * UMEAN * y * (H - y)) / (H * H);
    for (let i = 0; i <= NX; i++) fu[uIndex(NX, i, j)] = u * DY;
  }
  return { fu, fv: new Float64Array(NX * (NY + 1)) };
}

function coef(q?: Float64Array) {
  return buildCoefficients(
    createProblem({
      nx: NX,
      ny: NY,
      dx: DX,
      dy: DY,
      k: 0.6,
      rhoCp: 4.2e6,
      ...(q ? { q } : {}),
      bc: { west: { type: "dirichlet", T: 330 } },
    }),
  );
}

const vline = (x: number, angle = 0, y0 = 0, y1 = H): SensorSpec => ({
  kind: "heatFlux",
  x,
  y: (y0 + y1) / 2,
  length: y1 - y0,
  angle,
});

describe("Wärmestromsensor: Enthalpiestrom (Advektion)", () => {
  it("Poiseuille-Kanal: ρc_p (T − T_ref) Ū H über den Querschnitt, halbe Höhe = halber Strom, Gegenrichtung negativ", () => {
    const { fu, fv } = poiseuille();
    const c = coef();
    const T = new Float64Array(NX * NY).fill(320);
    const prog = compileSensors(
      [
        vline(W / 2),
        vline(W / 2, Math.PI),
        vline(W / 2, 0, 0, H / 2),
        { kind: "thermometer", x: 0.1, y: 0.02 },
      ],
      c.grid,
    );
    const out = evaluateSensorsCpu(prog, c, T, undefined, {
      advection: { fu, fv, cf: CF, tin: 320, tRef: 300 },
    });
    const parts = sensorParts(out);
    if (!parts) throw new Error("Anteile fehlen");
    const exact = CF * 20 * UMEAN * H;
    // Mittelpunktregel des Profils: relativer Fehler 1/(2 ny²)
    expect(Math.abs((parts.advection[0] as number) / exact - 1)).toBeLessThan(1 / (2 * NY * NY) + 1e-12);
    expect(parts.conduction[0]).toBeCloseTo(0, 12);
    expect(parts.radiation[0]).toBe(0);
    expect(out[0]).toBeCloseTo((parts.advection[0] as number) + (parts.conduction[0] as number), 9);
    expect(out[1]).toBeCloseTo(-(out[0] as number), 9);
    expect((parts.advection[2] as number) / (parts.advection[0] as number)).toBeCloseTo(0.5, 12);
    // Thermometer: keine Anteile
    expect(parts.conduction[3]).toBeNaN();
    expect(out[3]).toBeCloseTo(320, 12);
  });

  it("ohne Strömung und Strahlung: Wert = Leitungsanteil (unverändert), Anteile 0", () => {
    const c = coef();
    const T = Float64Array.from({ length: NX * NY }, (_, p) => 300 + (p % NX));
    const prog = compileSensors([vline(0.07, 0.3, 0.005, 0.03)], c.grid);
    const plain = evaluateSensorsCpu(prog, c, T);
    const out = evaluateSensorsCpu(prog, c, T, undefined, {});
    expect(out[0]).toBe(plain[0]);
    expect(sensorParts(out)?.conduction[0]).toBe(plain[0]);
    expect(sensorParts(out)?.advection[0]).toBe(0);
  });

  it("Kontrollvolumen aus vier Linien schließt die Zellbilanz (Leitung + Advektion + Quelle) < 1e-9", () => {
    const { fu, fv } = poiseuille();
    const q = new Float64Array(NX * NY);
    q[6 * NX + 9] = 2e5;
    const c = coef(q);
    const T = Float64Array.from(
      { length: NX * NY },
      (_, p) => 300 + 15 * Math.sin(0.7 * (p % NX)) * Math.cos(0.4 * Math.floor(p / NX)) + 0.3 * (p % 7),
    );
    const a = 5;
    const b = 15;
    const xa = a * DX;
    const xb = b * DX;
    // Normalen nach innen: West +x, Ost −x, Süd +y, Nord −y
    const prog = compileSensors(
      [
        vline(xa, 0),
        vline(xb, Math.PI),
        { kind: "heatFlux", x: (xa + xb) / 2, y: 0, length: xb - xa, angle: Math.PI / 2 },
        { kind: "heatFlux", x: (xa + xb) / 2, y: H, length: xb - xa, angle: -Math.PI / 2 },
      ],
      c.grid,
    );
    const out = evaluateSensorsCpu(prog, c, T, undefined, {
      advection: { fu, fv, cf: CF, tin: 310, tRef: 300 },
    });
    const cond = netHeatInflow(c, T);
    const adv = advectionRate(NX, NY, new Uint8Array(NX * NY), T, fu, fv, CF, 310);
    let rate = 0;
    let src = 0;
    for (let j = 0; j < NY; j++)
      for (let i = a; i < b; i++) {
        const p = j * NX + i;
        rate += (cond[p] as number) + (adv[p] as number);
        src += (c.source[p] as number) ?? 0;
      }
    const lines = (out[0] as number) + (out[1] as number) + (out[2] as number) + (out[3] as number);
    const parts = sensorParts(out);
    expect(Math.abs(parts?.advection[0] as number)).toBeGreaterThan(0.1);
    expect(Math.abs(lines + src - rate)).toBeLessThan(1e-9 * (Math.abs(rate) + Math.abs(src) + 1));
  });
});

describe("Wärmestromsensor: Strahlung", () => {
  const doc = {
    ...scene({
      domain: { width: 1, height: 1 },
      grid: { nx: 40, ny: 40 },
      shapes: [
        shape({ kind: "rect", width: 0.1, height: 0.2 }, { x: 0.25, y: 0.5 }),
        shape({ kind: "rect", width: 0.1, height: 0.2 }, { x: 0.75, y: 0.5 }, { material: "steel" }),
      ],
    }),
    materials: {
      ...MAT,
      copper: { ...MAT.copper, emissivity: 0.9 },
      steel: { ...MAT.steel, emissivity: 0.6 },
    },
    radiation: {
      boundary: {
        west: { type: "reflective" as const },
        east: { type: "reflective" as const },
        south: { type: "reflective" as const },
        north: { type: "reflective" as const },
      },
    },
  } as Parameters<typeof buildRadiationModel>[0];
  const model = buildRadiationModel(doc, { patchCells: 2, rays: 64 }) as NonNullable<
    ReturnType<typeof buildRadiationModel>
  >;
  const n = 40 * 40;
  const T = Float64Array.from({ length: n }, (_, p) => (p % 40 < 20 ? 520 : 310) + (p % 3));
  const src = radiationSources(model, T);
  const c = buildCoefficients(createProblem({ nx: 40, ny: 40, dx: 0.025, dy: 0.025, k: 1, rhoCp: 1 }));
  const sumB = (pred: (i: number, j: number) => boolean) => {
    let s = 0;
    for (let j = 0; j < 40; j++)
      for (let i = 0; i < 40; i++) if (pred(i, j)) s += src.B[j * 40 + i] as number;
    return s;
  };

  it("Kontrollvolumen um einen Körper: Σ Linienanteile = Σ Strahlungsquellen der Zellen darin (< 1e-9)", () => {
    const [x0, x1, y0, y1] = [0.1, 0.4, 0.3, 0.7];
    const prog = compileSensors(
      [
        // Längen als Literale: Ecken des Linienzugs fallen exakt zusammen
        { kind: "heatFlux", x: x0, y: 0.5, length: 0.4, angle: 0 },
        { kind: "heatFlux", x: x1, y: 0.5, length: 0.4, angle: Math.PI },
        { kind: "heatFlux", x: 0.25, y: y0, length: 0.3, angle: Math.PI / 2 },
        { kind: "heatFlux", x: 0.25, y: y1, length: 0.3, angle: -Math.PI / 2 },
      ],
      c.grid,
      model,
    );
    const out = evaluateSensorsCpu(prog, c, T, undefined, { radiosity: src.J });
    const parts = sensorParts(out);
    if (!parts) throw new Error("Anteile fehlen");
    const rad = parts.radiation.reduce((s, v) => s + v, 0);
    const inside = sumB((i, j) => i >= 4 && i < 16 && j >= 12 && j < 28);
    expect(inside).toBeLessThan(-1);
    expect(Math.abs(rad - inside)).toBeLessThan(1e-9 * Math.abs(inside));
  });

  it("Linie über die ganze Höhe zwischen den Körpern = Nettostrahlung in die rechte Hälfte", () => {
    const prog = compileSensors([{ kind: "heatFlux", x: 0.5, y: 0.5, length: 1, angle: 0 }], c.grid, model);
    const out = evaluateSensorsCpu(prog, c, T, undefined, { radiosity: src.J });
    const right = sumB((i) => i >= 20);
    expect(right).toBeGreaterThan(1);
    expect(Math.abs((sensorParts(out)?.radiation[0] as number) - right)).toBeLessThan(1e-9 * right);
    // ohne Radiosität: Strahlungsanteil 0, Wert = Leitung
    const plain = evaluateSensorsCpu(prog, c, T);
    expect(sensorParts(plain)?.radiation[0] ?? 0).toBe(0);
  });
});
