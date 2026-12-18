// App-Seite der MCP-Brücke (Task_19): verbindet die laufende App mit dem lokalen MCP-Server und führt dessen
// Aufrufe über die Kommando-API aus. Wird nur nach ausdrücklicher Zustimmung im UI erzeugt und verbunden
// (Handschlag mit `consent: true`); Trennen jederzeit.

import type { HeatApi } from "./api";
import { type FromApp, MCP_PROTOCOL_VERSION, type ToApp } from "./mcp-protocol";

export type LinkStatus = "disconnected" | "connecting" | "connected" | "error";

export class McpLink {
  private ws: WebSocket | null = null;
  status: LinkStatus = "disconnected";
  /** letzter Fehlertext */
  error = "";
  /** ausgeführte Aufrufe seit dem Verbinden */
  calls = 0;
  onStatus: ((s: LinkStatus) => void) | null = null;
  onCall: ((name: string) => void) | null = null;

  constructor(
    private readonly api: HeatApi,
    readonly url: string,
    private readonly WS: typeof WebSocket = globalThis.WebSocket,
    /** Task_81: Kopplungs-Token aus dem Link und Programmversion für den Handschlag */
    private readonly opts: { token?: string; appVersion?: string } = {},
  ) {}

  private set(s: LinkStatus, error = ""): void {
    this.status = s;
    this.error = error;
    this.onStatus?.(s);
  }

  /** Verbinden (löst auf, sobald der Server die Verbindung angenommen hat). */
  connect(): Promise<void> {
    this.close();
    this.calls = 0;
    this.set("connecting");
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      try {
        ws = new this.WS(this.url);
      } catch (e) {
        this.set("error", (e as Error).message);
        reject(e);
        return;
      }
      this.ws = ws;
      let welcomed = false;
      ws.onopen = () => {
        const hello: FromApp = { type: "hello", app: "heat2d", version: MCP_PROTOCOL_VERSION, consent: true };
        if (this.opts.token) hello.token = this.opts.token;
        if (this.opts.appVersion) hello.appVersion = this.opts.appVersion;
        ws.send(JSON.stringify(hello));
      };
      ws.onmessage = (e: MessageEvent) => {
        let m: ToApp;
        try {
          m = JSON.parse(String(e.data)) as ToApp;
        } catch {
          return;
        }
        if (m.type === "welcome") {
          welcomed = true;
          this.set("connected");
          resolve();
          return;
        }
        if (m.type === "call") {
          this.calls++;
          this.onCall?.(m.name);
          void this.api.call(m.name, m.params).then((result) => {
            const r: FromApp = { type: "result", id: m.id, result };
            if (this.ws === ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(r));
          });
        }
      };
      ws.onerror = () => {
        if (!welcomed) {
          this.set("error", `MCP-Server unter ${this.url} nicht erreichbar`);
          reject(new Error(this.error));
        }
      };
      ws.onclose = (e?: CloseEvent) => {
        if (this.ws !== ws) return;
        this.ws = null;
        // Task_81: Ablehnung im Handschlag (z. B. Kopplungslink abgelaufen) mit Grund des Servers
        if (!welcomed && e?.reason) this.set("error", e.reason);
        else if (this.status !== "error") this.set("disconnected");
        if (!welcomed) reject(new Error(this.error || "Verbindung abgelehnt"));
      };
    });
  }

  close(): void {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = null;
      ws.close();
      this.set("disconnected");
    }
  }
}
