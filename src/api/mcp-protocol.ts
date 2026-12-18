// Nachrichten zwischen MCP-Brücke (Node, `src/mcp/bridge.ts`) und laufender App (`McpLink`), Task_19. JSON
// über WebSocket auf 127.0.0.1.

import type { ApiResult } from "./api";

export const MCP_PROTOCOL_VERSION = 1;
/** Standardport der Brücke (Umgebungsvariable HEAT2D_MCP_PORT) */
export const MCP_DEFAULT_PORT = 47821;

export type FromApp =
  /**
   * Handschlag: `consent` = Nutzer hat die Verbindung in der App ausdrücklich erlaubt; Task_81: `token` aus dem
   * Kopplungslink (`#mcp=<port>:<token>`), `appVersion` = Programmversion der App
   */
  | { type: "hello"; app: "heat2d"; version: number; consent: boolean; token?: string; appVersion?: string }
  | { type: "result"; id: number; result: ApiResult };

export type ToApp =
  | { type: "welcome"; version: number }
  | { type: "call"; id: number; name: string; params: unknown };
