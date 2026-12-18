// Task_81: Sitzungswerkzeuge wie bei ScanRuler – heat2d_status (ohne Verbindung mit howToConnect), heat2d_open
// (öffnet die App mit Kopplungslink über den – hier gefälschten – Browser-Öffner und wartet), heat2d_wait.
// Ohne Sitzungsoptionen bleibt die Werkzeugliste 1:1 der Katalog (Task_19).
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import type { ApiResult } from "../../../src/api/api";
import { PairingTokens } from "../../../src/mcp/pairing";
import { createMcpServer } from "../../../src/mcp/server";
import { SESSION_INSTRUCTIONS, SESSION_TOOLS, type SessionBridge } from "../../../src/mcp/session";
import { catalogTools } from "../../../src/mcp/tools";

class FakeSessionBridge implements SessionBridge {
  connected = false;
  appInfo: { origin: string | null; version: string | null } | null = null;
  pending = 0;
  port = 47821;
  appUrl: string | null = "http://127.0.0.1:47821/";
  private waiters: ((ok: boolean) => void)[] = [];
  connectNow(version = "1.7.0") {
    this.connected = true;
    this.appInfo = { origin: "http://127.0.0.1:47821", version };
    for (const w of this.waiters.splice(0)) w(true);
  }
  waitForConnection(ms: number): Promise<boolean> {
    if (this.connected) return Promise.resolve(true);
    return new Promise((r) => {
      this.waiters.push(r);
      setTimeout(() => r(this.connected), ms);
    });
  }
  waitIdle(_ms: number): Promise<boolean> {
    return Promise.resolve(this.pending === 0);
  }
  async call(): Promise<ApiResult> {
    if (!this.connected) throw new Error("nicht verbunden");
    return { ok: true, value: { running: true } };
  }
}

async function setup(
  onOpen: (url: string, b: FakeSessionBridge) => void = () => {},
  defaultApp: "local" | "pages" = "local",
) {
  const bridge = new FakeSessionBridge();
  const opened: string[] = [];
  const tokens = new PairingTokens();
  const server = createMcpServer(bridge, {
    session: {
      bridge,
      tokens,
      serverVersion: "1.7.0",
      defaultApp,
      open: (url) => {
        opened.push(url);
        onOpen(url, bridge);
      },
    },
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(a);
  return { client, bridge, opened, tokens };
}
const json = (r: { content: unknown }) => JSON.parse((r.content as { text: string }[])[0]?.text ?? "null");

describe("Sitzungswerkzeuge", () => {
  it("Liste = Sitzungswerkzeuge + Katalog, Anweisungen beschreiben status → open → wait", async () => {
    const { client } = await setup();
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    expect(names.slice(0, 3)).toEqual(["heat2d_status", "heat2d_open", "heat2d_wait"]);
    expect(names.slice(3)).toEqual(catalogTools().map((t) => t.name));
    expect(SESSION_TOOLS.length).toBe(3);
    expect(client.getInstructions()).toBe(SESSION_INSTRUCTIONS);
    expect(SESSION_INSTRUCTIONS).toMatch(/heat2d_status.*heat2d_open.*heat2d_wait/s);
  });

  it("heat2d_status ohne Verbindung: connected false, Server-Version, howToConnect mit Kopplungslink", async () => {
    const { client, tokens } = await setup();
    const s = json(await client.callTool({ name: "heat2d_status", arguments: {} }));
    expect(s.connected).toBe(false);
    expect(s.server).toMatchObject({ name: "heat2d-mcp", version: "1.7.0", port: 47821 });
    expect(s.app).toBeNull();
    expect(s.howToConnect).toMatch(/heat2d_open/);
    const m = /http:\/\/127\.0\.0\.1:47821\/#mcp=47821:([A-Za-z0-9_-]{32})/.exec(s.howToConnect);
    expect(m).not.toBeNull();
    expect(tokens.check(m?.[1])).toBe("ok");
  });

  it("heat2d_status mit Verbindung: App-Version und Ursprung, kein howToConnect", async () => {
    const { client, bridge } = await setup();
    bridge.connectNow("1.7.0");
    const s = json(await client.callTool({ name: "heat2d_status", arguments: {} }));
    expect(s.connected).toBe(true);
    expect(s.app).toEqual({ origin: "http://127.0.0.1:47821", version: "1.7.0" });
    expect(s.howToConnect).toBeUndefined();
  });

  it("heat2d_open: öffnet die lokale App mit #mcp=<port>:<token> und löst bei Verbindung auf", async () => {
    const { client, opened, tokens } = await setup((_url, b) => setTimeout(() => b.connectNow(), 30));
    const r = json(await client.callTool({ name: "heat2d_open", arguments: { timeoutS: 5 } }));
    expect(opened.length).toBe(1);
    const m = /^http:\/\/127\.0\.0\.1:47821\/#mcp=47821:([A-Za-z0-9_-]{32})$/.exec(opened[0] ?? "");
    expect(m).not.toBeNull();
    expect(tokens.check(m?.[1])).toBe("ok");
    expect(r.connected).toBe(true);
  });

  it("heat2d_open mit app: pages öffnet die veröffentlichte Web-App", async () => {
    const { client, opened } = await setup((_url, b) => b.connectNow());
    await client.callTool({ name: "heat2d_open", arguments: { app: "pages", timeoutS: 5 } });
    expect(opened[0]).toMatch(/^https:\/\/sphaerox\.github\.io\/Heat2D\/#mcp=47821:[A-Za-z0-9_-]{32}$/);
  });

  it("heat2d_open: Zeitlimit ohne Verbindung meldet connected false und howToConnect", async () => {
    const { client, opened } = await setup();
    const r = json(await client.callTool({ name: "heat2d_open", arguments: { timeoutS: 0.1 } }));
    expect(opened.length).toBe(1);
    expect(r.connected).toBe(false);
    expect(r.howToConnect).toMatch(/heat2d_wait/);
  });

  it("heat2d_open bei bestehender Verbindung öffnet nichts", async () => {
    const { client, bridge, opened } = await setup();
    bridge.connectNow();
    const r = json(await client.callTool({ name: "heat2d_open", arguments: {} }));
    expect(opened.length).toBe(0);
    expect(r.connected).toBe(true);
  });

  it("heat2d_wait: wartet auf die Verbindung bzw. meldet nach Frist", async () => {
    const { client, bridge } = await setup();
    const late = json(await client.callTool({ name: "heat2d_wait", arguments: { timeoutS: 0.05 } }));
    expect(late.connected).toBe(false);
    setTimeout(() => bridge.connectNow(), 30);
    const ok = json(await client.callTool({ name: "heat2d_wait", arguments: { timeoutS: 5 } }));
    expect(ok.connected).toBe(true);
    expect(ok.pending).toBe(0);
  });

  it("ohne lokale App (kein App-Ordner) öffnet heat2d_open die Pages-App", async () => {
    const { client, bridge, opened } = await setup((_u, b) => b.connectNow());
    bridge.appUrl = null;
    await client.callTool({ name: "heat2d_open", arguments: { timeoutS: 5 } });
    expect(opened[0]).toMatch(/^https:\/\/sphaerox\.github\.io\/Heat2D\/#mcp=/);
  });

  it("Katalog-Werkzeuge laufen weiter über die Brücke", async () => {
    const { client, bridge } = await setup();
    bridge.connectNow();
    const r = await client.callTool({ name: "sim_status", arguments: {} });
    expect(r.isError ?? false).toBe(false);
  });
});
