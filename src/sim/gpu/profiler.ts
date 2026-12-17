// GPU-Profiler (Task_64): GPU-Zeit je Phase über `timestamp-query` statt Wanduhr, Dispatch-Zähler je Bild.
// Aufarbeitung: docs/research/Task_64-performance.md, Paket 1.
//
// Nutzung: Löser haben eine Eigenschaft `profiler` (null = aus, heutige Kodierung unverändert). Ist sie gesetzt,
// öffnen sie ihre Compute-Pässe über `beginComputePass(encoder, label, profiler)` und erhalten einen
// `ProfiledPass`, der jede Phasenmarke (`markPhase`) in einen eigenen Compute-Pass mit `timestampWrites` teilt
// (Stufe "phases") bzw. nur den ganzen Pass misst (Stufe "total"). Pipeline und Bind-Gruppen werden beim Teilen
// in den neuen Pass übernommen – die Rechnung bleibt bitgleich, nur die Pass-Grenzen ändern sich.
// Nach dem Kodieren eines Bilds: `endFrame(encoder)` (resolveQuerySet in einen Staging-Ring), übermitteln,
// `await read()` (ältestes offenes Bild). Ohne Feature: Wanduhr von `endFrame` bis `onSubmittedWorkDone`
// (Kennzeichnung `source: "wall"`), Phasenzeiten NaN, Dispatches weiter gezählt.
//
// Zeitstempel-Auflösung: Chromium rundet Zeitstempel ohne Entwickler-Schalter (früher 100 µs, im Testbrowser
// Chromium 159 gemessen ≈ 1 µs, Werte Vielfache von 128 bzw. 1024 ns); deshalb immer über viele Teilschritte
// und Bilder mitteln.

/** "phases": ein Pass je Phase; "total": ein Pass wie ohne Profiler, nur mit Zeitstempeln. */
export type ProfileLevel = "total" | "phases";

export interface GpuProfilerOptions {
  level?: ProfileLevel;
  /** höchstens so viele gemessene Pässe je Bild (2 Zeitstempel je Pass, ≤ 2048); Standard 1024 */
  capacity?: number;
  /** Zeitstempel nutzen (Standard: wenn das Device `timestamp-query` hat) */
  timestamps?: boolean;
}

export interface PhaseStat {
  /** GPU-Zeit der Pässe dieser Phase, ms (NaN ohne Zeitstempel) */
  ms: number;
  passes: number;
  dispatches: number;
}

export interface ProfileFrame {
  /** "timestamp": GPU-Zeitstempel; "wall": Wanduhr von `endFrame` bis `onSubmittedWorkDone` */
  source: "timestamp" | "wall";
  /** GPU-Zeit vom ersten Pass-Beginn bis zum letzten Pass-Ende (bzw. Wanduhr), ms */
  totalMs: number;
  /** Summe der gemessenen Pass-Zeiten, ms (NaN ohne Zeitstempel) */
  phaseSumMs: number;
  passes: number;
  dispatches: number;
  /** Pässe ohne Zeitstempel (Kapazität überschritten) */
  untimed: number;
  phases: Record<string, PhaseStat>;
}

interface PassRecord {
  phase: string;
  dispatches: number;
  /** Index des Anfangsstempels, −1 = ohne Zeitstempel */
  q: number;
}

interface Pending {
  records: PassRecord[];
  staging: GPUBuffer | null;
  queries: number;
  /** Wanduhr: Zeit bei `endFrame` */
  t0: number;
}

const MAX_QUERIES = 4096;

/** Proxy eines Compute-Pass-Encoders, der sich an Phasenmarken in neue Pässe teilt (siehe Dateikopf). */
export class ProfiledPass {
  private readonly encoder: GPUCommandEncoder;
  private readonly profiler: GpuProfiler;
  private inner: GPUComputePassEncoder;
  private rec: PassRecord = { phase: "", dispatches: 0, q: -1 };
  private pipeline: GPUComputePipeline | null = null;
  private readonly groups: (readonly [GPUBindGroup | null, number[] | undefined] | undefined)[] = [];
  private ended = false;
  readonly label: string;

