import { describe, expect, it } from "vitest";
import { libraryMaterial, toSceneMaterial } from "../../../../src/core/materials/library";
import type { SceneDocument, Sensor, Shape } from "../../../../src/core/scene/types";
import { assembleProblem } from "../../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../../src/sim/ref/coefficients";
import { solveSteady } from "../../../../src/sim/ref/implicit";
import { createProblem } from "../../../../src/sim/ref/problem";
import { compileSensors, evaluateSensorsCpu } from "../../../../src/sim/sensors/program";
import { rng } from "../../core/scene/fixtures";

// Task_09: Sensorauswertung (f64-Referenz) gegen analytische Orakel – nie gegen sich selbst.
// (1) Thermometer im linearen Feld: bilineare Interpolation ist für lineare Felder exakt.
// (2) Wärmestrom durch eine Linie in einer stationären 1D-Wand: q = ΔT/Σ(d/λ) (Reihenschaltung).
// (3) Schräge Linie im linearen 2D-Feld: Q = −λ ∇T·n · L.
// (4) Bereichsmittel: auf Zellkanten ausgerichtet exakt das Mittel; sonst gegen Teilzellen-Quadratur.

const th = (x: number, y: number): Sensor => ({ id: "T", name: "", kind: "thermometer", x, y });
const fl = (x: number, y: number, length: number, angle: number): Sensor => ({
  id: "Q",
  name: "",
  kind: "heatFlux",
  x,
  y,
  length,
  angle,
});
const ar = (x: number, y: number, width: number, height: number): Extract<Sensor, { kind: "areaMean" }> => ({
  id: "M",
  name: "",
  kind: "areaMean",
  x,
  y,
  width,
  height,
});

/** Homogenes Gebiet mit linearem Feld T = a + b x + c y (Dirichlet-Ränder mit den Werten an den Randflächen). */
function linearCase(nx: number, ny: number, W: number, H: number, a: number, b: number, c: number, k = 2) {
  const dx = W / nx;
  const dy = H / ny;
  const lin = (x: number, y: number) => a + b * x + c * y;
  const face = (n: number, f: (s: number) => number) => Float64Array.from({ length: n }, (_, s) => f(s));
  const pr = createProblem({
    nx,
    ny,
    dx,
    dy,
    k,
    rhoCp: 1e6,
    bc: {
      west: { type: "dirichlet", T: face(ny, (s) => lin(0, (s + 0.5) * dy)) },
      east: { type: "dirichlet", T: face(ny, (s) => lin(W, (s + 0.5) * dy)) },
      south: { type: "dirichlet", T: face(nx, (s) => lin((s + 0.5) * dx, 0)) },
      north: { type: "dirichlet", T: face(nx, (s) => lin((s + 0.5) * dx, H)) },
    },
  });
  const coef = buildCoefficients(pr);
  const T = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) T[j * nx + i] = lin((i + 0.5) * dx, (j + 0.5) * dy);
  return { coef, T, lin, dx, dy };
}

describe("Thermometer: bilineare Interpolation", () => {
  it("liefert im linearen Feld exakt den Wert am Punkt (zufällige Punkte, rel. < 1e-12)", () => {
    const { coef, T, lin, dx, dy } = linearCase(37, 23, 0.37, 0.2, 300, 120, -75);
    const r = rng(9);
    const sensors: Sensor[] = [];
    for (let k = 0; k < 200; k++) {
      // innerhalb der Hülle der Zellmittelpunkte (außerhalb wird auf den Rand geklemmt)
      sensors.push(th(dx / 2 + r() * (0.37 - dx), dy / 2 + r() * (0.2 - dy)));
    }
    const out = evaluateSensorsCpu(compileSensors(sensors, coef.grid), coef, T);
    sensors.forEach((s, k) => {
      expect(Math.abs((out[k] as number) - lin(s.x, s.y)), `Punkt ${k}`).toBeLessThan(1e-12 * 300);
    });
  });

  it("an Zellmittelpunkten exakt der Zellwert, außerhalb des Gebiets geklemmt", () => {
    const { coef, T, dx, dy } = linearCase(8, 4, 0.08, 0.04, 290, 10, 5);
    const out = evaluateSensorsCpu(
      compileSensors([th(2.5 * dx, 1.5 * dy), th(-1, -1), th(1, 1)], coef.grid),
      coef,
      T,
    );
    expect(out[0]).toBe(T[1 * 8 + 2]);
    expect(out[1]).toBe(T[0]);
    expect(out[2]).toBe(T[31]);
  });
});

