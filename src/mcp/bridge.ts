// Brücke vom MCP-Server zur laufenden App (Task_19, Node): WebSocket-Server nur auf 127.0.0.1. Angenommen wird
// eine App-Verbindung mit erlaubtem Origin (lokale App-Adressen, Tauri; weitere über HEAT2D_MCP_ORIGINS) und
// einem Handschlag mit Zustimmung des Nutzers. Ohne solche Verbindung lehnt `call` ab.
// Task_81: Kopplungs-Token (veröffentlichte Pages-App nur mit gültigem Token, falscher Token immer abgelehnt),
// Auslieferung der gebauten App über HTTP auf demselben Port, Ausweichen auf einen freien Port, Warten auf die
// Verbindung.

import { createServer, type Server as HttpServer } from "node:http";
import { type WebSocket, WebSocketServer } from "ws";
import type { ApiResult } from "../api/api";
import { type FromApp, MCP_PROTOCOL_VERSION, type ToApp } from "../api/mcp-protocol";
import { PAGES_ORIGIN, type PairingTokens } from "./pairing";
import { createStaticHandler } from "./static";

export interface BridgeOptions {
  port: number;
  host?: string;
  /** zusätzliche erlaubte Origins (z. B. veröffentlichte Web-App) */
  origins?: readonly string[];
  /** längste Antwortzeit der App, ms (sim.runFor kann lange dauern) */
  timeoutMs?: number;
  /** Kopplungs-Token (Task_81); ohne: Pages-Origin nie erlaubt */
  tokens?: PairingTokens;
  /** Ordner der gebauten App, wird unter http://127.0.0.1:<port>/ ausgeliefert (Task_81) */
  appDir?: string | null;
  /** Port belegt → freien Port nehmen (Task_81; der Kopplungslink trägt den Port) */
  portFallback?: boolean;
}

export interface AppInfo {
  /** Origin der App-Seite (null: kein Browser) */
  origin: string | null;
  /** Programmversion der App (null: ältere App ohne Angabe) */
  version: string | null;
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

/**
 * Art der Herkunft (Task_81): `local` (kein Browser, Loopback, Tauri), `listed` (HEAT2D_MCP_ORIGINS), `token`
 * (veröffentlichte Pages-App – nur mit gültigem Kopplungs-Token), sonst `denied`.
 */
export function originKind(
  origin: string | undefined,
  extra: readonly string[],
): "local" | "listed" | "token" | "denied" {
  if (origin === undefined || LOCAL.test(origin) || TAURI.has(origin)) return "local";
  if (extra.includes(origin)) return "listed";
  if (origin === PAGES_ORIGIN) return "token";
  return "denied";
}

export const NOT_CONNECTED =
  "Heat2D ist nicht verbunden: App öffnen und unter Datei → KI-Verbindung (MCP) „Verbinden und erlauben“ wählen.";

export class AppBridge {
  private wss: WebSocketServer | null = null;
  private http: HttpServer | null = null;
  private app: WebSocket | null = null;
  private info: AppInfo | null = null;
  private listenPort = 0;
  private connWaiters = new Set<() => void>();
  private idleWaiters = new Set<() => void>();
  private ids = 0;
  private pendingCalls = new Map<
    number,
    { resolve: (r: ApiResult) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }
  >();
  /** Meldungen an stderr (stdout gehört dem MCP-Protokoll) */
  log: (msg: string) => void = () => {};

  constructor(private readonly opts: BridgeOptions) {}

  get connected(): boolean {
    return this.app !== null;
  }

  /** Ursprung und Version der verbundenen App (Task_81) */
  get appInfo(): AppInfo | null {
    return this.info;
  }

  /** tatsächlicher Port (nach `start`) */
  get port(): number {
    return this.listenPort;
  }

  /** Adresse der lokal ausgelieferten App, null ohne App-Ordner (Task_81) */
  get appUrl(): string | null {
    return this.opts.appDir && this.listenPort ? `http://127.0.0.1:${this.listenPort}/` : null;
  }

  /** laufende Aufrufe */
  get pending(): number {
    return this.pendingCalls.size;
  }

  /** Startet HTTP- und WebSocket-Server auf demselben Port; liefert den tatsächlichen Port. */
  async start(): Promise<number> {
    try {
      return await this.listen(this.opts.port);
    } catch (e) {
      if (!this.opts.portFallback || (e as NodeJS.ErrnoException).code !== "EADDRINUSE") throw e;
      this.log(`Port ${this.opts.port} belegt – weiche auf einen freien Port aus`);
      return this.listen(0);
    }
  }

