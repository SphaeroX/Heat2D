// Task_86: Der MCP-Server liefert dem Modell Anleitungen – Verweis in den Anweisungen, guide_read ohne verbundene
// App, Markdown als eigener Textinhalt, Hinweis in heat2d_status bis zum ersten Lesen.
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { GUIDES } from "../../../src/api/guides";
import { PairingTokens } from "../../../src/mcp/pairing";
import { createMcpServer, SERVER_INSTRUCTIONS } from "../../../src/mcp/server";
import { SESSION_INSTRUCTIONS } from "../../../src/mcp/session";

async function setup() {
  const calls: string[] = [];
  const bridge = {
    connected: false,
    appInfo: null,
    pending: 0,
    port: 47821,
    appUrl: null,
    waitForConnection: async () => false,
    waitIdle: async () => true,
    call: async (name: string): Promise<never> => {
      calls.push(name);
      throw new Error("Heat2D ist nicht verbunden");
    },
  };
  const server = createMcpServer(bridge, {
    session: {
      bridge,
      tokens: new PairingTokens(),
      serverVersion: "1.9.0",
      defaultApp: "local",
      open: () => {},
    },
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(a);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return { isError: r.isError ?? false, texts: (r.content as { text: string }[]).map((c) => c.text) };
  };
  return { client, call, calls };
}

describe("Anleitungen über MCP", () => {
  it("die Anweisungen verweisen auf guide_read, das Werkzeug nennt die Anleitungen", async () => {
    expect(SESSION_INSTRUCTIONS).toContain("guide_read");
    expect(SERVER_INSTRUCTIONS).toContain("guide_read");
    const { client } = await setup();
    const t = (await client.listTools()).tools.find((x) => x.name === "guide_read");
    for (const g of GUIDES) expect(t?.description).toContain(g.id);
  });

  it("guide_read antwortet ohne verbundene App: Index als JSON, Anleitung als Markdown", async () => {
    const { call, calls } = await setup();
    const index = await call("guide_read");
    expect(index.isError).toBe(false);
    expect(JSON.parse(index.texts[0] ?? "").guides.map((g: { topic: string }) => g.topic)).toEqual(
      GUIDES.map((g) => g.id),
    );
    const g = await call("guide_read", { topic: "simulate" });
    expect(g.isError).toBe(false);
    expect(g.texts[0]).toMatch(/^# /);
    expect(JSON.parse(g.texts[1] ?? "")).toMatchObject({ topic: "simulate" });
    expect(g.texts[1]).not.toContain("## ");
    expect(calls).toEqual([]);
  });

  it("falsche Angaben: Fehler wie bei jedem Kommando", async () => {
    const { call } = await setup();
    const a = await call("guide_read", { topic: "gibt-es-nicht" });
    expect(a.isError).toBe(true);
    expect(a.texts[0]).toMatch(/^rejected: .*simulate/);
    const b = await call("guide_read", { thema: "simulate" });
    expect(b.isError).toBe(true);
    expect(b.texts[0]).toMatch(/^invalid_params: /);
  });

  it("heat2d_status weist auf die Anleitungen hin, bis eine gelesen wurde (der Index allein zählt nicht)", async () => {
    const { call } = await setup();
    const status = async () => JSON.parse((await call("heat2d_status")).texts[0] ?? "");
    expect((await status()).guide).toContain("guide_read");
    await call("guide_read");
    expect((await status()).guide).toContain("guide_read");
    await call("guide_read", { topic: "simulate" });
    expect((await status()).guide).toBeUndefined();
  });
});
