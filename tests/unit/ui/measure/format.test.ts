import { describe, expect, it } from "vitest";
import { formatPercent, formatPower, formatSensorValue } from "../../../../src/ui/measure/format";

const N = " ";

// Task_09: Messwerte mit Einheit in den Anzeigeeinheiten (DE/EN, U+00A0 vor der Einheit).

const U = { temperature: "°C" as const, power: "W/m" as const, depth: 1 };

describe("Sensorwerte formatieren", () => {
  it("Temperatur mit einer Nachkommastelle in °C bzw. K", () => {
    expect(formatSensorValue("thermometer", 344.55, U, "de")).toBe(`71,4${N}°C`);
    expect(formatSensorValue("areaMean", 344.55, U, "en")).toBe(`71.4${N}°C`);
    expect(formatSensorValue("thermometer", 344.55, { ...U, temperature: "K" }, "de")).toBe(`344,6${N}K`);
    expect(formatSensorValue("thermometer", Number.NaN, U, "de")).toBe("–");
  });
  it("Wärmestrom mit drei signifikanten Stellen in W/m bzw. W über die Tiefe", () => {
    expect(formatSensorValue("heatFlux", 7.6, U, "de")).toBe(`7,60${N}W/m`);
    expect(formatSensorValue("heatFlux", -0.0312, U, "de")).toBe(`−0,031${N}W/m`);
    expect(formatPower(123.4, { ...U, power: "W", depth: 2 }, "en")).toBe(`247${N}W`);
  });
  it("Prozent", () => {
    expect(formatPercent(0.004, "de")).toBe(`0,40${N}%`);
    expect(formatPercent(0.024, "en")).toBe(`2.4${N}%`);
    expect(formatPercent(1e-9, "de")).toBe(`<${N}0,001${N}%`);
  });
});
