// Bild-Journal des Verlaufs (Task_43): Zu jedem Schlüsselzustand die danach gerechneten Bilder (Zeit,
// Schrittzahl und – beim Besitzer – die Eingaben des Bilds). Eine Zwischenposition entsteht exakt durch
// Zurücksetzen auf den Schlüssel (oder einen Arbeitsplatz) und Nachrechnen der Bilder. Bisektion: beim
// Nachrechnen werden Mittelpunkte als Arbeitsplätze abgelegt, damit ein Rückwärtslauf Bild für Bild
// O(K log K) statt O(K²) kostet. Herleitung: docs/research/Task_43-verlauf-stufe2.md. Kein DOM, kein Löser.

import type { HistoryEntryInfo } from "./ring";

/** Arbeitsplätze für die Bisektion (zusätzliche Zustände, nur für den gerade gespulten Eintrag) */
export const WORK_SLOTS = 4;

export interface JournalFrame {
  /** simulierte Zeit nach dem Bild, s */
  time: number;
  stepCount: number;
}

export interface ReplayPlan<W> {
  /** Startbild (0 = Schlüssel) */
  start: number;
  /** true: ab dem aktuellen Zustand weiter (kein Zurücksetzen) */
  fromCurrent: boolean;
  /** Zustand des Arbeitsplatzes am Start; null = Schlüssel bzw. aktueller Zustand */
  state: W | null;
  /** Bilder, nach denen ein Arbeitsplatz abgelegt werden soll (`saveWork`) */
  saves: number[];
}

interface Segment<F> {
  frames: F[];
  /** false: die Kette ist abgerissen (nicht nachrechenbares Bild), es wird nichts mehr angehängt */
  open: boolean;
}

export class FrameJournal<F extends JournalFrame, W> {
  private segs = new Map<number, Segment<F>>();
  /** Position des Rechenkerns: Eintrag und Bild (0 = Schlüssel); null = unbekannt (nicht aufzeichnen) */
  private pos: { entry: number; frame: number } | null = null;
  private workEntry: number | null = null;
  private work = new Map<number, W>();

  constructor(readonly workSlots = WORK_SLOTS) {}

  get position(): { entry: number; frame: number } | null {
    return this.pos ? { ...this.pos } : null;
  }

  get workCount(): number {
    return this.work.size;
  }

  /**
   * neuer Schlüsselzustand: leeres Journal, Position am Schlüssel. `at` = Zeit/Schrittzahl des Schlüssels: Ist das
   * letzte Journal-Bild des vorigen Eintrags genau dieser Zustand (Sichern nach dem Bild), fällt es weg.
   */
  startKey(id: number, at?: JournalFrame): void {
    const p = this.pos;
    const prev = p ? this.segs.get(p.entry) : undefined;
    const last = prev?.frames.at(-1);
    if (
      at &&
      p &&
      prev &&
      last &&
      p.frame === prev.frames.length &&
      last.time === at.time &&
      last.stepCount === at.stepCount
    )
      prev.frames.pop();
    this.segs.set(id, { frames: [], open: true });
    this.pos = { entry: id, frame: 0 };
  }

  /** Nach einem gerechneten Bild: anhängen, wenn der Kern am Ende des Journals steht; null = nicht nachrechenbar */
  record(frame: F | null): void {
    const p = this.pos;
    if (!p) return;
    const seg = this.segs.get(p.entry);
    if (!seg?.open || p.frame !== seg.frames.length) {
      this.pos = null;
      return;
    }
    if (!frame) {
      seg.open = false;
      this.pos = null;
      return;
    }
    seg.frames.push(frame);
    p.frame++;
  }

  /** Zustand ohne Bild geändert (Sprung, Szenenwechsel ohne Schlüssel): bis zum nächsten Schlüssel nicht aufzeichnen */
  breakChain(): void {
    this.pos = null;
  }

  frames(id: number): readonly F[] {
    return this.segs.get(id)?.frames ?? [];
  }

  /** Weiterrechnen ab (id, k): spätere Einträge und Bilder fallen weg, aufgezeichnet wird ab dort */
  truncate(id: number, k: number): void {
    for (const key of [...this.segs.keys()]) if (key > id) this.segs.delete(key);
    const seg = this.segs.get(id);
    if (seg) {
      seg.frames.length = Math.max(0, Math.min(seg.frames.length, k));
      seg.open = true;
      this.pos = { entry: id, frame: seg.frames.length };
    } else this.pos = null;
    if (this.workEntry !== id) this.dropWork();
    else for (const f of [...this.work.keys()]) if (f > k) this.work.delete(f);
  }

