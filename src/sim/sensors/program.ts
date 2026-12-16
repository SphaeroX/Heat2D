// Sensorauswertung (Task_09): Übersetzung der Sensoren in ein Programm in Zellkoordinaten und die
// f64-Referenzauswertung. Die GPU (`src/sim/gpu/sensors.wgsl`) wertet dasselbe Programm in f32 aus –
// Formeln hier und dort identisch halten. Schema: docs/research/Task_04-referenzloeser-waermeleitung.md,
// Abschnitt 3 (Flächenleitwerte, Randtripel). Kein DOM.
//
// - Thermometer: bilineare Interpolation der Zellmittelpunktwerte (außerhalb der Hülle der Mittelpunkte
//   auf den Randwert geklemmt) – exakt für lineare Felder.
// - Wärmestrom: Mittelpunktregel mit M Stützstellen entlang der Linie; an jeder Stützstelle q_x und q_y
//   bilinear aus den Flächenflüssen des FV-Schemas (innere Flächen G·ΔT/ℓ, Randflächen A(Tb − T_P) + B).
//   Im stationären Zustand ist der Flächenfluss einer 1D-Wand überall gleich → Linie misst ihn exakt.
//   Stützstellen außerhalb des Gebiets zählen nicht.
//   Seit Task_37 mit allen Übertragungsarten (Aufarbeitung docs/research/Task_37-waermestrom-alle-arten.md):
//   Wert = Leitung + Enthalpiestrom + Strahlung, die Anteile stehen in `parts` (`sensorParts`).
//   Enthalpiestrom: dieselbe Mittelpunktregel auf den advektiven Flächenflüssen ρc_p F (T_Fläche − T_ref)
//   des Schemas (`advectiveFaceFlux`, MUSCL); Strahlung: Σ der Nettoaustausche ℓ_i F_ij (J_i − J_j) aller Paare
//   von Flächenstücken, deren Verbindungsstrecke (Mittelpunkte) die Linie kreuzt – als Gewichte je Stück
//   (`rad`), Wert = Σ w_i J_i. Ein geschlossener Linienzug misst damit exakt die Zellbilanz des Schemas.
// - Bereichsmittel: Σ w_p T_p / Σ w_p mit dem Überlappungsanteil w_p jeder Zelle mit dem Rechteck.
// - Anemometer (Task_15): u und v je bilinear auf ihrem MAC-Gitter (u an x-Flächen, v an y-Flächen),
//   Betrag √(u² + v²) in m/s und Richtung atan2(v, u) (Zusatzwert `aux`); ohne Strömungsfeld 0.
// - Markierungs-Mittel (Task_60): wie Bereichsmittel auf dem Markierungsanteil, Zellen ohne Fluid (NaN) zählen nicht.
// - Volumenstrom (Task_59): Mittelpunktregel wie beim Wärmestrom auf der bilinear interpolierten Geschwindigkeit
//   (`velocityAt` = Interpolation der Flächenwerte wie `qx_at`/`qy_at`); Q = Σ u·n ds in m²/s, Zusatzwert
//   Q⁺ = Σ max(u·n, 0) ds. Eine Linie auf einer Zellfläche über ganze Zellen misst Σ u_f Δy exakt.

import type { SensorGeometry } from "../../core/scene/types";
import { dewPoint, mixingRatio, relativeHumidity } from "../humidity";
import type { Inflow } from "../inflow";
import type { RadiationModel } from "../radiation/model";
import type { Coefficients } from "../ref/coefficients";
import { advectiveFaceFlux } from "../ref/convection";
import type { Grid } from "../ref/problem";

/** Sensor-Geometrie ohne ID/Name (auch für Hilfsfühler wie „T unter dem Zeiger“). */
export type SensorSpec = SensorGeometry;

export const SENSOR_KIND = {
  thermometer: 0,
  heatFlux: 1,
  areaMean: 2,
  anemometer: 3,
  volumeFlow: 4,
  markerMean: 5,
  hygrometer: 6,
} as const;

