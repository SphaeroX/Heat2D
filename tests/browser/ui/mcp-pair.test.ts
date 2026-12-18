// Task_81 in der App: Kopplungslink #mcp=<port>:<token> – Hinweis „KI-Assistent möchte steuern“, ohne Klick
// keine Verbindung, Fragment sofort aus der Adresse entfernt; „Erlauben“ verbindet mit Token, „Immer erlauben“
// merkt den Port, beim nächsten Link ohne Nachfrage.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";

const TOK = "AbCdEfGhIjKlMnOpQrStUvWxYz012_-9";
let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
const opened: string[] = [];
const sent: string[] = [];
const RealWS = globalThis.WebSocket;

class SpyWS {
  static readonly OPEN = 1;
  readonly OPEN = 1;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string) {
    opened.push(url);
    setTimeout(() => this.onopen?.(), 0);
  }
  send(d: string) {
    sent.push(d);
  }
  close() {}
}

const memoryStorage = (init: Record<string, string> = {}) => {
  const m = new Map<string, string>(Object.entries(init));
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};
const q = (id: string) => host?.querySelector<HTMLElement>(`[data-testid=${id}]`) ?? null;
const waitFor = async (cond: () => boolean, ms = 10_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 25));
  }
};

function start(storage = memoryStorage()) {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  app = mount(App, { target: host, props: { storage, initialLocale: "de", autoplay: false } });
  flushSync();
  return storage;
}

beforeEach(() => {
  opened.length = 0;
  sent.length = 0;
  (globalThis as { WebSocket: unknown }).WebSocket = SpyWS;
  history.replaceState(null, "", `${location.pathname}${location.search}#mcp=47999:${TOK}`);
});
afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  (globalThis as { WebSocket: unknown }).WebSocket = RealWS;
  history.replaceState(null, "", `${location.pathname}${location.search}`);
});

describe("Kopplungslink", () => {
  it("zeigt die Zustimmung, entfernt das Fragment und verbindet ohne Klick nicht; Ablehnen schließt", async () => {
    start();
    await waitFor(() => q("mcp-pair") !== null);
    expect(location.hash).toBe("");
    expect(q("mcp-pair")?.textContent).toContain("47999");
    await new Promise((r) => setTimeout(r, 100));
    expect(opened).toEqual([]);
    q("mcp-pair-deny")?.click();
    flushSync();
    expect(q("mcp-pair")).toBeNull();
    expect(opened).toEqual([]);
  });

  it("Erlauben verbindet mit Token und App-Version", async () => {
    const storage = start();
    await waitFor(() => q("mcp-pair-allow") !== null);
    q("mcp-pair-allow")?.click();
    flushSync();
    await waitFor(() => sent.length > 0);
    expect(opened).toEqual(["ws://127.0.0.1:47999"]);
    const hello = JSON.parse(sent[0] ?? "{}");
    expect(hello).toMatchObject({ type: "hello", consent: true, token: TOK });
    expect(typeof hello.appVersion).toBe("string");
    expect(q("mcp-pair")).toBeNull();
    expect(storage.m.get("heat2d.mcp.trusted")).toBeUndefined();
  });

  it("Immer erlauben merkt den Port; beim nächsten Link verbindet die App ohne Nachfrage", async () => {
    const storage = start();
    await waitFor(() => q("mcp-pair-always") !== null);
    q("mcp-pair-always")?.click();
    flushSync();
    await waitFor(() => opened.length > 0);
    expect(JSON.parse(storage.m.get("heat2d.mcp.trusted") ?? "[]")).toEqual([47999]);
    if (app) unmount(app);
    host?.remove();
    app = null;
    opened.length = 0;
    history.replaceState(null, "", `${location.pathname}${location.search}#mcp=47999:${TOK}`);
    start(storage);
    await waitFor(() => opened.length > 0);
    expect(q("mcp-pair")).toBeNull();
    expect(location.hash).toBe("");
  });
});
