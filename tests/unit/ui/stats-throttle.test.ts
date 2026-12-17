import { describe, expect, it } from "vitest";
import { HEAVY_STATS_MS, StatsThrottle } from "../../../src/ui/frame-budget";

// Task_67: schwere Statistik (Energie, Sensoren, Feldstatistik, Bilanz) höchstens mit 10–15 Hz an die Oberfläche;
// leichte Werte (Zeit, Schritte, Partikel) je Bild. Nachlauf: eine zurückgehaltene Anforderung wird spätestens
// nach einem Intervall gemeldet, damit der letzte Stand immer ankommt.

describe("StatsThrottle (Task_67)", () => {
  it("Intervall entspricht 10–15 Hz", () => {
    expect(1000 / HEAVY_STATS_MS).toBeGreaterThanOrEqual(10);
    expect(1000 / HEAVY_STATS_MS).toBeLessThanOrEqual(15);
  });

  it("erste Anforderung sofort, weitere innerhalb des Intervalls zurückgehalten", () => {
    const t = new StatsThrottle(66);
    expect(t.request(1000)).toBe(true);
    expect(t.request(1010)).toBe(false);
    expect(t.request(1060)).toBe(false);
    expect(t.request(1066)).toBe(true);
  });

  it("zurückgehaltene Anforderung wird nachgeliefert (Nachlauf), danach nichts mehr", () => {
    const t = new StatsThrottle(66);
    expect(t.request(0)).toBe(true);
    expect(t.due(30)).toBe(false); // nichts angefordert
    t.want();
    expect(t.due(40)).toBe(false); // noch im Intervall
    expect(t.due(70)).toBe(true);
    expect(t.due(200)).toBe(false); // schon gemeldet
  });

  it("request merkt eine abgelehnte Anforderung für den Nachlauf", () => {
    const t = new StatsThrottle(66);
    t.request(0);
    expect(t.request(10)).toBe(false);
    expect(t.due(66)).toBe(true);
  });

  it("eine ausdrückliche Meldung (mark) setzt das Intervall neu und löscht den Nachlauf", () => {
    const t = new StatsThrottle(66);
    t.request(0);
    t.want();
    t.mark(50);
    expect(t.due(80)).toBe(false);
    expect(t.request(100)).toBe(false);
    expect(t.request(116)).toBe(true);
  });

  it("reset: nächste Anforderung sofort", () => {
    const t = new StatsThrottle(66);
    t.request(0);
    t.reset();
    expect(t.request(1)).toBe(true);
  });
});
