// Task_19: MCP-Server. Werkzeugliste entspricht 1:1 dem Kommandoschema (Name gruppe_name, Beschreibung,
// JSON-Schema der Parameter); Aufrufe gehen über die Brücke an die App, Ergebnisse werden zu MCP-Inhalten.
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import type { ApiResult } from "../../../src/api/api";
import { COMMANDS } from "../../../src/api/catalog";
import { toJsonSchema } from "../../../src/api/schema";
import { createMcpServer } from "../../../src/mcp/server";
import { catalogTools, commandName, toolName } from "../../../src/mcp/tools";

function fakeBridge(handler: (name: string, params: unknown) => ApiResult | null) {
  const calls: { name: string; params: unknown }[] = [];
  return {
    calls,
    async call(name: string, params: unknown): Promise<ApiResult> {
      calls.push({ name, params });
      const r = handler(name, params);
      if (!r) throw new Error("Heat2D ist nicht verbunden");
      return r;
    },
  };
}

async function connect(bridge: ReturnType<typeof fakeBridge>) {
  const server = createMcpServer(bridge);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(a);
  return client;
}

describe("Werkzeuge aus dem Kommandoschema", () => {
  it("1:1: gleiche Anzahl, Namen umkehrbar, Schema identisch", () => {
    const tools = catalogTools();
    expect(tools.length).toBe(COMMANDS.length);
    for (const [i, c] of COMMANDS.entries()) {
      const t = tools[i] as (typeof tools)[number];
      expect(t.name).toBe(c.name.replace(".", "_"));
      expect(commandName(t.name)).toBe(c.name);
      expect(toolName(c.name)).toBe(t.name);
      expect(t.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
      expect(t.description).toContain(c.summary);
      expect(t.inputSchema).toEqual(toJsonSchema(c.params));
    }
  });

  it("tools/list über MCP liefert dieselbe Liste", async () => {
    const client = await connect(fakeBridge(() => ({ ok: true, value: true })));
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(catalogTools().map((t) => t.name));
    for (const t of tools)
      expect(t.inputSchema).toEqual(catalogTools().find((x) => x.name === t.name)?.inputSchema);
  });
});

describe("tools/call", () => {
  it("Ergebnis als JSON-Text, Fehler mit isError, Bild als image-Inhalt", async () => {
    const bridge = fakeBridge((name) => {
      if (name === "shape.add") return { ok: true, value: { id: "rect-2" } };
      if (name === "view.image")
        return { ok: true, value: { mimeType: "image/png", data: "iVBORw0KGgo=", width: 4, height: 2 } };
      return { ok: false, error: { code: "rejected", message: "Form „x“ gibt es nicht" } };
    });
    const client = await connect(bridge);
    const ok = await client.callTool({
      name: "shape_add",
      arguments: { kind: "rect", width: 0.01, height: 0.01 },
    });
    expect(ok.isError ?? false).toBe(false);
    expect(JSON.parse((ok.content as { text: string }[])[0]?.text ?? "")).toEqual({ id: "rect-2" });
    expect(bridge.calls[0]).toEqual({
      name: "shape.add",
      params: { kind: "rect", width: 0.01, height: 0.01 },
    });
    const bad = await client.callTool({ name: "shape_delete", arguments: { id: "x" } });
    expect(bad.isError).toBe(true);
    expect((bad.content as { text: string }[])[0]?.text).toMatch(/rejected.*gibt es nicht/);
    const img = await client.callTool({ name: "view_image", arguments: {} });
    expect((img.content as { type: string }[])[0]).toEqual({
      type: "image",
      data: "iVBORw0KGgo=",
      mimeType: "image/png",
    });
    const unknown = await client.callTool({ name: "shape_fly", arguments: {} });
    expect(unknown.isError).toBe(true);
  });

  it("ohne verbundene App (keine Zustimmung): Aufruf abgelehnt", async () => {
    const client = await connect(fakeBridge(() => null));
    const r = await client.callTool({ name: "sim_status", arguments: {} });
    expect(r.isError).toBe(true);
    expect((r.content as { text: string }[])[0]?.text).toMatch(/nicht verbunden/);
  });
});
