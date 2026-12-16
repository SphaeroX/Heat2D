// Task_62: Galerie-Beispiel „Stoßlüften im Winter“ kopflos auf der GPU (Browser-Test, Aufarbeitung Task_59, 7.8 und 9).
// Szene über den Szenenpfad wie in der App (Markierung + Feuchte mit Auftrieb), Druck wie im Modus „Genau“.
// Ausgewertet wird die frühe Phase: Anteil Außenluft im Raum (1 − Markierungsmittel), Austauschstrom durch die
// Öffnung (Zustrom an der Fläche in Wandmitte), relative Feuchte der Mischluft und Schranken des Feuchtefelds.

import stosslueften from "../core/scene/examples/stosslueften-winter.json?raw";
import { parseScene } from "../core/scene/serialize";
import type { SceneDocument } from "../core/scene/types";
import { flowProblemFromScene } from "../sim/flow-scene";
import { GpuConvection } from "../sim/gpu/convection";
import { GpuFlowSolver } from "../sim/gpu/flow";
import { GpuHeatSolver } from "../sim/gpu/heat-solver";
import type { GpuScalarSpec } from "../sim/gpu/scalar";
import { BETA_Q, relativeHumidity, specificHumidity } from "../sim/humidity";
import { MODES } from "../sim/modes";
import { assembleProblem } from "../sim/raster/assemble";
import { humidityBuoyancyRatio, humidityField, humiditySettings } from "../sim/raster/humidity";
import { markerField, markerSettings } from "../sim/raster/marker";
import { rasterizeScene } from "../sim/raster/raster-cpu";
import { COUPLED_DT_FACTOR, GRAVITY } from "../sim/ref/convection";
import { uIndex } from "../sim/ref/flow";

/** Maße der Szene (Aufarbeitung 9), m */
export const AIRING = {
  /** Raum (Luftmasse) */
  room: { x0: 2.4, x1: 6.4, y0: 0.2, y1: 2.7 },
  /** Öffnung in der Außenwand und Lage der Messfläche (Wandmitte) */
  opening: { y0: 1.1, y1: 2.3, x: 2.25 },
  outsideWidth: 2.1,
  tRoom: 294.15,
  phiRoom: 0.5,
} as const;

export interface AiringSample {
  t: number;
  /** Anteil Außenluft im Raum (1 − Markierungsmittel) */
  outside: number;
  /** Zustrom durch die Öffnung, m²/s je Meter Tiefe */
  qIn: number;
}

export interface AiringResult {
  samples: AiringSample[];
  /** Zustrom bezogen auf √(g′₀H³): größter Wert und Mittel über 1…5 s */
  qStarMax5: number;
  qStarMean5: number;
  /** größte relative Feuchte der Mischluft im Raum (Mittel von T und q) */
  phiMax: number;
  /** Schranken des Feuchtefelds w = q − q_b (Fluidzellen) und w des Raums zu Beginn */
  wMin: number;
  wMax: number;
  wRoom: number;
  /** Schranken der Markierung (Fluidzellen) */
  cMin: number;
  cMax: number;
  /** √(g′₀H³) mit virtueller Temperatur (Feuchteauftrieb), m²/s */
  qScale: number;
}

/**
 * Szene des Beispiels, optional mit breiterer Außenzone (alles um `extra` m nach rechts, Gitterweite gleich).
 */
export function airingScene(extra = 0): SceneDocument {
  const doc = parseScene(stosslueften);
  if (extra === 0) return doc;
  const h = doc.domain.width / doc.grid.nx;
  const width = doc.domain.width + extra;
  return {
    ...doc,
    domain: { ...doc.domain, width },
    grid: { ...doc.grid, nx: Math.round(width / h) },
    shapes: doc.shapes.map((s) => ({ ...s, transform: { ...s.transform, x: s.transform.x + extra } })),
    sensors: (doc.sensors ?? []).map((s) => ({ ...s, x: s.x + extra })),
  };
}

