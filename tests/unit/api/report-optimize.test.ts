// Task_55: Abschnitt „Optimierung“ im Vergleichsbericht über die API – nach optimize.run am kopflosen f64-Rechenkern
// erscheint der letzte Lauf (Aufgabe, Stellgrößen, Konvergenzgraph, beste Auswertungen) im report.compare; ohne Lauf
// fehlt der Abschnitt. Orakel: ebene Wand, Wärmestrom q = k·ΔT·H/W wächst mit k – das Optimum liegt am Rand k = 2.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import type { SceneDocument } from "../../../src/core/scene/types";

const W = 0.1;
const H = 0.02;

function wall(): SceneDocument {
  return {
    name: "Wand",
    domain: { width: W, height: H },
    grid: { nx: 40, ny: 4 },
    initialTemperature: 293.15,
    background: { material: "a" },
    boundary: {
      west: { type: "dirichlet", T: 373.15 },
      east: { type: "dirichlet", T: 293.15 },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: { a: { name: "A", k: 1, rho: 1000, cp: 1000, phase: "solid" } },
    shapes: [],
    sensors: [{ id: "Q1", name: "Q 1", kind: "heatFlux", x: W / 4, y: H / 2, length: H, angle: 0 }],
  };
}

function value<T>(r: Awaited<ReturnType<HeatApi["call"]>>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value as T;
}

interface Model {
  sections: {
    id: string;
    blocks: { kind: string; id?: string; rows?: { text: string; mark?: string }[][] }[];
  }[];
}

describe("report.compare mit Optimierung", () => {
  it("Abschnitt nach optimize.run, bester Punkt am Rand k = 2, Optimum markiert", async () => {
    const host = new HeadlessHost(wall());
    const api = new HeatApi(host);
    host.attach(api);
    await host.ready();
    value(await api.call("case.add", { from: "C1", name: "B" }));
    value(await api.call("case.run", { all: true }));
    const before = value<Model>(await api.call("report.compare", { format: "json" }));
    expect(before.sections.some((s) => s.id === "optimization")).toBe(false);

    value(
      await api.call("optimize.run", {
        base: "C1",
        variables: [{ target: { kind: "materialValue", material: "a", field: "k" }, lo: 1, hi: 2 }],
        objective: { key: "sensor.Q1", sense: "max" },
        budget: 12,
        countRed: true,
      }),
    );
    const m = value<Model>(await api.call("report.compare", { format: "json" }));
    const ids = m.sections.map((s) => s.id);
    expect(ids.indexOf("optimization")).toBe(ids.indexOf("assumptions") - 1);
    const sec = m.sections.find((s) => s.id === "optimization");
    const vars = sec?.blocks.find((b) => b.id === "opt-vars");
    expect(vars?.rows?.[0]?.[3]?.text).toBe("2 W/(m·K)");
    const best = sec?.blocks.find((b) => b.id === "opt-best");
    expect(best?.rows?.[0]?.[2]?.mark).toBe("best");
    expect(sec?.blocks.some((b) => b.kind === "svg" && b.id === "opt-history")).toBe(true);
  });
});
