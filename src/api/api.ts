// Kommando-API (Task_18): führt Kommandos des Katalogs aus (Prüfung → Ausführung → strukturiertes Ergebnis),
// verwaltet den Planer in simulierter Zeit und gibt den Katalog als JSON-Schema aus. Wirft nie: Ergebnisse
// sind `{ ok: true, value }` oder `{ ok: false, error: { code, message, path? } }`.

import { ProjectError } from "../core/project/project";
import { CommandError } from "../core/scene/commands";
import { SceneValidationError } from "../core/scene/validate";
import { type ApiContext, COMMANDS, type CommandDef, type CommandGroup } from "./catalog";
import { ApiError, type ApiErrorData } from "./errors";
import type { ApiHost } from "./host";
import { SimScheduler } from "./scheduler";
import { toJsonSchema, validateParams } from "./schema";

export type ApiResult = { ok: true; value: unknown } | { ok: false; error: ApiErrorData };

export interface CommandInfo {
  name: string;
  group: CommandGroup;
  summary: string;
  params: Record<string, unknown>;
  returns: string;
  edit: boolean;
}

const BY_NAME = new Map(COMMANDS.map((c) => [c.name, c]));

function toError(e: unknown): ApiErrorData {
  if (e instanceof ApiError) return e.toJSON();
  if (e instanceof CommandError || e instanceof SceneValidationError || e instanceof ProjectError)
    return { code: "rejected", message: e.message };
  return { code: "internal", message: e instanceof Error ? e.message : String(e) };
}

export class HeatApi {
  readonly scheduler = new SimScheduler();
  private readonly ctx: ApiContext;

  constructor(readonly host: ApiHost) {
    this.ctx = { host, scheduler: this.scheduler, timeReset: (t) => this.onTimeReset(t) };
    this.scheduler.onLimit = (t) => host.setTimeLimit(t);
  }

  /** Katalog mit JSON-Schema der Parameter (serialisierbar). */
  list(): CommandInfo[] {
    return COMMANDS.map((c) => ({
      name: c.name,
      group: c.group,
      summary: c.summary,
      params: toJsonSchema(c.params),
      returns: c.returns,
      edit: !!c.edit,
    }));
  }

  /** Kommando ausführen (synchron, wo möglich; asynchrone Kommandos liefern ein Promise). */
  call(name: string, params?: unknown): Promise<ApiResult> {
    const r = this.invoke(name, params);
    return r instanceof Promise ? r : Promise.resolve(r);
  }

  /**
   * Synchron ausführen (Oberfläche: Bearbeitungen und Knöpfe). Für asynchrone Kommandos (sim.solveSteady,
   * sim.runFor) `call` verwenden.
   */
  callSync(name: string, params?: unknown): ApiResult {
    const r = this.invoke(name, params);
    if (r instanceof Promise) {
      r.catch(() => {});
      return { ok: false, error: { code: "unavailable", message: `${name} ist asynchron: call verwenden` } };
    }
    return r;
  }

  /** Laufzeit meldet die simulierte Zeit nach einem Bild. */
  onFrame(simTime: number): void {
    this.scheduler.advance(simTime);
  }

  /** Weiterrechnen ab einem früheren Verlaufspunkt (Task_26): Planer zurückstellen. */
  onTimeRewind(t: number): void {
    this.scheduler.rewind(t);
  }

  /** Zeitsprung (Reset auf t = 0, neue Szene). */
  onTimeReset(t: number): void {
    this.scheduler.reset(t);
  }

  private invoke(name: string, params: unknown): ApiResult | Promise<ApiResult> {
    const def: CommandDef | undefined = BY_NAME.get(name);
    if (!def) {
      return {
        ok: false,
        error: {
          code: "unknown_command",
          message: `Kommando „${name}“ gibt es nicht (commands.list zeigt alle)`,
        },
      };
    }
    try {
      const p = validateParams(params, def.params, { depth: this.host.doc().depth ?? 1 });
      if (def.name === "commands.list") return { ok: true, value: this.list() };
      const v = def.run(this.ctx, p);
      if (v instanceof Promise) {
        return v.then(
          (value): ApiResult => ({ ok: true, value }),
          (e): ApiResult => ({ ok: false, error: toError(e) }),
        );
      }
      return { ok: true, value: v };
    } catch (e) {
      return { ok: false, error: toError(e) };
    }
  }
}
