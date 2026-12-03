// Task_19, Ende-zu-Ende: ein MCP-Client baut über den Server, die WebSocket-Brücke und den App-Link eine Szene
// (zwei Körper, ein Sensor), rechnet 30 s simulierte Zeit und liest den Sensor. Dieselbe Szene über die
// Skript-API ergibt dasselbe Dokument und denselben Messwert (f64-Rechenkern, deterministisch).
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket as WsClient } from "ws";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import { McpLink } from "../../../src/api/mcp-link";
import { inProcessConnector, ScriptHost } from "../../../src/api/script/host";
import { createScriptRuntime } from "../../../src/api/script/runtime";
import { serializeScene } from "../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../src/core/scene/types";
import { AppBridge } from "../../../src/mcp/bridge";
import { createMcpServer } from "../../../src/mcp/server";
import { MAT, scene } from "../sim/raster/helpers";

const base = (): SceneDocument => ({
  ...scene({
    domain: { width: 0.1, height: 0.05 },
    grid: { nx: 40, ny: 20 },
    background: { material: "air" },
    materials: { air: MAT.air, copper: MAT.copper, steel: MAT.steel },
    boundary: {
      west: { type: "dirichlet", T: 293.15 },
      east: { type: "dirichlet", T: 293.15 },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    shapes: [],
  }),
});

const STEPS = [
  [
    "shape.add",
    {
      kind: "rect",
      x: "30 mm",
      y: "25 mm",
      width: "20 mm",
      height: "20 mm",
      material: "copper",
      name: "Heizblock",
      role: { kind: "heater", power: 20 },
    },
  ],
  [
    "shape.add",
    {
      kind: "ellipse",
      x: "70 mm",
      y: "25 mm",
      width: "15 mm",
      height: "15 mm",
      material: "steel",
      name: "Stahl",
    },
  ],
  ["sensor.add", { kind: "thermometer", x: "70 mm", y: "25 mm", name: "Stahlmitte" }],
] as const;

let bridge: AppBridge | null = null;
let link: McpLink | null = null;
afterEach(async () => {
  link?.close();
  await bridge?.close();
});

const text = (r: { content: unknown }) => (r.content as { text: string }[])[0]?.text ?? "";

describe("MCP Ende-zu-Ende", () => {
  it("Szene über MCP = Szene über die Skript-API, gleicher Sensorwert nach 30 s", async () => {
    // App über MCP
    const appHost = new HeadlessHost(base());
    const appApi = new HeatApi(appHost);
    appHost.attach(appApi);
    bridge = new AppBridge({ port: 0 });
    const port = await bridge.start();
    link = new McpLink(appApi, `ws://127.0.0.1:${port}`, WsClient as unknown as typeof WebSocket);
    await link.connect();
    const server = createMcpServer(bridge);
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(b);
    const client = new Client({ name: "e2e", version: "1.0.0" });
    await client.connect(a);
    for (const [name, args] of STEPS) {
      const r = await client.callTool({ name: name.replace(".", "_"), arguments: args });
      expect(r.isError ?? false, text(r)).toBe(false);
    }
    const run = await client.callTool({ name: "sim_runFor", arguments: { duration: "30 s" } });
    expect(JSON.parse(text(run))).toEqual({ time: 30 });
    const read = JSON.parse(text(await client.callTool({ name: "sensors_read", arguments: {} })));

    // dieselbe Szene über die Skript-API
    const sHost = new HeadlessHost(base());
    const sApi = new HeatApi(sHost);
    sHost.attach(sApi);
    const sh = new ScriptHost(sApi, inProcessConnector(createScriptRuntime));
    const src = `${STEPS.map(([n, p]) => `await heat.call(${JSON.stringify(n)}, ${JSON.stringify(p)});`).join("\n")}
      await heat.sim.runFor({ duration: 30 });
      return await heat.sensors.read();`;
    const r = await sh.run(src);
    expect(r.ok, r.text).toBe(true);
    const viaScript = JSON.parse(r.text);

    expect(serializeScene(appHost.doc())).toBe(serializeScene(sHost.doc()));
    expect(read).toEqual(viaScript);
    expect(read[0].name).toBe("Stahlmitte");
    expect(read[0].time).toBe(30);
    expect(read[0].value).toBeGreaterThan(293.15);
  }, 60_000);
});