/** Messgröße des Hygrometers als Zahl (params[o + 4]): 0 rel. Feuchte, 1 Wasserbeladung, 2 Taupunkt */
export const HYGRO_MEASURE = { relative: 0, mixingRatio: 1, dewPoint: 2 } as const;

/** Hygrometerwert aus mittlerer Temperatur (K) und mittlerer spezifischer Feuchte q (Task_61) */
export function hygrometerValue(measure: number, T: number, q: number, pressure: number): number {
  if (!Number.isFinite(T) || !Number.isFinite(q)) return Number.NaN;
  if (measure === HYGRO_MEASURE.mixingRatio) return mixingRatio(q);
  if (measure === HYGRO_MEASURE.dewPoint) return dewPoint(q, pressure);
  return relativeHumidity(T, q, pressure);
}
/** Gleitkommaparameter je Sensor (GPU-Struktur: 4 × u32 + 8 × f32 = 48 Byte). */
export const SENSOR_PARAMS = 8;
/** Höchstzahl Stützstellen einer Wärmestromlinie. */
export const MAX_FLUX_SAMPLES = 8192;

export interface SensorProgram {
  grid: Grid;
  count: number;
  /** Typcode je Sensor */
  kinds: Uint32Array;
  /** Stützstellen (Wärmestrom), sonst 0 */
  samples: Uint32Array;
  /** SENSOR_PARAMS Werte je Sensor, Zellkoordinaten (x/dx, y/dy) bzw. SI */
  params: Float64Array;
  /**
   * Strahlungsgewichte der Wärmestromsensoren (Task_37, nur mit Strahlungsmodell): Einträge von Sensor k in
   * [start[k], start[k+1]), je Flächenstück `patch` das Gewicht `weight` in m (Anteil = Σ weight·J).
   */
  rad?: RadiationWeights;
}

export interface RadiationWeights {
  start: Uint32Array;
  patch: Uint32Array;
  weight: Float64Array;
}

const radCache = new WeakMap<RadiationModel, Map<string, Map<number, number>>>();

/**
 * Gewichte w_i einer Linie A→B mit Normale n: für jedes Paar (i, j) mit Austausch e = ℓ_i F_ij, dessen
 * Verbindungsstrecke der Mittelpunkte die Linie kreuzt, w_i += σ e, w_j −= σ e mit σ = sign((P_j − P_i)·n).
 * Kreuzen heißt: Mittelpunkte auf verschiedenen Seiten der Linie und Linienenden auf verschiedenen Seiten der
 * Verbindungsgeraden, jeweils mit der Regel „Kreuzprodukt > 0“ → geschlossene Linienzüge zählen jedes Paar
 * genau einmal, auch durch eine Ecke.
 */
export function radiationLineWeights(
  model: RadiationModel,
  a: [number, number],
  b: [number, number],
  n: [number, number],
): Map<number, number> {
  const key = `${a}|${b}|${n}`;
  let cache = radCache.get(model);
  if (!cache) {
    cache = new Map();
    radCache.set(model, cache);
  }
  const hit = cache.get(key);
  if (hit) return hit;
  const w = new Map<number, number>();
  const { vf, patches } = model;
  const mx = Float64Array.from(patches, (p) => 0.5 * (p.x0 + p.x1));
  const my = Float64Array.from(patches, (p) => 0.5 * (p.y0 + p.y1));
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const side = Uint8Array.from(patches, (_, i) =>
    ex * ((my[i] as number) - a[1]) - ey * ((mx[i] as number) - a[0]) > 0 ? 1 : 0,
  );
  for (let i = 0; i < vf.n; i++) {
    for (let k = (vf.rowPtr[i] as number) + 1; k < (vf.rowPtr[i + 1] as number); k++) {
      const j = vf.col[k] as number;
      if (j <= i || side[i] === side[j]) continue;
      const e = vf.exchange[k] as number;
      if (e === 0) continue;
      const px = mx[i] as number;
      const py = my[i] as number;
      const dx = (mx[j] as number) - px;
      const dy = (my[j] as number) - py;
      // Enden der Linie auf verschiedenen Seiten der Verbindungsgeraden (gleiche Regel „> 0“ für jede Ecke →
      // ein Paar durch eine Ecke eines Linienzugs zählt genau einmal)
      const sa = dx * (a[1] - py) - dy * (a[0] - px) > 0;
      const sb = dx * (b[1] - py) - dy * (b[0] - px) > 0;
      if (sa === sb) continue;
      const sg = dx * n[0] + dy * n[1] > 0 ? e : -e;
      w.set(i, (w.get(i) ?? 0) + sg);
      w.set(j, (w.get(j) ?? 0) - sg);
    }
  }
  cache.set(key, w);
  return w;
}

