import { describe, expect, it } from "vitest";
import { CpuClient, type WorkerLike } from "../../../src/sim/cpu/client";
import type { FromWorker, ToWorker } from "../../../src/sim/cpu/protocol";
import { emptyHistoryInfo, type HistoryInfo } from "../../../src/sim/history/ring";
import { CpuRuntime } from "../../../src/ui/cpu-runtime";
import { sampleScene } from "../../unit/core/scene/fixtures";

// Bugfix (Fehler beim Abbau in `npm test`, Stapel CpuClient.destroy ← CpuRuntime.destroy ← App.svelte):
// Wird der CPU-Modus beendet, während ein Spul- oder Vorschauauftrag im Worker läuft, lehnt CpuClient den
// Auftrag mit „CPU-Worker beendet“ ab. Die Oberfläche ruft historySeek/historyStep ohne Fehlerbehandlung
// auf (`void runtime.historyStep(…)`), die Zeitleiste lädt Vorschaubilder mit `.then` – die Laufzeit muss
// nach dem Beenden daher null liefern statt abzulehnen (wie die GPU-Laufzeit).

/** zwei Einträge, damit es einen Schritt zurück gibt */
const INFO: HistoryInfo = {
  ...emptyHistoryInfo(1 << 26),
  supported: true,
  entries: [
    { id: 1, time: 0, stepCount: 0 },
    { id: 2, time: 1, stepCount: 10 },
  ],
};

/** Worker-Attrappe: beantwortet nur den ersten Verlaufsauftrag (Budget beim Start), sonst nichts */
class FakeWorker implements WorkerLike {
  onmessage: ((e: MessageEvent<FromWorker>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  readonly sent: ToWorker[] = [];
  private answered = 0;
  postMessage(msg: ToWorker): void {
    this.sent.push(msg);
    if (msg.type === "history" && this.answered++ === 0) {
      const reply = { type: "history", id: msg.id, result: { info: INFO, entry: null } } as FromWorker;
      queueMicrotask(() => this.onmessage?.({ data: reply } as MessageEvent<FromWorker>));
    }
  }
  terminate(): void {}
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("CpuRuntime.destroy bei laufendem Verlaufsauftrag", () => {
  for (const [name, act] of [
    ["Spulen (historySeek)", (r: CpuRuntime) => r.historySeek({ entry: 1 })],
    ["Schritt zurück (historyStep)", (r: CpuRuntime) => r.historyStep(-1)],
    ["Vorschaubild (historyThumb)", (r: CpuRuntime) => r.historyThumb(1)],
  ] as const) {
    it(`${name}: nach dem Beenden null statt Ablehnung`, async () => {
      const worker = new FakeWorker();
      const errors: Error[] = [];
      const rt = new CpuRuntime(
        document.createElement("canvas"),
        { scene: sampleScene(), stepsPerFrame: 1, running: false, client: new CpuClient(worker) },
        () => {},
        (e) => errors.push(e),
      );
      await sleep(20); // Budget-Auftrag beantwortet
      const p = act(rt);
      const settled = p.then(
        (v) => ({ ok: true as const, v }),
        (e: unknown) => ({ ok: false as const, e: String(e) }),
      );
      await sleep(20);
      expect(worker.sent.filter((m) => m.type === "history").length).toBe(2); // Auftrag läuft
      rt.destroy();
      expect(await settled).toEqual({ ok: true, v: null });
      expect(errors).toEqual([]);
    });
  }
});
