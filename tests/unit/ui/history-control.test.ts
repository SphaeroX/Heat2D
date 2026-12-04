import { describe, expect, it } from "vitest";
import type { HistoryOp, HistoryResult } from "../../../src/sim/cpu/protocol";
import { type HistoryEntryInfo, HistoryRing } from "../../../src/sim/history/ring";
import { HistoryController } from "../../../src/ui/history-control";

// Task_26: Steuerung des Verlaufs in der Laufzeit (ohne DOM, ohne Löser). Der Rechenkern ist ein Zähler:
// Zustand = simulierte Zeit; der Controller entscheidet über Aufzeichnung (alle K Bilder, beim Anhalten),
// Spulen (Einrasten, Schritt, großer Schritt), Weiterrechnen (Zukunft verwerfen, Rückspul-Haken) und Grenzen.

function fakeKernel(budget = 10 * 8, slotBytes = 8) {
  const kernel = {
    time: 0,
    budget,
    ring: new HistoryRing<{ time: number; stepCount: number }>(budget, slotBytes),
  };
  const states = new Map<number, number>();
  const info = () => ({
    supported: kernel.ring.supported,
    ...(kernel.ring.supported ? {} : { reason: "budget" as const }),
    entries: kernel.ring.entries.map((e) => ({ id: e.id, time: e.time, stepCount: e.stepCount })),
    cursor: null,
    head: kernel.ring.entries.at(-1)?.id ?? null,
    span: kernel.ring.span,
    usedBytes: kernel.ring.usedBytes,
    budgetBytes: kernel.budget,
    interval: 0,
    slots: kernel.ring.slots,
  });
  const run = async (o: HistoryOp): Promise<HistoryResult> => {
    let entry: HistoryEntryInfo | null = null;
    if (o.op === "budget") {
      kernel.budget = o.bytes;
      kernel.ring = new HistoryRing(o.bytes, slotBytes);
      states.clear();
    } else if (o.op === "capture") {
      const e = kernel.ring.push({ time: kernel.time, stepCount: kernel.time });
      states.set(e.id, kernel.time);
      entry = { id: e.id, time: e.time, stepCount: e.stepCount };
    } else if (o.op === "restore") {
      const t = states.get(o.entry);
      const e = kernel.ring.get(o.entry);
      if (t !== undefined && e) {
        kernel.time = t;
        entry = { id: e.id, time: e.time, stepCount: e.stepCount };
      }
    } else if (o.op === "truncate") kernel.ring.truncateAfter(o.entry);
    else if (o.op === "clear") kernel.ring.clear();
    return { info: info(), entry };
  };
  return { kernel, run };
}

function setup(budget?: number) {
  const { kernel, run } = fakeKernel(budget);
  const rewinds: number[] = [];
  let changes = 0;
  const c = new HistoryController(run, {
    onRewind: (t) => rewinds.push(t),
    onChange: () => changes++,
  });
  /** ein laufendes Bild: Kernel rechnet 1 s, Controller entscheidet über Aufzeichnung */
  const frame = async () => {
    kernel.time += 1;
    await c.afterFrame(1 / 60);
  };
  return { c, kernel, rewinds, frame, changes: () => changes };
}

describe("HistoryController", () => {
  it("zeichnet alle K Bilder auf (K aus Plätzen und Zielspanne) und beim Anhalten", async () => {
    const { c, frame } = setup();
    await c.init(80);
    // 10 Plätze, 60 s Zielspanne bei 60 Bildern/s → K = 360
    expect(c.info.interval).toBe(360);
    for (let i = 0; i < 720; i++) await frame();
    expect(c.info.entries.map((e) => e.time)).toEqual([360, 720]);
    await c.pause();
    expect(c.info.entries.length).toBe(2); // nichts Neues seit dem letzten Eintrag
    await frame();
    await c.pause();
    expect(c.info.entries.map((e) => e.time)).toEqual([360, 720, 721]);
  });

  it("Spulen rastet ein, Schritt zurück/vor, großer Schritt; Cursor null = Gegenwart", async () => {
    const { c, kernel } = setup();
    await c.init(80);
    for (const t of [5, 10, 15, 20, 25]) {
      kernel.time = t;
      await c.capture();
    }
    expect(c.info.cursor).toBeNull();
    expect((await c.seek({ time: 12 }))?.time).toBe(10);
    expect(kernel.time).toBe(10);
    expect(c.info.cursor).toBe(c.info.entries[1]?.id);
    expect((await c.step(-1))?.time).toBe(5);
    expect(await c.step(-1)).toBeNull(); // Anfang
    expect((await c.step(1))?.time).toBe(10);
    expect((await c.step(1, true))?.time).toBe(25); // groß: 10 Einträge, begrenzt aufs Ende
    expect(c.info.cursor).toBeNull(); // letzter Eintrag = Gegenwart
    expect((await c.seek({ entry: c.info.entries[0]?.id as number }))?.time).toBe(5);
  });

  it("Weiterrechnen neben der Gegenwart verwirft die Zukunft genau einmal und meldet den Rückspulpunkt", async () => {
    const { c, kernel, rewinds } = setup();
    await c.init(80);
    for (const t of [5, 10, 15]) {
      kernel.time = t;
      await c.capture();
    }
    await c.seek({ time: 10 });
    expect(c.discarded).toBe(0);
    await c.resume();
    expect(rewinds).toEqual([10]);
    expect(c.info.entries.map((e) => e.time)).toEqual([5, 10]);
    expect(c.info.cursor).toBeNull();
    expect(c.discarded).toBe(1);
    await c.resume(); // an der Gegenwart: nichts
    expect(rewinds).toEqual([10]);
  });

  it("Grenzen leeren den Verlauf; Budget unter 4 Plätzen → aus mit Grund", async () => {
    const { c, kernel } = setup();
    await c.init(80);
    kernel.time = 3;
    await c.capture();
    await c.clear();
    expect(c.info.entries).toEqual([]);
    await c.setBudget(3 * 8);
    expect(c.info.supported).toBe(false);
    expect(c.info.reason).toBe("budget");
    await c.capture(); // still ohne Wirkung
    expect(c.info.entries).toEqual([]);
    await c.setBudget(0);
    expect(c.info.supported).toBe(false);
  });
});
