// Fester Ring aus Staging-Puffern für Rücklesungen (Task_66): Puffer gleicher Größe werden nach dem Lesen
// zurückgegeben und wiederverwendet, statt je Lesung neu angelegt und zerstört zu werden. Die Zahl der Puffer je
// Größe wächst nur, solange mehrere Lesungen gleichzeitig unterwegs sind (in der Bildschleife höchstens zwei).

export class StagingPool {
  private readonly device: GPUDevice;
  private readonly label: string;
  private readonly free = new Map<number, GPUBuffer[]>();
  private readonly all = new Set<GPUBuffer>();
  private destroyed = false;

  constructor(device: GPUDevice, label = "staging") {
    this.device = device;
    this.label = label;
  }

  /** Freier Staging-Puffer (MAP_READ | COPY_DST) mit genau `size` Byte (mindestens 16). */
  acquire(size: number): GPUBuffer {
    const s = Math.max(16, Math.ceil(size / 4) * 4);
    const b = this.free.get(s)?.pop();
    return b ?? this.acquireNew(s);
  }

  /** Sorgt dafür, dass `count` Puffer der Größe `size` existieren (Ring für gleichzeitige Lesungen vorab anlegen). */
  reserve(size: number, count: number): void {
    const s = Math.max(16, Math.ceil(size / 4) * 4);
    let have = 0;
    for (const b of this.all) if (b.size === s) have++;
    for (; have < count; have++) this.release(this.acquireNew(s));
  }

  private acquireNew(s: number): GPUBuffer {
    const nb = this.device.createBuffer({
      label: `${this.label}-${s}`,
      size: s,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    this.all.add(nb);
    return nb;
  }

  /** Puffer zurückgeben (ungemappt); nach `destroy` wird er freigegeben. */
  release(b: GPUBuffer): void {
    if (this.destroyed || !this.all.has(b)) {
      b.destroy();
      return;
    }
    const list = this.free.get(b.size) ?? [];
    list.push(b);
    this.free.set(b.size, list);
  }

  /**
   * Kopiert `bytes` ab `offset` aus `src` in einen Puffer des Rings, wartet auf das Mappen und gibt die Daten an
   * `use` (gültig nur während des Aufrufs); danach geht der Puffer zurück in den Ring.
   */
  async read<T>(
    parts: readonly { src: GPUBuffer; offset?: number; bytes: number }[],
    use: (data: ArrayBuffer, offsets: number[]) => T,
  ): Promise<T> {
    const offsets: number[] = [];
    let total = 0;
    for (const p of parts) {
      offsets.push(total);
      total += Math.ceil(p.bytes / 4) * 4;
    }
    const st = this.acquire(total);
    const enc = this.device.createCommandEncoder({ label: `${this.label}-read` });
    parts.forEach((p, k) => {
      enc.copyBufferToBuffer(p.src, p.offset ?? 0, st, offsets[k] as number, p.bytes);
    });
    this.device.queue.submit([enc.finish()]);
    try {
      await st.mapAsync(GPUMapMode.READ, 0, total);
    } catch (e) {
      this.release(st);
      throw e;
    }
    try {
      return use(st.getMappedRange(0, total), offsets);
    } finally {
      st.unmap();
      this.release(st);
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const b of this.all) b.destroy();
    this.all.clear();
    this.free.clear();
  }
}
