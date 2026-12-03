// Task_19: Brücke MCP-Server ↔ laufende App über WebSocket (127.0.0.1). Die App verbindet sich erst nach
// Zustimmung im UI (McpLink); ohne freigegebene Verbindung, mit fremdem Origin oder ohne Zustimmung im
// Handschlag werden Aufrufe abgelehnt.
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket as WsClient } from "ws";
import { HeatApi } from "../../../src/api/api";
import { McpLink } from "../../../src/api/mcp-link";
import { AppBridge, originAllowed } from "../../../src/mcp/bridge";
import { FakeHost } from "../api/fake-host";

let bridge: AppBridge | null = null;
let link: McpLink | null = null;
afterEach(async () => {
  link?.close();
  await bridge?.close();
  bridge = null;
  link = null;
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function start() {
  bridge = new AppBridge({ port: 0 });
  const port = await bridge.start();
  return { bridge, port };
}

describe("Origin-Prüfung", () => {
  it("lokale App-Origins erlaubt, fremde Webseiten nicht", () => {
    for (const o of [
      undefined,
      "http://localhost:5173",
      "http://127.0.0.1:4173",
      "tauri://localhost",
      "http://tauri.localhost",
    ])
      expect(originAllowed(o, []), String(o)).toBe(true);
    for (const o of ["https://evil.example", "http://localhost.evil.example", "null"])
      expect(originAllowed(o, [])).toBe(false);
    expect(originAllowed("https://heat2d.example", ["https://heat2d.example"])).toBe(true);
  });
});

describe("AppBridge ↔ McpLink", () => {
  it("ohne App: Aufruf abgelehnt (nicht verbunden)", async () => {
    const { bridge } = await start();
    await expect(bridge.call("sim.status", {})).rejects.toThrow(/nicht verbunden/);
  });

  it("nach Zustimmung (Link verbunden): Kommandos laufen in der App", async () => {
    const { bridge, port } = await start();
    const host = new FakeHost();
    link = new McpLink(new HeatApi(host), `ws://127.0.0.1:${port}`, WsClient as unknown as typeof WebSocket);
    const states: string[] = [];
    link.onStatus = (s) => states.push(s);
    await link.connect();
    expect(link.status).toBe("connected");
    await wait(20);
    expect(bridge.connected).toBe(true);
    const r = await bridge.call("shape.add", { kind: "rect", width: "1 cm", height: "1 cm" });
    expect(r).toEqual({ ok: true, value: { id: "rect-2" } });
    expect(host.doc().shapes.length).toBe(2);
    expect(link.calls).toBe(1);
    link.close();
    await wait(50);
    expect(bridge.connected).toBe(false);
    await expect(bridge.call("sim.status", {})).rejects.toThrow(/nicht verbunden/);
    expect(states).toContain("connected");
    expect(states.at(-1)).toBe("disconnected");
  });

  it("Verbindung ohne Zustimmung im Handschlag bzw. mit fremdem Origin: abgelehnt", async () => {
    const { bridge, port } = await start();
    const raw = new WsClient(`ws://127.0.0.1:${port}`);
    await new Promise((r) => raw.once("open", r));
    raw.send(JSON.stringify({ type: "hello", app: "heat2d", version: 1, consent: false }));
    await wait(50);
    expect(bridge.connected).toBe(false);
    await expect(bridge.call("sim.status", {})).rejects.toThrow(/nicht verbunden/);
    raw.close();
    const evil = new WsClient(`ws://127.0.0.1:${port}`, { headers: { Origin: "https://evil.example" } });
    const code = await new Promise<string>((r) => {
      evil.once("open", () => r("open"));
      evil.once("error", () => r("error"));
      evil.once("unexpected-response", () => r("rejected"));
    });
    expect(code).not.toBe("open");
  });

  it("Zeitüberschreitung, wenn die App nicht antwortet", async () => {
    bridge = new AppBridge({ port: 0, timeoutMs: 100 });
    const port = await bridge.start();
    const raw = new WsClient(`ws://127.0.0.1:${port}`);
    await new Promise((r) => raw.once("open", r));
    raw.send(JSON.stringify({ type: "hello", app: "heat2d", version: 1, consent: true }));
    await wait(50);
    await expect(bridge.call("sim.status", {})).rejects.toThrow(/antwortet nicht/);
    raw.close();
  });
});
