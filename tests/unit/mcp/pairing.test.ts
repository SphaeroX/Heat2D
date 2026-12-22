// Task_81: Kopplung ohne Installation – Einmal-Token (Frist, zeitkonstanter Vergleich), Kopplungslink mit Fragment,
// Pages-Origin nur mit gültigem Token, Browser-Öffner je Betriebssystem, Auslieferung der App über HTTP.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket as WsClient } from "ws";
import { HeatApi } from "../../../src/api/api";
import { McpLink } from "../../../src/api/mcp-link";
import { AppBridge, originKind } from "../../../src/mcp/bridge";
import { openCommand } from "../../../src/mcp/opener";
import { PAGES_ORIGIN, PAGES_URL, PairingTokens, pairingUrl } from "../../../src/mcp/pairing";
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

describe("PairingTokens", () => {
  it("Token: 32 Zeichen Base64url, jedes Mal neu", () => {
    const p = new PairingTokens();
    const a = p.issue();
    const b = p.issue();
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(a).not.toBe(b);
  });

  it("gültig innerhalb der Frist, danach abgelaufen; unbekannt und fehlend abgelehnt", () => {
    let now = 1000;
    const p = new PairingTokens({ ttlMs: 600_000, now: () => now });
    const tok = p.issue();
    expect(p.check(tok)).toBe("ok");
    expect(p.check(tok)).toBe("ok"); // mehrfach nutzbar (Tab neu laden)
    // letztes Zeichen sicher ändern (der Zufalls-Token kann selbst auf „x“ enden)
    expect(p.check(`${tok.slice(0, -1)}${tok.endsWith("x") ? "y" : "x"}`)).toBe("unknown");
    expect(p.check("kurz")).toBe("unknown");
    expect(p.check(undefined)).toBe("missing");
    now += 600_001;
    expect(p.check(tok)).toBe("expired");
  });
});

describe("Kopplungslink", () => {
  it("hängt #mcp=<port>:<token> an und ersetzt ein vorhandenes Fragment", () => {
    expect(pairingUrl(PAGES_URL, 47821, "abc")).toBe("https://sphaerox.github.io/Heat2D/#mcp=47821:abc");
    expect(pairingUrl("http://127.0.0.1:47821/#alt", 47821, "t")).toBe("http://127.0.0.1:47821/#mcp=47821:t");
  });
});

describe("Herkunft", () => {
  it("Pages-Origin braucht Token, lokale/Tauri ohne, fremde nie", () => {
    expect(PAGES_ORIGIN).toBe("https://sphaerox.github.io");
    expect(originKind(PAGES_ORIGIN, [])).toBe("token");
    expect(originKind("http://127.0.0.1:47821", [])).toBe("local");
    expect(originKind(undefined, [])).toBe("local");
    expect(originKind("tauri://localhost", [])).toBe("local");
    expect(originKind("https://evil.example", [])).toBe("denied");
    expect(originKind("https://sphaerox.github.io.evil.example", [])).toBe("denied");
    expect(originKind("https://heat2d.example", ["https://heat2d.example"])).toBe("listed");
  });

  async function connectWith(origin: string | undefined, token: string | undefined, tokens: PairingTokens) {
    bridge = new AppBridge({ port: 0, tokens });
    const port = await bridge.start();
    const ws = new WsClient(`ws://127.0.0.1:${port}`, origin ? { headers: { Origin: origin } } : {});
    await new Promise((r, j) => {
      ws.once("open", r);
      ws.once("error", j);
    });
    const closed = new Promise<number>((r) => ws.once("close", (code) => r(code)));
    ws.send(JSON.stringify({ type: "hello", app: "heat2d", version: 1, consent: true, token }));
    const code = await Promise.race([closed, wait(200).then(() => 0)]);
    const ok = bridge.connected;
    ws.close();
    return { ok, code };
  }

  it("Pages ohne Token, mit falschem oder abgelaufenem Token abgelehnt; mit gültigem angenommen", async () => {
    let now = 0;
    const tokens = new PairingTokens({ now: () => now });
    const tok = tokens.issue();
    expect((await connectWith(PAGES_ORIGIN, undefined, tokens)).ok).toBe(false);
    await bridge?.close();
    expect((await connectWith(PAGES_ORIGIN, "falsch-falsch-falsch-falsch-falsch", tokens)).ok).toBe(false);
    await bridge?.close();
    const good = await connectWith(PAGES_ORIGIN, tok, tokens);
    expect(good.ok).toBe(true);
    expect(bridge?.appInfo?.origin).toBe(PAGES_ORIGIN);
    await bridge?.close();
    now += 10 * 60_000 + 1;
    const late = await connectWith(PAGES_ORIGIN, tok, tokens);
    expect(late.ok).toBe(false);
    expect(late.code).toBe(4003);
  });

  it("falscher Token wird auch von lokalen Origins abgelehnt; McpLink sendet Token und App-Version", async () => {
    const tokens = new PairingTokens();
    expect((await connectWith("http://127.0.0.1:5173", "nicht-ausgegeben-nicht-ausgegeben", tokens)).ok).toBe(
      false,
    );
    await bridge?.close();
    bridge = new AppBridge({ port: 0, tokens });
    const port = await bridge.start();
    const tok = tokens.issue();
    link = new McpLink(
      new HeatApi(new FakeHost()),
      `ws://127.0.0.1:${port}`,
      WsClient as unknown as typeof WebSocket,
      {
        token: tok,
        appVersion: "9.9.9",
      },
    );
    await link.connect();
    await wait(20);
    expect(bridge.connected).toBe(true);
    expect(bridge.appInfo).toEqual({ origin: null, version: "9.9.9" });
  });

  it("waitForConnection: löst bei Verbindung mit true, sonst nach Frist mit false", async () => {
    bridge = new AppBridge({ port: 0 });
    const port = await bridge.start();
    expect(await bridge.waitForConnection(50)).toBe(false);
    const pending = bridge.waitForConnection(5000);
    link = new McpLink(
      new HeatApi(new FakeHost()),
      `ws://127.0.0.1:${port}`,
      WsClient as unknown as typeof WebSocket,
    );
    await link.connect();
    expect(await pending).toBe(true);
  });

  it("Port belegt: mit portFallback weicht der Server auf einen freien Port aus", async () => {
    const first = new AppBridge({ port: 0 });
    const used = await first.start();
    try {
      bridge = new AppBridge({ port: used, portFallback: true });
      const port = await bridge.start();
      expect(port).not.toBe(used);
      expect(bridge.port).toBe(port);
    } finally {
      await first.close();
    }
  });
});

