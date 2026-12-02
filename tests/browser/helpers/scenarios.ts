// Szenarien aus den Orakel-Tests des Referenzlösers (Task_04, tests/unit/sim/ref) für den
// GPU-Vergleich (Task_05). Jedes Szenario liefert Problem, Anfangsfeld (absolut, K) und ΔT_max.

import { type ConductionProblem, createProblem } from "../../../src/sim/ref/problem";

export interface Scenario {
  name: string;
  problem: ConductionProblem;
  T0: Float64Array;
  /** größte Temperaturdifferenz der Szene (Anfangsfeld, Ränder, feste Zellen), K */
  dTmax: number;
  tRef: number;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Zweischichtwand in x (Dirichlet beidseitig), oben/unten adiabat, Start auf 300 K. */
function twoLayerWall(): Scenario {
  const nx = 40;
  const ny = 6;
  const k = Float64Array.from({ length: nx * ny }, (_, p) => (p % nx < 16 ? 1.5 : 0.04));
  const rhoCp = Float64Array.from({ length: nx * ny }, (_, p) => (p % nx < 16 ? 2e6 : 5e4));
  const problem = createProblem({
    nx,
    ny,
    dx: 5e-3,
    dy: 5e-3,
    k,
    rhoCp,
    bc: { west: { type: "dirichlet", T: 330 }, east: { type: "dirichlet", T: 270 } },
  });
  return {
    name: "Zweischichtwand Dirichlet (x)",
    problem,
    T0: new Float64Array(nx * ny).fill(300),
    dTmax: 60,
    tRef: 300,
  };
}

/** Zweischichtwand in y mit Robin unten/oben und Neumann links. */
function wallRobinNeumann(): Scenario {
  const nx = 8;
  const ny = 32;
  const k = Float64Array.from({ length: nx * ny }, (_, p) => (Math.floor(p / nx) < 20 ? 50 : 0.7));
  const problem = createProblem({
    nx,
    ny,
    dx: 2e-3,
    dy: 2e-3,
    k,
    rhoCp: 2.5e6,
    bc: {
      south: { type: "robin", h: 200, Tinf: 360 },
      north: { type: "robin", h: 8, Tinf: 280 },
      west: { type: "neumann", qIn: 3000 },
    },
  });
  return {
    name: "Zweischichtwand Robin (y) + Neumann",
    problem,
    T0: new Float64Array(nx * ny).fill(300),
    dTmax: 80,
    tRef: 293.15,
  };
}

/** Fourier-Mode sin·sin mit Dirichlet 0 °C-Abstand auf allen Seiten (Amplitude 10 K um 300 K). */
function fourierMode(): Scenario {
  const nx = 48;
  const ny = 32;
  const problem = createProblem({
    nx,
    ny,
    dx: 1e-3,
    dy: 1.5e-3,
    k: 200,
    rhoCp: 2.4e6,
    bc: {
      west: { type: "dirichlet", T: 300 },
      east: { type: "dirichlet", T: 300 },
      south: { type: "dirichlet", T: 300 },
      north: { type: "dirichlet", T: 300 },
    },
  });
  const T0 = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      T0[j * nx + i] = 300 + 10 * Math.sin((Math.PI * (i + 0.5)) / nx) * Math.sin((Math.PI * (j + 0.5)) / ny);
    }
  }
  return { name: "Fourier-Mode", problem, T0, dTmax: 10, tRef: 300 };
}

/** Temperatursprung am Westrand (erf-Fall), langes Gebiet. */
function erfJump(): Scenario {
  const nx = 200;
  const ny = 4;
  const problem = createProblem({
    nx,
    ny,
    dx: 5e-4,
    dy: 5e-4,
    k: 15,
    rhoCp: 3.9e6,
    bc: { west: { type: "dirichlet", T: 373.15 } },
  });
  return {
    name: "Halbunendlicher Körper (erf)",
    problem,
    T0: new Float64Array(nx * ny).fill(293.15),
    dTmax: 80,
    tRef: 293.15,
  };
}

/** MMS-artig: glattes variables k, Quelle, gemischte Ränder. */
function mms(): Scenario {
  const n = 32;
  const h = 1 / n;
  const k = new Float64Array(n * n);
  const q = new Float64Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * h;
      const y = (j + 0.5) * h;
      k[j * n + i] = 2 + Math.sin(Math.PI * x) * Math.cos(Math.PI * y);
      q[j * n + i] = 40 * Math.sin(Math.PI * x) * Math.sin(Math.PI * y);
    }
  }
  const problem = createProblem({
    nx: n,
    ny: n,
    dx: h,
    dy: h,
    k,
    rhoCp: 1e3,
    q,
    bc: {
      west: { type: "dirichlet", T: 290 },
      south: { type: "dirichlet", T: 290 },
      east: { type: "robin", h: 3, Tinf: 300 },
      north: { type: "neumann", qIn: 5 },
    },
  });
  return {
    name: "MMS (variables k, Quelle, gemischt)",
    problem,
    T0: new Float64Array(n * n).fill(290),
    dTmax: 20,
    tRef: 293.15,
  };
}

