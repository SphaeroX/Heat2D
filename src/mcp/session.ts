// Sitzungswerkzeuge des MCP-Servers (Task_81), Vorbild ScanRuler: `heat2d_status` (verbunden? Versionen,
// Anleitung), `heat2d_open` (öffnet Heat2D im Standardbrowser mit Kopplungslink und wartet auf die Verbindung),
// `heat2d_wait` (wartet auf die Verbindung bzw. bis laufende Aufrufe fertig sind). Standard ist die vom Server
// selbst ausgelieferte App (http://127.0.0.1:<port>/), wahlweise die veröffentlichte Web-App (GitHub Pages).

import { GUIDE_HINT } from "../api/guides";
import { PAGES_URL, type PairingTokens, pairingUrl } from "./pairing";
import type { ToolInfo, ToolResult } from "./tools";

export type AppChoice = "local" | "pages";

export interface SessionBridge {
  readonly connected: boolean;
  readonly appInfo: { origin: string | null; version: string | null } | null;
  readonly pending: number;
  readonly port: number;
  /** lokal ausgelieferte App, null ohne gebündelte App */
  readonly appUrl: string | null;
  waitForConnection(ms: number): Promise<boolean>;
  waitIdle(ms: number): Promise<boolean>;
}

export interface SessionDeps {
  bridge: SessionBridge;
  tokens: PairingTokens;
  serverVersion: string;
  /** Adresse im Standardbrowser öffnen (in Tests eine Attrappe) */
  open: (url: string) => void | Promise<void>;
  defaultApp: AppChoice;
  /** eigene App-Adresse statt Pages (HEAT2D_MCP_APP=<url>, z. B. Entwicklungsserver) */
  customUrl?: string | null;
}

export const SESSION_INSTRUCTIONS =
  "Heat2D simuliert Wärmeleitung, Konvektion und Strahlung in 2D – in einem Browser-Tab des Nutzers, der jeden Schritt live sieht und rückgängig machen kann. " +
  "Beginne mit heat2d_status. Ist keine App verbunden, rufe heat2d_open auf: es öffnet Heat2D im Browser des Nutzers, gekoppelt mit diesem Server, und wartet; der Nutzer bestätigt einmal mit „Erlauben“. " +
  "Bleibt die Verbindung aus, gib dem Nutzer weiter, was howToConnect sagt, und rufe dann heat2d_wait auf. " +
  `${GUIDE_HINT} ` +
  'Werte in SI oder als Text mit Einheit ("20 °C", "5 mm"). Typischer Ablauf: scene_get bzw. scene_load, shape_add/material_assign/sensor_add, sim_runFor (simulierte Dauer) oder sim_solveSteady, dann sensors_read, balance_get, view_image. ' +
  "Im CPU-Modus (ohne WebGPU) sind höchstens 256 Zellen je Seite möglich, geladene Szenen werden auf 128 heruntergerechnet; Strömung gibt es nur mit WebGPU.";

const TIMEOUT = {
  type: "number",
  minimum: 0,
  maximum: 600,
  description: "längste Wartezeit in Sekunden (Standard 45)",
};

export const SESSION_TOOLS: ToolInfo[] = [
  {
    name: "heat2d_status",
    description:
      "Ob eine Heat2D-App mit diesem Server verbunden ist, Server- und App-Version, Ursprung der App, laufende Aufrufe; ohne Verbindung howToConnect (Anleitung mit Kopplungslink).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "heat2d_open",
    description:
      "Öffnet Heat2D im Standardbrowser des Nutzers, gekoppelt mit diesem Server (Link mit Einmal-Token, 10 min gültig), und wartet, bis der Nutzer „Erlauben“ geklickt hat. app: local (Standard, vom Server ausgeliefert, ohne Browser-Rückfrage) oder pages (veröffentlichte Web-App; Chrome/Edge/Firefox fragen einmal nach Zugriff auf lokale Geräte). Ist schon eine App verbunden, wird nichts geöffnet.",
    inputSchema: {
      type: "object",
      properties: { app: { type: "string", enum: ["local", "pages"] }, timeoutS: TIMEOUT },
      additionalProperties: false,
    },
  },
  {
    name: "heat2d_wait",
    description:
      "Wartet, bis eine Heat2D-App verbunden ist, und danach, bis laufende Aufrufe fertig sind; antwortet wie heat2d_status.",
    inputSchema: { type: "object", properties: { timeoutS: TIMEOUT }, additionalProperties: false },
  },
];