describe("Browser-Öffner", () => {
  it("Befehl je Betriebssystem, URL unverändert als ein Argument (kein Shell-Parsing)", () => {
    const url = "http://127.0.0.1:47821/#mcp=47821:abc";
    expect(openCommand(url, "win32")).toEqual({
      command: "rundll32",
      args: ["url.dll,FileProtocolHandler", url],
    });
    expect(openCommand(url, "darwin")).toEqual({ command: "open", args: [url] });
    expect(openCommand(url, "linux")).toEqual({ command: "xdg-open", args: [url] });
    expect(() => openCommand("file:///etc/passwd", "linux")).toThrow();
  });
});

describe("Auslieferung der App über HTTP (gleicher Port wie die Brücke)", () => {
  function get(port: number, path: string, host = `127.0.0.1:${port}`) {
    return new Promise<{ status: number; type: string; body: string }>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, path, headers: { Host: host } }, (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, type: String(res.headers["content-type"] ?? ""), body }),
        );
      });
      req.on("error", reject);
      req.end();
    });
  }

  it("liefert index.html und Assets, verweigert fremden Host und Pfade außerhalb", async () => {
    const dir = mkdtempSync(join(tmpdir(), "heat2d-app-"));
    writeFileSync(join(dir, "index.html"), "<!doctype html><title>Heat2D</title>");
    mkdirSync(join(dir, "assets"));
    writeFileSync(join(dir, "assets", "a.js"), "export {}");
    bridge = new AppBridge({ port: 0, appDir: dir });
    const port = await bridge.start();
    const index = await get(port, "/");
    expect(index.status).toBe(200);
    expect(index.type).toMatch(/text\/html/);
    expect(index.body).toContain("Heat2D");
    const js = await get(port, "/assets/a.js");
    expect(js.status).toBe(200);
    expect(js.type).toMatch(/javascript/);
    expect((await get(port, "/assets/fehlt.js")).status).toBe(404);
    expect((await get(port, "/../package.json")).status).not.toBe(200);
    expect((await get(port, "/%2e%2e/%2e%2e/package.json")).status).not.toBe(200);
    expect((await get(port, "/", "evil.example")).status).toBe(403);
    expect(bridge.appUrl).toBe(`http://127.0.0.1:${port}/`);
  });

  it("ohne App-Ordner: 404 und keine lokale App-Adresse", async () => {
    bridge = new AppBridge({ port: 0 });
    const port = await bridge.start();
    expect((await get(port, "/")).status).toBe(404);
    expect(bridge.appUrl).toBeNull();
  });
});