export async function runAiringGpu(
  device: GPUDevice,
  opts: { tEnd: number; extra?: number; nx?: number; ny?: number; sampleSteps?: number },
): Promise<AiringResult> {
  const extra = opts.extra ?? 0;
  let doc = airingScene(extra);
  if (opts.nx !== undefined && opts.ny !== undefined) doc = { ...doc, grid: { nx: opts.nx, ny: opts.ny } };
  const { nx, ny } = doc.grid;
  const hx = doc.domain.width / nx;
  const hy = doc.domain.height / ny;
  const fields = rasterizeScene(doc);
  const a = assembleProblem(doc, fields);
  const fp = flowProblemFromScene(doc, fields);
  const hs = humiditySettings(doc);
  const ms = markerSettings(doc);
  if (!fp || !hs || !ms) throw new Error("Stoßlüften: Strömung, Feuchte oder Markierung fehlt");
  const air = doc.materials["air-dry"];
  if (!air?.beta) throw new Error("Stoßlüften: Luft ohne β");
  const heat = GpuHeatSolver.create(device, a.problem, { tRef: a.tRef });
  heat.setTemperature(a.T0);
  const flow = GpuFlowSolver.create(device, fp);
  const m = MODES.accurate.flow;
  flow.setTimeControl({ cfl: m.cfl, dtMax: COUPLED_DT_FACTOR * heat.dtPos });
  flow.setPressureSolver({ tol: m.pressureTol, iterations: m.pressureIterations });
  const conv = GpuConvection.create(device, heat, flow, {
    cf: air.rho * air.cp,
    gBeta: GRAVITY * air.beta,
    tb: doc.initialTemperature,
  });
  const mw = markerField(doc, fields);
  const hw = humidityField(doc, fields);
  if (!mw || !hw) throw new Error("Stoßlüften: Anfangsfelder fehlen");
  const r = humidityBuoyancyRatio(hs, air.beta);
  const specs: GpuScalarSpec[] = [
    { w: mw, D: ms.diffusivity, win: 0 },
    { w: hw, D: hs.diffusivity, win: 0, buoyancy: r },
  ];
  conv.setScalars(specs);
  const sc = conv.scalars;
  if (!sc) throw new Error("Stoßlüften: keine Skalare");

  const R = {
    x0: AIRING.room.x0 + extra,
    x1: AIRING.room.x1 + extra,
    y0: AIRING.room.y0,
    y1: AIRING.room.y1,
  };
  const roomCells: number[] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * hx;
      const y = (j + 0.5) * hy;
      if (x > R.x0 && x < R.x1 && y > R.y0 && y < R.y1) roomCells.push(j * nx + i);
    }
  const iFace = Math.round((AIRING.opening.x + extra) / hx);
  const j0 = Math.round(AIRING.opening.y0 / hy);
  const j1 = Math.round(AIRING.opening.y1 / hy);
  const H = AIRING.opening.y1 - AIRING.opening.y0;
  const qRoom = specificHumidity(AIRING.tRoom, AIRING.phiRoom, hs.pressure);
  const dTv = AIRING.tRoom - doc.initialTemperature + (r !== 0 ? (BETA_Q / air.beta) * (qRoom - hs.qb) : 0);
  const qScale = Math.sqrt(GRAVITY * air.beta * dTv * H ** 3);

  const samples: AiringSample[] = [];
  let phiMax = 0;
  let wMin = Infinity;
  let wMax = -Infinity;
  let cMin = Infinity;
  let cMax = -Infinity;
  const sampleSteps = opts.sampleSteps ?? 16;
  try {
    for (;;) {
      conv.step(sampleSteps);
      const clock = await flow.readClock();
      if (clock.failed) throw new Error("Stoßlüften: NaN-Sperre");
      const [c, w, T, st] = await Promise.all([
        sc.read(0),
        sc.read(1),
        heat.readTemperature(),
        flow.readState(),
      ]);
      let cm = 0;
      let wm = 0;
      let tm = 0;
      for (const p of roomCells) {
        cm += c[p] as number;
        wm += w[p] as number;
        tm += T[p] as number;
      }
      const n = roomCells.length;
      for (let p = 0; p < w.length; p++) {
        const v = w[p] as number;
        const m = c[p] as number;
        if (v < -1e29) continue; // ohne Fluid
        if (v < wMin) wMin = v;
        if (v > wMax) wMax = v;
        if (m < cMin) cMin = m;
        if (m > cMax) cMax = m;
      }
      let qIn = 0;
      for (let j = j0; j < j1; j++) qIn += Math.max(0, st.u[uIndex(nx, iFace, j)] as number) * hy;
      phiMax = Math.max(phiMax, relativeHumidity(tm / n, hs.qb + wm / n, hs.pressure));
      samples.push({ t: clock.time, outside: 1 - cm / n, qIn });
      if (clock.time >= opts.tEnd) break;
    }
  } finally {
    conv.destroy();
    flow.destroy();
    heat.destroy();
  }
  const early = samples.filter((s) => s.t <= 5);
  const mid = early.filter((s) => s.t >= 1);
  return {
    samples,
    qStarMax5: Math.max(...early.map((s) => s.qIn)) / qScale,
    qStarMean5: mid.reduce((acc, s) => acc + s.qIn, 0) / Math.max(1, mid.length) / qScale,
    phiMax,
    wMin,
    wMax,
    cMin,
    cMax,
    wRoom: qRoom - hs.qb,
    qScale,
  };
}
