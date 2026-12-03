// Task_18: Skriptkonsole im selben Thread (gleiche Nachrichten wie mit dem Worker). Fixture: ein Skript, das
// eine Szene aufbaut, ergibt dasselbe JSON wie die Bedienung (Zeichenwerkzeug, Inspector, Materialbibliothek,
// Sensor-Werkzeug). Aufgaben in simulierter Zeit feuern exakt und halten die Simulation, solange sie laufen.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { inProcessConnector, ScriptHost } from "../../../src/api/script/host";
import { createScriptRuntime } from "../../../src/api/script/runtime";
import { assignLibraryMaterial } from "../../../src/core/materials/assign";
import { libraryMaterial } from "../../../src/core/materials/library";
import { serializeScene } from "../../../src/core/scene/serialize";
import { EditorController, type EditorHost, type PointerInput } from "../../../src/ui/editor/controller";
import type { View } from "../../../src/ui/editor/viewport";
import { FakeHost } from "./fake-host";

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };

function console_() {
  const host = new FakeHost();
  const api = new HeatApi(host);
  const sh = new ScriptHost(api, inProcessConnector(createScriptRuntime));
  const out: string[] = [];
  sh.onPrint = (e) => out.push(`${e.level}: ${e.text}`);
  return { host, api, sh, out };
}

const P = (x: number, y: number): PointerInput => ({ id: 1, x, y, type: "mouse" });
const flush = async (n = 20) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};

describe("Skript ergibt dasselbe JSON wie die Bedienung", () => {
  it("Rechteck zeichnen, Wärmequelle, Bibliotheksmaterial, Thermometer", async () => {
    // Bedienung
    const manual = new FakeHost();
    const eh: EditorHost = {
      doc: () => manual.history.doc,
      view: () => VIEW,
      fitView: () => VIEW,
      setView: () => {},
      preview: () => {},
      commit: (cmd) => manual.history.execute(cmd),
      selected: () => null,
      select: () => {},
      newShapeDefaults: (kind) => ({ name: `Neu ${kind}`, material: "copper" }),
    };
    const ctl = new EditorController(eh);
    ctl.setTool("rect");
    ctl.down(P(20, 380));
    ctl.move(P(40, 370));
    ctl.move(P(60, 360));
    ctl.up(P(60, 360));
    // Inspector: Rolle Wärmequelle 50 W/m; Bibliothek: Aluminium; Sensor-Werkzeug: Klick bei (100, 350) px
    manual.history.execute({
      type: "updateShape",
      id: "rect-2",
      changes: { role: { kind: "heater", power: 50 } },
    });
    manual.history.execute(
      assignLibraryMaterial(
        manual.history.doc,
        { kind: "shape", id: "rect-2" },
        libraryMaterial("aluminium") as never,
        "de",
      ),
    );
    ctl.setTool("thermometer");
    ctl.down(P(100, 350));
    ctl.up(P(100, 350));

    // Skript
    const { host, sh } = console_();
    const r = await sh.run(`
      const { id } = await heat.shape.add({
        kind: "rect", x: "40 mm", y: "30 mm", width: "40 mm", height: "20 mm", name: "Neu rect", material: "copper",
      });
      await heat.shape.update({ id, role: { kind: "heater", power: 50 } });
      await heat.material.assign({ target: id, library: "aluminium" });
      await heat.sensor.add({ kind: "thermometer", x: 0.1, y: 0.05 });
      return id;
    `);
    expect(r).toEqual({ ok: true, text: "rect-2" });
    expect(serializeScene(host.doc())).toBe(serializeScene(manual.history.doc));
    expect(host.history.canUndo).toBe(true);
  });
});

describe("Skriptausführung", () => {
  it("Ausgabe, Rückgabewert, API-Fehler als HeatError (abfangbar), Syntaxfehler", async () => {
    const { sh, out } = console_();
    expect(await sh.run(`console.log("Zeit", (await heat.sim.status()).simTime); return { a: 1 };`)).toEqual({
      ok: true,
      text: '{\n  "a": 1\n}',
    });
    expect(out).toEqual(["log: Zeit 12.5"]);
    const e = await sh.run(`
      try { await heat.shape.delete({ id: "nix" }); } catch (e) { return [e.name, e.code]; }
    `);
    expect(e.text.replace(/\s+/g, "")).toBe('["HeatError","rejected"]');
    const u = await sh.run(`await heat.call("shape.add", { kind: "rect", bogus: 1 });`);
    expect(u.ok).toBe(false);
    expect(u.text).toMatch(/HeatError: bogus: unbekannter Parameter/);
    expect((await sh.run("return (")).text).toMatch(/SyntaxError/);
  });

  it("verdeckte Globals: kein fetch, kein window, kein postMessage", async () => {
    const { sh } = console_();
    const r = await sh.run(
      `return [typeof fetch, typeof window, typeof self, typeof globalThis, typeof postMessage, typeof XMLHttpRequest].join(",")`,
    );
    expect(r.text).toBe("undefined,undefined,undefined,undefined,undefined,undefined");
    expect((await sh.run(`await fetch("/")`)).ok).toBe(false);
    // dynamisches import() lädt Code übers Netz: abgelehnt (Grenze dokumentiert, eval bleibt ein Umweg)
    const i = await sh.run(`await import("https://example.invalid/x.js")`);
    expect(i).toEqual({ ok: false, text: expect.stringMatching(/import\(\) ist in Skripten nicht erlaubt/) });
  });

  it("periodische Aufgabe feuert exakt bei k·60 s; einmalige mit Einheit; Simulation hält während der Aufgabe", async () => {
    const { api, host, sh, out } = console_();
    host.current = { ...(host.current as NonNullable<typeof host.current>), simTime: 0 };
    const r = await sh.run(`
      heat.every(60, (t) => console.log("p", t));
      heat.at("2 min", async (t) => { await heat.sim.pause(); console.log("aus", t); });
      return "geplant";
    `);
    expect(r.ok).toBe(true);
    await flush();
    expect(sh.taskCount).toBe(2);
    expect(host.limit).toBe(60);
    // Bildrate egal: die Laufzeit bleibt an der Grenze stehen
    api.onFrame(37);
    api.onFrame(60);
    expect(api.scheduler.busy).toBe(true);
    expect(host.limit).toBe(60);
    await flush();
    expect(api.scheduler.busy).toBe(false);
    expect(host.limit).toBe(120);
    host.running = true;
    api.onFrame(120);
    await flush();
    api.onFrame(120);
    await flush();
    expect(out).toEqual(["log: p 60", "log: p 120", "log: aus 120"]);
    expect(host.running).toBe(false);
    expect(sh.taskCount).toBe(1);
    sh.stop();
    expect(api.scheduler.pending).toBe(0);
    expect(host.limit).toBe(Number.POSITIVE_INFINITY);
  });

  it("ungültige Zeit wird gemeldet, Abbruch einer Aufgabe", async () => {
    const { api, sh, out } = console_();
    await sh.run(`heat.at("bald", () => {}); const id = heat.every(10, () => {}); heat.cancel(id);`);
    await flush();
    expect(out.some((l) => /error: Zeit ungültig: bald/.test(l))).toBe(true);
    expect(api.scheduler.pending).toBe(0);
  });
});