const SESSION_NAMES = new Set(SESSION_TOOLS.map((t) => t.name));
export const isSessionTool = (name: string): boolean => SESSION_NAMES.has(name);

function appTarget(
  deps: SessionDeps,
  choice: AppChoice | undefined,
): { app: AppChoice | "custom"; url: string } {
  const want = choice ?? deps.defaultApp;
  if (want === "local" && deps.bridge.appUrl) return { app: "local", url: deps.bridge.appUrl };
  if (!choice && deps.customUrl) return { app: "custom", url: deps.customUrl };
  return { app: "pages", url: PAGES_URL };
}

function howToConnect(deps: SessionDeps, link: string): string {
  return (
    `Heat2D ist nicht verbunden. Rufe heat2d_open auf – oder der Nutzer öffnet diesen Kopplungslink (10 min gültig) in Chrome, Edge oder Firefox: ${link} ` +
    "und klickt in Heat2D auf „Erlauben“. Fragt der Browser nach Zugriff auf Geräte im lokalen Netzwerk, dort ebenfalls „Zulassen“. " +
    `Danach heat2d_wait aufrufen. Ohne Link: in Heat2D Datei → KI-Verbindung (MCP) …, Port ${deps.bridge.port}, „Verbinden und erlauben“.`
  );
}

function status(deps: SessionDeps, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const b = deps.bridge;
  const s: Record<string, unknown> = {
    connected: b.connected,
    server: { name: "heat2d-mcp", version: deps.serverVersion, port: b.port },
    app: b.connected ? b.appInfo : null,
    pending: b.pending,
    localApp: b.appUrl,
    ...extra,
  };
  if (!b.connected) {
    const { url } = appTarget(deps, undefined);
    s.howToConnect = howToConnect(deps, pairingUrl(url, b.port, deps.tokens.issue()));
  }
  return s;
}

const timeoutMs = (args: Record<string, unknown>): number => {
  const t = Number(args.timeoutS ?? 45);
  return Math.round(Math.min(600, Math.max(0, Number.isFinite(t) ? t : 45)) * 1000);
};
const text = (v: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(v, null, 2) }] });

export async function sessionCall(
  name: string,
  args: Record<string, unknown>,
  deps: SessionDeps,
  /** zusätzliche Felder der Antwort (Verweis auf die Anleitungen, Task_86) */
  hints: Record<string, unknown> = {},
): Promise<ToolResult> {
  const b = deps.bridge;
  if (name === "heat2d_status") return text(status(deps, hints));
  if (name === "heat2d_wait") {
    const ms = timeoutMs(args);
    const t0 = Date.now();
    const ok = await b.waitForConnection(ms);
    if (ok && b.pending > 0) await b.waitIdle(Math.max(0, ms - (Date.now() - t0)));
    return text(status(deps, hints));
  }
  // heat2d_open
  if (b.connected) return text(status(deps, { alreadyConnected: true, ...hints }));
  const choice = args.app === "local" || args.app === "pages" ? args.app : undefined;
  const target = appTarget(deps, choice);
  const link = pairingUrl(target.url, b.port, deps.tokens.issue());
  try {
    await deps.open(link);
  } catch (e) {
    return text(status(deps, { opened: false, openError: (e as Error).message, link, ...hints }));
  }
  const ok = await b.waitForConnection(timeoutMs(args));
  return text(status(deps, { opened: target.app, ...(ok ? {} : { link }), ...hints }));
}
