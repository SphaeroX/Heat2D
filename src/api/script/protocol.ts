// Nachrichten zwischen Skriptkonsole (Hauptthread, `ScriptHost`) und Skript-Sandbox (Worker,
// `createScriptRuntime`), Task_18. Nur strukturiert klonbare Daten.

import type { ApiResult } from "../api";

/** „input“ nur in der Konsole (Echo der Eingabe) */
export type PrintLevel = "log" | "warn" | "error" | "result" | "input";

export type ToScript =
  /** Skript ausführen; `commands` = Namen des Katalogs (für heat.<gruppe>.<name>) */
  | { type: "run"; id: number; source: string; commands: readonly string[] }
  | { type: "result"; cid: number; result: ApiResult }
  /** geplante Aufgabe fällig (simulierte Zeit) */
  | { type: "fire"; sid: number; time: number }
  /** Anmeldung einer Aufgabe abgelehnt (ungültige Zeit) */
  | { type: "scheduleError"; sid: number; message: string };

export type FromScript =
  | { type: "call"; cid: number; name: string; params: unknown }
  | { type: "schedule"; sid: number; mode: "at"; time: number | string }
  | { type: "schedule"; sid: number; mode: "every"; period: number | string; start?: number | string }
  | { type: "cancel"; sid: number }
  | { type: "print"; level: PrintLevel; text: string }
  | { type: "done"; id: number; ok: boolean; text: string }
  | { type: "fired"; sid: number; error?: string };