describe("Wärmestromsensor: Leistung durch eine Linie", () => {
  function wall(nx: number, layers: [number, number][], Tw: number, Te: number) {
    // Schichten [λ, Dicke] in x; Zellkanten auf den Schichtgrenzen
    const L = layers.reduce((s, [, d]) => s + d, 0);
    const ny = 6;
    const H = 0.06;
    const dx = L / nx;
    const k = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let x = (i + 0.5) * dx;
        let lam = layers[layers.length - 1]?.[0] as number;
        for (const [l, d] of layers) {
          if (x < d) {
            lam = l;
            break;
          }
          x -= d;
        }
        k[j * nx + i] = lam;
      }
    }
    const pr = createProblem({
      nx,
      ny,
      dx,
      dy: H / ny,
      k,
      rhoCp: 1e6,
      bc: { west: { type: "dirichlet", T: Tw }, east: { type: "dirichlet", T: Te } },
    });
    const coef = buildCoefficients(pr);
    const { T } = solveSteady(coef, { tol: 1e-14 });
    const q = (Tw - Te) / layers.reduce((s, [l, d]) => s + d / l, 0);
    return { coef, T, L, H, q };
  }

  it("stationäre Zweischichtwand: Linien an beliebiger Stelle messen q·Länge (< 0,5 %, erreicht < 1e-9)", () => {
    const { coef, T, L, H, q } = wall(
      60,
      [
        [0.8, 0.1],
        [0.04, 0.05],
      ],
      310,
      270,
    );
    const sensors = [
      fl(0.01, H / 2, H / 2, 0), // in Schicht 1
      fl(0.1, H / 2, H, 0), // genau auf der Materialgrenze, ganze Höhe
      fl(0.1234, 0.021, 0.013, 0), // in Schicht 2, beliebig
      fl(0, H / 2, H, 0), // auf dem Westrand (Randfluss)
      fl(L, H / 2, H, 0), // auf dem Ostrand
      fl(0.05, H / 2, H / 2, Math.PI), // umgekehrte Normale
    ];
    const out = evaluateSensorsCpu(compileSensors(sensors, coef.grid), coef, T);
    const expected = [q * (H / 2), q * H, q * 0.013, q * H, q * H, -q * (H / 2)];
    expected.forEach((e, k) => {
      expect(Math.abs((out[k] as number) / e - 1), `Sensor ${k}`).toBeLessThan(1e-9);
    });
  });

  it("schräge Linien im linearen 2D-Feld: Q = −λ ∇T·n·L (rel. < 1e-10)", () => {
    const k = 3.5;
    const { coef, T } = linearCase(40, 30, 0.4, 0.3, 300, 200, -150, k);
    const qx = -k * 200;
    const qy = -k * -150;
    for (const angle of [0, 0.3, Math.PI / 4, 1.2, Math.PI / 2, 2.5, -0.7]) {
      const L = 0.1;
      const out = evaluateSensorsCpu(compileSensors([fl(0.2, 0.15, L, angle)], coef.grid), coef, T);
      const e = (qx * Math.cos(angle) + qy * Math.sin(angle)) * L;
      expect(Math.abs((out[0] as number) - e), `Winkel ${angle}`).toBeLessThan(
        1e-10 * Math.hypot(qx, qy) * L,
      );
    }
  });

  it("Robin-Wand aus Bibliotheksmaterialien über den ganzen Szenenpfad: Fluss = U·ΔT (Task_08-Orakel)", () => {
    const layers: [string, number][] = [
      ["lime-cement-plaster", 0.015],
      ["clay-brick", 0.24],
      ["eps", 0.12],
      ["lime-cement-plaster", 0.02],
    ];
    const hi = 1 / 0.13;
    const he = 1 / 0.04;
    const L = layers.reduce((s, [, d]) => s + d, 0);
    const H = L / 4;
    const mat = (id: string) => {
      const m = libraryMaterial(id);
      if (!m) throw new Error(id);
      return m;
    };
    const materials: SceneDocument["materials"] = {};
    for (const [id] of layers) materials[id] = toSceneMaterial(mat(id), "de");
    const shapes: Shape[] = [];
    let x = 0;
    layers.forEach(([id, d], i) => {
      shapes.push({
        id: `s${i}`,
        name: id,
        geometry: { kind: "rect", width: d, height: 2 * H },
        transform: { x: x + d / 2, y: H / 2, rotation: 0 },
        material: id,
        role: { kind: "none" },
      });
      x += d;
    });
    const doc: SceneDocument = {
      name: "Wand",
      domain: { width: L, height: H },
      grid: { nx: 101, ny: 3 }, // Schichtgrenzen mitten in Zellen
      initialTemperature: 283.15,
      background: { material: "eps" },
      boundary: {
        west: { type: "robin", h: hi, Tinf: 293.15 },
        east: { type: "robin", h: he, Tinf: 263.15 },
        south: { type: "adiabatic" },
        north: { type: "adiabatic" },
      },
      materials,
      shapes,
    };
    const { problem } = assembleProblem(doc, rasterizeScene(doc));
    const coef = buildCoefficients(problem);
    const { T } = solveSteady(coef, { tol: 1e-14 });
    const U = 1 / (1 / hi + layers.reduce((s, [id, d]) => s + d / mat(id).k, 0) + 1 / he);
    const q = U * 30;
    const out = evaluateSensorsCpu(
      compileSensors(
        [fl(0, H / 2, H, 0), fl(0.2, H / 2, H, 0), fl(L, H / 2, H, 0), fl(0.31, H / 2, H / 3, 0)],
        coef.grid,
      ),
      coef,
      T,
    );
    expect(Math.abs((out[0] as number) / (q * H) - 1)).toBeLessThan(1e-9);
    expect(Math.abs((out[1] as number) / (q * H) - 1)).toBeLessThan(1e-9);
    expect(Math.abs((out[2] as number) / (q * H) - 1)).toBeLessThan(1e-9);
    expect(Math.abs((out[3] as number) / ((q * H) / 3) - 1)).toBeLessThan(1e-9);
  });

  it("Linienteile außerhalb des Gebiets zählen nicht", () => {
    const { coef, T } = linearCase(20, 20, 0.2, 0.2, 300, 100, 0, 1);
    const out = evaluateSensorsCpu(compileSensors([fl(0.1, 0.2, 0.1, 0)], coef.grid), coef, T);
    // nur die untere Hälfte (0,15…0,2 m) liegt im Gebiet: Q = −λ·b·0,05
    expect(Math.abs((out[0] as number) - -100 * 0.05)).toBeLessThan(1e-9);
  });
});

