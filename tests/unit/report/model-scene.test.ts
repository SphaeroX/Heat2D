import { describe, expect, it } from "vitest";
import { buildReport } from "../../../src/report/build";
import { defaultReportOptions } from "../../../src/report/options";
import { sampleScene } from "../core/scene/fixtures";
import { blocks, inputOf, kv, statsOf } from "./helpers";

// Task_29, Modell: Szene und Körper. Orakel: die Szenendaten selbst (Gebiet, Gitter, Δx = B/n_x, Ränder,
// Körper mit Rolle) – Texte im Format der App (Komma, geschütztes Leerzeichen).

const NB = " ";

describe("Abschnitt Szene", () => {
  const doc = sampleScene();
  const m = buildReport(inputOf(doc, { stats: statsOf() }), defaultReportOptions("de"));

  it("Gebiet, Tiefe, Gitter und Zellweite mit SI-Wert", () => {
    expect(kv(m, "scene", "domain")?.text).toBe(`200${NB}×${NB}100${NB}mm`);
    expect(kv(m, "scene", "grid")?.text).toBe(`40${NB}×${NB}20`);
    const cells = kv(m, "scene", "cells");
    expect(cells?.si).toBeCloseTo(0.2 / 40, 15);
    expect(cells?.text).toBe(`5${NB}×${NB}5${NB}mm`);
    expect(kv(m, "scene", "initial")?.si).toBe(293.15);
    expect(kv(m, "scene", "initial")?.text).toBe(`20,0${NB}°C`);
    expect(kv(m, "scene", "background")?.text).toBe("Luft");
  });

  it("Zeitschritt und Verfahren aus dem Plan", () => {
    expect(kv(m, "scene", "scheme")?.text).toBe("RKL2 mit 6 Stufen");
    expect(kv(m, "scene", "timeStep")?.si).toBe(0.05);
    expect(kv(m, "scene", "timeMode")?.text).toBe("Transient");
  });

  it("Ränder je Seite mit Typ und Werten", () => {
    const t = blocks(m, "scene", "table").find((b) => b.id === "boundaries");
    expect(t?.rows.map((r) => r[1]?.text)).toEqual(["Feste Temp.", "Wärmeübergang", "Adiabat", "Wärmestrom"]);
    expect(t?.rows[0]?.[2]?.text).toBe(`T = 26,9${NB}°C`);
    expect(t?.rows[1]?.[2]?.text).toContain(`h = 10${NB}W/(m²·K)`);
    expect(t?.rows[3]?.[2]?.text).toBe(`q = 50${NB}W/m²`);
  });
});

describe("Abschnitt Körper", () => {
  const m = buildReport(inputOf(sampleScene()), defaultReportOptions("de"));
  const t = blocks(m, "bodies", "table")[0];

  it("eine Zeile je Form in Zeichenreihenfolge", () => {
    expect(t?.rows.map((r) => r[0]?.text)).toEqual(["Platte", "Heizung", "Dreieck"]);
    expect(t?.rows.map((r) => r[1]?.text)).toEqual(["Rechteck", "Ellipse", "Polygon"]);
  });

  it("Rolle mit Leistung bzw. Temperatur, Drehung in Grad, Lage in mm", () => {
    expect(t?.rows[1]?.[6]?.text).toBe(`Wärmequelle, 12,5${NB}W/m`);
    expect(t?.rows[1]?.[6]?.si).toBe(12.5);
    expect(t?.rows[2]?.[6]?.text).toBe(`Feste Temp., 76,9${NB}°C`);
    expect(t?.rows[0]?.[4]?.si).toBe(0.3);
    expect(t?.rows[0]?.[4]?.text).toBe(`17,2°`);
    expect(t?.rows[0]?.[3]?.text).toBe(`100; 50${NB}mm`);
    expect(t?.rows[0]?.[5]?.text).toBe("Kupfer");
  });

  it("Leistung in W bei Tiefe 0,5 m: Text ändert sich, SI bleibt", () => {
    const doc = { ...sampleScene(), depth: 0.5 };
    const w = buildReport(
      inputOf(doc, { units: { temperature: "K", power: "W", depth: 0.5 } }),
      defaultReportOptions("de"),
    );
    const row = blocks(w, "bodies", "table")[0]?.rows[1];
    expect(row?.[6]?.text).toBe(`Wärmequelle, 6,25${NB}W`);
    expect(row?.[6]?.si).toBe(12.5);
  });
});

describe("Luftfeuchte im Bericht (Task_61)", () => {
  it("Physik nennt Feuchte; Zeile mit Umgebungsfeuchte, Druck und Auftrieb", async () => {
    const { parseScene } = await import("../../../src/core/scene/serialize");
    const kanal = (await import("../../../src/core/scene/examples/kanal-hindernis.json?raw")).default;
    const base = parseScene(kanal);
    const flow = base.flow;
    if (!flow) throw new Error("Beispiel ohne Strömung");
    const doc = { ...base, flow: { ...flow, humidity: { ambient: 0.8, pressure: 100000 } } };
    const m = buildReport(inputOf(doc, { stats: statsOf() }), defaultReportOptions("de"));
    expect(kv(m, "scene", "physics")?.text).toMatch(/Luftfeuchte/);
    const h = kv(m, "scene", "humidity");
    expect(h?.si).toBe(0.8);
    expect(h?.text).toMatch(/^80 % /);
    expect(h?.text).toMatch(/1\D?000\u00a0hPa/); // Tausendertrennzeichen der App
    expect(h?.text).toMatch(/Auftrieb/);
    const plain = buildReport(inputOf(base, { stats: statsOf() }), defaultReportOptions("de"));
    expect(kv(plain, "scene", "humidity")).toBeUndefined();
  });
});
