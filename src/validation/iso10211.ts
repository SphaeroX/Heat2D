// ISO 10211 Fall 1 und 2 (Task_11/21): Auswertung der Normpunkte aus einem Zellfeld und Lauf auf der GPU
// (Szene → GPU-Rasterung → stationär). Sollwerte: ./references.ts. Gemeinsam für Testsuite und
// Validierungsgalerie.

import fall1Text from "../core/scene/examples/iso10211-fall1.json?raw";
import fall2Text from "../core/scene/examples/iso10211-fall2.json?raw";
import { parseScene } from "../core/scene/serialize";
import { GpuHeatSolver } from "../sim/gpu/heat-solver";
import { SceneCompiler } from "../sim/raster/compiler";
import { GpuRasterizer } from "../sim/raster/raster-gpu";
import { CASE2_BOTTOM, CASE2_POINTS, CASE2_TOP } from "./references";

export { fall1Text, fall2Text };

export interface CellField {
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  /** Temperatur je Zelle (beliebige Einheit, z. B. °C), Index j·nx + i */
  T: ArrayLike<number>;
  /** Leitfähigkeit je Zelle, W/(m·K) */
  k: ArrayLike<number>;
}

/**
 * Wert an einer Zellecke (x, y): k-gewichtetes Mittel der bis zu vier anliegenden Zellen
 * (Flussstetigkeit, exakt für ebene Schichtgrenzen); Zellen jenseits eines senkrechten Randes werden
 * gespiegelt (adiabater Rand), jenseits eines waagerechten Randes weggelassen.
 */
export function vertexValue(f: CellField, x: number, y: number): number {
  const I = Math.round(x / f.dx);
  const J = Math.round(y / f.dy);
  let s = 0;
  let w = 0;
  for (const [di, dj] of [
    [-1, -1],
    [0, -1],
    [-1, 0],
    [0, 0],
  ] as const) {
    const i = Math.min(f.nx - 1, Math.max(0, I + di));
    const j = J + dj;
    if (j < 0 || j >= f.ny) continue;
    const p = j * f.nx + i;
    const k = f.k[p] as number;
    s += k * (f.T[p] as number);
    w += k;
  }
  return s / w;
}

/** Oberflächentemperatur an einem Robin-Rand oben/unten bei x (Randtripel, Task_04 2.3). */
export function surfaceValue(f: CellField, x: number, top: boolean, h: number, tInf: number): number {
  const i = Math.min(f.nx - 1, Math.round(x / f.dx));
  const j = top ? f.ny - 1 : 0;
  const p = j * f.nx + i;
  const rHalf = f.dy / (2 * (f.k[p] as number));
  return tInf + ((f.T[p] as number) - tInf) * (1 / h / (rHalf + 1 / h));
}

/** Wärmestrom durch die Unterseite (Robin), W/m: Σ ℓ (T∞ − T_P) / (Δ/(2k) + 1/h). */
export function bottomHeatFlow(f: CellField, h: number, tInf: number): number {
  let q = 0;
  for (let i = 0; i < f.nx; i++) {
    const k = f.k[i] as number;
    q += (f.dx * (tInf - (f.T[i] as number))) / (f.dy / (2 * k) + 1 / h);
  }
  return q;
}

/** Fall-2-Punkte auswerten (°C). */
export function evaluateCase2(f: CellField): Record<string, number> {
  const out: Record<string, number> = {};
  for (const pt of CASE2_POINTS) {
    out[pt.name] =
      pt.kind === "vertex"
        ? vertexValue(f, pt.x, pt.y)
        : pt.kind === "top"
          ? surfaceValue(f, pt.x, true, CASE2_TOP.h, CASE2_TOP.tInf)
          : surfaceValue(f, pt.x, false, CASE2_BOTTOM.h, CASE2_BOTTOM.tInf);
  }
  return out;
}

/** Fall-1-Punkte (°C) als Zeilen y = 7 … 1, Spalten x = 1 … 4. */
export function evaluateCase1(f: CellField): number[][] {
  const rows: number[][] = [];
  for (let y = 7; y >= 1; y--) {
    const row: number[] = [];
    for (let x = 1; x <= 4; x++) row.push(vertexValue(f, x, y));
    rows.push(row);
  }
  return rows;
}

/** Szene stationär auf der GPU lösen; Feld in °C mit k je Zelle. */
export async function solveIsoScene(device: GPUDevice, text: string, tol = 1e-6) {
  const doc = parseScene(text);
  const compiled = await new SceneCompiler(new GpuRasterizer(device)).compile(doc);
  const gpu = GpuHeatSolver.create(device, compiled.problem, { tRef: compiled.tRef });
  gpu.setTemperature(compiled.T0);
  const r = await gpu.solveSteady({ tol });
  const T = await gpu.readTemperature();
  const { nx, ny, dx, dy } = compiled.problem.grid;
  gpu.destroy();
  return { f: { nx, ny, dx, dy, T: T.map((v) => v - 273.15), k: compiled.problem.k } as CellField, r };
}
