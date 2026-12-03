// Skript-Laufzeit der Konsole (Task_18), läuft im Worker (`worker.ts`, dort zusätzlich ohne Netz-/DOM-Globals)
// bzw. in Tests im selben Thread. Skripte sind JavaScript (async-Funktionsrumpf, `await` erlaubt) und sehen nur
// `heat` (Kommando-API) und `console`; die gefährlichen Globals sind als Parameter verdeckt.

import type { FromScript, PrintLevel, ToScript } from "./protocol";

/** Fehler eines API-Kommandos im Skript (mit Code und Parameterpfad). */
export class HeatError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly path?: string,
  ) {
    super(message);
    this.name = "HeatError";
  }
}

/** Namen, die im Skript verdeckt werden (zusätzlich zur Bereinigung des Worker-Globals). */
export const SHADOWED = [
  "self",
  "globalThis",
  "window",
  "document",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "importScripts",
  "postMessage",
  "addEventListener",
  "onmessage",
  "indexedDB",
  "caches",
  "Worker",
  "SharedWorker",
  "BroadcastChannel",
  "WebTransport",
  "navigator",
  "location",
  "close",
] as const;

function show(v: unknown): string {
  if (typeof v === "string") return v;
  if (v === undefined) return "undefined";
  if (typeof v === "number" || typeof v === "boolean" || v === null) return String(v);
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  try {
    return JSON.stringify(
      v,
      (_k, x) => (x instanceof Float64Array || x instanceof Float32Array ? Array.from(x) : x),
      2,
    );
  } catch {
    return String(v);
  }
}

/** Erzeugt die Laufzeit; `post` schickt Nachrichten an den Hauptthread. Rückgabe: Empfänger. */
export function createScriptRuntime(post: (m: FromScript) => void): (m: ToScript) => void {
  let cid = 0;
  let sid = 0;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
  const tasks = new Map<number, (t: number) => unknown>();

  const print = (level: PrintLevel, args: unknown[]) =>
    post({ type: "print", level, text: args.map(show).join(" ") });
  const console = {
    log: (...a: unknown[]) => print("log", a),
    info: (...a: unknown[]) => print("log", a),
    warn: (...a: unknown[]) => print("warn", a),
    error: (...a: unknown[]) => print("error", a),
  };

  const call = (name: string, params?: unknown): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const id = ++cid;
      pending.set(id, { resolve, reject });
      post({ type: "call", cid: id, name, params: params === undefined ? {} : params });
    });

  const fnCheck = (fn: unknown) => {
    if (typeof fn !== "function") throw new TypeError("Aufgabe muss eine Funktion sein");
  };

  function heatObject(commands: readonly string[]) {
    const heat: Record<string, unknown> = {
      call,
      /** einmalig bei simulierter Zeit t (s oder Text mit Einheit, z. B. "1 h") */
      at(time: number | string, fn: (t: number) => unknown): number {
        fnCheck(fn);
        const id = ++sid;
        tasks.set(id, fn);
        post({ type: "schedule", sid: id, mode: "at", time });
        return id;
      },
      /** periodisch alle `period` (s oder Text), erstmals bei opts.start (Standard: jetzt + Periode) */
      every(
        period: number | string,
        fn: (t: number) => unknown,
        opts: { start?: number | string } = {},
      ): number {
        fnCheck(fn);
        const id = ++sid;
        tasks.set(id, fn);
        post({
          type: "schedule",
          sid: id,
          mode: "every",
          period,
          ...(opts.start !== undefined ? { start: opts.start } : {}),
        });
        return id;
      },
      cancel(id: number): void {
        tasks.delete(id);
        post({ type: "cancel", sid: id });
      },
    };
    for (const name of commands) {
      const [group, cmd] = name.split(".") as [string, string];
      if (!heat[group]) heat[group] = {};
      const g = heat[group] as Record<string, unknown>;
      g[cmd] = (params?: unknown) => call(name, params);
    }
    return Object.freeze(heat);
  }

  async function run(id: number, source: string, commands: readonly string[]) {
    let fn: (...a: unknown[]) => Promise<unknown>;
    if (/\bimport\s*\(/.test(source)) {
      post({
        type: "done",
        id,
        ok: false,
        text: "Error: import() ist in Skripten nicht erlaubt (kein Nachladen von Code)",
      });
      return;
    }
    try {
      // async-Funktionsrumpf im strikten Modus; verdeckte Namen als Parameter (Wert undefined)
      fn = new Function(
        "heat",
        "console",
        ...SHADOWED,
        `"use strict"; return (async () => {\n${source}\n})();`,
      ) as typeof fn;
    } catch (e) {
      post({ type: "done", id, ok: false, text: show(e) });
      return;
    }
    try {
      const v = await fn(heatObject(commands), console);
      post({ type: "done", id, ok: true, text: v === undefined ? "" : show(v) });
    } catch (e) {
      post({ type: "done", id, ok: false, text: show(e) });
    }
  }

  return (m) => {
    switch (m.type) {
      case "run":
        void run(m.id, m.source, m.commands);
        return;
      case "result": {
        const p = pending.get(m.cid);
        if (!p) return;
        pending.delete(m.cid);
        if (m.result.ok) p.resolve(m.result.value);
        else p.reject(new HeatError(m.result.error.message, m.result.error.code, m.result.error.path));
        return;
      }
      case "scheduleError":
        tasks.delete(m.sid);
        post({ type: "print", level: "error", text: m.message });
        return;
      case "fire": {
        const fn = tasks.get(m.sid);
        if (!fn) {
          post({ type: "fired", sid: m.sid });
          return;
        }
        Promise.resolve()
          .then(() => fn(m.time))
          .then(
            () => post({ type: "fired", sid: m.sid }),
            (e) => post({ type: "fired", sid: m.sid, error: show(e) }),
          );
        return;
      }
    }
  };
}
