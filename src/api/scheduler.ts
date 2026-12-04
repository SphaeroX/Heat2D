// Aufgaben in simulierter Zeit (Task_18): „bei t = 3600 s Heizung aus“, „alle 60 s Sensor loggen“.
// Die Laufzeit läuft nie über `limit` hinaus (letzter Schritt verkürzt), meldet ihre Zeit mit `advance` und
// der Planer feuert die fälligen Aufgaben mit ihrer **geplanten** Zeit – unabhängig von der Bildrate.
// Gibt eine Aufgabe ein Promise zurück, hält die Simulation an ihrer Zeit, bis es erfüllt ist.

export type TaskCallback = (time: number) => unknown;

export interface ScheduledEvent {
  readonly id: number;
  /** geplante Zeit dieses Auslösens, s */
  readonly time: number;
}

interface Entry {
  id: number;
  seq: number;
  cb: TaskCallback;
  /** nächste Auslösezeit, s */
  next: number;
  /** Periode (periodisch) bzw. 0 (einmalig) */
  period: number;
  start: number;
  /** Zeit des Auslösens, in dem die Aufgabe angelegt wurde (Folgeaufgabe), sonst null */
  born: number | null;
}

/** Toleranz beim Erreichen einer Ereigniszeit (GPU-Uhren in f32-Paaren). */
const eps = (t: number) => 1e-9 * Math.max(1, Math.abs(t));

export class SimScheduler {
  private entries: Entry[] = [];
  private now = 0;
  private ids = 0;
  private seqs = 0;
  private holding: number | null = null;
  /** gefeuerte einmalige Aufgaben mit Auslösezeit (für `rewind`) */
  private fired: Entry[] = [];
  /** Zeit des gerade feuernden Auslösens (Herkunft neu angelegter Aufgaben) */
  private firing: number | null = null;
  /** Testhaken/Protokoll: jedes Auslösen */
  onFire: ((ev: ScheduledEvent) => void) | null = null;
  /** Fehler einer Aufgabe (die Simulation läuft weiter) */
  onError: ((e: unknown, ev: ScheduledEvent) => void) | null = null;
  /** Grenze hat sich geändert (Laufzeit nachführen) */
  onLimit: ((limit: number) => void) | null = null;

  private known = false;

  /** zuletzt gemeldete simulierte Zeit (Bild oder Zeitsprung); null, solange keine gemeldet wurde */
  get time(): number | null {
    return this.known ? this.now : null;
  }

  /** Anzahl geplanter Aufgaben */
  get pending(): number {
    return this.entries.length;
  }

  /** Eine Aufgabe läuft noch (Promise offen): die Simulation hält. */
  get busy(): boolean {
    return this.holding !== null;
  }

  /** Simulierte Zeit, über die die Laufzeit nicht hinauslaufen darf (∞ = keine Grenze). */
  get limit(): number {
    if (this.holding !== null) return this.holding;
    let m = Number.POSITIVE_INFINITY;
    for (const e of this.entries) m = Math.min(m, e.next);
    return Math.max(m, this.now);
  }

  /** Einmalig bei simulierter Zeit `time` (s); liegt sie zurück, beim nächsten `advance`. */
  at(time: number, cb: TaskCallback): number {
    if (!Number.isFinite(time)) throw new RangeError(`Zeit ungültig: ${time}`);
    return this.add({ cb, next: time, period: 0, start: time });
  }

  /** Periodisch alle `period` s, erstmals bei `start` (Standard: jetzt + Periode). */
  every(period: number, cb: TaskCallback, opts: { start?: number } = {}): number {
    if (!(period > 0) || !Number.isFinite(period)) throw new RangeError(`Periode muss > 0 sein: ${period}`);
    const start = opts.start ?? this.now + period;
    if (!Number.isFinite(start)) throw new RangeError(`Zeit ungültig: ${start}`);
    return this.add({ cb, next: start, period, start });
  }

  cancel(id: number): boolean {
    const n = this.entries.length;
    this.entries = this.entries.filter((e) => e.id !== id);
    if (this.entries.length !== n) this.changed();
    return this.entries.length !== n;
  }

  /** Alle Aufgaben entfernen. */
  clear(): void {
    this.entries = [];
    this.fired = [];
    this.holding = null;
    this.changed();
  }

  /**
   * Simulierte Zeit nach einem Bild: feuert alle fälligen Aufgaben in Zeit- und Anmeldereihenfolge, bis eine
   * ein Promise liefert (dann wird gehalten).
   */
  advance(time: number): void {
    this.now = time;
    this.known = true;
    if (this.holding !== null) return;
    for (;;) {
      const e = this.earliest();
      if (!e || e.next > time + eps(time)) break;
      const ev: ScheduledEvent = { id: e.id, time: e.next };
      if (e.period > 0) e.next = e.start + Math.round((e.next - e.start) / e.period + 1) * e.period;
      else {
        this.entries = this.entries.filter((x) => x !== e);
        this.fired.push(e);
      }
      this.onFire?.(ev);
      let r: unknown;
      this.firing = ev.time;
      try {
        r = e.cb(ev.time);
      } catch (err) {
        this.onError?.(err, ev);
      } finally {
        this.firing = null;
      }
      if (r && typeof (r as Promise<unknown>).then === "function") {
        this.holding = ev.time;
        (r as Promise<unknown>).then(
          () => this.release(),
          (err) => {
            this.onError?.(err, ev);
            this.release();
          },
        );
        this.changed();
        return;
      }
    }
    this.changed();
  }

  /** Zeitsprung (Reset auf t = 0, neue Szene): einmalige Aufgaben bleiben, periodische setzen neu auf. */
  reset(time: number): void {
    this.now = time;
    this.known = true;
    this.holding = null;
    for (const e of this.entries) {
      if (e.period > 0) {
        const k = time < e.start ? 0 : Math.floor((time - e.start) / e.period + 1e-12) + 1;
        e.next = e.start + k * e.period;
      }
    }
    this.changed();
  }

  /**
   * Verlauf zurückgespult auf die Zeit `time` (Task_26): nach `time` gefeuerte einmalige Aufgaben feuern
   * erneut, periodische setzen nach `time` neu auf, von später feuernden Aufgaben angelegte Folgeaufgaben
   * werden entfernt (sie entstehen beim Weiterrechnen neu). Variablen im Skript spult das nicht zurück.
   */
  rewind(time: number): void {
    const later = (t: number | null) => t !== null && t > time + eps(time);
    this.entries = this.entries.filter((e) => !later(e.born));
    const back = this.fired.filter((e) => later(e.next) && !later(e.born));
    this.fired = this.fired.filter((e) => !later(e.next));
    this.entries.push(...back);
    this.reset(time);
  }

  private release(): void {
    this.holding = null;
    this.advance(this.now);
  }

  private add(e: Omit<Entry, "id" | "seq" | "born">): number {
    const id = ++this.ids;
    this.entries.push({ ...e, id, seq: ++this.seqs, born: this.firing });
    this.changed();
    return id;
  }

  private earliest(): Entry | undefined {
    let best: Entry | undefined;
    for (const e of this.entries) {
      if (!best || e.next < best.next || (e.next === best.next && e.seq < best.seq)) best = e;
    }
    return best;
  }

  private lastLimit = Number.POSITIVE_INFINITY;
  private changed(): void {
    const l = this.limit;
    if (l === this.lastLimit) return;
    this.lastLimit = l;
    this.onLimit?.(l);
  }
}
