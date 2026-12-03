// Worker-Seite des CPU-Modus (Task_12): verteilt Nachrichten an den `CpuEngine`, strikt in
// Eingangsreihenfolge (eine Promise-Kette), und meldet Ergebnisse bzw. Fehler zurück. DOM-frei; der
// eigentliche Worker (`worker.ts`) verbindet nur `self.onmessage`/`postMessage` damit.

import { CpuEngine } from "./engine";
import type { FromWorker, ToWorker } from "./protocol";

export type Post = (msg: FromWorker, transfer?: Transferable[]) => void;

/** @returns Nachrichtenempfänger für den Worker */
export function createCpuHost(post: Post, engine = new CpuEngine()): (msg: ToWorker) => void {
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
