// Task_86: Die Anleitungen für KI-Modelle müssen zur App passen: jedes genannte Werkzeug gibt es, jeder zitierte
// Aufruf besteht die Schemaprüfung, jede Beispielfolge (```calls) läuft auf der kopflosen App ohne Fehler durch,
// jeder Verweis auf einen Abschnitt trifft, und jede Antwort passt in ein Werkzeugergebnis.
import { beforeAll, describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { COMMANDS } from "../../../src/api/catalog";
import { GUIDES, readGuide } from "../../../src/api/guides";
import { HeadlessHost } from "../../../src/api/headless-host";
import { validateParams } from "../../../src/api/schema";
import { SESSION_TOOLS } from "../../../src/mcp/session";
import { catalogTools, commandName } from "../../../src/mcp/tools";
import { MAT, scene } from "../sim/raster/helpers";

/** Claude Code nimmt je Werkzeugergebnis 25 000 Token an; Markdown braucht etwa drei Zeichen je Token */
const MAX_CHARS = 60_000;

const TOOLS = new Set([...SESSION_TOOLS, ...catalogTools()].map((t) => t.name));
const SPEC = new Map(COMMANDS.map((c) => [c.name, c.params]));
const GROUPS = new Set([...TOOLS].map((t) => t.split("_")[0]));

interface Call {
  tool: string;
  args: Record<string, unknown>;
}

/** Aufrufe eines Blocks: `werkzeug {json}`, das JSON darf über mehrere Zeilen gehen; `//` leitet Kommentare ein */
function parseCalls(block: string): Call[] {
  const out: Call[] = [];
  let open = "";
  for (const line of block.split("\n")) {
    if (!open && (line.trim() === "" || line.startsWith("//"))) continue;
    open += `${line}\n`;
    const m = /^([a-z0-9]+_[a-zA-Z]+)\s*([\s\S]*)$/.exec(open.trim());
    if (!m) throw new Error(`kein Aufruf: ${open}`);
    try {
      out.push({ tool: m[1] as string, args: m[2] ? JSON.parse(m[2]) : {} });
      open = "";
    } catch {
      // JSON noch unvollständig: nächste Zeile dazunehmen
    }
  }
  if (open) throw new Error(`JSON unvollständig: ${open}`);
  return out;
}

const fences = (text: string, info: string) =>
  [...text.matchAll(/^```([^\n]*)\n([\s\S]*?)^```/gm)]
    .filter((m) => (m[1] as string).trim() === info)
    .map((m) => m[2] as string);
/** Aufrufe im Fließtext: `werkzeug { … }` */
const inline = (text: string) =>
  [...text.replace(/^```[\s\S]*?^```/gm, "").matchAll(/`([a-z0-9]+_[a-zA-Z]+ \{[^`]*\})`/g)].flatMap((m) =>
    parseCalls(m[1] as string),
  );

const leere = () =>
  scene({
    domain: { width: 0.1, height: 0.05 },
    grid: { nx: 40, ny: 20 },
    background: { material: "air" },
    materials: { air: MAT.air },
    shapes: [],
  });

describe.each(GUIDES.map((g) => [g.id, g] as const))("Anleitung %s", (id, g) => {
  let text = "";
  beforeAll(async () => {
    text = (await g.text()).replace(/\r\n/g, "\n");
  });

  it("jedes genannte Werkzeug gibt es", () => {
    const named = [...text.matchAll(/`([a-z0-9]+_[a-zA-Z]+)\b[^`]*`/g)].map((m) => m[1] as string);
    expect(named.length).toBeGreaterThan(0);
    const unknown = named.filter((n) => GROUPS.has(n.split("_")[0]) && !TOOLS.has(n));
    expect([...new Set(unknown)]).toEqual([]);
    // Kommandonamen der Skriptkonsole (gruppe.name) sind für das Modell keine Werkzeuge
    expect(
      [...text.matchAll(/`([a-z]+\.[a-zA-Z]+)\b[^`]*`/g)].filter((m) => SPEC.has(m[1] as string)),
    ).toEqual([]);
  });

  it("jeder zitierte Aufruf besteht die Schemaprüfung", () => {
    const calls = [...fences(text, "calls"), ...fences(text, "calls app")].flatMap(parseCalls);
    for (const c of [...calls, ...inline(text)]) {
      expect(TOOLS, c.tool).toContain(c.tool);
      const spec = SPEC.get(commandName(c.tool));
      if (spec)
        expect(() => validateParams(c.args, spec, {}), `${c.tool} ${JSON.stringify(c.args)}`).not.toThrow();
    }
  });

  it("jede Beispielfolge läuft auf der kopflosen App (je Block eine neue leere Szene)", async () => {
    for (const block of fences(text, "calls")) {
      const host = new HeadlessHost(leere());
      const api = new HeatApi(host);
      host.attach(api);
      for (const c of parseCalls(block)) {
        const r = await api.call(commandName(c.tool), c.args);
        expect(r, `${c.tool} ${JSON.stringify(c.args)}`).toMatchObject({ ok: true });
        await host.ready();
      }
      host.setRunning(false);
    }
  });

  it("jeder Verweis auf eine Anleitung oder einen Abschnitt trifft", async () => {
    for (const c of inline(text).filter((x) => x.tool === "guide_read"))
      await expect(readGuide(c.args), JSON.stringify(c.args)).resolves.toBeDefined();
  });

  it("die ganze Anleitung und jeder Abschnitt passen in eine Antwort", async () => {
    const whole = await readGuide({ topic: id });
    if (!("text" in whole)) throw new Error("Text erwartet");
    expect(whole.text.length).toBeLessThan(MAX_CHARS);
    const index = await readGuide({});
    if (!("guides" in index)) throw new Error("Index erwartet");
    for (const s of index.guides.find((x) => x.topic === id)?.sections ?? []) {
      const r = await readGuide({ topic: id, section: s.heading });
      if (!("text" in r)) throw new Error("Text erwartet");
      expect(r.text.length, s.heading).toBeLessThan(MAX_CHARS);
    }
  });

  it("ist ausgeschrieben", () => {
    expect(text.length).toBeGreaterThan(2000);
    expect(text).not.toMatch(/Platzhalter|TODO/);
  });
});
