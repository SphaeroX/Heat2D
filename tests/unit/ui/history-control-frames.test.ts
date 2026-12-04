import { describe, expect, it } from "vitest";
import type { HistoryOp, HistoryResult } from "../../../src/sim/cpu/protocol";
import type { HistoryEntryInfo, HistoryInfo } from "../../../src/sim/history/ring";
import { HistoryController } from "../../../src/ui/history-control";

// Task_43: Steuerung mit Bild-Journal. Der Rechenkern ist ein Zähler (Zustand = Zeit, 1 s je Bild); hinter
// jedem Schlüssel liegen exakt erreichbare Bilder. Orakel: Positionen in Zeitfolge, Spulen landet auf
// Zwischenbildern, Schritt geht Bild für Bild, Weiterrechnen kürzt am Bild und meldet dessen Zeit.

function fakeKernel() {
  const k = { time: 0, ops: [] as HistoryOp[] };
  let next = 1;
  let entries: { id: number; time: number; frames: number[] }[] = [];
  const info = (): HistoryInfo => ({
    supported: true,
    entries: entries.map((e) => ({
      id: e.id,
      time: e.time,
      stepCount: e.time,
      ...(e.frames.length ? { frames: e.frames.map((t) => ({ time: t, stepCount: t })) } : {}),
    })),
    cursor: null,
    head: entries.at(-1)?.id ?? null,
    span: (entries.at(-1)?.time ?? 0) - (entries[0]?.time ?? 0),
    usedBytes: 0,
    budgetBytes: 1000,
    interval: 0,
    slots: 100,
  });
  const run = async (o: HistoryOp): Promise<HistoryResult> => {
    k.ops.push(o);
    let entry: HistoryEntryInfo | null = null;
    if (o.op === "capture") {
      // Sichern nach dem Bild: das letzte Journal-Bild ist der neue Schlüssel und fällt weg (wie im Rechenkern)
      const h = entries.at(-1);
      if (h && h.frames.at(-1) === k.time) h.frames.pop();
      const e = { id: next++, time: k.time, frames: [] };
      entries.push(e);
      entry = { id: e.id, time: e.time, stepCount: e.time };
    } else if (o.op === "restore") {
      const e = entries.find((x) => x.id === o.entry);
      const f = o.frame ?? 0;
      if (e && f <= e.frames.length) {
        k.time = f === 0 ? e.time : (e.frames[f - 1] as number);
        entry = { id: e.id, time: k.time, stepCount: k.time };
      }
    } else if (o.op === "truncate") {
      entries = entries.filter((x) => x.id <= o.entry);
      const e = entries.find((x) => x.id === o.entry);
      if (e) e.frames.length = o.frame ?? 0;
    } else if (o.op === "thumb")
      return { info: info(), entry: null, thumb: { w: 1, h: 1, data: Float64Array.of(300 + o.entry) } };
    return { info: info(), entry };
  };
  /** ein Bild rechnen: hängt ans Journal des jüngsten Eintrags */
  const frame = () => {
    k.time += 1;
    entries.at(-1)?.frames.push(k.time);
  };
  return { k, run, frame };
}

async function setup() {
  const { k, run, frame } = fakeKernel();
  const rewinds: number[] = [];
  const c = new HistoryController(run, { onRewind: (t) => rewinds.push(t), onChange: () => {} });
  await c.init(1000);
  // Schlüssel bei 0, 4, 8; je 3 Journal-Bilder dahinter; Gegenwart = Schlüssel bei 12
  for (let n = 0; n < 3; n++) {
    await c.capture();
    for (let i = 0; i < 4; i++) frame();
  }
  await c.capture();
  return { c, k, rewinds };
}

describe("HistoryController mit Bild-Journal (Task_43)", () => {
  it("Positionen: Schlüssel und Zwischenbilder; Spulen nach Zeit landet exakt auf einem Zwischenbild", async () => {
    const { c, k } = await setup();
    expect(c.positions.map((p) => p.time)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const e = await c.seek({ time: 6.2 });
    expect(e?.time).toBe(6);
    expect(k.time).toBe(6);
    expect(c.info.cursor).toBe(c.info.entries[1]?.id);
    expect(c.info.cursorFrame).toBe(2);
    expect(k.ops.at(-1)).toEqual({ op: "restore", entry: c.info.entries[1]?.id, frame: 2 });
  });

  it("Schritt zurück/vor geht Bild für Bild über die Schlüssel hinweg; letzte Position = Gegenwart", async () => {
    const { c, k } = await setup();
    expect(c.info.cursor).toBeNull();
    expect((await c.step(-1))?.time).toBe(11); // letztes Journal-Bild vor dem jüngsten Schlüssel
    expect(c.info.cursor).not.toBeNull();
    expect((await c.step(-1))?.time).toBe(10);
    expect((await c.step(-1, true))?.time).toBe(0);
    expect(k.time).toBe(0);
    expect(await c.step(-1)).toBeNull();
    expect((await c.step(1))?.time).toBe(1);
    expect(c.info.cursorFrame).toBe(1);
    await c.seek({ entry: c.info.head as number });
    expect(c.info.cursor).toBeNull();
  });

  it("Weiterrechnen ab einem Zwischenbild kürzt dort und meldet dessen Zeit", async () => {
    const { c, k, rewinds } = await setup();
    await c.seek({ time: 9 });
    await c.resume();
    expect(k.ops.at(-1)).toEqual({ op: "truncate", entry: c.info.entries[2]?.id, frame: 1 });
    expect(rewinds).toEqual([9]);
    expect(c.info.entries.length).toBe(3);
    expect(c.info.entries[2]?.frames?.length).toBe(1);
    expect(c.info.cursor).toBeNull();
  });

  it("Vorschaubild über den Rechenkern", async () => {
    const { c } = await setup();
    const id = c.info.entries[1]?.id as number;
    const th = await c.thumb(id, 32);
    expect(th?.data[0]).toBe(300 + id);
  });

  it("Ziehen am Regler: überholte Spulaufträge entfallen, nur der letzte wird eingesetzt", async () => {
    const { c, k } = await setup();
    const n = k.ops.length;
    const all = await Promise.all([c.seek({ time: 2 }), c.seek({ time: 5 }), c.seek({ time: 7 })]);
    expect(all.map((e) => e?.time ?? null)).toEqual([null, null, 7]); // vor dem Start überholt
    expect(k.ops.slice(n).filter((o) => o.op === "restore").length).toBe(1);
    expect(k.time).toBe(7);
  });
});