  constructor(encoder: GPUCommandEncoder, profiler: GpuProfiler, label: string) {
    this.encoder = encoder;
    this.profiler = profiler;
    this.label = label;
    this.inner = this.open(label);
  }

  private open(phase: string): GPUComputePassEncoder {
    const q = this.profiler.allocate();
    this.rec = { phase, dispatches: 0, q };
    this.profiler.record(this.rec);
    const qs = this.profiler.querySet;
    return this.encoder.beginComputePass({
      label: `${this.label}:${phase}`,
      ...(q >= 0 && qs
        ? { timestampWrites: { querySet: qs, beginningOfPassWriteIndex: q, endOfPassWriteIndex: q + 1 } }
        : {}),
    });
  }

  /** Neue Phase: teilt den Pass (Stufe "phases"); gleiche Phase oder Stufe "total": nichts. */
  phase(name: string): void {
    if (this.profiler.level !== "phases" || name === this.rec.phase || this.ended) return;
    if (this.rec.dispatches === 0) {
      // leerer Pass: nur umbenennen, kein leerer Pass in der Messung
      this.rec.phase = name;
      return;
    }
    this.inner.end();
    this.inner = this.open(name);
    if (this.pipeline) this.inner.setPipeline(this.pipeline);
    this.groups.forEach((g, index) => {
      if (!g) return;
      if (g[1]) this.inner.setBindGroup(index, g[0], g[1]);
      else this.inner.setBindGroup(index, g[0]);
    });
  }

  setPipeline(pipeline: GPUComputePipeline): void {
    this.pipeline = pipeline;
    this.inner.setPipeline(pipeline);
  }

  setBindGroup(index: number, group: GPUBindGroup | null, dynamicOffsets?: Iterable<number>): void {
    const offs = dynamicOffsets ? [...dynamicOffsets] : undefined;
    this.groups[index] = [group, offs];
    if (offs) this.inner.setBindGroup(index, group, offs);
    else this.inner.setBindGroup(index, group);
  }

  dispatchWorkgroups(x: number, y?: number, z?: number): void {
    this.rec.dispatches++;
    this.inner.dispatchWorkgroups(x, y, z);
  }

  end(): void {
    if (this.ended) return;
    this.ended = true;
    this.inner.end();
  }
}

/**
 * Öffnet einen Compute-Pass: ohne Profiler genau wie bisher (`encoder.beginComputePass({ label })`), mit
 * Profiler einen `ProfiledPass` (als Pass-Encoder nutzbar).
 */
export function beginComputePass(
  encoder: GPUCommandEncoder,
  label: string,
  profiler: GpuProfiler | null,
): GPUComputePassEncoder {
  if (!profiler) return encoder.beginComputePass({ label });
  return new ProfiledPass(encoder, profiler, label) as unknown as GPUComputePassEncoder;
}

/** Phasenmarke: wirkt nur auf einen `ProfiledPass`, sonst nichts (Profilmodus aus). */
export function markPhase(pass: GPUComputePassEncoder, name: string): void {
  if (pass instanceof ProfiledPass) pass.phase(name);
}

export class GpuProfiler {
  readonly device: GPUDevice;
  readonly timestamps: boolean;
  level: ProfileLevel;
  readonly capacity: number;
  readonly querySet: GPUQuerySet | null;
  private readonly resolveBuf: GPUBuffer | null;
  private records: PassRecord[] = [];
  private queries = 0;
  private readonly free: GPUBuffer[] = [];
  private readonly pending: Pending[] = [];
  private readonly all: GPUBuffer[] = [];

  constructor(device: GPUDevice, opts: GpuProfilerOptions = {}) {
    this.device = device;
    this.level = opts.level ?? "phases";
    this.capacity = Math.max(1, Math.min(MAX_QUERIES / 2, opts.capacity ?? 1024));
    const has = device.features.has("timestamp-query");
    this.timestamps = (opts.timestamps ?? has) && has;
    if (this.timestamps) {
      this.querySet = device.createQuerySet({
        label: "profiler",
        type: "timestamp",
        count: 2 * this.capacity,
      });
      this.resolveBuf = device.createBuffer({
        label: "profiler-resolve",
        size: 2 * this.capacity * 8,
        usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
      });
    } else {
      this.querySet = null;
      this.resolveBuf = null;
    }
  }

