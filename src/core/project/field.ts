// Gitterfelder der Ergebnisse (Task_52): flächentreue Mittelung auf ein anderes (gröberes) Gitter und
// Differenzfeld zweier Varianten. Rein, ohne DOM. Zellen gleichförmig, zeilenweise j·nx + i, j = 0 unten.

export interface GridField {
  nx: number;
  ny: number;
  /** Gebiet, m */
  width: number;
  height: number;
  data: ArrayLike<number>;
}

/** Überlappungsgewichte eines gleichförmigen 1D-Gitters mit n Zellen auf eines mit m Zellen (Anteile je Zielzelle). */
function weights(n: number, m: number): { from: number; w: number[] }[] {
  const out: { from: number; w: number[] }[] = [];
  for (let I = 0; I < m; I++) {
    // Zielzelle [I/m, (I+1)/m) in Einheiten der Quellzellen: [I·n/m, (I+1)·n/m)
    const a = (I * n) / m;
    const b = ((I + 1) * n) / m;
    const i0 = Math.floor(a);
    const i1 = Math.min(n - 1, Math.ceil(b) - 1);
    const w: number[] = [];
    for (let i = i0; i <= i1; i++) w.push((Math.min(b, i + 1) - Math.max(a, i)) / (b - a));
    out.push({ from: i0, w });
  }
  return out;
}

/** Flächengewichtetes Mittel auf ein nx × ny-Gitter desselben Gebiets (erhält den Flächenmittelwert). */
export function remapField(f: GridField, nx: number, ny: number): GridField & { data: Float64Array } {
  const out = new Float64Array(nx * ny);
  if (nx === f.nx && ny === f.ny) {
    for (let k = 0; k < out.length; k++) out[k] = f.data[k] as number;
    return { nx, ny, width: f.width, height: f.height, data: out };
  }
  const wx = weights(f.nx, nx);
  const wy = weights(f.ny, ny);
  // erst in x (Zeilen), dann in y
  const rows = new Float64Array(nx * f.ny);
  for (let j = 0; j < f.ny; j++)
    for (let I = 0; I < nx; I++) {
      const { from, w } = wx[I] as { from: number; w: number[] };
      let s = 0;
      for (let k = 0; k < w.length; k++) s += (w[k] as number) * (f.data[j * f.nx + from + k] as number);
      rows[j * nx + I] = s;
    }
  for (let J = 0; J < ny; J++) {
    const { from, w } = wy[J] as { from: number; w: number[] };
    for (let I = 0; I < nx; I++) {
      let s = 0;
      for (let k = 0; k < w.length; k++) s += (w[k] as number) * (rows[(from + k) * nx + I] as number);
      out[J * nx + I] = s;
    }
  }
  return { nx, ny, width: f.width, height: f.height, data: out };
}

/**
 * Wie `remapField`, aber Zellen ohne Wert (NaN, z. B. kein Fluid) zählen nicht: Mittel über die Überlappung der
 * Zellen mit Wert, NaN, wenn keine (Task_84, Markierung und Feuchte).
 */
export function remapMasked(f: GridField, nx: number, ny: number): GridField & { data: Float64Array } {
  const out = new Float64Array(nx * ny);
  if (nx === f.nx && ny === f.ny) {
    for (let k = 0; k < out.length; k++) out[k] = f.data[k] as number;
    return { nx, ny, width: f.width, height: f.height, data: out };
  }
  const wx = weights(f.nx, nx);
  const wy = weights(f.ny, ny);
  for (let J = 0; J < ny; J++) {
    const ry = wy[J] as { from: number; w: number[] };
    for (let I = 0; I < nx; I++) {
      const rx = wx[I] as { from: number; w: number[] };
      let s = 0;
      let sw = 0;
      for (let b = 0; b < ry.w.length; b++)
        for (let a = 0; a < rx.w.length; a++) {
          const v = f.data[(ry.from + b) * f.nx + rx.from + a] as number;
          if (Number.isNaN(v)) continue;
          const w = (ry.w[b] as number) * (rx.w[a] as number);
          s += w * v;
          sw += w;
        }
      out[J * nx + I] = sw > 0 ? s / sw : Number.NaN;
    }
  }
  return { nx, ny, width: f.width, height: f.height, data: out };
}

/** Feld mit längerer Seite ≤ `max` Zellen (Seitenverhältnis bleibt); kleinere Felder unverändert. */
export function reduceField(f: GridField, max: number): GridField {
  if (Math.max(f.nx, f.ny) <= max) return f;
  const s = max / Math.max(f.nx, f.ny);
  return remapField(f, Math.max(1, Math.round(f.nx * s)), Math.max(1, Math.round(f.ny * s)));
}

/** gleiches Gebiet bis auf Rundung (relativ 1e-9) */
function sameDomain(a: GridField, b: GridField): boolean {
  const close = (x: number, y: number) => Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y));
  return close(a.width, b.width) && close(a.height, b.height);
}

export type DifferenceResult =
  | { ok: true; field: GridField & { data: Float64Array }; maxAbs: number }
  | { ok: false; reason: "domain" };

/**
 * Differenzfeld a − b (K). Nur bei gleichem Gebiet; unterschiedliche Gitter werden je Achse auf das gröbere
 * gemittelt (flächentreu).
 */
export function differenceField(a: GridField, b: GridField): DifferenceResult {
  if (!sameDomain(a, b)) return { ok: false, reason: "domain" };
  const nx = Math.min(a.nx, b.nx);
  const ny = Math.min(a.ny, b.ny);
  const ra = remapField(a, nx, ny);
  const rb = remapField(b, nx, ny);
  const data = new Float64Array(nx * ny);
  let maxAbs = 0;
  for (let k = 0; k < data.length; k++) {
    const d = (ra.data[k] as number) - (rb.data[k] as number);
    data[k] = d;
    if (Math.abs(d) > maxAbs) maxAbs = Math.abs(d);
  }
  return { ok: true, field: { nx, ny, width: a.width, height: a.height, data }, maxAbs };
}
