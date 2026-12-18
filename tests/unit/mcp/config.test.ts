// Task_81: Einstellungen des Servers aus der Umgebung (Port, Origins, App-Wahl) und Suche des App-Ordners
// (Paket: <paket>/app, Repo: dist neben dist-mcp, HEAT2D_MCP_APP_DIR).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { configFromEnv, findAppDir } from "../../../src/mcp/main";

describe("configFromEnv", () => {
  it("Standard: Port 47821, lokale App, keine zusätzlichen Origins", () => {
    expect(configFromEnv({})).toEqual({
      port: 47821,
      origins: [],
      app: "local",
      customUrl: null,
      appDir: null,
      noBrowser: false,
    });
  });

  it("HEAT2D_MCP_APP: pages, local oder eigene http(s)-Adresse; Unsinn abgewiesen", () => {
    expect(configFromEnv({ HEAT2D_MCP_APP: "pages" }).app).toBe("pages");
    expect(configFromEnv({ HEAT2D_MCP_APP: "http://localhost:5173/" })).toMatchObject({
      app: "pages",
      customUrl: "http://localhost:5173/",
    });
    expect(() => configFromEnv({ HEAT2D_MCP_APP: "ftp://x" })).toThrow(/HEAT2D_MCP_APP/);
    expect(configFromEnv({ HEAT2D_MCP_APP_DIR: "C:/app" }).appDir).toBe("C:/app");
    expect(configFromEnv({ HEAT2D_MCP_NO_BROWSER: "1" }).noBrowser).toBe(true);
    expect(configFromEnv({ HEAT2D_MCP_ORIGINS: "https://a.example, https://b.example" }).origins).toEqual([
      "https://a.example",
      "https://b.example",
    ]);
  });
});

describe("findAppDir", () => {
  it("nimmt den ersten Ordner mit index.html", () => {
    const root = mkdtempSync(join(tmpdir(), "heat2d-find-"));
    const pkgApp = join(root, "app");
    const repoDist = join(root, "dist");
    mkdirSync(repoDist);
    writeFileSync(join(repoDist, "index.html"), "x");
    expect(findAppDir([pkgApp, repoDist])).toBe(repoDist);
    mkdirSync(pkgApp);
    writeFileSync(join(pkgApp, "index.html"), "x");
    expect(findAppDir([pkgApp, repoDist])).toBe(pkgApp);
    expect(findAppDir([join(root, "fehlt")])).toBeNull();
  });
});
