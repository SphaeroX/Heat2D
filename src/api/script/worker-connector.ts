// Verbindung der Skriptkonsole zur Sandbox im Web Worker (Task_18).
import type { ScriptConnector } from "./host";
import type { FromScript } from "./protocol";

export const workerConnector: ScriptConnector = (onMessage) => {
  const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "heat2d-script" });
  w.onmessage = (e: MessageEvent<FromScript>) => onMessage(e.data);
  w.onerror = (e) => {
    e.preventDefault();
    onMessage({ type: "print", level: "error", text: `Sandbox: ${e.message}` });
  };
  return {
    post: (m) => w.postMessage(m),
    terminate: () => w.terminate(),
  };
};
