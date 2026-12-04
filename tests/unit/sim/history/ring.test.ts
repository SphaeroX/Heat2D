// Task_26: Ringpuffer des Verlaufs (ohne DOM) – Plätze aus Budget und Platzgröße, ältester Eintrag wird
// überschrieben, Suche nach Zeit, Abschneiden der Zukunft, Abstandsregel, Zustandsgröße (Research 5.1).
import { describe, expect, it } from "vitest";
import { HistoryRing, keyInterval, MIN_SLOTS, stateBytes } from "../../../../src/sim/history/ring";

const meta = (t: number) => ({ time: t, stepCount: Math.round(t * 10) });

describe("HistoryRing", () => {
  it("Plätze aus Budget; Belegung nie über Budget; nach Plätze + 3 fehlen genau die 3 ältesten", () => {
    const r = new HistoryRing<{ time: number; stepCount: number }>(1000, 100);
    expect(r.slots).toBe(10);
    expect(r.supported).toBe(true);
    for (let i = 0; i < 13; i++) {
      r.push(meta(i));
      expect(r.entries.length * 100).toBeLessThanOrEqual(1000);
    }
    expect(r.entries.map((e) => e.time)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    // Platzindex wird wiederverwendet, Ids steigen
    const ids = r.entries.map((e) => e.id);
    expect([...ids].sort((a, b) => a - b)).toEqual(ids);
    expect(new Set(r.entries.map((e) => e.slot)).size).toBe(10);
  });

  it("findByTime: nächstgelegener Eintrag, Gleichstand → früherer", () => {
    const r = new HistoryRing<{ time: number; stepCount: number }>(1000, 100);
    for (const t of [1, 2, 4]) r.push(meta(t));
    expect(r.findByTime(-5)?.time).toBe(1);
    expect(r.findByTime(3)?.time).toBe(2);
    expect(r.findByTime(3.4)?.time).toBe(4);
    expect(r.findByTime(99)?.time).toBe(4);
    expect(new HistoryRing(1000, 100).findByTime(1)).toBeNull();
  });

  it("truncateAfter entfernt genau die späteren Einträge, gibt ihre Plätze frei; clear leert", () => {
    const r = new HistoryRing<{ time: number; stepCount: number }>(1000, 100);
    for (let i = 0; i < 6; i++) r.push(meta(i));
    const keep = r.entries[2]?.id as number;
    r.truncateAfter(keep);
    expect(r.entries.map((e) => e.time)).toEqual([0, 1, 2]);
    const e = r.push(meta(10));
    expect(r.entries.map((x) => x.time)).toEqual([0, 1, 2, 10]);
    expect(e.id).toBeGreaterThan(keep);
    r.clear();
    expect(r.entries).toEqual([]);
    expect(r.span).toBe(0);
  });

  it("span = Zeit zwischen ältestem und jüngstem Eintrag; weniger als 4 Plätze → nicht unterstützt", () => {
    const r = new HistoryRing<{ time: number; stepCount: number }>(1000, 100);
    r.push(meta(2));
    r.push(meta(7.5));
    expect(r.span).toBeCloseTo(5.5, 12);
    expect(MIN_SLOTS).toBe(4);
    const small = new HistoryRing(399, 100);
    expect(small.supported).toBe(false);
    expect(small.slots).toBe(3);
    expect(() => small.push(meta(1))).toThrow();
  });
});

describe("Abstand und Zustandsgröße", () => {
  it("keyInterval: Zielspanne über alle Plätze; halbes Budget → doppelter Abstand; mindestens 1 Bild", () => {
    // 60 s Zielspanne, 1/60 s je Bild, 30 Plätze → 3600 Bilder / 30 = 120
    expect(keyInterval(30, 1 / 60, 60)).toBe(120);
    expect(keyInterval(15, 1 / 60, 60)).toBe(240);
    expect(keyInterval(10000, 1 / 60, 60)).toBe(1);
  });

  it("stateBytes nach Research 5.1: 8 B je Zelle Leitung, 20 B mit Strömung (+ Ränder), + Radiosität", () => {
    const n = 1024 * 1024;
    expect(stateBytes({ nx: 1024, ny: 1024 }, { flow: false, patches: 0 })).toBe(8 * n);
    const withFlow = stateBytes({ nx: 1024, ny: 1024 }, { flow: true, patches: 0 });
    // u: (nx+1)ny, v: nx(ny+1), p: n + 3·2(nx+ny), Uhr 32 B
    const expected = 8 * n + 4 * (1025 * 1024) + 4 * (1024 * 1025) + 4 * (n + 3 * 2 * 2048) + 32;
    expect(withFlow).toBe(expected);
    expect(stateBytes({ nx: 10, ny: 10 }, { flow: false, patches: 7 })).toBe(800 + 28);
  });
});
