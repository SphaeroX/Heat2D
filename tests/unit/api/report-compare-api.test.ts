// Task_54: report.compare am kopflosen f64-Rechenkern. Orakel: analytische Lösung der ebenen Wand (k gegen 2k,
// Wärmestrom verdoppelt), dazu Gleichheit mit case.compare (dieselben Werte und Δ). Formate, Anhänge, Fehler.
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import { parseProject } from "../../../src/core/project/serialize";
import type { SceneDocument } from "../../../src/core/scene/types";

const W = 0.1;
const H = 0.02;
const TW = 373.15;
const TE = 293.15;

function wall(): SceneDocument {
  return {
    name: "Wand",
    domain: { width: W, height: H },
    grid: { nx: 40, ny: 4 },
    initialTemperature: 293.15,
    background: { material: "a" },
    boundary: {
      west: { type: "dirichlet", T: TW },
      east: { type: "dirichlet", T: TE },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: { a: { name: "A", k: 1, rho: 1000, cp: 1000, phase: "solid" } },
    shapes: [],
    sensors: [{ id: "Q1", name: "Q 1", kind: "heatFlux", x: W / 4, y: H / 2, length: H, angle: 0 }],
  };
}

const flux = (k: number) => (k * (TW - TE) * H) / W; // W/m, analytisch

async function setup() {
  const host = new HeadlessHost(wall());
  const api = new HeatApi(host);
  host.attach(api);
  await host.ready();
  return { host, api };
}

function value<T>(r: Awaited<ReturnType<HeatApi["call"]>>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value as T;
}

async function twoWalls() {
  const s = await setup();
  value(await s.api.call("case.add", { from: "C1", name: "Doppelt" }));
  value(
    await s.api.call("material.set", {
      key: "a",
      material: { name: "A", k: 2, rho: 1000, cp: 1000, phase: "solid" },
    }),
  );
  value(await s.api.call("case.run", { all: true }));
  return s;
}

interface Cell {
  text: string;
  si?: number;
  key?: string;
  mark?: string;
}
interface Model {
  kind: string;
  sections: { id: string; blocks: { kind: string; id?: string; rows?: Cell[][] }[] }[];
  attachments: { name: string; mimeType: string; text: string }[];
}

describe("report.compare – ebene Wand k gegen 2k", () => {
  it("json: Rangfolge nach dem Wärmestrom (größer besser), Werte = analytisch und = case.compare", async () => {
    const { api } = await twoWalls();
    const m = value<Model>(
      await api.call("report.compare", {
        format: "json",
        reference: "C1",
        target: "sensor.Q1",
        direction: "max",
      }),
    );
    expect(m.kind).toBe("compare");
    const ranking = m.sections.find((s) => s.id === "overview")?.blocks.find((b) => b.id === "ranking") as {
      rows: Cell[][];
    };
    expect(ranking.rows.map((r) => r[1]?.text)).toEqual(["Doppelt", "A"]);
    const q2 = ranking.rows[0]?.[2]?.si as number;
    const q1 = ranking.rows[1]?.[2]?.si as number;
    expect(q1).toBeCloseTo(flux(1), 3);
    expect(q2 / q1).toBeCloseTo(2, 4);
    expect(ranking.rows[0]?.[2]?.mark).toBe("best");
    expect(ranking.rows[0]?.[3]?.si).toBeCloseTo(flux(2) - flux(1), 2);
    expect(ranking.rows[0]?.[4]?.si).toBeCloseTo(1, 3);

    const cmp = value<{ rows: { key: string; cells: { id: string; value: number; delta: number }[] }[] }>(
      await api.call("case.compare", { reference: "C1" }),
    );
    const row = cmp.rows.find((r) => r.key === "sensor.Q1");
    expect(q1).toBe(row?.cells[0]?.value);
    expect(q2).toBe(row?.cells[1]?.value);
    expect(ranking.rows[0]?.[3]?.si).toBe(row?.cells[1]?.delta);
  });

  it("html und markdown: Datei als Base64, Anhänge Projektdatei und CSV", async () => {
    const { api } = await twoWalls();
    const h = value<{ fileName: string; mimeType: string; data: string }>(
      await api.call("report.compare", {
        format: "html",
        target: "sensor.Q1",
        direction: "max",
        language: "en",
      }),
    );
    expect(h.mimeType).toBe("text/html");
    expect(h.fileName.endsWith(".html")).toBe(true);
    const html = Buffer.from(h.data, "base64").toString("utf8");
    expect(html).toContain("Variant comparison");
    const md = value<{ data: string; text: string }>(
      await api.call("report.compare", { format: "markdown", template: "short" }),
    );
    expect(md.text).toContain("# Variantenvergleich");
    const zip = unzipSync(Buffer.from(md.data, "base64"));
    const proj = Object.keys(zip).find((n) => n.endsWith(".heat2d-project.json")) as string;
    expect(parseProject(new TextDecoder().decode(zip[proj])).cases.map((c) => c.name)).toEqual([
      "A",
      "Doppelt",
    ]);
    expect(Object.keys(zip).some((n) => n.endsWith("-vergleich.csv"))).toBe(true);
  });

  it("gleiche Eingabe → gleiches Modell (bis auf den Zeitstempel)", async () => {
    const { api } = await twoWalls();
    const strip = (m: Model & { created?: string; date?: string }) => ({ ...m, created: "", date: "" });
    const a = value<Model>(await api.call("report.compare", { format: "json", target: "field.max" }));
    const b = value<Model>(await api.call("report.compare", { format: "json", target: "field.max" }));
    expect(strip(a)).toEqual(strip(b));
  });
});

describe("report.compare – Fehler", () => {
  it("weniger als zwei Varianten, unbekannte Variante, unbekannte Zielgröße, Bezug nicht gewählt", async () => {
    const { api } = await setup();
    const one = await api.call("report.compare", { format: "json" });
    expect(one.ok).toBe(false);
    if (!one.ok) expect(one.error.message).toContain("zwei");
    value(await api.call("case.add", { from: "C1", name: "B" }));
    const unknown = await api.call("report.compare", { format: "json", ids: ["C1", "X"] });
    expect(!unknown.ok && unknown.error.message).toContain("„X“");
    const target = await api.call("report.compare", { format: "json", target: "sensor.nix" });
    expect(!target.ok && target.error.message).toContain("sensor.nix");
    const ref = await api.call("report.compare", { format: "json", ids: ["C1", "C2"], reference: "C3" });
    expect(ref.ok).toBe(false);
  });

  it("nicht gerechnete Varianten: Bericht mit Hinweis statt Fehler", async () => {
    const { api } = await setup();
    value(await api.call("case.add", { from: "C1", name: "B" }));
    const m = value<{ warnings: string[] }>(await api.call("report.compare", { format: "json" }));
    expect(m.warnings.some((w) => w.includes("nicht gerechnet"))).toBe(true);
  });
});
