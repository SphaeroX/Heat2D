// MCP-Server von Heat2D (Task_19, Node): Werkzeuge aus dem Kommandoschema, Ausführung über die Brücke zur
// laufenden App (die App führt die Kommandos aus; der Nutzer sieht die Änderungen live).

import { Server } from "@modelcontextprotocol/server";
import type { ApiResult } from "../api/api";
import { COMMANDS } from "../api/catalog";
import { catalogTools, commandName, toolResult } from "./tools";

export interface CommandBridge {
  /** Kommando in der App ausführen; wirft, wenn keine App verbunden (bzw. nicht freigegeben) ist */
  call(name: string, params: unknown): Promise<ApiResult>;
}

const KNOWN = new Set(COMMANDS.map((c) => c.name));

export const SERVER_INSTRUCTIONS =
  'Heat2D simuliert Wärmeleitung, Konvektion und Strahlung in 2D. Werte in SI oder als Text mit Einheit ("20 °C", "5 mm"). ' +
  "Typischer Ablauf: scene_get bzw. scene_load, shape_add/material_assign/sensor_add, sim_runFor (simulierte Dauer) oder sim_solveSteady, dann sensors_read, balance_get, view_image. " +
  "Im CPU-Modus (ohne WebGPU) sind höchstens 256 Zellen je Seite möglich, geladene Szenen werden auf 128 heruntergerechnet; Strömung gibt es nur mit WebGPU. " +
  "Die App muss geöffnet sein und die Verbindung im Menü Datei → KI-Verbindung (MCP) freigegeben haben.";

export function createMcpServer(bridge: CommandBridge): Server {
  const server = new Server(
    { name: "heat2d", version: "1.0.0" },
    { capabilities: { tools: {} }, instructions: SERVER_INSTRUCTIONS },
  );
  const tools = catalogTools();
  server.setRequestHandler("tools/list", async () => ({ tools }));
  server.setRequestHandler("tools/call", async (request) => {
    const name = commandName(request.params.name);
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
