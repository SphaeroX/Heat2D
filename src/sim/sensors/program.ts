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
// - Bereichsmittel: Σ w_p T_p / Σ w_p mit dem Überlappungsanteil w_p jeder Zelle mit dem Rechteck.
// - Anemometer (Task_15): u und v je bilinear auf ihrem MAC-Gitter (u an x-Flächen, v an y-Flächen),
//   Betrag √(u² + v²) in m/s und Richtung atan2(v, u) (Zusatzwert `aux`); ohne Strömungsfeld 0.

import type { SensorGeometry } from "../../core/scene/types";
import type { Coefficients } from "../ref/coefficients";
import type { Grid } from "../ref/problem";

/** Sensor-Geometrie ohne ID/Name (auch für Hilfsfühler wie „T unter dem Zeiger“). */
export type SensorSpec = SensorGeometry;

export const SENSOR_KIND = { thermometer: 0, heatFlux: 1, areaMean: 2, anemometer: 3 } as const;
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
}

/** Stützstellen einer Linie der Länge L: zwei je kleinster Zellweite (mindestens 1). */
export function fluxSamples(length: number, grid: Grid): number {
  const m = Math.ceil((2 * length) / Math.min(grid.dx, grid.dy));
  return Math.max(1, Math.min(MAX_FLUX_SAMPLES, m));
}

export function compileSensors(sensors: readonly SensorSpec[], grid: Grid): SensorProgram {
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
      case "heatFlux": {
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
        params[o] = (s.x - s.width / 2) / dx;
        params[o + 1] = (s.y - s.height / 2) / dy;
        params[o + 2] = (s.x + s.width / 2) / dx;
        params[o + 3] = (s.y + s.height / 2) / dy;
        break;
    }
  });
  return { grid, count: n, kinds, samples, params };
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
  return { qxAt, qyAt, cellT };
}

/** Sensorwerte mit Zusatzwert je Sensor (Anemometer: Richtung in rad, sonst NaN). */
export type SensorValues = Float64Array & { aux?: Float64Array };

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
): SensorValues {
  const { nx, ny } = c.grid;
  const out: SensorValues = new Float64Array(prog.count);
  const aux = new Float64Array(prog.count).fill(Number.NaN);
  out.aux = aux;
  const { qxAt, qyAt, cellT } = fluxSampler(c, T);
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
        let inside = 0;
        for (let s = 0; s < m; s++) {
          const t = (s + 0.5) / m;
          const fx = ax + t * (bx - ax);
          const fy = ay + t * (by - ay);
          if (fx < 0 || fx > nx || fy < 0 || fy > ny) continue;
          sum += qxAt(fx, fy) * nX + qyAt(fx, fy) * nY;
          inside++;
        }
        out[k] = inside > 0 ? sum * ds : Number.NaN;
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
