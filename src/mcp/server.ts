// MCP-Server von Heat2D (Task_19, Node): Werkzeuge aus dem Kommandoschema, Ausführung über die Brücke zur
// laufenden App (die App führt die Kommandos aus; der Nutzer sieht die Änderungen live).

import { Server } from "@modelcontextprotocol/server";
import type { ApiResult } from "../api/api";
import { COMMANDS } from "../api/catalog";
import { ApiError } from "../api/errors";
import { GUIDE_HINT, readGuide } from "../api/guides";
import { validateParams } from "../api/schema";
import { isSessionTool, SESSION_INSTRUCTIONS, SESSION_TOOLS, type SessionDeps, sessionCall } from "./session";
import { catalogTools, commandName, guideResult, type ToolResult, toolResult } from "./tools";

export interface CommandBridge {
  /** Kommando in der App ausführen; wirft, wenn keine App verbunden (bzw. nicht freigegeben) ist */
  call(name: string, params: unknown): Promise<ApiResult>;
}

const GUIDE_READ = COMMANDS.find((c) => c.name === "guide.read");
const KNOWN = new Set(COMMANDS.map((c) => c.name));

export const SERVER_INSTRUCTIONS =
  'Heat2D simuliert Wärmeleitung, Konvektion und Strahlung in 2D. Werte in SI oder als Text mit Einheit ("20 °C", "5 mm"). ' +
  `${GUIDE_HINT} ` +
  "Typischer Ablauf: scene_get bzw. scene_load, shape_add/material_assign/sensor_add, sim_runFor (simulierte Dauer) oder sim_solveSteady, dann sensors_read, balance_get, view_image. " +
  "Im CPU-Modus (ohne WebGPU) sind höchstens 256 Zellen je Seite möglich, geladene Szenen werden auf 128 heruntergerechnet; Strömung gibt es nur mit WebGPU. " +
  "Die App muss geöffnet sein und die Verbindung im Menü Datei → KI-Verbindung (MCP) freigegeben haben.";

/** guide.read beantwortet der Server selbst: ohne verbundene App und passend zu seiner Werkzeugliste (Task_86). */
async function readGuideHere(args: unknown): Promise<ToolResult> {
  try {
    return guideResult(await readGuide(validateParams(args, GUIDE_READ?.params ?? {}, {})));
  } catch (e) {
    if (e instanceof ApiError) return toolResult({ ok: false, error: e.toJSON() });
    throw e;
  }
}

export interface McpServerOptions {
  /** Sitzungswerkzeuge heat2d_status/open/wait (Task_81); ohne: nur der Katalog (Task_19) */
  session?: SessionDeps;
}

export function createMcpServer(bridge: CommandBridge, opts: McpServerOptions = {}): Server {
  const session = opts.session;
  const server = new Server(
    { name: "heat2d", version: session?.serverVersion ?? "1.0.0" },
    { capabilities: { tools: {} }, instructions: session ? SESSION_INSTRUCTIONS : SERVER_INSTRUCTIONS },
  );
  // bis zum ersten Lesen einer Anleitung nennt heat2d_status, wo sie sind
  let guideRead = false;
  const tools = session ? [...SESSION_TOOLS, ...catalogTools()] : catalogTools();
  server.setRequestHandler("tools/list", async () => ({ tools }));
  server.setRequestHandler("tools/call", async (request) => {
    if (session && isSessionTool(request.params.name))
      return sessionCall(
        request.params.name,
        (request.params.arguments ?? {}) as Record<string, unknown>,
        session,
        guideRead ? {} : { guide: GUIDE_HINT },
      );
    const name = commandName(request.params.name);
    if (name === GUIDE_READ?.name) {
      const r = await readGuideHere(request.params.arguments);
      if (!r.isError && request.params.arguments?.topic !== undefined) guideRead = true;
      return r;
    }
    if (!KNOWN.has(name)) {
      return {
        content: [{ type: "text", text: `unknown_command: Werkzeug „${request.params.name}“ gibt es nicht` }],
        isError: true,
      };
    }
    try {
      return toolResult(await bridge.call(name, request.params.arguments ?? {}));
    } catch (e) {
      return { content: [{ type: "text", text: (e as Error).message }], isError: true };
    }
  });
  return server;
}
