import { describe, expect, it } from "vitest";
import {
  FrameJournal,
  historyPositions,
  nearestPosition,
  WORK_SLOTS,
} from "../../../../src/sim/history/journal";

// Task_43: Bild-Journal zwischen Schlüsselzuständen. Orakel: Zählmodell – Zustand = Bildnummer, eine
// Neuberechnung kostet (Ziel − Start) Bilder. Bisektion mit Arbeitsplätzen (Research 2): ein voller
// Rückwärtslauf durch K Bilder kostet höchstens K·(log₂K + 2) Bilder, ein einzelner Sprung höchstens K.

type F = { time: number; stepCount: number };
const fr = (i: number): F => ({ time: i, stepCount: 10 * i });

/** Zählmodell: führt die Pläne aus wie ein Rechenkern (Startzustand, Bilder nachrechnen, Arbeitsplätze ablegen) */
function counter(j: FrameJournal<F, number>, id: number, at: number) {
  let state = at;
  let cost = 0;
  let worst = 0;
  const seek = (k: number) => {
    const p = j.plan(id, k);
    if (!p) throw new Error(`kein Plan für ${k}`);
    if (!p.fromCurrent) state = p.state ?? 0;
    expect(state).toBe(p.start);
    for (let f = p.start + 1; f <= k; f++) {
      state = f;
      cost++;
      if (p.saves.includes(f)) j.saveWork(id, f, state);
    }
    worst = Math.max(worst, k - p.start);
    j.arrive(id, k);
    expect(state).toBe(k);
  };
  return { seek, cost: () => cost, worst: () => worst };
}

describe("FrameJournal", () => {
  it("zeichnet Bilder hinter dem jüngsten Schlüssel auf; nicht nachrechenbare Bilder beenden die Kette", () => {
    const j = new FrameJournal<F, number>();
    j.startKey(1);
    j.record(fr(1));
    j.record(fr(2));
    expect(j.frames(1)).toEqual([fr(1), fr(2)]);
    j.record(null); // z. B. Partikel: ab hier nicht mehr exakt
    j.record(fr(4));
    expect(j.frames(1).length).toBe(2);
    j.startKey(2);
    j.record(fr(6));
    expect(j.frames(2)).toEqual([fr(6)]);
    j.breakChain(); // Sprung („stationär lösen“) ohne neuen Schlüssel
    j.record(fr(7));
    expect(j.frames(2)).toEqual([fr(6)]);
  });

  it("Kürzen setzt die Position und lässt dort weiter aufzeichnen; verworfene Einträge fallen heraus", () => {
    const j = new FrameJournal<F, number>();
    j.startKey(1);
    for (let i = 1; i <= 5; i++) j.record(fr(i));
    j.startKey(2);
    j.record(fr(9));
    j.truncate(1, 3);
    expect(j.frames(1).length).toBe(3);
    expect(j.frames(2)).toEqual([]);
    j.record(fr(42));
    expect(j.frames(1).at(-1)).toEqual(fr(42));
    j.retain([2]);
    expect(j.frames(1)).toEqual([]);
  });

  it("Plan: Ziel außerhalb → null; vorwärts ab der aktuellen Position ohne Zurücksetzen", () => {
    const j = new FrameJournal<F, number>();
    j.startKey(1);
    for (let i = 1; i <= 6; i++) j.record(fr(i));
    expect(j.plan(1, 7)).toBeNull();
    expect(j.plan(1, -1)).toBeNull();
    expect(j.plan(9, 0)).toBeNull();
    j.arrive(1, 2);
    const p = j.plan(1, 3);
    expect(p?.fromCurrent).toBe(true);
    expect(p?.start).toBe(2);
    j.arrive(1, 5);
    expect(j.plan(1, 3)?.fromCurrent).toBe(false); // rückwärts: vom Schlüssel bzw. Arbeitsplatz
  });

  for (const K of [8, 32, 56, 360]) {
    it(`Rückwärtslauf über ${K} Bilder: ≤ K·(log₂K + 2) Neuberechnungen, Einzelsprung ≤ K`, () => {
      const j = new FrameJournal<F, number>();
      j.startKey(1);
      for (let i = 1; i <= K; i++) j.record(fr(i));
      const c = counter(j, 1, K); // der Kern steht nach der Aufzeichnung am Ende
      for (let k = K; k >= 0; k--) c.seek(k);
      expect(c.cost()).toBeLessThanOrEqual(Math.ceil(K * (Math.log2(K) + 2)));
      expect(c.worst()).toBeLessThanOrEqual(K);
      expect(j.workCount).toBeLessThanOrEqual(WORK_SLOTS);
      // vorwärts Bild für Bild: je ein Bild
      const before = c.cost();
      for (let k = 1; k <= K; k++) c.seek(k);
      expect(c.cost() - before).toBe(K);
    });
  }

  it("Positionen: Schlüssel und Journal-Bilder in Zeitfolge, nächste Position zu einer Zeit", () => {
    const list = historyPositions([
      { id: 3, time: 0, stepCount: 0, frames: [fr(1), fr(2)] },
      { id: 4, time: 3, stepCount: 30 },
      { id: 5, time: 5, stepCount: 50, frames: [fr(6)] },
    ]);
    expect(list.map((p) => [p.entry, p.frame, p.time])).toEqual([
      [3, 0, 0],
      [3, 1, 1],
      [3, 2, 2],
      [4, 0, 3],
      [5, 0, 5],
      [5, 1, 6],
    ]);
    expect(nearestPosition(list, 2.4)).toBe(2);
    expect(nearestPosition(list, 2.5)).toBe(2); // Gleichstand → die frühere
    expect(nearestPosition(list, 99)).toBe(5);
    expect(nearestPosition([], 1)).toBe(-1);
  });
});
