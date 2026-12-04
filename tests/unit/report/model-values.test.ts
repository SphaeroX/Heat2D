import { beforeAll, describe, expect, it } from "vitest";
import { HeadlessHost } from "../../../src/api/headless-host";
import { formatPower, formatSensorValue } from "../../../src/core/format/measure";
import { buildReport } from "../../../src/report/build";
import { defaultReportOptions } from "../../../src/report/options";
import { formatSensorValue as uiFormatSensorValue } from "../../../src/ui/measure/format";
import { CASE1_REF, ISO_TOL_T } from "../../../src/validation/references";
import { blocks, exampleScene, inputOf } from "./helpers";

// Task_29, Modell: Zahlen. Orakel ISO 10211:2017 Fall 1 (Sollwerte CASE1_REF, unabhängig vom Löser) nach
// „Stationär lösen“ auf dem HeadlessHost (f64); Texte = Ausgabe der App-Formatierer (dieselben Funktionsobjekte).

let host: HeadlessHost;
beforeAll(async () => {
  host = new HeadlessHost(exampleScene("iso10211-fall1"));
  await host.ready();
  const r = await host.solveSteady();
  expect(r?.converged).toBe(true);
}, 120_000);

const REF = (x: number, y: number) => (CASE1_REF[7 - y]?.[x - 1] as number) + 273.15;

describe("ISO 10211 Fall 1 im Bericht", () => {
  it("Thermometerwerte (Cell.si) innerhalb der Normtoleranz, Text = formatSensorValue", () => {
    const stats = host.stats();
    const doc = host.doc();
    const m = buildReport(
      inputOf(doc, { stats, log: host.log(), units: { temperature: "°C", power: "W/m", depth: 1 } }),
      defaultReportOptions("de"),
    );
    const table = blocks(m, "sensors", "table")[0];
    expect(table?.rows).toHaveLength(6);
    const units = { temperature: "°C" as const, power: "W/m" as const, depth: 1 };
    for (const [i, s] of (doc.sensors ?? []).entries()) {
      const c = table?.rows[i]?.[3];
      expect(Math.abs((c?.si as number) - REF(s.x, s.y)), s.name).toBeLessThanOrEqual(ISO_TOL_T);
      expect(c?.text).toBe(formatSensorValue("thermometer", c?.si as number, units, "de"));
      expect(c?.unit).toBe("K");
    }
    expect(uiFormatSensorValue).toBe(formatSensorValue);
  });

  it("Einheitenwechsel K/W bei Tiefe 0,5 m ändert Texte, nicht SI-Werte", () => {
    const doc = { ...host.doc(), depth: 0.5 };
    const stats = host.stats();
    const base = buildReport(inputOf(doc, { stats }), defaultReportOptions("de"));
    const k = buildReport(
      inputOf(doc, { stats, units: { temperature: "K", power: "W", depth: 0.5 } }),
      defaultReportOptions("de"),
    );
    const a = blocks(base, "sensors", "table")[0]?.rows[0]?.[3];
    const b = blocks(k, "sensors", "table")[0]?.rows[0]?.[3];
    expect(b?.si).toBe(a?.si);
    expect(a?.text).toMatch(/°C$/);
    expect(b?.text).toMatch(/K$/);
    expect(formatPower(10, { temperature: "K", power: "W", depth: 0.5 }, "de")).toBe("5,00 W");
  });
});