/** Wand mit fester Zellspalte (Körper fester Temperatur) und Robin-Rand. */
function fixedColumn(): Scenario {
  const nx = 24;
  const ny = 10;
  const fixed = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) fixed[j * nx + 3] = 1;
  const problem = createProblem({
    nx,
    ny,
    dx: 1e-3,
    dy: 1e-3,
    k: 5,
    rhoCp: 2e6,
    fixed,
    fixedT: 350,
    bc: { east: { type: "robin", h: 500, Tinf: 290 } },
  });
  return { name: "feste Zellspalte", problem, T0: new Float64Array(nx * ny).fill(300), dTmax: 60, tRef: 300 };
}

/** Zwei sich berührende Körper (Task_04, 7.5), adiabat. */
export function twoBodies(): Scenario {
  const nx = 40;
  const ny = 20;
  const k = Float64Array.from({ length: nx * ny }, (_, p) => (p % nx < 20 ? 50 : 0.5));
  const rhoCp = Float64Array.from({ length: nx * ny }, (_, p) => (p % nx < 20 ? 3.6e6 : 1.5e6));
  const problem = createProblem({ nx, ny, dx: 5e-5, dy: 5e-5, k, rhoCp });
  const T0 = Float64Array.from({ length: nx * ny }, (_, p) => (p % nx < 20 ? 353.15 : 293.15));
  return { name: "zwei Körper", problem, T0, dTmax: 60, tRef: 293.15 };
}

export function task04Scenarios(): Scenario[] {
  return [twoLayerWall(), wallRobinNeumann(), fourierMode(), erfJump(), mms(), fixedColumn(), twoBodies()];
}

/** Alle Randarten, feste Zellen, Quellen, heterogene Stoffwerte (Bilanztest). */
export function balanceScenario(): Scenario {
  const nx = 64;
  const ny = 48;
  const n = nx * ny;
  const r = rng(11);
  const fixed = new Uint8Array(n);
  for (let j = 20; j < 26; j++) for (let i = 30; i < 34; i++) fixed[j * nx + i] = 1;
  const problem = createProblem({
    nx,
    ny,
    dx: 1e-3,
    dy: 1e-3,
    k: Float64Array.from({ length: n }, () => 0.5 + r() * 50),
    rhoCp: Float64Array.from({ length: n }, () => 1e6 + r() * 2e6),
    q: Float64Array.from({ length: n }, (_, p) => (p % nx < 10 ? 2e5 : 0)),
    fixed,
    fixedT: 340,
    bc: {
      west: { type: "dirichlet", T: 280 },
      east: { type: "robin", h: 50, Tinf: 310 },
      south: { type: "neumann", qIn: 4000 },
      north: { type: "adiabatic" },
    },
  });
  const T0 = Float64Array.from({ length: n }, (_, p) => (fixed[p] ? 340 : 295 + r() * 10));
  return { name: "Bilanz", problem, T0, dTmax: 60, tRef: 300 };
}

/** Kupferstreifen in Luft mit Temperatursprung quer zur Materialgrenze (Monotonie). */
export function copperAir(): Scenario {
  const nx = 64;
  const ny = 64;
  const k = new Float64Array(nx * ny);
  const rhoCp = new Float64Array(nx * ny);
  const T0 = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const cu = i >= 18 && i < 46 && j >= 28 && j < 36;
      k[j * nx + i] = cu ? 401 : 0.026;
      rhoCp[j * nx + i] = cu ? 3.45e6 : 1200;
      T0[j * nx + i] = i < 32 ? 343.15 : 293.15;
    }
  }
  const problem = createProblem({ nx, ny, dx: 1e-3, dy: 1e-3, k, rhoCp });
  return { name: "Kupfer/Luft", problem, T0, dTmax: 50, tRef: 293.15 };
}

/** Max-Abweichung zweier Felder. */
export function maxDiff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let m = 0;
  for (let k = 0; k < a.length; k++) m = Math.max(m, Math.abs((a[k] as number) - (b[k] as number)));
  return m;
}

export { rng };
