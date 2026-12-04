import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Sensor } from "../../../src/core/scene/types";
import { sensorGraphSvg } from "../../../src/report/graph-svg";
import { REPORT_THEME, THEME_TOKENS } from "../../../src/report/theme";
import { buildGraph } from "../../../src/sim/sensors/graph";
import { rampLog } from "./helpers";

// Task_29: Graph als SVG. Orakel: die Punkte von buildGraph (dasselbe Modell wie in der App), wohlgeformtes
// XML ohne Klassen und CSS-Variablen; Druckfarben = helle Tokens.

const sensors: Sensor[] = [
  { id: "a", name: "Fühler <A>", kind: "thermometer", x: 0, y: 0 },
  { id: "q", name: "Strom", kind: "heatFlux", x: 0, y: 0, length: 0.1, angle: 0 },
];
const units = { temperature: "°C" as const, power: "W/m" as const, depth: 1 };

describe("sensorGraphSvg", () => {
  const log = rampLog(["a", "q"], 290, 300, 60);
  const g = sensorGraphSvg(log, sensors, units, "de", "Zeit");

  it("Polylinien = buildGraph-Punkte, zwei Achsen mit Einheit", () => {
    expect(g).not.toBeNull();
    const svg = g?.svg ?? "";
    const model = buildGraph({
      log,
      sensors,
      units,
      width: REPORT_THEME.graph.width,
      height: REPORT_THEME.graph.height,
      range: "all",
      frozen: null,
      padding: { left: 52, right: 52, top: 12, bottom: 30 },
    });
    const lines = [...svg.matchAll(/<polyline points="([^"]+)"/g)].map((m) => m[1]);
    expect(lines).toHaveLength(2);
    const first = (lines[0] ?? "").split(" ").map((p) => p.split(",").map(Number));
    model.series[0]?.points.forEach(([x, y], i) => {
      expect(first[i]?.[0]).toBeCloseTo(x, 1);
      expect(first[i]?.[1]).toBeCloseTo(y, 1);
    });
    expect(svg).toContain(">°C<");
    expect(svg).toContain(">W/m<");
    expect(svg).toContain("Fühler &lt;A&gt;");
  });

  it("wohlgeformt, ohne class= und var(", () => {
    const svg = g?.svg ?? "";
    expect(svg).not.toMatch(/class=|var\(|<style/);
    expect(svg.startsWith("<svg")).toBe(true);
    const open = (svg.match(/<svg/g) ?? []).length;
    expect(open).toBe((svg.match(/<\/svg>/g) ?? []).length);
  });

  it("leerer Verlauf → null", () => {
    expect(sensorGraphSvg(rampLog(["a"], 1, 1, 0, 0), sensors.slice(0, 1), units, "de", "t")).toBeNull();
  });
});

describe("Druckfarben", () => {
  it("gleich den hellen Tokens in tokens.css", () => {
    const css = readFileSync("src/ui/theme/tokens.css", "utf8");
    const light = css.slice(css.search(/^\[data-theme="light"\] \{/m));
    const block = light.slice(0, light.indexOf("}"));
    for (const [name, value] of Object.entries(THEME_TOKENS)) {
      const m = block.match(new RegExp(`${name}: *(#[0-9A-Fa-f]{6})`));
      expect(m?.[1]?.toUpperCase(), name).toBe(value.toUpperCase());
    }
  });
});
