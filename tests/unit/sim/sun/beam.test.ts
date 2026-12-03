// Direktstrahlung der Sonne (Task_17) gegen die Orakel der Aufarbeitung (docs/research/Task_17-sonne-
// thermostat.md, 3.5 und 4): Eintrittsleistung G (W sin β + H cos β), Bilanz eingestrahlt = absorbiert +
// transmittiert + reflektiert (< 1e-10) unabhängig von Gitter und Gebietsgröße, Schatten exakt 0,
// geneigte Platte α·Projektion, Glas vor schwarzem Absorber, schwarzer Körper reflektiert nichts.
import { describe, expect, it } from "vitest";
import type { Material, SceneDocument } from "../../../../src/core/scene/types";
import { buildRadiationModel } from "../../../../src/sim/radiation/model";
import { sunDeposit } from "../../../../src/sim/sun/beam";
import { MAT, scene, shape } from "../raster/helpers";

const deg = Math.PI / 180;
const env = { type: "environment" as const };

function solid(name: string, alpha: number, tau = 0): Material {
  return {
    name,
    k: 1,
    rho: 1000,
    cp: 1000,
    phase: "solid",
    solarAbsorptance: alpha,
    solarTransmittance: tau,
  };
}

function sunScene(
  W: number,
  H: number,
  n: number,
  shapes: SceneDocument["shapes"],
  materials: Record<string, Material> = {},
) {
  const ny = Math.round((n * H) / W);
  const doc: SceneDocument = {
    ...scene({ domain: { width: W, height: H }, grid: { nx: n, ny }, shapes }),
    materials: { ...(MAT as Record<string, Material>), ...materials },
    radiation: { boundary: { west: env, east: env, south: env, north: env } },
  };
  const model = buildRadiationModel(doc, { patchCells: 2, rays: 256 });
  if (!model) throw new Error("kein Modell");
  return { doc, model };
}

const sum = (a: Float64Array) => a.reduce((x, y) => x + y, 0);

