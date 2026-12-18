import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { LinkStatus } from "../../../src/api/mcp-link";
import McpDialog from "../../../src/ui/components/McpDialog.svelte";
import { createTranslator, type Locale } from "../../../src/ui/i18n/translate";

// Dialog „KI-Verbindung“: verbunden → klarer Status mit Trennen, kein Einrichtungs-Prompt;
// nicht verbunden → kopierfertiger Prompt, mit dem ein Assistent (z. B. Claude) den MCP-Server einrichtet.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
const q = (id: string) => host?.querySelector<HTMLElement>(`[data-testid=${id}]`) ?? null;

function open(status: LinkStatus, locale: Locale = "de", calls = 0) {
  const log: string[] = [];
  host = document.createElement("div");
  document.body.append(host);
  app = mount(McpDialog, {
    target: host,
    props: {
      t: createTranslator(locale),
      status,
      error: "",
      calls,
      port: 47821,
      onConnect: () => log.push("connect"),
      onDisconnect: () => log.push("disconnect"),
      onClose: () => log.push("close"),
    },
  });
  flushSync();
  return log;
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
});

describe("McpDialog", () => {
  it("nicht verbunden: Einrichtungs-Prompt mit npx-Befehl und Kopieren-Knopf", () => {
    open("disconnected");
    const prompt = q("mcp-setup-prompt") as HTMLTextAreaElement | null;
    expect(prompt).not.toBeNull();
    expect(prompt?.readOnly).toBe(true);
    expect(prompt?.value).toContain("npx -y heat2d-mcp");
    expect(prompt?.value).toContain("claude mcp add heat2d -- npx -y heat2d-mcp");
    expect(prompt?.value).toContain("heat2d_open");
    expect(q("mcp-setup-copy")).not.toBeNull();
    expect(q("mcp-connect")).not.toBeNull();
    expect(q("mcp-disconnect")).toBeNull();
  });

  it("Prompt in der Sprache der App", () => {
    open("disconnected", "en");
    const v = (q("mcp-setup-prompt") as HTMLTextAreaElement).value;
    expect(v).toMatch(/Set up/);
    expect(v).toContain("npx -y heat2d-mcp");
  });

  it("Kopieren legt den Prompt in die Zwischenablage", async () => {
    let copied = "";
    const orig = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (s: string) => {
          copied = s;
        },
      },
    });
    try {
      open("disconnected");
      q("mcp-setup-copy")?.click();
      await new Promise((r) => setTimeout(r, 20));
      flushSync();
      expect(copied).toBe((q("mcp-setup-prompt") as HTMLTextAreaElement).value);
      expect(q("mcp-setup-copy")?.textContent).toMatch(/Kopiert/);
    } finally {
      if (orig) Object.defineProperty(navigator, "clipboard", orig);
      else delete (navigator as unknown as Record<string, unknown>).clipboard;
    }
  });

  it("verbunden: Status „Verbunden“, Trennen, kein Einrichtungs-Prompt", () => {
    const log = open("connected", "de", 3);
    expect(q("mcp-status")?.textContent).toMatch(/Verbunden/);
    expect(q("mcp-connected-info")).not.toBeNull();
    expect(q("mcp-setup-prompt")).toBeNull();
    expect(q("mcp-connect")).toBeNull();
    q("mcp-disconnect")?.click();
    expect(log).toEqual(["disconnect"]);
  });
});