/** Stützstellen einer Linie der Länge L: zwei je kleinster Zellweite (mindestens 1). */
export function fluxSamples(length: number, grid: Grid): number {
  const m = Math.ceil((2 * length) / Math.min(grid.dx, grid.dy));
  return Math.max(1, Math.min(MAX_FLUX_SAMPLES, m));
}

export function compileSensors(
  sensors: readonly SensorSpec[],
  grid: Grid,
  model?: RadiationModel | null,
): SensorProgram {
  const n = sensors.length;
  const kinds = new Uint32Array(n);
  const samples = new Uint32Array(n);
  const params = new Float64Array(n * SENSOR_PARAMS);
  const { dx, dy } = grid;
  sensors.forEach((s, k) => {
    const o = k * SENSOR_PARAMS;
    kinds[k] = SENSOR_KIND[s.kind];
    switch (s.kind) {
      case "thermometer":
      case "anemometer":
        params[o] = s.x / dx;
        params[o + 1] = s.y / dy;
        break;
      case "heatFlux":
      case "volumeFlow": {
        // Normale n = (cos a, sin a); Linie in Richtung t = (−sin a, cos a)
        const nX = Math.cos(s.angle);
        const nY = Math.sin(s.angle);
        const h = s.length / 2;
        const m = fluxSamples(s.length, grid);
        samples[k] = m;
        params[o] = (s.x + nY * h) / dx;
        params[o + 1] = (s.y - nX * h) / dy;
        params[o + 2] = (s.x - nY * h) / dx;
        params[o + 3] = (s.y + nX * h) / dy;
        params[o + 4] = nX;
        params[o + 5] = nY;
        params[o + 6] = s.length / m; // ds, m
        break;
      }
      case "areaMean":
      case "markerMean":
      case "hygrometer":
        params[o] = (s.x - s.width / 2) / dx;
        params[o + 1] = (s.y - s.height / 2) / dy;
        params[o + 2] = (s.x + s.width / 2) / dx;
        params[o + 3] = (s.y + s.height / 2) / dy;
        if (s.kind === "hygrometer") params[o + 4] = HYGRO_MEASURE[s.measure ?? "relative"];
        break;
    }
  });
  const prog: SensorProgram = { grid, count: n, kinds, samples, params };
  if (model && model.nx === grid.nx && model.ny === grid.ny) {
    const start = new Uint32Array(n + 1);
    const patch: number[] = [];
    const weight: number[] = [];
    sensors.forEach((s, k) => {
      if (s.kind === "heatFlux") {
        // Enden in m wie oben, ohne Umweg über Zellkoordinaten (Ecken geschlossener Linienzüge bleiben exakt)
        const nX = Math.cos(s.angle);
        const nY = Math.sin(s.angle);
        const h = s.length / 2;
        const w = radiationLineWeights(
          model,
          [s.x + nY * h, s.y - nX * h],
          [s.x - nY * h, s.y + nX * h],
          [nX, nY],
        );
        for (const [i, v] of w) {
          if (v === 0) continue;
          patch.push(i);
          weight.push(v);
        }
      }
      start[k + 1] = patch.length;
    });
    prog.rad = { start, patch: Uint32Array.from(patch), weight: Float64Array.from(weight) };
  }
  return prog;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Bilineare Interpolation eines Zellfelds an (u, v) in Zellmittelpunkt-Koordinaten (Zelle i ↔ u = i). */
function bilinearCells(f: (i: number, j: number) => number, nx: number, ny: number, u: number, v: number) {
  const i0 = clamp(Math.floor(u), 0, nx - 1);
  const j0 = clamp(Math.floor(v), 0, ny - 1);
  const i1 = Math.min(i0 + 1, nx - 1);
  const j1 = Math.min(j0 + 1, ny - 1);
  const tx = clamp(u - i0, 0, 1);
  const ty = clamp(v - j0, 0, 1);
  const a = f(i0, j0) + tx * (f(i1, j0) - f(i0, j0));
  const b = f(i0, j1) + tx * (f(i1, j1) - f(i0, j1));
  return a + ty * (b - a);
}

/**
 * Wärmestromdichte (W/m²) an beliebigen Punkten (fx, fy) in Zellkoordinaten aus den Flächenflüssen des
 * Schemas, bilinear wie in `qx_at`/`qy_at` der GPU (`src/sim/gpu/face-flux.wgsl`). Grundlage der
 * Wärmestromsensoren und der Pfeile im CPU-Modus (Task_12).
 */
export function fluxSampler(
  c: Coefficients,
  T: ArrayLike<number>,
): {
  qxAt: (fx: number, fy: number) => number;
  qyAt: (fx: number, fy: number) => number;
  cellT: (i: number, j: number) => number;
} {
  const { nx, ny, dx, dy } = c.grid;
  const cellT = (i: number, j: number) => T[j * nx + i] as number;
  const qb = (side: "west" | "east" | "south" | "north", s: number, p: number) => {
    const sc = c.sides[side];
    return (sc.A[s] as number) * ((sc.Tb[s] as number) - (T[p] as number)) + (sc.B[s] as number);
  };
  /** q_x an der x-Fläche i (0…nx) in Zeile j, W/m² */
  const qxFace = (i: number, j: number) => {
    if (i === 0) return qb("west", j, j * nx) / dy;
    if (i === nx) return -qb("east", j, j * nx + nx - 1) / dy;
    return ((c.gx[j * (nx - 1) + i - 1] as number) * (cellT(i - 1, j) - cellT(i, j))) / dy;
  };
  /** q_y an der y-Fläche j (0…ny) in Spalte i, W/m² */
  const qyFace = (i: number, j: number) => {
    if (j === 0) return qb("south", i, i) / dx;
    if (j === ny) return -qb("north", i, (ny - 1) * nx + i) / dx;
    return ((c.gy[(j - 1) * nx + i] as number) * (cellT(i, j - 1) - cellT(i, j))) / dx;
  };
  const { xAt: qxAt, yAt: qyAt } = faceInterpolator(nx, ny, qxFace, qyFace);
  return { qxAt, qyAt, cellT };
}

/**
 * Bilineare Interpolation von Flächengrößen (x-Flächen i = 0…nx in Zeile j, y-Flächen j = 0…ny in Spalte i)
 * an (fx, fy) in Zellkoordinaten – wie `qx_at`/`qy_at` der GPU.
 */
function faceInterpolator(
  nx: number,
  ny: number,
  xFace: (i: number, j: number) => number,
  yFace: (i: number, j: number) => number,
): { xAt: (fx: number, fy: number) => number; yAt: (fx: number, fy: number) => number } {
  const qxFace = xFace;
  const qyFace = yFace;
  const lerp = (a: number, b: number, t: number) => a + t * (b - a);
  const qxAt = (fx: number, fy: number) => {
    const i0 = clamp(Math.floor(fx), 0, nx - 1);
    const tx = clamp(fx - i0, 0, 1);
    const v = fy - 0.5;
    const j0 = clamp(Math.floor(v), 0, ny - 1);
    const j1 = Math.min(j0 + 1, ny - 1);
    const ty = clamp(v - j0, 0, 1);
    return lerp(
      lerp(qxFace(i0, j0), qxFace(i0 + 1, j0), tx),
      lerp(qxFace(i0, j1), qxFace(i0 + 1, j1), tx),
      ty,
    );
  };
  const qyAt = (fx: number, fy: number) => {
    const j0 = clamp(Math.floor(fy), 0, ny - 1);
    const ty = clamp(fy - j0, 0, 1);
    const u = fx - 0.5;
    const i0 = clamp(Math.floor(u), 0, nx - 1);
    const i1 = Math.min(i0 + 1, nx - 1);
    const tx = clamp(u - i0, 0, 1);
    return lerp(
      lerp(qyFace(i0, j0), qyFace(i1, j0), tx),
      lerp(qyFace(i0, j0 + 1), qyFace(i1, j0 + 1), tx),
      ty,
    );
  };
  return { xAt: qxAt, yAt: qyAt };
}

/**
 * Sensorwerte mit Zusatzwert je Sensor (Anemometer: Richtung in rad, sonst NaN) und – seit Task_37 – den
 * Anteilen der Wärmestromsensoren (je Sensor 3 Werte: Leitung, Enthalpiestrom, Strahlung in W/m; sonst NaN).
 */
export type SensorValues = Float64Array & { aux?: Float64Array; parts?: Float64Array };

/** Zusatzanteile der Wärmestromsensoren (Task_37). */
export interface FluxExtras {
  /**
   * Enthalpiestrom: Volumenströme je MAC-Fläche (m²/s, `faceFluxes`), ρc_p des Fluids, Temperatur
   * einströmenden Fluids und Bezugstemperatur T_ref (K).
   */
  advection?: { fu: ArrayLike<number>; fv: ArrayLike<number>; cf: number; tin: Inflow; tRef: number };
  /** Radiosität J je Flächenstück des Strahlungsmodells, mit dem das Programm übersetzt wurde (W/m²) */
  radiosity?: ArrayLike<number>;
  /** Markierungsanteil c je Zelle (Task_60); NaN in Zellen ohne Fluid */
  marker?: ArrayLike<number>;
  /** Feuchte (Task_61): w = q − q_b je Zelle (NaN ohne Fluid), q_b und Gesamtdruck in Pa */
  humidity?: { w: ArrayLike<number>; qb: number; pressure: number };
}

/** Anteile der Wärmestromsensoren je Sensor (NaN bei anderen Sensoren); undefined ohne Anteile. */
export function sensorParts(
  values: Float64Array,
): { conduction: Float64Array; advection: Float64Array; radiation: Float64Array } | undefined {
  const p = (values as SensorValues).parts;
  if (!p) return undefined;
  const n = p.length / 3;
  const pick = (d: number) => Float64Array.from({ length: n }, (_, k) => p[3 * k + d] as number);
  return { conduction: pick(0), advection: pick(1), radiation: pick(2) };
}

/** Richtungen der Anemometer (rad, gegen +x) eines Auswertungsergebnisses; undefined ohne Zusatzwerte. */
export function sensorDirections(values: Float64Array): Float64Array | undefined {
  return (values as SensorValues).aux;
}

/** Geschwindigkeit (u, v) am Punkt (fx, fy) in Zellkoordinaten, bilinear auf dem MAC-Gitter. */
export function velocityAt(
  nx: number,
  ny: number,
  u: ArrayLike<number>,
  v: ArrayLike<number>,
  fx: number,
  fy: number,
): [number, number] {
  const ui = (i: number, j: number) => u[j * (nx + 1) + i] as number;
  const vi = (i: number, j: number) => v[j * nx + i] as number;
  // u-Gitter: (nx + 1) × ny Knoten bei (i, j + ½)
  const a = clamp(fx, 0, nx);
  const i0 = Math.min(Math.floor(a), nx - 1);
  const tx = a - i0;
  const b = clamp(fy - 0.5, 0, ny - 1);
  const j0 = Math.min(Math.floor(b), Math.max(0, ny - 2));
  const j1 = Math.min(j0 + 1, ny - 1);
  const ty = j1 > j0 ? b - j0 : 0;
  const uu =
    (1 - ty) * ((1 - tx) * ui(i0, j0) + tx * ui(i0 + 1, j0)) +
    ty * ((1 - tx) * ui(i0, j1) + tx * ui(i0 + 1, j1));
  // v-Gitter: nx × (ny + 1) Knoten bei (i + ½, j)
  const c2 = clamp(fx - 0.5, 0, nx - 1);
  const k0 = Math.min(Math.floor(c2), Math.max(0, nx - 2));
  const k1 = Math.min(k0 + 1, nx - 1);
  const sx = k1 > k0 ? c2 - k0 : 0;
  const d = clamp(fy, 0, ny);
  const l0 = Math.min(Math.floor(d), ny - 1);
  const sy = d - l0;
  const vv =
    (1 - sy) * ((1 - sx) * vi(k0, l0) + sx * vi(k1, l0)) +
    sy * ((1 - sx) * vi(k0, l0 + 1) + sx * vi(k1, l0 + 1));
  return [uu, vv];
}

/**
 * Wertet das Programm auf dem f64-Feld T (K) aus. Rückgabe je Sensor: Thermometer und Bereichsmittel
 * in K, Wärmestrom in W/m (je Meter Tiefe, positiv in Richtung der Normalen), Anemometer in m/s (Richtung
 * als `aux`, siehe `sensorDirections`); NaN, wenn nichts im Gebiet liegt. `vel`: MAC-Geschwindigkeiten
 * (ohne: ruhendes Fluid).
 */
export function evaluateSensorsCpu(
  prog: SensorProgram,
  c: Coefficients,
  T: ArrayLike<number>,
  vel?: { u: ArrayLike<number>; v: ArrayLike<number> },
  extras?: FluxExtras,
): SensorValues {
  const { nx, ny, dx, dy } = c.grid;
  const out: SensorValues = new Float64Array(prog.count);
  const aux = new Float64Array(prog.count).fill(Number.NaN);
  out.aux = aux;
  const parts = new Float64Array(3 * prog.count).fill(Number.NaN);
  out.parts = parts;
  const { qxAt, qyAt, cellT } = fluxSampler(c, T);
  const ad = extras?.advection;
  let adv: { xAt: (fx: number, fy: number) => number; yAt: (fx: number, fy: number) => number } | null = null;
  if (ad) {
    const { hx, hy } = advectiveFaceFlux(nx, ny, T, ad.fu, ad.fv, ad.cf, ad.tin);
    const shift = ad.cf * ad.tRef;
    adv = faceInterpolator(
      nx,
      ny,
      (i, j) => (hx(i, j) - shift * (ad.fu[j * (nx + 1) + i] as number)) / dy,
      (i, j) => (hy(i, j) - shift * (ad.fv[j * nx + i] as number)) / dx,
    );
  }
  const J = extras?.radiosity;
  for (let k = 0; k < prog.count; k++) {
    const o = k * SENSOR_PARAMS;
    const p = prog.params;
    switch (prog.kinds[k]) {
      case SENSOR_KIND.thermometer:
        out[k] = bilinearCells(cellT, nx, ny, (p[o] as number) - 0.5, (p[o + 1] as number) - 0.5);
        break;
      case SENSOR_KIND.anemometer: {
        if (!vel) {
          out[k] = 0;
          aux[k] = 0;
          break;
        }
        const [uu, vv] = velocityAt(nx, ny, vel.u, vel.v, p[o] as number, p[o + 1] as number);
        out[k] = Math.hypot(uu, vv);
        aux[k] = Math.atan2(vv, uu);
        break;
      }
      case SENSOR_KIND.heatFlux: {
        const m = prog.samples[k] as number;
        const [ax, ay, bx, by, nX, nY, ds] = [0, 1, 2, 3, 4, 5, 6].map((d) => p[o + d] as number) as [
          number,
          number,
          number,
          number,
          number,
          number,
          number,
        ];
        let sum = 0;
        let sumA = 0;
        let inside = 0;
        for (let s = 0; s < m; s++) {
          const t = (s + 0.5) / m;
          const fx = ax + t * (bx - ax);
          const fy = ay + t * (by - ay);
          if (fx < 0 || fx > nx || fy < 0 || fy > ny) continue;
          sum += qxAt(fx, fy) * nX + qyAt(fx, fy) * nY;
          if (adv) sumA += adv.xAt(fx, fy) * nX + adv.yAt(fx, fy) * nY;
          inside++;
        }
        let rad = 0;
        const rw = prog.rad;
        if (rw && J)
          for (let e = rw.start[k] as number; e < (rw.start[k + 1] as number); e++)
            rad += (rw.weight[e] as number) * (J[rw.patch[e] as number] as number);
        if (inside === 0) {
          out[k] = Number.NaN;
          break;
        }
        const cond = sum * ds;
        const advP = sumA * ds;
        parts[3 * k] = cond;
        parts[3 * k + 1] = advP;
        parts[3 * k + 2] = rad;
        out[k] = adv || rad !== 0 ? cond + advP + rad : cond;
        break;
      }
      case SENSOR_KIND.volumeFlow: {
        const m = prog.samples[k] as number;
        const [ax, ay, bx, by, nX, nY, ds] = [0, 1, 2, 3, 4, 5, 6].map((d) => p[o + d] as number) as [
          number,
          number,
          number,
          number,
          number,
          number,
          number,
        ];
        let net = 0;
        let plus = 0;
        let inside = 0;
        for (let s = 0; s < m; s++) {
          const t = (s + 0.5) / m;
          const fx = ax + t * (bx - ax);
          const fy = ay + t * (by - ay);
          if (fx < 0 || fx > nx || fy < 0 || fy > ny) continue;
          inside++;
          if (!vel) continue;
          const [uu, vv] = velocityAt(nx, ny, vel.u, vel.v, fx, fy);
          const un = uu * nX + vv * nY;
          net += un;
          if (un > 0) plus += un;
        }
        out[k] = inside === 0 ? Number.NaN : net * ds;
        aux[k] = inside === 0 ? Number.NaN : plus * ds;
        break;
      }
      case SENSOR_KIND.markerMean: {
        const mk = extras?.marker;
        out[k] = mk ? rectMean(p, o, nx, ny, (i, j) => mk[j * nx + i] as number) : Number.NaN;
        break;
      }
      case SENSOR_KIND.hygrometer: {
        const h = extras?.humidity;
        if (!h) {
          out[k] = Number.NaN;
          break;
        }
        const Tm = rectMean(p, o, nx, ny, cellT);
        const wm = rectMean(p, o, nx, ny, (i, j) => h.w[j * nx + i] as number);
        out[k] = hygrometerValue(p[o + 4] as number, Tm, h.qb + wm, h.pressure);
        break;
      }
      case SENSOR_KIND.areaMean: {
        const x0 = Math.max(0, p[o] as number);
        const y0 = Math.max(0, p[o + 1] as number);
        const x1 = Math.min(nx, p[o + 2] as number);
        const y1 = Math.min(ny, p[o + 3] as number);
        let sw = 0;
        let st = 0;
        for (let j = Math.floor(y0); j < Math.ceil(y1); j++) {
          const wy = Math.min(j + 1, y1) - Math.max(j, y0);
          if (wy <= 0) continue;
          for (let i = Math.floor(x0); i < Math.ceil(x1); i++) {
            const w = wy * (Math.min(i + 1, x1) - Math.max(i, x0));
            if (w <= 0) continue;
            sw += w;
            st += w * cellT(i, j);
          }
        }
        out[k] = sw > 0 ? st / sw : Number.NaN;
        break;
      }
    }
  }
  return out;
}

/** Σ w c / Σ w über das Rechteck (Zellkoordinaten in p[o…o+3]); nicht endliche Werte zählen nicht. */
function rectMean(
  p: Float64Array,
  o: number,
  nx: number,
  ny: number,
  at: (i: number, j: number) => number,
): number {
  const x0 = Math.max(0, p[o] as number);
  const y0 = Math.max(0, p[o + 1] as number);
  const x1 = Math.min(nx, p[o + 2] as number);
  const y1 = Math.min(ny, p[o + 3] as number);
  let sw = 0;
  let sc = 0;
  for (let j = Math.floor(y0); j < Math.ceil(y1); j++) {
    const wy = Math.min(j + 1, y1) - Math.max(j, y0);
    if (wy <= 0) continue;
    for (let i = Math.floor(x0); i < Math.ceil(x1); i++) {
      const w = wy * (Math.min(i + 1, x1) - Math.max(i, x0));
      const c = at(i, j);
      if (w <= 0 || !Number.isFinite(c)) continue;
      sw += w;
      sc += w * c;
    }
  }
  return sw > 0 ? sc / sw : Number.NaN;
}