  /** nur diese Einträge behalten (Ring hat ältere überschrieben) */
  retain(ids: Iterable<number>): void {
    const keep = new Set(ids);
    for (const key of [...this.segs.keys()]) if (!keep.has(key)) this.segs.delete(key);
    if (this.pos && !keep.has(this.pos.entry)) this.pos = null;
    if (this.workEntry !== null && !keep.has(this.workEntry)) this.dropWork();
  }

  clear(): void {
    this.segs.clear();
    this.pos = null;
    this.dropWork();
  }

  private dropWork(): void {
    this.work.clear();
    this.workEntry = null;
  }

  /** Wie Bild k hinter Eintrag id erreicht wird; null, wenn es das Bild nicht gibt */
  plan(id: number, k: number): ReplayPlan<W> | null {
    const seg = this.segs.get(id);
    if (!seg || !Number.isInteger(k) || k < 0 || k > seg.frames.length) return null;
    if (this.workEntry !== id) this.dropWork();
    for (const f of [...this.work.keys()]) if (f > k) this.work.delete(f);
    let start = 0;
    let state: W | null = null;
    for (const [f, w] of this.work)
      if (f > start) {
        start = f;
        state = w;
      }
    const p = this.pos;
    const fromCurrent = !!p && p.entry === id && p.frame <= k && p.frame >= start;
    if (fromCurrent && p) {
      start = p.frame;
      state = null;
    }
    const saves: number[] = [];
    let s = start;
    while (k - s >= 2 && this.work.size + saves.length < this.workSlots) {
      const m = s + Math.floor((k - s) / 2);
      saves.push(m);
      s = m;
    }
    return { start, fromCurrent, state, saves };
  }

  saveWork(id: number, frame: number, state: W): void {
    if (this.workEntry !== id) this.dropWork();
    this.workEntry = id;
    if (this.work.size < this.workSlots || this.work.has(frame)) this.work.set(frame, state);
  }

  /** Rechenkern steht jetzt bei (id, k) */
  arrive(id: number, k: number): void {
    this.pos = { entry: id, frame: k };
  }
}

/** Position auf der Zeitleiste: Schlüssel (frame 0) oder Journal-Bild */
export interface HistoryPosition {
  entry: number;
  frame: number;
  time: number;
  stepCount: number;
}

/** Alle Positionen in Zeitfolge: je Eintrag der Schlüssel, danach seine Journal-Bilder */
export function historyPositions(entries: readonly HistoryEntryInfo[]): HistoryPosition[] {
  const out: HistoryPosition[] = [];
  for (const e of entries) {
    out.push({ entry: e.id, frame: 0, time: e.time, stepCount: e.stepCount });
    e.frames?.forEach((f, i) => {
      out.push({ entry: e.id, frame: i + 1, time: f.time, stepCount: f.stepCount });
    });
  }
  return out;
}

/** Index der Position, die der Zeit t am nächsten liegt (Gleichstand → die frühere); −1 ohne Positionen */
export function nearestPosition(list: readonly HistoryPosition[], t: number): number {
  let best = -1;
  let bd = Number.POSITIVE_INFINITY;
  list.forEach((p, i) => {
    const d = Math.abs(p.time - t);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

/** Vorschaubild eines Verlaufseintrags (Task_43): Blockmittel der Temperatur in K, zeilenweise wie das Gitter */
export interface HistoryThumb {
  w: number;
  h: number;
  data: Float64Array;
}

/** Blockmittel eines Feldes (nx × ny, zeilenweise) mit Kantenlänge b = ⌈max(nx, ny)/max⌉, plus `offset` */
export function blockMean(
  T: ArrayLike<number>,
  nx: number,
  ny: number,
  max: number,
  offset = 0,
): HistoryThumb {
  const b = Math.max(1, Math.ceil(Math.max(nx, ny) / Math.max(1, max)));
  const w = Math.ceil(nx / b);
  const h = Math.ceil(ny / b);
  const data = new Float64Array(w * h);
  const cnt = new Float64Array(w * h);
  for (let j = 0; j < ny; j++) {
    const row = Math.floor(j / b) * w;
    for (let i = 0; i < nx; i++) {
      const q = row + Math.floor(i / b);
      data[q] = (data[q] as number) + (T[j * nx + i] as number);
      cnt[q] = (cnt[q] as number) + 1;
    }
  }
  for (let q = 0; q < data.length; q++) data[q] = (data[q] as number) / (cnt[q] as number) + offset;
  return { w, h, data };
}
