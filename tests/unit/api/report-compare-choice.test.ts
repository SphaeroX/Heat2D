// Task_85: Auswahl über die API – report.compare { fields, sensors, groups }, case.compare { groups, sensors },
// case.setCompare { choice } (im Projekt gespeichert, gilt ohne Parameter). Kopfloser f64-Kern (Ergebnisse mit
// Temperatur und Energiedichte); Orakel: feste Skala der Szene = Grenzen der Bilder.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import type { SceneDocument } from "../../../src/core/scene/types";

function wall(): SceneDocument {
  return {
    name: "Wand",
    domain: { width: 0.1, height: 0.02 },
    grid: { nx: 20, ny: 4 },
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
    sensors: [
      { id: "Q1", name: "Q 1", kind: "heatFlux", x: 0.025, y: 0.01, length: 0.02, angle: 0 },
      { id: "T1", name: "T 1", kind: "thermometer", x: 0.05, y: 0.01 },
    ],
  };
}

type Res = Awaited<ReturnType<HeatApi["call"]>>;
function value<T>(r: Res): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value as T;
}
interface Model {
  sections: {
    id: string;
    blocks: { kind: string; id?: string; items?: { index: number | null }[]; rows?: { key?: string }[][] }[];
  }[];
  figures: { lo: number; hi: number }[];
}

async function twoCases() {
  const host = new HeadlessHost(wall());
  const api = new HeatApi(host);
  host.attach(api);
  await host.ready();
  value(await api.call("view.set", { scales: { temperature: { min: 273.15, max: 373.15 } } }));
  value(await api.call("case.add", { from: "C1", name: "Doppelt" }));
  value(
    await api.call("material.set", {
      key: "a",
      material: { name: "A", k: 2, rho: 1000, cp: 1000, phase: "solid" },
    }),
  );
  value(await api.call("case.run", { all: true }));
  return api;
}
const sec = (m: Model, id: string) => m.sections.find((s) => s.id === id);
const block = (m: Model, sid: string, bid: string) => sec(m, sid)?.blocks.find((b) => b.id === bid);

describe("report.compare mit Auswahl", () => {
  it("Bildvergleich Temperatur (feste Skala der Szene) und Energie; ohne Feld Hinweis statt Bild", async () => {
    const api = await twoCases();
    const m = value<Model>(
      await api.call("report.compare", { format: "json", fields: ["temperature", "energy", "speed"] }),
    );
    const t = block(m, "images", "images-temperature");
    expect(t?.items).toHaveLength(2);
    for (const it of t?.items ?? []) {
      expect(m.figures[it.index as number]?.lo).toBe(273.15);
      expect(m.figures[it.index as number]?.hi).toBe(373.15);
    }
    expect(block(m, "images", "images-energy")?.items?.every((i) => i.index !== null)).toBe(true);
    // Kopflos keine Strömung: |u| ohne Feld in allen Varianten → Hinweis
    expect(block(m, "images", "images-speed")).toBeUndefined();
    expect(JSON.stringify(sec(m, "images"))).toContain("Geschwindigkeit");
    expect(block(m, "differences", "diff-energy")?.items).toHaveLength(1);
  });

  it("Standard: Bildvergleich der Temperatur; Gruppen und Sensoren filtern die Tabelle", async () => {
    const api = await twoCases();
    const m = value<Model>(await api.call("report.compare", { format: "json" }));
    expect(
      sec(m, "images")
        ?.blocks.map((b) => b.id)
        .filter(Boolean),
    ).toEqual(["images-temperature", "legend-temperature"]);
    const f = value<Model>(
      await api.call("report.compare", { format: "json", groups: ["field", "sensor"], sensors: ["Q1"] }),
    );
    const keys = block(f, "overview", "compare-1")?.rows?.map((r) => r[0]?.key);
    expect(keys).toEqual(["field.max", "field.mean", "field.min", "sensor.Q1"]);
  });

  it("Prüfung: unbekannte Größe, Gruppe oder Sensor wird abgelehnt", async () => {
    const api = await twoCases();
    const bad = async (p: Record<string, unknown>) => {
      const r = await api.call("report.compare", { format: "json", ...p });
      return r.ok ? "ok" : r.error.code;
    };
    expect(await bad({ fields: ["druck"] })).toBe("invalid_params");
    expect(await bad({ groups: ["x"] })).toBe("invalid_params");
    expect(await bad({ sensors: ["Q9"] })).toBe("rejected");
  });

  it("case.setCompare { choice } speichert die Auswahl; report.compare und case.compare nutzen sie", async () => {
    const api = await twoCases();
    const saved = value<{ choice?: unknown }>(
      await api.call("case.setCompare", { choice: { fields: ["energy"], groups: ["field"] } }),
    );
    expect(saved.choice).toEqual({ fields: ["energy"], groups: ["field"] });
    const m = value<Model>(await api.call("report.compare", { format: "json" }));
    expect(
      sec(m, "images")
        ?.blocks.map((b) => b.id)
        .filter(Boolean),
    ).toEqual(["images-energy", "legend-energy"]);
    const t = value<{ rows: { key: string }[] }>(await api.call("case.compare", {}));
    expect(t.rows.map((r) => r.key)).toEqual(["field.max", "field.mean", "field.min"]);
    const all = value<{ rows: { key: string }[] }>(
      await api.call("case.compare", { groups: ["field", "body", "sensor", "balance", "metric"] }),
    );
    expect(all.rows.some((r) => r.key === "sensor.T1")).toBe(true);
    const r = await api.call("case.setCompare", { choice: { fields: ["druck"] } });
    expect(r.ok ? "ok" : r.error.message).toContain("choice.fields[0]");
    // gespeicherte Auswahl bleibt bei geänderten Richtungen erhalten
    value(
      await api.call("case.setCompare", {
        choice: { fields: ["energy"] },
        directions: { "field.max": "min" },
      }),
    );
    const p = value<{ compare?: { choice?: unknown } }>(await api.call("project.get", {}));
    expect(p.compare?.choice).toEqual({ fields: ["energy"] });
  });
});
