import { describe, expect, it } from "vitest";
import * as M from "../../../../src/core/format/measure";
import * as N from "../../../../src/core/format/number";
import * as G from "../../../../src/sim/sensors/graph";
import * as uiN from "../../../../src/ui/i18n/format";
import * as uiM from "../../../../src/ui/measure/format";
import * as uiG from "../../../../src/ui/measure/graph";

// Task_29: Die DOM-freien Formatierer liegen in src/core/format/ (Graph-Modell in src/sim/sensors/graph.ts);
// Bericht und API nutzen sie, ohne von src/ui/ abzuhängen. Die alten Module reichen dieselben
// Funktionsobjekte weiter – eine Quelle der Zahlen.

describe("Formatierer unter src/core/format", () => {
  it("src/ui/i18n/format reicht dieselben Funktionen weiter", () => {
    expect(uiN.formatNumber).toBe(N.formatNumber);
    expect(uiN.formatInteger).toBe(N.formatInteger);
    expect(uiN.formatSimTime).toBe(N.formatSimTime);
    expect(uiN.formatQuantity).toBe(N.formatQuantity);
    expect(uiN.formatScientific).toBe(N.formatScientific);
  });
  it("src/ui/measure/format reicht dieselben Funktionen weiter", () => {
    expect(uiM.powerDigits).toBe(M.powerDigits);
    expect(uiM.formatSensorValue).toBe(M.formatSensorValue);
    expect(uiM.formatPower).toBe(M.formatPower);
    expect(uiM.formatPercent).toBe(M.formatPercent);
  });
  it("src/ui/measure/graph reicht dieselben Funktionen weiter", () => {
    expect(uiG.niceTicks).toBe(G.niceTicks);
    expect(uiG.timeWindow).toBe(G.timeWindow);
    expect(uiG.formatSpan).toBe(G.formatSpan);
    expect(uiG.buildGraph).toBe(G.buildGraph);
    expect(uiG.seriesColor).toBe(G.seriesColor);
    expect(uiG.GRAPH_RANGES).toBe(G.GRAPH_RANGES);
  });
});
