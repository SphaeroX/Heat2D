// Steuerung des Verlaufspuffers in einer Laufzeit (Task_26), ohne DOM und ohne Löser: entscheidet, wann
// aufgezeichnet wird (alle K Bilder im Lauf, beim Anhalten), spult auf Positionen, verwirft beim
// Weiterrechnen neben der Gegenwart die Zukunft und meldet den Rückspulpunkt (Sensorverlauf, Planer).
// Task_43: Positionen sind Schlüssel und die exakt nachrechenbaren Journal-Bilder dazwischen.
// Der Rechenkern (Worker bzw. GPU) steckt hinter `run`; alle Aufträge laufen strikt nacheinander.

import type { HistoryOp, HistoryResult } from "../sim/cpu/protocol";
import {
  type HistoryPosition,
  type HistoryThumb,
  historyPositions,
  nearestPosition,
} from "../sim/history/journal";
import { emptyHistoryInfo, type HistoryEntryInfo, type HistoryInfo, keyInterval } from "../sim/history/ring";

export type HistoryRun = (op: HistoryOp) => Promise<HistoryResult>;

/** Ziel beim Spulen: eine Position (Eintrag, Bild; Bild fehlt = Schlüssel) oder eine Zeit (nächste Position) */
export type HistoryTarget = { entry: number; frame?: number } | { time: number };

/** Einträge je großem Schritt (Umschalt + Pfeil) */
export const BIG_STEP = 10;

export class HistoryController {
  private base: HistoryInfo = emptyHistoryInfo();
  private cursor: { entry: number; frame: number } | null = null;
  private list: HistoryPosition[] = [];
  private seekSeq = 0;
  private frames = 0;
  private frameSeconds = 1 / 60;
  private dirty = false;
  private queue: Promise<unknown> = Promise.resolve();
  /** Zähler der Verwerfungen (Anstoß für den einmaligen Hinweis) */
  discarded = 0;

  constructor(
    private readonly run: HistoryRun,
    private readonly hooks: { onRewind: (time: number) => void; onChange: () => void },
  ) {}

  get info(): HistoryInfo {
    const slots = this.base.slots ?? 0;
    return {
      ...this.base,
      cursor: this.cursor?.entry ?? null,
      ...(this.cursor ? { cursorFrame: this.cursor.frame } : {}),
      interval: this.base.supported ? keyInterval(slots, this.frameSeconds) : 0,
    };
  }

  /** alle Positionen in Zeitfolge (Schlüssel und Journal-Bilder) */
  get positions(): readonly HistoryPosition[] {
    return this.list;
  }

  /** Index der gezeigten Position (Gegenwart = letzte) */
  get index(): number {
    const c = this.cursor;
    if (!c) return this.list.length - 1;
    return this.list.findIndex((p) => p.entry === c.entry && p.frame === c.frame);
  }

  /** gezeigter Zustand ist nicht die Gegenwart */
  get rewound(): boolean {
    return this.cursor !== null;
  }

