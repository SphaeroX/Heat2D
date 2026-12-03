// Task_18: Skript-Sandbox im echten Web Worker. Zugriff auf window/fetch/Netzwerk schlägt fehl – auch über
// Umwege zum globalen Objekt; die Kommando-API ist erreichbar; Endlosschleifen lassen sich abbrechen.
import { afterEach, describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { ScriptHost } from "../../../src/api/script/host";
import { workerConnector } from "../../../src/api/script/worker-connector";
import { FakeHost } from "../../unit/api/fake-host";

let sh: ScriptHost | null = null;
afterEach(() => {
  sh?.stop();
  sh = null;
});

function open() {
  const host = new FakeHost();
  sh = new ScriptHost(new HeatApi(host), workerConnector);
  return { host, sh };
}

describe("Skript-Sandbox (Worker)", () => {
  it("window, document, fetch, XMLHttpRequest, WebSocket, importScripts: nicht erreichbar", async () => {
    const { sh } = open();
    for (const src of [
      `return window.location.href`,
      `return document.title`,
      `await fetch("/")`,
      `new XMLHttpRequest()`,
      `new WebSocket("ws://localhost:1")`,
      `importScripts("/x.js")`,
    ]) {
      const r = await sh.run(src);
      expect(r.ok, src).toBe(false);
      expect(r.text, src).toMatch(/TypeError|ReferenceError/);
    }
  });

  it("auch über das globale Objekt (Function('return this')) kein Netz und kein postMessage", async () => {
    const { sh } = open();
    const r = await sh.run(`
      const g = Function("return this")();
      return [typeof g.fetch, typeof g.XMLHttpRequest, typeof g.WebSocket, typeof g.postMessage,
              typeof g.importScripts, typeof g.self, typeof g.Request].join(",");
    `);
    expect(r).toEqual({
      ok: true,
      text: "undefined,undefined,undefined,undefined,undefined,undefined,undefined",
    });
    const f = await sh.run(`await Function("return this")().fetch("/")`);
    expect(f.ok).toBe(false);
  });

  it("Kommando-API erreichbar; Endlosschleife per stop() abbrechbar", async () => {
    const { sh, host } = open();
    expect(
      await sh.run(`return (await heat.shape.add({ kind: "ellipse", width: 0.01, height: 0.02 })).id`),
    ).toEqual({
      ok: true,
      text: "ellipse-2",
    });
    expect(host.doc().shapes.length).toBe(2);
    const loop = sh.run(`for (;;) {}`);
    await new Promise((r) => setTimeout(r, 100));
    sh.stop();
    expect(await loop).toEqual({ ok: false, text: "abgebrochen" });
    // neue Sandbox nach dem Abbruch
    expect((await sh.run(`return 1 + 1`)).text).toBe("2");
  });
});
