// Strukturierte Fehler der Kommando-API (Task_18): Code, Meldung, optional Pfad des Parameters. Serialisierbar
// (Skriptkonsole im Worker, MCP-Brücke in Task_19).

export type ApiErrorCode =
  /** Parameter fehlen, sind falsch typisiert oder außerhalb des Bereichs */
  | "invalid_params"
  /** Kommando gibt es nicht */
  | "unknown_command"
  /** Kommando abgelehnt (z. B. Form nicht vorhanden, Szene danach ungültig) */
  | "rejected"
  /** Im aktuellen Zustand nicht möglich (keine Laufzeit, Rechnung läuft, CPU-Modus …) */
  | "unavailable"
  /** Unerwarteter Fehler */
  | "internal";

export interface ApiErrorData {
  code: ApiErrorCode;
  message: string;
  path?: string;
}

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly path: string | undefined;
  constructor(code: ApiErrorCode, message: string, path?: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.path = path;
  }
  toJSON(): ApiErrorData {
    return {
      code: this.code,
      message: this.message,
      ...(this.path !== undefined ? { path: this.path } : {}),
    };
  }
}
