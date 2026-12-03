// Hauptthread-Seite der Skriptkonsole (Task_18): startet Skripte in der Sandbox, beantwortet deren
// API-Aufrufe über `HeatApi` und hängt ihre geplanten Aufgaben in den Planer (simulierte Zeit). Während eine
// Aufgabe im Skript läuft, hält die Simulation an ihrer Zeit (höchstens TASK_TIMEOUT_MS Wandzeit).

import { parseQuantity } from "../../core/units/units";
import type { HeatApi } from "../api";
import type { FromScript, PrintLevel, ToScript } from "./protocol";

/** Längste Wandzeit einer geplanten Aufgabe, bevor die Simulation ohne sie weiterläuft. */
export const TASK_TIMEOUT_MS = 10_000;

export interface ScriptConnection {
  post(m: ToScript): void;
  /** Sandbox beenden (Worker: terminate) */
  terminate(): void;
}

/** Baut die Verbindung zur Sandbox; `onMessage` empfängt deren Nachrichten. */
export type ScriptConnector = (onMessage: (m: FromScript) => void) => ScriptConnection;

export interface PrintEntry {
  level: PrintLevel;
  text: string;
}

export interface RunResult {
  ok: boolean;
  text: string;
}

function toSeconds(v: number | string | undefined): number | null {
  if (v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : Number.NaN;
  const locale = v.includes(",") && !v.includes(".") ? "de" : "en";
  return parseQuantity(v, "time", locale, { unit: "s" }) ?? Number.NaN;
}

export class ScriptHost {
  private conn: ScriptConnection | null = null;
  private runs = new Map<number, (r: RunResult) => void>();
  private runId = 0;
  /** Skript-Aufgabe → Planer-ID */
  private tasks = new Map<number, number>();
  private firing = new Map<number, () => void>();
  onPrint: ((e: PrintEntry) => void) | null = null;
  /** Anzahl aktiver Aufgaben hat sich geändert */
  onTasks: ((n: number) => void) | null = null;

  constructor(
    private readonly api: HeatApi,
    private readonly connect: ScriptConnector,
  ) {}

  /** aktive geplante Aufgaben */
  get taskCount(): number {
    return this.tasks.size;
  }

  /** läuft gerade ein Skriptrumpf */
  get running(): boolean {
    return this.runs.size > 0;
  }

  /** Skript ausführen (Rumpf einer async-Funktion); Ergebnis bzw. Fehler als Text. */
  run(source: string): Promise<RunResult> {
    const conn = this.ensure();
    const id = ++this.runId;
    return new Promise((resolve) => {
      this.runs.set(id, resolve);
      conn.post({ type: "run", id, source, commands: this.api.list().map((c) => c.name) });
    });
  }

  /** Sandbox beenden: laufende Skripte abbrechen, alle Aufgaben abmelden, Simulation freigeben. */
  stop(): void {
    this.conn?.terminate();
    this.conn = null;
    for (const resolve of this.runs.values()) resolve({ ok: false, text: "abgebrochen" });
    this.runs.clear();
    for (const id of this.tasks.values()) this.api.scheduler.cancel(id);
    this.tasks.clear();
    for (const release of this.firing.values()) release();
    this.firing.clear();
    this.onTasks?.(0);
  }

  private ensure(): ScriptConnection {
    this.conn ??= this.connect((m) => this.receive(m));
    return this.conn;
  }

  private print(level: PrintLevel, text: string): void {
    this.onPrint?.({ level, text });
  }

  private receive(m: FromScript): void {
    const conn = this.conn;
    if (!conn) return;
    switch (m.type) {
      case "call":
        void this.api.call(m.name, m.params).then((result) => {
          try {
            this.conn?.post({ type: "result", cid: m.cid, result });
          } catch (e) {
            // nicht klonbares Ergebnis: als Fehler melden, statt den Aufruf hängen zu lassen
            const message = `Ergebnis nicht übertragbar: ${(e as Error).message}`;
            this.conn?.post({
              type: "result",
              cid: m.cid,
              result: { ok: false, error: { code: "internal", message } },
            });
          }
        });
        return;
      case "print":
        this.print(m.level, m.text);
        return;
      case "done": {
        const r = this.runs.get(m.id);
        this.runs.delete(m.id);
        r?.({ ok: m.ok, text: m.text });
        return;
      }
      case "schedule":
        this.schedule(m);
        return;
      case "cancel": {
        const id = this.tasks.get(m.sid);
        if (id !== undefined) this.api.scheduler.cancel(id);
        this.tasks.delete(m.sid);
        this.onTasks?.(this.tasks.size);
        return;
      }
      case "fired": {
        if (m.error) this.print("error", `Aufgabe ${m.sid}: ${m.error}`);
        const release = this.firing.get(m.sid);
        this.firing.delete(m.sid);
        release?.();
        return;
      }
    }
  }

  private schedule(m: Extract<FromScript, { type: "schedule" }>): void {
    const sch = this.api.scheduler;
    const fire = (time: number) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          if (this.firing.get(m.sid) === done) {
            this.firing.delete(m.sid);
            this.print(
              "warn",
              `Aufgabe ${m.sid} braucht länger als ${TASK_TIMEOUT_MS / 1000} s – Simulation läuft weiter`,
            );
            resolve();
          }
        }, TASK_TIMEOUT_MS);
        const done = () => {
          clearTimeout(timer);
          resolve();
        };
        this.firing.set(m.sid, done);
        this.conn?.post({ type: "fire", sid: m.sid, time });
      });
    try {
      let id: number;
      if (m.mode === "at") {
        const t = toSeconds(m.time);
        if (t === null || !Number.isFinite(t)) throw new RangeError(`Zeit ungültig: ${String(m.time)}`);
        id = sch.at(t, (time) => {
          this.tasks.delete(m.sid);
          this.onTasks?.(this.tasks.size);
          return fire(time);
        });
      } else {
        const period = toSeconds(m.period);
        const start = toSeconds(m.start);
        if (period === null || !Number.isFinite(period))
          throw new RangeError(`Periode ungültig: ${String(m.period)}`);
        if (start !== null && !Number.isFinite(start))
          throw new RangeError(`Startzeit ungültig: ${String(m.start)}`);
        id = sch.every(period, fire, start !== null ? { start } : {});
      }
      this.tasks.set(m.sid, id);
      this.onTasks?.(this.tasks.size);
    } catch (e) {
      this.conn?.post({ type: "scheduleError", sid: m.sid, message: (e as Error).message });
    }
  }
}

/** Verbindung im selben Thread (Tests, Node): gleiche Nachrichten, asynchron und geklont. */
export function inProcessConnector(
  create: (post: (m: FromScript) => void) => (m: ToScript) => void,
): ScriptConnector {
  return (onMessage) => {
    let alive = true;
    const receive = create((m) => {
      const c = structuredClone(m);
      queueMicrotask(() => alive && onMessage(c));
    });
    return {
      post: (m) => {
        const c = structuredClone(m);
        queueMicrotask(() => alive && receive(c));
      },
      terminate: () => {
        alive = false;
      },
    };
  };
}
