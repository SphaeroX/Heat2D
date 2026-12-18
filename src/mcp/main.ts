// Einstieg des MCP-Servers (Task_19, Task_81): `npx -y heat2d-mcp` (npm-Paket, siehe mcp-package/) bzw. im Repo
// `npm run build:mcp`, dann `node dist-mcp/main.js` (stdio). Startet HTTP + WebSocket auf
// 127.0.0.1:HEAT2D_MCP_PORT (Standard 47821, belegt → freier Port): die Brücke zur App und – falls gebündelt –
// die gebaute App selbst. Meldungen nach stderr. Einrichtung in MCP-Clients: docs/mcp.md.

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { version } from "../../package.json";
import { MCP_DEFAULT_PORT } from "../api/mcp-protocol";
import { AppBridge } from "./bridge";
import { openInBrowser } from "./opener";
import { PairingTokens } from "./pairing";
import { createMcpServer } from "./server";
import type { AppChoice } from "./session";

export interface McpConfig {
  port: number;
  origins: string[];
  /** welche App heat2d_open standardmäßig öffnet */
  app: AppChoice;
  /** eigene App-Adresse (HEAT2D_MCP_APP=<url>) statt der Pages-App */
  customUrl: string | null;
  /** App-Ordner aus HEAT2D_MCP_APP_DIR (sonst gesucht) */
  appDir: string | null;
  /** HEAT2D_MCP_NO_BROWSER=1: heat2d_open öffnet keinen Browser, sondern meldet nur den Kopplungslink */
  noBrowser: boolean;
}

export function configFromEnv(env: Record<string, string | undefined>): McpConfig {
  const port = Number(env.HEAT2D_MCP_PORT ?? MCP_DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error(`HEAT2D_MCP_PORT ungültig: ${env.HEAT2D_MCP_PORT}`);
  const origins = (env.HEAT2D_MCP_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const raw = (env.HEAT2D_MCP_APP ?? "local").trim();
  let app: AppChoice = "local";
  let customUrl: string | null = null;
  if (raw === "pages") app = "pages";
  else if (/^https?:\/\//.test(raw)) {
    app = "pages";
    customUrl = raw;
  } else if (raw !== "local")
    throw new Error(`HEAT2D_MCP_APP ungültig: ${raw} (local, pages oder http(s)-Adresse)`);
  const noBrowser = /^(1|true|yes)$/i.test(env.HEAT2D_MCP_NO_BROWSER ?? "");
  return { port, origins, app, customUrl, appDir: env.HEAT2D_MCP_APP_DIR || null, noBrowser };
}

/** erster Ordner mit index.html */
export function findAppDir(candidates: readonly string[]): string | null {
  return candidates.find((d) => existsSync(join(d, "index.html"))) ?? null;
}

async function main(): Promise<void> {
  const cfg = configFromEnv(process.env);
  const here = dirname(fileURLToPath(import.meta.url));
  // Paket: <paket>/dist/main.js + <paket>/app; Repo: dist-mcp/main.js + dist
  const appDir = cfg.appDir ?? findAppDir([join(here, "..", "app"), join(here, "..", "dist")]);
  const tokens = new PairingTokens();
  const bridge = new AppBridge({ port: cfg.port, origins: cfg.origins, tokens, appDir, portFallback: true });
  bridge.log = (m) => process.stderr.write(`[heat2d-mcp] ${m}\n`);
  const port = await bridge.start();
  process.stderr.write(
    `[heat2d-mcp] ${version}: wartet auf die App (ws://127.0.0.1:${port}${appDir ? `, App unter http://127.0.0.1:${port}/` : ""})\n`,
  );
  const server = createMcpServer(bridge, {
    session: {
      bridge,
      tokens,
      serverVersion: version,
      open: cfg.noBrowser
        ? () => {
            throw new Error(
              "Browser öffnen abgeschaltet (HEAT2D_MCP_NO_BROWSER) – Kopplungslink an den Nutzer geben",
            );
          }
        : openInBrowser,
      defaultApp: cfg.app,
      customUrl: cfg.customUrl,
    },
  });
  await server.connect(new StdioServerTransport());
  const stop = async () => {
    await bridge.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  process.stdin.on("end", stop);
}

if (process.argv[1] && /(main\.(js|ts|mjs)|heat2d-mcp(\.cmd)?)$/.test(process.argv[1])) {
  main().catch((e) => {
    process.stderr.write(`[heat2d-mcp] ${(e as Error).message}\n`);
    process.exit(1);
  });
}
