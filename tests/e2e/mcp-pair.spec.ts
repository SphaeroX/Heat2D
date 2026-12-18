import { execSync } from "node:child_process";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { expect, test } from "@playwright/test";

// E2E (Task_81): gebauter MCP-Server (stdio) mit HEAT2D_MCP_NO_BROWSER=1 – heat2d_open öffnet nicht den
// Standardbrowser, sondern meldet den Kopplungslink; Playwright öffnet ihn, der Nutzer klickt „Erlauben“,
// heat2d_wait meldet die Verbindung, ein Katalog-Werkzeug (shape_add) legt eine Form an, die im Editor erscheint.
// Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
const PORT = "47824";
test.use({ locale: "de-DE" });
const json = (r: { content: unknown }) => JSON.parse((r.content as { text: string }[])[0]?.text ?? "null");

test("MCP ohne Installation: heat2d_open → Kopplungslink → Erlauben → shape_add", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const root = resolve(import.meta.dirname, "../..");
  execSync("npm run build:mcp", { cwd: root, stdio: "ignore" });
  const transport = new StdioClientTransport({
    command: "node",
    args: [resolve(root, "dist-mcp/main.js")],
    env: {
      ...process.env,
      HEAT2D_MCP_PORT: PORT,
      HEAT2D_MCP_APP: `${baseURL}/`,
      HEAT2D_MCP_NO_BROWSER: "1",
    } as Record<string, string>,
    stderr: "ignore",
  });
  const client = new Client({ name: "e2e", version: "1.0.0" });
  await client.connect(transport);
  try {
    expect(client.getInstructions()).toMatch(/heat2d_status/);
    const before = json(await client.callTool({ name: "heat2d_status", arguments: {} }));
    expect(before.connected).toBe(false);
    expect(before.howToConnect).toMatch(/#mcp=47824:/);

    const open = json(await client.callTool({ name: "heat2d_open", arguments: { timeoutS: 1 } }));
    expect(open.connected).toBe(false);
    expect(open.link).toMatch(new RegExp(`^${baseURL}/#mcp=47824:[A-Za-z0-9_-]{32}$`));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(open.link);
    await expect(page.getByTestId("mcp-pair")).toBeVisible({ timeout: 30_000 });
    expect(new URL(page.url()).hash).toBe(""); // Token sofort aus der Adresse entfernt
    if (SHOTS) await page.getByTestId("mcp-pair").screenshot({ path: `${SHOTS}/mcp-pair.png` });
    const waiting = client.callTool({ name: "heat2d_wait", arguments: { timeoutS: 60 } });
    await page.getByTestId("mcp-pair-allow").click();
    const r = json(await waiting);
    expect(r.connected).toBe(true);
    expect(typeof r.app.version).toBe("string");
    await expect(page.getByTestId("mcp-badge")).toBeVisible();

    await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
    const add = await client.callTool({
      name: "shape_add",
      arguments: {
        kind: "rect",
        x: "50 mm",
        y: "50 mm",
        width: "20 mm",
        height: "20 mm",
        name: "Vom Assistenten",
      },
    });
    expect(add.isError ?? false).toBe(false);
    const { id } = json(add);
    await expect(page.locator(`.ol-ink[data-shape="${id}"]`)).toBeAttached();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/mcp-pair-app.png` });
  } finally {
    await client.close();
  }
});
