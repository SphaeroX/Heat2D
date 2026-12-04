// Zeitreihen der Sensoren (Task_09): spaltenweise Ablage mit fester Obergrenze. Beim Überlauf wird jede
// zweite Zeile verworfen und der Mindestabstand verdoppelt – der ganze Zeitraum bleibt erhalten, die
// Auflösung passt sich der Laufzeit an. Die jüngste Zeile wird ersetzt, bis der Mindestabstand erreicht
// ist (der letzte Wert ist immer aktuell). Kein DOM.

export class SensorLog {
  private cap: number;
  private t: Float64Array;
  private cols = new Map<string, Float64Array>();
  private order: string[] = [];
  private n = 0;
  private minDt = 0;

  constructor(capacity = 4096) {
    this.cap = Math.max(8, capacity);
    this.t = new Float64Array(this.cap);
  }

  get length(): number {
    return this.n;
  }
  get columns(): readonly string[] {
    return this.order;
  }

  /** Spalten (Sensor-IDs) in Anzeigereihenfolge; neue beginnen mit NaN, entfernte werden verworfen. */
  setColumns(ids: readonly string[]): void {
    const next = new Map<string, Float64Array>();
    for (const id of ids) next.set(id, this.cols.get(id) ?? new Float64Array(this.cap).fill(Number.NaN));
    this.cols = next;
    this.order = [...ids];
  }

  clear(): void {
    this.n = 0;
    this.minDt = 0;
    for (const c of this.cols.values()) c.fill(Number.NaN);
  }

  /** Zeilen nach der Zeit `t` verwerfen (Verlauf zurückgespult, Task_26); frühere bleiben unverändert. */
  truncateAfter(t: number): void {
    let n = this.n;
    while (n > 0 && (this.t[n - 1] as number) > t) n--;
    for (const c of this.cols.values()) c.fill(Number.NaN, n, this.n);
    this.n = n;
  }

  /** Neue Zeile (Werte in Spaltenreihenfolge). Gleiche Zeit ersetzt, frühere Zeit beginnt neu. */
  push(time: number, values: ArrayLike<number>): void {
    const n = this.n;
    const last = n > 0 ? (this.t[n - 1] as number) : Number.NaN;
    let row: number;
    if (n > 0 && time < last) {
      this.clear();
      row = 0;
      this.n = 1;
    } else if (n > 0 && time === last) {
      row = n - 1;
    } else if (n >= 2 && time - (this.t[n - 2] as number) < this.minDt) {
      row = n - 1; // jüngste Zeile nachführen, bis der Mindestabstand erreicht ist
    } else {
      if (n >= this.cap) this.compact();
      row = this.n;
      this.n++;
    }
    this.t[row] = time;
    this.order.forEach((id, k) => {
      (this.cols.get(id) as Float64Array)[row] = values[k] ?? Number.NaN;
    });
  }

  /** Jede zweite Zeile verwerfen (erste und letzte bleiben), Mindestabstand verdoppeln. */
  private compact(): void {
    const n = this.n;
    const keep: number[] = [];
    for (let i = 0; i < n - 1; i += 2) keep.push(i);
    keep.push(n - 1);
    const remap = (a: Float64Array) => {
      keep.forEach((src, dst) => {
        a[dst] = a[src] as number;
      });
      a.fill(Number.NaN, keep.length);
    };
    const span = (this.t[n - 1] as number) - (this.t[0] as number);
    remap(this.t);
    for (const c of this.cols.values()) remap(c);
    this.n = keep.length;
    this.minDt = Math.max(2 * this.minDt, (2 * span) / Math.max(1, n - 1));
  }

  times(): Float64Array {
    return this.t.subarray(0, this.n);
  }

  column(id: string): Float64Array | null {
    return this.cols.get(id)?.subarray(0, this.n) ?? null;
  }
}

/**
 * Punkte für die Darstellung im Zeitraum [t0, t1] auf `buckets` Pixelspalten: je Spalte Minimum und
 * Maximum in zeitlicher Reihenfolge (Spitzen bleiben sichtbar), dazu je ein Punkt vor und nach dem
 * Zeitraum für den Linienanschluss. NaN-Werte werden übersprungen.
 */
export function downsampleMinMax(
  t: ArrayLike<number>,
  v: ArrayLike<number>,
  t0: number,
  t1: number,
  buckets: number,
): [number, number][] {
  const n = t.length;
  const out: [number, number][] = [];
  const span = t1 - t0;
  let before = -1;
  let after = -1;
  let b = -1;
  let iMin = -1;
  let iMax = -1;
  const flush = () => {
    if (iMin < 0) return;
    const a = Math.min(iMin, iMax);
    const c = Math.max(iMin, iMax);
    out.push([t[a] as number, v[a] as number]);
    if (c !== a) out.push([t[c] as number, v[c] as number]);
  };
  for (let i = 0; i < n; i++) {
    const vi = v[i] as number;
    if (Number.isNaN(vi)) continue;
    const ti = t[i] as number;
    if (ti < t0) {
      before = i;
      continue;
    }
    if (ti > t1) {
      after = i;
      break;
    }
    const k = span > 0 ? Math.min(buckets - 1, Math.floor(((ti - t0) / span) * buckets)) : 0;
    if (k !== b) {
      flush();
      b = k;
      iMin = i;
      iMax = i;
    } else {
      if (vi < (v[iMin] as number)) iMin = i;
      if (vi > (v[iMax] as number)) iMax = i;
    }
  }
  flush();
  if (before >= 0) out.unshift([t[before] as number, v[before] as number]);
  if (after >= 0) out.push([t[after] as number, v[after] as number]);
  return out;
}
