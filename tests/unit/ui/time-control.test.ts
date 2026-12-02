// Task_15: Zeitraffer-Regler (Ziel-Echtzeitfaktor → Schritte je Bild) und Ansichts-Schalter für Tracer und
// Stromlinien (nur mit Strömung).
import { describe, expect, it } from "vitest";
import { parseSpeedSetting, parseTimeMode, SPEED_OPTIONS, SpeedGovernor } from "../../../src/ui/time-control";
import { DEFAULT_VIEW_SETTINGS, parseViewSettings, resolveVisual } from "../../../src/ui/view-settings";

describe("Zeitraffer-Regler", () => {
  it("hält bei Faktor F im Mittel F·Wandzeit an simulierter Zeit (Schrittlänge fest)", () => {
    const g = new SpeedGovernor();
    let sim = 0;
    for (let k = 0; k < 600; k++) sim += g.steps(100, 1 / 60, 0.7, 1000) * 0.7;
    // 10 s Wandzeit × 100 = 1000 s, Abweichung höchstens ein Schritt
    expect(Math.abs(sim - 1000)).toBeLessThanOrEqual(0.7);
  });

  it("macht ohne genug Rückstand keinen Schritt und holt ihn später nach", () => {
    const g = new SpeedGovernor();
    expect(g.steps(1, 1 / 60, 0.05, 1000)).toBe(0);
    expect(g.steps(1, 1 / 60, 0.05, 1000)).toBe(0);
    expect(g.steps(1, 1 / 60, 0.05, 1000)).toBe(1);
  });

  it("begrenzt auf das Bildbudget und häuft keinen Rückstand an (läuft dann sichtbar langsamer)", () => {
    const g = new SpeedGovernor();
    for (let k = 0; k < 100; k++) expect(g.steps(1000, 1 / 60, 0.01, 8)).toBe(8);
    // Faktor gesenkt: sofort wieder im Takt, kein Nachholen des alten Rückstands
    expect(g.steps(1, 1 / 60, 0.01, 8)).toBeLessThanOrEqual(2);
  });

  it("„max“ nutzt das volle Budget; lange Pausen (Tab im Hintergrund) zählen höchstens 0,1 s", () => {
    const g = new SpeedGovernor();
    expect(g.steps("max", 1 / 60, 0.01, 12)).toBe(12);
    expect(g.steps(10, 30, 0.1, 1000)).toBe(10);
  });

  it("unbekannte Schrittlänge: volles Budget nur bei „max“, sonst ein Schritt", () => {
    const g = new SpeedGovernor();
    expect(g.steps(10, 1 / 60, Number.NaN, 8)).toBe(1);
    expect(g.steps("max", 1 / 60, Number.NaN, 8)).toBe(8);
  });

  it("Einstellungen lesen: Faktoren und Betriebsarten mit Rückfall", () => {
    expect(SPEED_OPTIONS).toEqual([1, 10, 100, 1000, "max"]);
    expect(parseSpeedSetting("100")).toBe(100);
    expect(parseSpeedSetting("max")).toBe("max");
    expect(parseSpeedSetting("7")).toBe("max");
    expect(parseTimeMode("conduction")).toBe("conduction");
    expect(parseTimeMode("x")).toBe("transient");
  });
});

describe("Ansicht: Tracer und Stromlinien", () => {
  it("sind Einstellungen (Standard aus) und wirken nur mit Strömung", () => {
    expect(DEFAULT_VIEW_SETTINGS.tracers).toBe(false);
    expect(DEFAULT_VIEW_SETTINGS.streamlines).toBe(false);
    const s = parseViewSettings(JSON.stringify({ tracers: true, streamlines: true }));
    expect(s.tracers && s.streamlines).toBe(true);
    expect(parseViewSettings(JSON.stringify({ tracers: "ja" })).tracers).toBe(false);
    const flow = { maxSpeed: 0.2 };
    const v = resolveVisual(s, "°C", null, null, 293.15, flow);
    expect(v.flowOverlay).toEqual({ tracers: true, streamlines: true });
    // auch über dem Geschwindigkeitsfeld
    const sp = resolveVisual({ ...s, field: "speed" }, "°C", null, null, 293.15, flow);
    expect(sp.flowOverlay).toEqual({ tracers: true, streamlines: true });
    // ohne Strömung aus
    expect(resolveVisual(s, "°C", null, null, 293.15, null).flowOverlay).toEqual({
      tracers: false,
      streamlines: false,
    });
  });
});