  private listen(port: number): Promise<number> {
    const extra = this.opts.origins ?? [];
    return new Promise((resolve, reject) => {
      const http = createServer(createStaticHandler(this.opts.appDir ?? null));
      const wss = new WebSocketServer({
        server: http,
        verifyClient: (info: { origin?: string; req: { headers: Record<string, unknown> } }) =>
          originKind(info.origin || (info.req.headers.origin as string | undefined) || undefined, extra) !==
          "denied",
      });
      // ws gibt Fehler des HTTP-Servers weiter – behandelt wird unten am HTTP-Server
      wss.on("error", () => {});
      http.once("error", (e) => {
        wss.close();
        reject(e);
      });
      http.listen(port, this.opts.host ?? "127.0.0.1", () => {
        this.http = http;
        this.wss = wss;
        const a = http.address();
        this.listenPort = typeof a === "object" && a ? a.port : port;
        resolve(this.listenPort);
      });
      wss.on("connection", (ws, req) => this.accept(ws, req.headers.origin || undefined));
    });
  }

  /** wartet bis zu `ms` auf eine freigegebene App-Verbindung (Task_81) */
  waitForConnection(ms: number): Promise<boolean> {
    if (this.app) return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.connWaiters.delete(done);
        resolve(this.app !== null);
      };
      const timer = setTimeout(done, ms);
      this.connWaiters.add(done);
    });
  }

  /** wartet bis zu `ms`, bis keine Aufrufe mehr laufen (Task_81) */
  waitIdle(ms: number): Promise<boolean> {
    if (this.pendingCalls.size === 0) return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.idleWaiters.delete(done);
        resolve(this.pendingCalls.size === 0);
      };
      const timer = setTimeout(done, ms);
      this.idleWaiters.add(done);
    });
  }

  private settled(id: number): void {
    this.pendingCalls.delete(id);
    if (this.pendingCalls.size === 0) for (const w of [...this.idleWaiters]) w();
  }

  private accept(ws: WebSocket, origin: string | undefined): void {
    const kind = originKind(origin, this.opts.origins ?? []);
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
        // Task_81: ein mitgeschickter Token muss gültig sein; die Pages-App braucht einen
        const check = m.token !== undefined ? (this.opts.tokens?.check(m.token) ?? "unknown") : "missing";
        if ((m.token !== undefined && check !== "ok") || (kind === "token" && check !== "ok")) {
          this.log(`Kopplung abgelehnt (Token ${check})`);
          ws.close(4003, check === "expired" ? "Kopplungslink abgelaufen" : "Kopplungs-Token ungültig");
          return;
        }
        approved = true;
        // eine App: eine neue Verbindung ersetzt die alte (Tab neu geladen)
        if (this.app && this.app !== ws) this.app.close(4000, "ersetzt");
        this.app = ws;
        this.info = { origin: origin ?? null, version: m.appVersion ?? null };
        const welcome: ToApp = { type: "welcome", version: MCP_PROTOCOL_VERSION };
        ws.send(JSON.stringify(welcome));
        this.log("App verbunden");
        for (const w of [...this.connWaiters]) w();
        return;
      }
      if (m.type === "result" && approved) {
        const p = this.pendingCalls.get(m.id);
        if (!p) return;
        clearTimeout(p.timer);
        this.settled(m.id);
        p.resolve(m.result);
      }
    });
    ws.on("close", () => {
      if (this.app !== ws) return;
      this.app = null;
      this.info = null;
      this.log("App getrennt");
      for (const [id, p] of this.pendingCalls) {
        clearTimeout(p.timer);
        p.reject(new Error(NOT_CONNECTED));
        this.settled(id);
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
        this.settled(id);
        reject(new Error(`Heat2D antwortet nicht (${Math.round(timeoutMs / 1000)} s)`));
      }, timeoutMs);
      this.pendingCalls.set(id, { resolve, reject, timer });
      const msg: ToApp = { type: "call", id, name, params };
      app.send(JSON.stringify(msg));
    });
  }

  close(): Promise<void> {
    for (const p of this.pendingCalls.values()) clearTimeout(p.timer);
    this.pendingCalls.clear();
    this.app?.close();
    this.app = null;
    this.info = null;
    const wss = this.wss;
    const http = this.http;
    this.wss = null;
    this.http = null;
    if (!wss || !http) return Promise.resolve();
    for (const c of wss.clients) c.terminate();
    return new Promise((r) =>
      wss.close(() => {
        http.closeAllConnections();
        http.close(() => r());
      }),
    );
  }
}
