// Verlaufspuffer (Task_26): Ring fester Platzzahl über einem Speicherbudget. Der Ring verwaltet nur
// Metadaten und Platzindizes; die Zustände selbst liegen bei der Laufzeit (GPU-Puffer bzw. Arrays im
// Worker). Ältester Eintrag wird überschrieben. Herleitung: docs/research/Task_26-verlaufspuffer.md. Kein DOM.

/** Unter dieser Platzzahl ist der Verlauf aus (zu wenig Speicher). */
export const MIN_SLOTS = 4;
/** Zielspanne des Rings in Wandzeit (s): die letzten ≈ 60 s Laufzeit */
export const TARGET_SPAN_S = 60;

export interface HistoryEntryInfo {
  /** fortlaufende Kennung (steigt monoton, auch über Überschreiben hinweg) */
  id: number;
  /** simulierte Zeit, s */
  time: number;
  stepCount: number;
  /** Sprung: Eintrag nach „Stationär lösen“ */
  jump?: "steady";
  /** exakt erreichbare Bilder nach diesem Schlüssel (Bild-Journal, Task_43): Zeit und Schrittzahl je Bild */
  frames?: { time: number; stepCount: number }[];
  /** Szenenstand des Eintrags (Task_43, Variante B): Nummer der Szene, mit der er gerechnet wurde */
  scene?: number;
}

export interface HistoryInfo {
  supported: boolean;
  /** Grund, wenn nicht unterstützt */
  reason?: "budget" | "off" | "unavailable";
  entries: HistoryEntryInfo[];
  /** gewählter Eintrag (Id) im Pausenzustand neben der Gegenwart, sonst null */
  cursor: number | null;
  /** Bild im gewählten Eintrag (Task_43; 0 oder fehlt = Schlüsselzustand) */
  cursorFrame?: number;
  /** Id des jüngsten Eintrags */
  head: number | null;
  /** Zeitspanne zwischen ältestem und jüngstem Eintrag, s */
  span: number;
  usedBytes: number;
  budgetBytes: number;
  /** Abstand der Einträge in Bildern */
  interval: number;
  /** Plätze im Budget (0 ohne Verlauf) */
  slots?: number;
}

export const emptyHistoryInfo = (budgetBytes = 0, reason: HistoryInfo["reason"] = "off"): HistoryInfo => ({
  supported: false,
  reason,
  entries: [],
  cursor: null,
  head: null,
  span: 0,
  usedBytes: 0,
  budgetBytes,
  interval: 0,
});

export type RingEntry<M> = M & { id: number; slot: number };

export class HistoryRing<M extends { time: number }> {
  readonly slots: number;
  private list: RingEntry<M>[] = [];
  private nextId = 1;
  private free: number[];

  constructor(
    readonly budgetBytes: number,
    readonly slotBytes: number,
  ) {
    this.slots = slotBytes > 0 ? Math.max(0, Math.floor(budgetBytes / slotBytes)) : 0;
    this.free = Array.from({ length: this.slots }, (_, i) => i);
  }

  get supported(): boolean {
    return this.slots >= MIN_SLOTS;
  }

  /** Einträge, älteste zuerst */
  get entries(): readonly RingEntry<M>[] {
    return this.list;
  }

  get usedBytes(): number {
    return this.list.length * this.slotBytes;
  }

  get span(): number {
    const a = this.list[0];
    const b = this.list.at(-1);
    return a && b ? b.time - a.time : 0;
  }

  /** Neuen Eintrag anlegen; überschreibt bei vollem Ring den ältesten. Liefert den Eintrag samt Platz. */
  push(meta: M): RingEntry<M> {
    if (!this.supported) throw new Error("Verlauf nicht verfügbar (zu wenig Speicher)");
    let slot = this.free.shift();
    if (slot === undefined) {
      const old = this.list.shift() as RingEntry<M>;
      slot = old.slot;
    }
    const e = { ...meta, id: this.nextId++, slot } as RingEntry<M>;
    this.list.push(e);
    return e;
  }

  get(id: number): RingEntry<M> | undefined {
    return this.list.find((e) => e.id === id);
  }

  /** nächstgelegener Eintrag zur Zeit t (Gleichstand → der frühere), null bei leerem Ring */
  findByTime(t: number): RingEntry<M> | null {
    let best: RingEntry<M> | null = null;
    let bd = Number.POSITIVE_INFINITY;
    for (const e of this.list) {
      const d = Math.abs(e.time - t);
      if (d < bd) {
        best = e;
        bd = d;
      }
    }
    return best;
  }

  /** Alle Einträge nach `id` entfernen (Zukunft verwerfen); ihre Plätze werden frei. */
  truncateAfter(id: number): void {
    const keep: RingEntry<M>[] = [];
    for (const e of this.list) {
      if (e.id <= id) keep.push(e);
      else this.free.push(e.slot);
    }
    this.list = keep;
  }

  clear(): void {
    for (const e of this.list) this.free.push(e.slot);
    this.list = [];
  }
}

/** Abstand der Einträge in Bildern: Zielspanne gleichmäßig über alle Plätze, mindestens 1. */
export function keyInterval(slots: number, frameSeconds: number, targetSpan = TARGET_SPAN_S): number {
  if (slots <= 0) return 0;
  return Math.max(1, Math.round(targetSpan / frameSeconds / slots));
}

/**
 * Größe eines verlustfreien Vollzustands in Byte (Research 5.1): θ und Kompensationsterm (je 4 B je Zelle);
 * mit Strömung u, v, Druck samt Randdruck (n + 3·2(nx+ny)) und Uhr (32 B); Radiosität 4 B je Stück.
 */
export function stateBytes(grid: { nx: number; ny: number }, o: { flow: boolean; patches: number }): number {
  const { nx, ny } = grid;
  const n = nx * ny;
  let b = 8 * n;
  if (o.flow) b += 4 * (nx + 1) * ny + 4 * nx * (ny + 1) + 4 * (n + 3 * 2 * (nx + ny)) + 32;
  return b + 4 * o.patches;
}
