import { describe, expect, it } from "vitest";
import { DEFAULT_VIEW_SETTINGS, resolveVisual, sameVisual } from "../../../src/render/view-settings";

// Task_67: Die Oberfläche berechnet `visual` bei jeder Statistik neu (neues Objekt). Die Laufzeit darf nur bei
// inhaltlich geänderter Darstellung neu zeichnen – sonst zeichnet sie auch angehalten jedes Bild (Feldstatistik →
// neue Darstellung → Zeichnen → Feldstatistik …).

const C0 = 273.15;
const stats = { minK: C0 + 20, maxK: C0 + 80, qMax: 1234 };

describe("sameVisual (Task_67)", () => {
  it("gleiche Einstellung und Statistik → gleich, obwohl neue Objekte", () => {
    const a = resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", stats, null, C0 + 20);
    const b = resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", { ...stats }, null, C0 + 20);
    expect(a).not.toBe(b);
    expect(sameVisual(a, b)).toBe(true);
  });

  it("geänderter Bereich, Farbskala, Overlay oder Zusatzansicht → verschieden", () => {
    const a = resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", stats, null, C0 + 20);
    const wider = resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", { ...stats, maxK: C0 + 180 }, null, C0 + 20);
    const cmap = resolveVisual({ ...DEFAULT_VIEW_SETTINGS, colormap: "viridis" }, "°C", stats, null, C0 + 20);
    const noIso = resolveVisual({ ...DEFAULT_VIEW_SETTINGS, isotherms: false }, "°C", stats, null, C0 + 20);
    const grid = resolveVisual({ ...DEFAULT_VIEW_SETTINGS, grid: true }, "°C", stats, null, C0 + 20);
    const q = resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", { ...stats, qMax: 99999 }, null, C0 + 20);
    expect(sameVisual(a, wider)).toBe(false);
    expect(sameVisual(a, cmap)).toBe(false);
    expect(sameVisual(a, noIso)).toBe(false);
    expect(sameVisual(a, grid)).toBe(false);
    expect(sameVisual(a, q)).toBe(false);
  });

  it("NaN-Werte (Pfeile ohne Betrag) gelten als gleich", () => {
    const a = resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", null, null, C0 + 20);
    const b = resolveVisual(DEFAULT_VIEW_SETTINGS, "°C", null, null, C0 + 20);
    expect(Number.isNaN(a.arrows?.qRef)).toBe(true);
    expect(sameVisual(a, b)).toBe(true);
  });
});
