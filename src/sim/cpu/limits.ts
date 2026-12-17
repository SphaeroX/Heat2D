// Auflösungsbegrenzung des CPU-Modus (Task_12). Der f64-Referenzlöser läuft einsträngig in einem Worker:
// Ein RKL2-Superschritt kostet bei 128² ≈ 1,4 ms, bei 256² ≈ 5,3 ms (seit Task_71; vorher ≈ 4 bzw. 14 ms,
// Messung in docs/architecture.md).
// Geladene Szenen werden deshalb auf 128 Zellen (längere Seite) heruntergerechnet; bewusst wählbar sind
// bis 256. Kein DOM.

/** Höchstzahl Zellen je Seite, auf die eine geladene Szene im CPU-Modus heruntergerechnet wird. */
export const CPU_LOAD_GRID = 128;
/** Höchstzahl Zellen je Seite, die im CPU-Modus gewählt werden kann. */
export const CPU_MAX_GRID = 256;
/** Auflösungen (Zellen in x) zur Auswahl im CPU-Modus. */
export const CPU_GRID_OPTIONS: readonly number[] = [32, 64, 128, 256];

export interface GridSize {
  nx: number;
  ny: number;
}

/**
 * Gitter für eine im CPU-Modus geladene Szene: null, wenn die längere Seite höchstens `CPU_LOAD_GRID`
 * Zellen hat, sonst mit gleichem Seitenverhältnis auf `CPU_LOAD_GRID` Zellen verkleinert.
 */
export function fitGridForCpu(grid: GridSize): GridSize | null {
  const m = Math.max(grid.nx, grid.ny);
  if (m <= CPU_LOAD_GRID) return null;
  const f = CPU_LOAD_GRID / m;
  return { nx: Math.max(1, Math.round(grid.nx * f)), ny: Math.max(1, Math.round(grid.ny * f)) };
}

/** true, wenn das Gitter im CPU-Modus gewählt werden darf. */
export function cpuGridAllowed(grid: GridSize): boolean {
  return Math.max(grid.nx, grid.ny) <= CPU_MAX_GRID;
}
