// Brücke vom MCP-Server zur laufenden App (Task_19, Node): WebSocket-Server nur auf 127.0.0.1. Angenommen wird
// eine App-Verbindung mit erlaubtem Origin (lokale App-Adressen, Tauri; weitere über HEAT2D_MCP_ORIGINS) und
// einem Handschlag mit Zustimmung des Nutzers. Ohne solche Verbindung lehnt `call` ab.

import { type WebSocket, WebSocketServer } from "ws";
import type { ApiResult } from "../api/api";
import { type FromApp, MCP_PROTOCOL_VERSION, type ToApp } from "../api/mcp-protocol";

export interface BridgeOptions {
  port: number;
  host?: string;
  /** zusätzliche erlaubte Origins (z. B. veröffentlichte Web-App) */
  origins?: readonly string[];
  /** längste Antwortzeit der App, ms (sim.runFor kann lange dauern) */
  timeoutMs?: number;
}

const LOCAL = /^(https?):\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const TAURI = new Set(["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"]);

/**
 * Origin der Verbindung erlaubt? Ohne Origin (lokaler Prozess, kein Browser) ja; Browser-Seiten nur von lokalen
 * Adressen, aus Tauri oder aus der Liste.
 */
export function originAllowed(origin: string | undefined, extra: readonly string[]): boolean {
  if (origin === undefined) return true;
  return LOCAL.test(origin) || TAURI.has(origin) || extra.includes(origin);
}

export const NOT_CONNECTED =
  "Heat2D ist nicht verbunden: App öffnen und unter Datei → KI-Verbindung (MCP) „Verbinden und erlauben“ wählen.";

export class AppBridge {
  private wss: WebSocketServer | null = null;
  private app: WebSocket | null = null;
  private ids = 0;
  private pending = new Map<
    number,
    { resolve: (r: ApiResult) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }
  >();
  /** Meldungen an stderr (stdout gehört dem MCP-Protokoll) */
  log: (msg: string) => void = () => {};

  constructor(private readonly opts: BridgeOptions) {}

  get connected(): boolean {
    return this.app !== null;
  }

  /** Startet den Server; liefert den tatsächlichen Port. */
  start(): Promise<number> {
    const extra = this.opts.origins ?? [];
    return new Promise((resolve, reject) => {
      const wss = new WebSocketServer({
        host: this.opts.host ?? "127.0.0.1",
        port: this.opts.port,
        verifyClient: (info: { origin?: string; req: { headers: Record<string, unknown> } }) =>
          originAllowed(info.origin || (info.req.headers.origin as string | undefined) || undefined, extra),
      });
      this.wss = wss;
      wss.once("error", reject);
      wss.once("listening", () => {
        const a = wss.address();
        resolve(typeof a === "object" && a ? a.port : this.opts.port);
      });
      wss.on("connection", (ws) => this.accept(ws));
    });
  }

  private accept(ws: WebSocket): void {
    let approved = false;
    ws.on("message", (data) => {
      let m: FromApp;
      try {
        m = JSON.parse(String(data)) as FromApp;
      } catch {
        return;
      }
      if (m.type === "hello") {
        if (m.app !== "heat2d" || !m.consent) {
          this.log("Verbindung ohne Zustimmung abgelehnt");
          ws.close(4001, "Zustimmung fehlt");
          return;
        }
        approved = true;
        // eine App: eine neue Verbindung ersetzt die alte (Tab neu geladen)
        if (this.app && this.app !== ws) this.app.close(4000, "ersetzt");
        this.app = ws;
        const welcome: ToApp = { type: "welcome", version: MCP_PROTOCOL_VERSION };
        ws.send(JSON.stringify(welcome));
        this.log("App verbunden");
        return;
      }
      if (m.type === "result" && approved) {
        const p = this.pending.get(m.id);
        if (!p) return;
        clearTimeout(p.timer);
        this.pending.delete(m.id);
        p.resolve(m.result);
      }
    });
    ws.on("close", () => {
      if (this.app !== ws) return;
      this.app = null;
      this.log("App getrennt");
      for (const [id, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error(NOT_CONNECTED));
        this.pending.delete(id);
      }
    });
  }

  /** Kommando in der App ausführen (wirft ohne freigegebene Verbindung oder bei Zeitüberschreitung). */
  call(name: string, params: unknown): Promise<ApiResult> {
    const app = this.app;
    if (!app) return Promise.reject(new Error(NOT_CONNECTED));
    const id = ++this.ids;
    return new Promise((resolve, reject) => {
      const timeoutMs = this.opts.timeoutMs ?? 600_000;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Heat2D antwortet nicht (${Math.round(timeoutMs / 1000)} s)`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      const msg: ToApp = { type: "call", id, name, params };
      app.send(JSON.stringify(msg));
    });
  }

  close(): Promise<void> {
    for (const p of this.pending.values()) clearTimeout(p.timer);
    this.pending.clear();
    this.app?.close();
    this.app = null;
    const wss = this.wss;
    this.wss = null;
    if (!wss) return Promise.resolve();
    for (const c of wss.clients) c.terminate();
    return new Promise((r) => wss.close(() => r()));
  }
}
