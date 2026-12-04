// Worker-Seite des CPU-Modus (Task_12): verteilt Nachrichten an den `CpuEngine`, strikt in
// Eingangsreihenfolge (eine Promise-Kette), und meldet Ergebnisse bzw. Fehler zurück. DOM-frei; der
// eigentliche Worker (`worker.ts`) verbindet nur `self.onmessage`/`postMessage` damit.

import type { HistoryEntryInfo } from "../history/ring";
import { CpuEngine } from "./engine";
import type { FromWorker, ToWorker } from "./protocol";

export type Post = (msg: FromWorker, transfer?: Transferable[]) => void;

/** @returns Nachrichtenempfänger für den Worker */
export function createCpuHost(post: Post, engine = new CpuEngine()): (msg: ToWorker) => void {
  // Szenenstände (Task_43, Variante B): Bearbeiten leert den Verlauf nicht
  engine.setSceneStates(true);
  let chain: Promise<void> = Promise.resolve();
  const fail = (id: number | null, e: unknown) => {
    const err = e instanceof Error ? e : new Error(String(e));
    post({ type: "error", id, name: err.name, message: err.message });
  };
  const handle = async (msg: ToWorker): Promise<void> => {
    switch (msg.type) {
      case "scene": {
        const info = await engine.setScene(msg.doc, msg.reset);
        post({ type: "scene", id: msg.id, info });
        return;
      }
      case "mode":
        engine.setMode(msg.mode);
        return;
      case "probe":
        engine.setProbe(msg.specs);
        return;
      case "limit":
        engine.setTimeLimit(msg.time);
        return;
      case "reset":
        engine.reset();
        return;
      case "restore":
        engine.restoreBeforeSteady();
        return;
      case "frame": {
        const frame = await engine.frame(msg.req);
        const transfer: Transferable[] = [];
        if (frame) {
          transfer.push(frame.theta.buffer);
          if (frame.arrows) transfer.push(frame.arrows.buffer);
        }
        post({ type: "frame", id: msg.id, frame }, transfer);
        return;
      }
      case "history": {
        let entry: HistoryEntryInfo | null = null;
        const o = msg.op;
        if (o.op === "budget") engine.setHistoryBudget(o.bytes);
        else if (o.op === "capture") entry = engine.historyCapture(o.jump);
        else if (o.op === "restore") entry = await engine.historyGoto(o.entry, o.frame ?? 0);
        else if (o.op === "truncate") engine.historyTruncate(o.entry, o.frame ?? 0);
        else if (o.op === "clear") engine.historyClear();
        const thumb = o.op === "thumb" ? engine.historyThumb(o.entry, o.max) : undefined;
        post({
          type: "history",
          id: msg.id,
          result: { info: engine.historyInfo(), entry, ...(thumb !== undefined ? { thumb } : {}) },
        });
        return;
      }
      case "steady": {
        const result = await engine.solveSteady({
          tol: msg.tol,
          onProgress: (progress, eta) => post({ type: "progress", id: msg.id, progress, eta }),
        });
        post({ type: "steady", id: msg.id, result });
        return;
      }
    }
  };
  return (msg) => {
    chain = chain.then(() => handle(msg)).catch((e) => fail("id" in msg ? msg.id : null, e));
  };
}