  private serial<T>(f: () => Promise<T>): Promise<T> {
    const p = this.queue.then(f, f);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private setBase(info: HistoryInfo): void {
    this.base = info;
    this.list = historyPositions(info.entries);
  }

  private take(r: HistoryResult): HistoryEntryInfo | null {
    this.setBase(r.info);
    this.hooks.onChange();
    return r.entry;
  }

  /** Übersicht von außen nachführen (z. B. nachgelesene Zeit eines Eintrags) */
  update(info: HistoryInfo): void {
    this.setBase(info);
    this.hooks.onChange();
  }

  /** Übersicht beim Rechenkern abfragen (z. B. nach einem Szenenwechsel ohne Leeren) */
  refresh(): Promise<void> {
    return this.serial(async () => {
      this.take(await this.run({ op: "info" }));
    });
  }

  /** Vorschaubild eines Eintrags (längere Seite ≤ max); null ohne Eintrag oder Rechenkern-Unterstützung */
  thumb(entry: number, max = 64): Promise<HistoryThumb | null> {
    return this.serial(async () => (await this.run({ op: "thumb", entry, max })).thumb ?? null);
  }

  /** Budget setzen (Byte, 0 = aus) und Verlauf leeren */
  init(bytes: number): Promise<void> {
    return this.setBudget(bytes);
  }

  setBudget(bytes: number): Promise<void> {
    return this.serial(async () => {
      this.cursor = null;
      this.frames = 0;
      this.take(await this.run({ op: "budget", bytes }));
    });
  }

  /** Verlaufsgrenze (Szene, Betriebsart, Modus, Reset, Laden): alles verwerfen */
  clear(): Promise<void> {
    return this.serial(async () => {
      this.cursor = null;
      this.frames = 0;
      this.dirty = false;
      this.take(await this.run({ op: "clear" }));
    });
  }

  /** Aktuellen Zustand sichern (ohne Verlauf: ohne Wirkung) */
  capture(jump?: "steady"): Promise<HistoryEntryInfo | null> {
    return this.serial(() => this.captureNow(jump));
  }

  private async captureNow(jump?: "steady"): Promise<HistoryEntryInfo | null> {
    this.frames = 0;
    this.dirty = false;
    if (!this.base.supported) return null;
    this.cursor = null;
    return this.take(await this.run(jump ? { op: "capture", jump } : { op: "capture" }));
  }

  /** Nach einem Bild mit Schritten im Lauf: alle K Bilder ein Eintrag */
  afterFrame(frameSeconds: number): Promise<void> {
    if (Number.isFinite(frameSeconds) && frameSeconds > 0) this.frameSeconds = frameSeconds;
    this.dirty = true;
    if (!this.base.supported) return Promise.resolve();
    this.frames++;
    if (this.frames < Math.max(1, this.info.interval)) return Promise.resolve();
    return this.capture().then(() => undefined);
  }

  /** Schritte außerhalb des Laufs (Einzelschritt) */
  markDirty(): void {
    this.dirty = true;
  }

  /** Beim Anhalten: Gegenwart sichern, wenn seit dem letzten Eintrag gerechnet wurde */
  pause(): Promise<void> {
    return this.serial(async () => {
      if (this.dirty && this.cursor === null) await this.captureNow();
    });
  }

  private async restore(id: number, frame = 0): Promise<HistoryEntryInfo | null> {
    if (this.dirty && this.cursor === null) await this.captureNow();
    const e = this.take(
      await this.run(frame > 0 ? { op: "restore", entry: id, frame } : { op: "restore", entry: id }),
    );
    if (e) {
      const last = this.list.at(-1);
      this.cursor = last && last.entry === id && last.frame === frame ? null : { entry: id, frame };
    }
    this.hooks.onChange();
    return e;
  }

  seek(target: HistoryTarget): Promise<HistoryEntryInfo | null> {
    // Ziehen am Regler (Task_43): ein überholter, noch nicht begonnener Auftrag entfällt (Neuberechnung kostet)
    const my = ++this.seekSeq;
    return this.serial(async () => {
      if (my !== this.seekSeq) return null;
      if ("entry" in target) return this.restore(target.entry, target.frame ?? 0);
      const p = this.list[nearestPosition(this.list, target.time)];
      return p ? this.restore(p.entry, p.frame) : null;
    });
  }

  /** Eine (bzw. BIG_STEP) Positionen zurück/vor; null am Rand */
  step(direction: -1 | 1, big = false): Promise<HistoryEntryInfo | null> {
    return this.serial(async () => {
      const list = this.list;
      if (list.length === 0) return null;
      const i = this.index;
      const at = i < 0 ? list.length - 1 : i;
      const j = Math.min(list.length - 1, Math.max(0, at + direction * (big ? BIG_STEP : 1)));
      if (j === at) return null;
      const p = list[j] as HistoryPosition;
      return this.restore(p.entry, p.frame);
    });
  }

  /** Vor dem Weiterrechnen (Start, Einzelschritt, Bearbeiten): neben der Gegenwart die Zukunft verwerfen */
  resume(): Promise<void> {
    return this.serial(async () => {
      const c = this.cursor;
      if (c === null) return;
      const p = this.list.find((x) => x.entry === c.entry && x.frame === c.frame);
      this.cursor = null;
      this.take(
        await this.run(
          c.frame > 0
            ? { op: "truncate", entry: c.entry, frame: c.frame }
            : { op: "truncate", entry: c.entry },
        ),
      );
      this.discarded++;
      if (p) this.hooks.onRewind(p.time);
      this.hooks.onChange();
    });
  }
}