  /** Nächstes Zeitstempelpaar oder −1 (kein Feature bzw. Kapazität erschöpft). */
  allocate(): number {
    if (!this.timestamps || this.queries + 2 > 2 * this.capacity) return -1;
    const q = this.queries;
    this.queries += 2;
    return q;
  }

  record(r: PassRecord): void {
    this.records.push(r);
  }

  /** Öffnet einen gemessenen Pass (gleich `beginComputePass(encoder, label, this)`). */
  beginPass(encoder: GPUCommandEncoder, label: string): GPUComputePassEncoder {
    return beginComputePass(encoder, label, this);
  }

  /**
   * Schließt das Bild ab: Zeitstempel auflösen und in einen freien Staging-Puffer kopieren (im selben Encoder,
   * danach übermitteln). Das nächste Bild beginnt.
   */
  endFrame(encoder: GPUCommandEncoder): void {
    let staging: GPUBuffer | null = null;
    if (this.timestamps && this.queries > 0 && this.querySet && this.resolveBuf) {
      const bytes = 2 * this.capacity * 8;
      staging =
        this.free.pop() ??
        this.device.createBuffer({
          label: "profiler-staging",
          size: bytes,
          usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
        });
      if (!this.all.includes(staging)) this.all.push(staging);
      encoder.resolveQuerySet(this.querySet, 0, this.queries, this.resolveBuf, 0);
      encoder.copyBufferToBuffer(this.resolveBuf, 0, staging, 0, this.queries * 8);
    }
    this.pending.push({ records: this.records, staging, queries: this.queries, t0: performance.now() });
    this.records = [];
    this.queries = 0;
  }

  /** Ergebnis des ältesten abgeschlossenen Bilds (nach dessen Übermittlung aufrufen). */
  async read(): Promise<ProfileFrame> {
    const p = this.pending.shift();
    if (!p) throw new Error("kein abgeschlossenes Bild (endFrame fehlt)");
    const phases: Record<string, PhaseStat> = {};
    let dispatches = 0;
    let untimed = 0;
    for (const r of p.records) {
      const s = phases[r.phase] ?? { ms: this.timestamps ? 0 : Number.NaN, passes: 0, dispatches: 0 };
      s.passes++;
      s.dispatches += r.dispatches;
      phases[r.phase] = s;
      dispatches += r.dispatches;
      if (r.q < 0) untimed++;
    }
    if (!p.staging) {
      await this.device.queue.onSubmittedWorkDone();
      const totalMs = performance.now() - p.t0;
      return {
        source: this.timestamps ? "timestamp" : "wall",
        totalMs: this.timestamps ? 0 : totalMs,
        phaseSumMs: this.timestamps ? 0 : Number.NaN,
        passes: p.records.length,
        dispatches,
        untimed,
        phases,
      };
    }
    const st = p.staging;
    await st.mapAsync(GPUMapMode.READ, 0, p.queries * 8);
    const t = new BigInt64Array(st.getMappedRange(0, p.queries * 8).slice(0));
    st.unmap();
    this.free.push(st);
    let first: bigint | null = null;
    let last: bigint | null = null;
    let sum = 0;
    for (const r of p.records) {
      if (r.q < 0) continue;
      const a = t[r.q] as bigint;
      const b = t[r.q + 1] as bigint;
      const ms = b > a ? Number(b - a) / 1e6 : 0;
      (phases[r.phase] as PhaseStat).ms += ms;
      sum += ms;
      if (first === null || a < first) first = a;
      if (last === null || b > last) last = b;
    }
    const totalMs = first !== null && last !== null && last > first ? Number(last - first) / 1e6 : 0;
    return {
      source: "timestamp",
      totalMs,
      phaseSumMs: sum,
      passes: p.records.length,
      dispatches,
      untimed,
      phases,
    };
  }

  destroy(): void {
    this.querySet?.destroy();
    this.resolveBuf?.destroy();
    for (const b of this.all) b.destroy();
    this.all.length = 0;
    this.free.length = 0;
  }
}