describe("Direktstrahlung", () => {
  it("leere Szene: Eintritt G(W sin β + H cos β) = 4,598076 (G = 1, W = 4, H = 3, β = 30°), alles transmittiert", () => {
    const { doc, model } = sunScene(4, 3, 64, []);
    const r = sunDeposit(doc, model, 30 * deg);
    expect(r.inflow).toBeCloseTo(4.598076, 6);
    expect(r.transmittedOut).toBeCloseTo(r.inflow, 12);
    expect(sum(r.S)).toBe(0);
  });

  it("Bilanz < 1e-10 und Absorption unabhängig vom Gitter; Gebiet ×2 → Absorption ×2", () => {
    const shapes = (k: number) => [
      shape(
        { kind: "rect", width: 0.6 * k, height: 0.3 * k },
        { x: 1.2 * k, y: 0.8 * k, rotation: 0.3 },
        { material: "grey" },
      ),
      shape(
        { kind: "ellipse", width: 0.5 * k, height: 0.4 * k },
        { x: 2.6 * k, y: 1.5 * k },
        { material: "grey" },
      ),
    ];
    const mats = { grey: solid("Grau", 0.6) };
    const abs: number[] = [];
    for (const [n, k] of [
      [64, 1],
      [128, 1],
      [256, 1],
      [128, 2],
    ] as const) {
      const { doc, model } = sunScene(4 * k, 3 * k, n, shapes(k), mats);
      const r = sunDeposit(doc, model, 50 * deg);
      expect(Math.abs(r.inflow - (sum(r.S) + r.transmittedOut + r.reflectedOut)) / r.inflow).toBeLessThan(
        1e-10,
      );
      abs.push(sum(r.S));
    }
    // gleiche Konturen → gleiche Direktabsorption; Unterschiede nur aus der Stückzerlegung der Ellipse/Strahl-F
    expect(Math.abs((abs[1] as number) / (abs[0] as number) - 1)).toBeLessThan(0.01);
    expect(Math.abs((abs[2] as number) / (abs[0] as number) - 1)).toBeLessThan(0.01);
    expect(Math.abs((abs[3] as number) / (abs[1] as number) - 2)).toBeLessThan(0.02);
  });

  it("Schatten eines Blocks: Boden im Schatten erhält exakt 0, beleuchteter Boden α G sin β je m; Block G(b sin β + h cos β)", () => {
    // schwarz (α = 1): keine Reflexion; Licht von rechts oben (β = 30°), Schatten links vom Block
    const W = 6;
    const H = 3;
    const n = 240;
    const floor = shape(
      { kind: "rect", width: W, height: 0.5 },
      { x: W / 2, y: 0.25 },
      { material: "black" },
    );
    const block = shape({ kind: "rect", width: 1, height: 1 }, { x: 3.5, y: 1 }, { material: "black2" });
    const { doc, model } = sunScene(W, H, n, [floor, block], {
      black: solid("Schwarz", 1),
      black2: solid("Schwarz 2", 1),
    });
    const r = sunDeposit(doc, model, 30 * deg);
    const dx = W / n;
    const ny = Math.round((n * H) / W);
    const s30 = Math.sin(30 * deg);
    const c30 = Math.cos(30 * deg);
    // oberste Bodenzellreihe (y ∈ [0,4875; 0,5)): Zeile j = 0,5/dy − 1
    const j = Math.round(0.5 / (H / ny)) - 1;
    const x0 = 3 - 1 / Math.tan(30 * deg);
    for (let i = 0; i < n; i++) {
      const xa = i * dx;
      const xb = xa + dx;
      const v = r.S[j * n + i] as number;
      if (xa > x0 + 1e-9 && xb < 3 - 1e-9) expect(v).toBe(0);
      else if (xb < x0 - 1e-9 || (xa > 4 + 1e-9 && xb < W - 2 * dx)) expect(v).toBeCloseTo(s30 * dx, 9);
    }
    // Block: Zellen des Blocks (x ∈ [3, 4], y ∈ [0,5; 1,5])
    let blk = 0;
    for (let jj = 0; jj < ny; jj++)
      for (let i = 0; i < n; i++) {
        const cx = (i + 0.5) * dx;
        const cy = (jj + 0.5) * (H / ny);
        if (cx > 3 && cx < 4 && cy > 0.5 && cy < 1.5) blk += r.S[jj * n + i] as number;
      }
    expect(blk).toBeCloseTo(1 * s30 + 1 * c30, 6);
    expect(r.reflectedOut).toBe(0);
  });

  it("geneigte Platte: absorbiert α·(w|cos θ| + d|sin θ|), Rest diffus aus dem Gebiet", () => {
    const w = 0.5;
    const d = 0.02;
    const beta = 70 * deg;
    const theta = 60 * deg; // Winkel zwischen Plattennormale und Lichtrichtung
    // Plattennormale (lokal +y) gedreht um rot: n = (−sin rot, cos rot); Lichtrichtung (cos β, sin β)
    const rot = beta - 90 * deg - theta;
    const plate = shape(
      { kind: "rect", width: w, height: d },
      { x: 1.5, y: 1.5, rotation: rot },
      { material: "grey" },
    );
    const { doc, model } = sunScene(3, 3, 200, [plate], { grey: solid("Grau", 0.6) });
    const r = sunDeposit(doc, model, beta);
    const proj = w * Math.abs(Math.cos(theta)) + d * Math.abs(Math.sin(theta));
    // Toleranz 1e-4: diffus Reflektiertes trifft über den Diagonalausgleich der Sichtfaktoren (|F_ii| ≤ 4e-4,
    // Task_16) minimal das eigene Stück; der Direktanteil ist exakt
    expect(Math.abs(sum(r.S) / (0.6 * proj) - 1)).toBeLessThan(1e-4);
    expect(Math.abs(r.reflectedOut / (0.4 * proj) - 1)).toBeLessThan(1e-4);
  });

  it("Glas vor schwarzem Boden (senkrechter Einfall): Glas 0,09·w, Boden darunter 0,83·w, 0,08·w reflektiert", () => {
    const W = 2;
    const floor = shape({ kind: "rect", width: W, height: 0.2 }, { x: 1, y: 0.1 }, { material: "black" });
    const pane = shape({ kind: "rect", width: 0.8, height: 0.04 }, { x: 1, y: 1 }, { material: "glass" });
    const { doc, model } = sunScene(W, 2, 200, [floor, pane], {
      black: solid("Schwarz", 1),
      glass: solid("Glas", 0.09, 0.83),
    });
    const r = sunDeposit(doc, model, 90 * deg);
    const dx = W / 200;
    let glass = 0;
    let under = 0;
    let open = 0;
    for (let p = 0; p < r.S.length; p++) {
      const i = p % 200;
      const cy = (Math.floor(p / 200) + 0.5) * dx;
      const cx = (i + 0.5) * dx;
      const v = r.S[p] as number;
      if (cy > 0.9 && cy < 1.1) glass += v;
      else if (cy < 0.2 && cx > 0.6 && cx < 1.4) under += v;
      else if (cy < 0.2) open += v;
    }
    expect(Math.abs(glass / (0.09 * 0.8) - 1)).toBeLessThan(1e-4); // Diagonalausgleich wie oben
    expect(under).toBeCloseTo(0.83 * 0.8, 6);
    expect(open).toBeCloseTo(W - 0.8, 6);
    // Reflexion der Scheibe (nach oben, diffus) verlässt das Gebiet bis auf den Anteil, der den Boden trifft
    expect(Math.abs(r.inflow - (sum(r.S) + r.transmittedOut + r.reflectedOut))).toBeLessThan(
      1e-10 * r.inflow,
    );
  });

  it("geschlossener schwarzer Hohlraum mit Öffnung: nichts wird reflektiert", () => {
    // U-förmiger Hohlraum aus drei schwarzen Wänden, Öffnung oben
    const mats = { black: solid("Schwarz", 1) };
    const parts = [
      shape({ kind: "rect", width: 1.2, height: 0.1 }, { x: 1.5, y: 0.5 }, { material: "black" }),
      shape({ kind: "rect", width: 0.1, height: 1 }, { x: 0.95, y: 1 }, { material: "black" }),
      shape({ kind: "rect", width: 0.1, height: 1 }, { x: 2.05, y: 1 }, { material: "black" }),
    ];
    const { doc, model } = sunScene(3, 2, 120, parts, mats);
    const r = sunDeposit(doc, model, 75 * deg);
    expect(r.reflectedOut).toBe(0);
    expect(Math.abs(r.inflow - (sum(r.S) + r.transmittedOut))).toBeLessThan(1e-10 * r.inflow);
  });

  it("Mehrfachreflexion graue Wände: Bilanz exakt, Reflexion teils im Hohlraum absorbiert", () => {
    const mats = { white: solid("Weiß", 0.3) };
    const parts = [
      shape({ kind: "rect", width: 1.2, height: 0.1 }, { x: 1.5, y: 0.5 }, { material: "white" }),
      shape({ kind: "rect", width: 0.1, height: 1 }, { x: 0.95, y: 1 }, { material: "white" }),
      shape({ kind: "rect", width: 0.1, height: 1 }, { x: 2.05, y: 1 }, { material: "white" }),
    ];
    const { doc, model } = sunScene(3, 2, 120, parts, mats);
    const r = sunDeposit(doc, model, 80 * deg);
    expect(Math.abs(r.inflow - (sum(r.S) + r.transmittedOut + r.reflectedOut))).toBeLessThan(
      1e-10 * r.inflow,
    );
    expect(r.bounces).toBeGreaterThan(2);
  });
});
