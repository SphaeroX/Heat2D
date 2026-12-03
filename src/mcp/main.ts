// Einstieg des MCP-Servers (Task_19): `npm run build:mcp`, dann `node dist-mcp/main.js` (stdio). Startet die
// WebSocket-Brücke auf 127.0.0.1:HEAT2D_MCP_PORT (Standard 47821) für die laufende App. Meldungen nach stderr.
// Einrichtung in MCP-Clients: docs/mcp.md.

import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { MCP_DEFAULT_PORT } from "../api/mcp-protocol";
import { AppBridge } from "./bridge";
import { createMcpServer } from "./server";

export interface McpConfig {
  port: number;
  origins: string[];
}

export function configFromEnv(env: Record<string, string | undefined>): McpConfig {
  const port = Number(env.HEAT2D_MCP_PORT ?? MCP_DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error(`HEAT2D_MCP_PORT ungültig: ${env.HEAT2D_MCP_PORT}`);
  const origins = (env.HEAT2D_MCP_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return { port, origins };
}

async function main(): Promise<void> {
  const cfg = configFromEnv(process.env);
  const bridge = new AppBridge({ port: cfg.port, origins: cfg.origins });
  bridge.log = (m) => process.stderr.write(`[heat2d-mcp] ${m}\n`);
  const port = await bridge.start();
  process.stderr.write(`[heat2d-mcp] wartet auf die App: ws://127.0.0.1:${port}\n`);
  const server = createMcpServer(bridge);
  await server.connect(new StdioServerTransport());
  const stop = async () => {
    await bridge.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  process.stdin.on("end", stop);
}

if (process.argv[1] && /main\.(js|ts|mjs)$/.test(process.argv[1])) {
  main().catch((e) => {
    process.stderr.write(`[heat2d-mcp] ${(e as Error).message}\n`);
    process.exit(1);
  });
}
