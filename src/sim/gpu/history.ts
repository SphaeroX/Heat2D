// Verlaufspuffer auf der GPU (Task_26): ein Puffer je Platz, Sichern und Zurücksetzen als reine
// Pufferkopien im Befehls-Encoder (`copyBufferToBuffer`, kein Readback der Felder). Welche Puffer zum
// Zustand gehören, liefern die Löser (`stateRegions()`), in fester Reihenfolge; die Plätze kennen nur Bytes.
// Herleitung: docs/research/Task_26-verlaufspuffer.md, Abschnitte 3.1 und 6.

/** Ausschnitt eines GPU-Puffers, der zum Zustand gehört (Byte, Vielfache von 4) */
export interface StateRegion {
  buffer: GPUBuffer;
  offset: number;
  size: number;
}

export const regionBytes = (r: readonly StateRegion[]): number => r.reduce((s, x) => s + x.size, 0);

export class GpuHistory {
  private readonly bufs: (GPUBuffer | null)[];
  /** Fehler beim Anlegen eines Platzes (Speichermangel): Anzahl der Plätze, die tatsächlich angelegt wurden */
  onAllocationError: ((slots: number) => void) | null = null;

  constructor(
    private readonly device: GPUDevice,
    readonly slotBytes: number,
    readonly slots: number,
  ) {
    this.bufs = Array.from({ length: slots }, () => null);
  }

  /** belegter Grafikspeicher in Byte (angelegte Plätze) */
  get allocatedBytes(): number {
    return this.bufs.reduce((s, b) => s + (b ? this.slotBytes : 0), 0);
  }

  private slot(i: number): GPUBuffer {
    if (!Number.isInteger(i) || i < 0 || i >= this.slots)
      throw new RangeError(`Platz ${i} außerhalb 0…${this.slots - 1}`);
    let b = this.bufs[i];
    if (!b) {
      this.device.pushErrorScope("out-of-memory");
      b = this.device.createBuffer({
        label: `history-slot-${i}`,
        size: Math.max(16, Math.ceil(this.slotBytes / 4) * 4),
        usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
      });
      const n = this.bufs.filter(Boolean).length;
      void this.device.popErrorScope().then((err) => {
        if (err) this.onAllocationError?.(n);
      });
      this.bufs[i] = b;
    }
    return b;
  }

  private check(regions: readonly StateRegion[]): void {
    if (regionBytes(regions) > this.slotBytes) throw new RangeError("Zustand größer als ein Platz");
  }

  /** Zustand in Platz `i` kopieren (im Encoder; wirkt beim Absenden) */
  encodeCapture(enc: GPUCommandEncoder, i: number, regions: readonly StateRegion[]): void {
    const dst = this.slot(i);
    this.check(regions);
    let o = 0;
    for (const r of regions) {
      if (r.size > 0) enc.copyBufferToBuffer(r.buffer, r.offset, dst, o, r.size);
      o += r.size;
    }
  }

  /** Platz `i` in die Zustandspuffer zurückkopieren */
  encodeRestore(enc: GPUCommandEncoder, i: number, regions: readonly StateRegion[]): void {
    const src = this.bufs[i];
    if (!src) throw new Error(`Platz ${i} ist leer`);
    this.check(regions);
    let o = 0;
    for (const r of regions) {
      if (r.size > 0) enc.copyBufferToBuffer(src, o, r.buffer, r.offset, r.size);
      o += r.size;
    }
  }

  /** `size` Byte ab `offset` aus Platz `i` nach `dst` kopieren (Vorschaubild, Task_43) */
  encodeCopyOut(enc: GPUCommandEncoder, i: number, offset: number, dst: GPUBuffer, size: number): void {
    const src = this.bufs[i];
    if (!src) throw new Error(`Platz ${i} ist leer`);
    if (offset + size > this.slotBytes) throw new RangeError("Ausschnitt größer als ein Platz");
    enc.copyBufferToBuffer(src, offset, dst, 0, size);
  }

  destroy(): void {
    for (let i = 0; i < this.bufs.length; i++) {
      this.bufs[i]?.destroy();
      this.bufs[i] = null;
    }
  }
}

/** Journal-Bild der Leitung (Task_43): Schritte und Zeitschritt eines Bilds */
export interface HeatReplayFrame {
  steps: number;
  dt: number;
}

/** Löser, dessen Leitungsbilder nachgerechnet werden können (GpuHeatSolver) */
export interface ReplayableHeat {
  readonly plan: { dt: number } | null;
  setTimeStep(dt: number): unknown;
  encodeSteps(enc: GPUCommandEncoder, count: number): void;
}

/**
 * Leitungsbilder exakt nachrechnen (Task_43): je Bild den aufgezeichneten Zeitschritt setzen und die Schritte in
 * einem eigenen Auftrag absenden – wie im Lauf, wo der Schritt-Uniform je Auftrag gilt (`writeBuffer` wirkt beim
 * Absenden für den ganzen Auftrag).
 */
export function replayHeatFrames(
  device: GPUDevice,
  solver: ReplayableHeat,
  frames: readonly HeatReplayFrame[],
): void {
  for (const f of frames) {
    if (solver.plan?.dt !== f.dt) solver.setTimeStep(f.dt);
    const enc = device.createCommandEncoder({ label: "history-replay" });
    solver.encodeSteps(enc, f.steps);
    device.queue.submit([enc.finish()]);
  }
}
