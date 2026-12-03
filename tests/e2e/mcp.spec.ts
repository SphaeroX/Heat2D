import { execSync } from "node:child_process";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { expect, test } from "@playwright/test";

// E2E (Task_19): echter MCP-Server (gebaut, stdio) + laufende App im Browser. Ohne Zustimmung lehnt der Server
// ab; nach „Verbinden und erlauben“ baut der MCP-Client eine Szene (zwei Körper, ein Sensor), rechnet und liest
// den Sensor – die Änderungen erscheinen live im Editor. Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
const PORT = "47823";
test.use({ locale: "de-DE" });

const text = (r: { content: unknown }) => (r.content as { text: string }[])[0]?.text ?? "";

test("MCP: Szene in der laufenden App bauen, rechnen, Sensor lesen, Bild", async ({ page }) => {
  test.setTimeout(180_000);
  const root = resolve(import.meta.dirname, "../..");
  execSync("npm run build:mcp", { cwd: root, stdio: "ignore" });
  const transport = new StdioClientTransport({
    command: "node",
    args: [resolve(root, "dist-mcp/main.js")],
    env: { ...process.env, HEAT2D_MCP_PORT: PORT } as Record<string, string>,
    stderr: "ignore",
  });
  const client = new Client({ name: "e2e", version: "1.0.0" });
  await client.connect(transport);
  try {
    // ohne Zustimmung: abgelehnt
    const before = await client.callTool({ name: "sim_status", arguments: {} });
    expect(before.isError).toBe(true);
    expect(text(before)).toMatch(/nicht verbunden/);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
    await page.getByTestId("file-menu").click();
    await page.getByTestId("file-mcp").click();
    await page.getByTestId("mcp-port").fill(PORT);
    await page.getByTestId("mcp-connect").click();
    await expect(page.getByTestId("mcp-status")).toContainText("Verbunden", { timeout: 10_000 });
    await expect(page.getByTestId("mcp-badge")).toBeVisible();
    if (SHOTS) await page.getByTestId("mcp-dialog").screenshot({ path: `${SHOTS}/mcp-dialog.png` });
    await page.getByTestId("mcp-close").click();

    const call = async (name: string, args: Record<string, unknown>) => {
      const r = await client.callTool({ name, arguments: args });
      expect(r.isError ?? false, `${name}: ${text(r)}`).toBe(false);
      return r;
    };
    await call("scene_load", {
      scene: {
        name: "MCP-Test",
        domain: { width: 0.2, height: 0.1 },
        grid: { nx: 128, ny: 64 },
        initialTemperature: 293.15,
        background: { material: "air" },
        boundary: {
          west: { type: "dirichlet", T: 293.15 },
          east: { type: "dirichlet", T: 293.15 },
          south: { type: "adiabatic" },
          north: { type: "adiabatic" },
        },
        materials: { air: { name: "Luft", k: 0.026, rho: 1.2, cp: 1005, phase: "fluid" } },
        shapes: [],
      },
    });
    await call("shape_add", {
      kind: "rect",
      x: "60 mm",
      y: "50 mm",
      width: "40 mm",
      height: "30 mm",
      name: "Heizblock",
    });
    await call("material_assign", { target: "rect-1", library: "copper" });
    await call("shape_update", { id: "rect-1", role: { kind: "heater", power: 30 } });
    await call("shape_add", {
      kind: "ellipse",
      x: "140 mm",
      y: "50 mm",
      width: "30 mm",
      height: "30 mm",
      name: "Stahl",
    });
    await call("material_assign", { target: "ellipse-2", library: "stainless-304" });
    await call("sensor_add", { kind: "thermometer", x: "140 mm", y: "50 mm", name: "Stahlmitte" });
    await call("sim_pause", {});
    await call("sim_reset", {});
    const run = await call("sim_runFor", { duration: "10 min" });
    expect(JSON.parse(text(run)).time).toBeCloseTo(600, 3);
    const read = JSON.parse(text(await call("sensors_read", {})));
    expect(read[0].name).toBe("Stahlmitte");
    expect(read[0].value).toBeGreaterThan(293.15);
    // live im Editor: Sensor in der Liste, Dokumentname
    await expect(page.getByTestId("sensor-value").first()).toBeVisible();
    await expect(page.getByText("MCP-Test").first()).toBeVisible();
    const img = await client.callTool({ name: "view_image", arguments: { maxSize: 256 } });
    expect((img.content as { type: string; mimeType?: string }[])[0]).toMatchObject({
      type: "image",
      mimeType: "image/png",
    });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-mcp.png` });
  } finally {
    await client.close();
  }
});