describe("Bereichsmittel", () => {
  it("auf Zellkanten ausgerichtet: exakt das Mittel der Zellen (lineares Feld → Wert in der Mitte)", () => {
    const { coef, T, lin, dx, dy } = linearCase(20, 10, 0.2, 0.1, 300, 50, 30);
    const s = ar(6 * dx, 4 * dy, 6 * dx, 4 * dy); // Zellen i 3…8, j 2…5
    const out = evaluateSensorsCpu(compileSensors([s], coef.grid), coef, T);
    expect(Math.abs((out[0] as number) - lin(s.x, s.y))).toBeLessThan(1e-12 * 300);
  });

  it("beliebige Lage: flächengewichtet wie eine feine Teilzellen-Quadratur des Zellfelds", () => {
    const nx = 16;
    const ny = 12;
    const { coef, dx, dy } = linearCase(nx, ny, 0.16, 0.12, 300, 0, 0);
    const r = rng(4);
    const T = Float64Array.from({ length: nx * ny }, () => 280 + 40 * r());
    const s = ar(0.0731, 0.0517, 0.0533, 0.0291);
    const out = evaluateSensorsCpu(compileSensors([s], coef.grid), coef, T);
    // Quadratur mit 2000² Punkten des stückweise konstanten Zellfelds
    const N = 2000;
    let sum = 0;
    for (let a = 0; a < N; a++) {
      const x = s.x - s.width / 2 + ((a + 0.5) / N) * s.width;
      const i = Math.floor(x / dx);
      for (let b = 0; b < N; b++) {
        const y = s.y - s.height / 2 + ((b + 0.5) / N) * s.height;
        sum += T[Math.floor(y / dy) * nx + i] as number;
      }
    }
    expect(Math.abs((out[0] as number) - sum / (N * N))).toBeLessThan(5e-3);
  });

  it("außerhalb des Gebiets geschnitten; ganz außerhalb NaN", () => {
    const { coef, T, lin } = linearCase(10, 10, 0.1, 0.1, 300, 100, 0);
    const out = evaluateSensorsCpu(
      compileSensors([ar(0, 0.05, 0.04, 0.1), ar(0.5, 0.5, 0.01, 0.01)], coef.grid),
      coef,
      T,
    );
    expect(Math.abs((out[0] as number) - lin(0.01, 0))).toBeLessThan(1e-9);
    expect(out[1]).toBeNaN();
  });
});
