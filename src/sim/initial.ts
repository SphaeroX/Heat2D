export interface HotSpotOptions {
  /** Radius des Flecks in Zellen. */
  radiusCells: number;
  /** Übertemperatur T − T_ref des Flecks in K. */
  deltaT: number;
}

/**
 * Anfangsbedingung „heißer Fleck“ in Differenzform (T − T_ref, K), zeilenweise (Index j·nx + i).
 * Der Fleck liegt exakt in der Feldmitte, damit das Feld spiegelsymmetrisch ist.
 */
export function hotSpotField(nx: number, ny: number, opts: HotSpotOptions): Float32Array {
  const f = new Float32Array(nx * ny);
  const cx = (nx - 1) / 2;
  const cy = (ny - 1) / 2;
  const r2 = opts.radiusCells * opts.radiusCells;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const dx = i - cx;
      const dy = j - cy;
      if (dx * dx + dy * dy <= r2) f[j * nx + i] = opts.deltaT;
    }
  }
  return f;
}
