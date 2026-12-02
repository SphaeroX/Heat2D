// Web Worker des CPU-Modus (Task_12): ein Thread, kein SharedArrayBuffer (kein COOP/COEP nötig).
// Einstieg: `new Worker(new URL("./worker.ts", import.meta.url), { type: "module" })` (`CpuClient.create`).

import { createCpuHost } from "./host";
import type { FromWorker, ToWorker } from "./protocol";

const scope = self as unknown as {
  postMessage(msg: FromWorker, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
};
const receive = createCpuHost((msg, transfer) => scope.postMessage(msg, transfer ?? []));
scope.onmessage = (e) => receive(e.data);
