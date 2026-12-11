// Task_54: report.compare über MCP – Werkzeug aus dem Katalog, Datei als resource (heat2d://report/…), dazu
// Markdown-Text für KI-Clients. Ergebnis kommt aus dem kopflosen Host (echter Bericht, kein Platzhalter).
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import { createMcpServer } from "../../../src/mcp/server";
import { sampleScene } from "../core/scene/fixtures";

async function connect() {
  const host = new HeadlessHost(sampleScene());
  const api = new HeatApi(host);
  host.attach(api);
  await host.ready();
  const r = await api.call("case.add", { from: "C1", name: "B" });
  if (!r.ok) throw new Error(r.error.message);
  const server = createMcpServer({ call: (name: string, params: unknown) => api.call(name, params) });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(a);
  return client;
}

describe("report_compare über MCP", () => {
  it("Werkzeug vorhanden; HTML als resource, Markdown zusätzlich als Text", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.some((t) => t.name === "report_compare")).toBe(true);
    const html = await client.callTool({ name: "report_compare", arguments: { format: "html" } });
    expect(html.isError ?? false).toBe(false);
    const res = (
      html.content as { type: string; resource?: { uri: string; mimeType: string; blob: string } }[]
    ).find((c) => c.type === "resource");
    expect(res?.resource?.uri).toBe("heat2d://report/Variantenvergleich.html");
    expect(res?.resource?.mimeType).toBe("text/html");
    expect(Buffer.from(res?.resource?.blob ?? "", "base64").toString("utf8")).toContain("<!DOCTYPE html>");
    const md = await client.callTool({
      name: "report_compare",
      arguments: { format: "markdown", template: "short" },
    });
    const texts = (md.content as { type: string; text?: string }[]).filter((c) => c.type === "text");
    expect(texts.some((c) => c.text?.includes("# Variantenvergleich"))).toBe(true);
  });
});
