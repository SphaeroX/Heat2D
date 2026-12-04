// Feldexport (Task_20): Temperaturfeld als CSV (x, y, T je Zellmittelpunkt) oder als VTK-Bild (Legacy-ASCII,
// STRUCTURED_POINTS, z. B. für ParaView). Werte wie im Löser (θ + T_ref), Koordinaten in m. Kein DOM.

import { type TempUnit, toUnit } from "../core/units/units";

export interface FieldData {
  nx: number;
  ny: number;
  tRef: number;
  /** θ = T − T_ref, zeilenweise j·nx + i, j = 0 unten */
  theta: ArrayLike<number>;
  domain: { width: number; height: number };
}

/** bis 10 signifikante Stellen, ohne Gleitkomma-Rest */
const num = (v: number) => String(Number(v.toPrecision(10)));

export function fieldCsv(f: FieldData, unit: TempUnit): string {
  const dx = f.domain.width / f.nx;
  const dy = f.domain.height / f.ny;
  const lines = [`x (m),y (m),T (${unit})`];
  for (let j = 0; j < f.ny; j++) {
    const y = num((j + 0.5) * dy);
    for (let i = 0; i < f.nx; i++) {
      const T = toUnit((f.theta[j * f.nx + i] as number) + f.tRef, "temperature", unit);
      lines.push(`${num((i + 0.5) * dx)},${y},${num(T)}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

export function fieldVtk(f: FieldData, title: string): string {
  const dx = f.domain.width / f.nx;
  const dy = f.domain.height / f.ny;
  const head = [
    "# vtk DataFile Version 3.0",
    `Heat2D Temperaturfeld: ${title.replace(/[\r\n]+/g, " ").slice(0, 200)}`,
    "ASCII",
    "DATASET STRUCTURED_POINTS",
    `DIMENSIONS ${f.nx} ${f.ny} 1`,
    `SPACING ${num(dx)} ${num(dy)} 1`,
    `ORIGIN ${num(dx / 2)} ${num(dy / 2)} 0`,
    `POINT_DATA ${f.nx * f.ny}`,
    "SCALARS temperature_K double 1",
    "LOOKUP_TABLE default",
  ];
  const vals: string[] = [];
  for (let p = 0; p < f.nx * f.ny; p++) vals.push(num((f.theta[p] as number) + f.tRef));
  return `${head.join("\n")}\n${vals.join("\n")}\n`;
}
