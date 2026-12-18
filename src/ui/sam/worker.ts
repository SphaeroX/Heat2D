// Worker des KI-Segmentierers (Task_78): Modell aus dem Modellspeicher (Hugging Face, Commit gepinnt, SHA-256,
// Cache Storage), Rechnen mit onnxruntime-web (WASM, ein Thread: läuft ohne COOP/COEP, auch auf GitHub Pages).
// Einstieg: `SamClient.create()`.

/// <reference lib="webworker" />
import * as ort from "onnxruntime-web/wasm";
import type { SamFromWorker, SamToWorker } from "./client";
import { SamEngine } from "./engine";
import { browserDeps, EDGETAM_FILES, loadModelFiles } from "./model-store";

ort.env.wasm.numThreads = 1;
const engine = new SamEngine(ort as never, undefined, { executionProviders: ["wasm"] });
let ready: Promise<void> | null = null;

const post = (m: SamFromWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = async (e: MessageEvent<SamToWorker>) => {
  const m = e.data;
  try {
    if (m.type === "load") {
      ready ??= loadModelFiles(
        EDGETAM_FILES,
        browserDeps((loaded, total) => post({ type: "progress", id: m.id, loaded, total })),
      ).then((buffers) => engine.init(buffers, EDGETAM_FILES));
      await ready.catch((err) => {
        ready = null;
        throw err;
      });
      post({ type: "loaded", id: m.id });
    } else {
      const mask = await engine.segment(m.image, m.prompt);
      (self as unknown as DedicatedWorkerGlobalScope).postMessage(
        { type: "mask", id: m.id, mask } satisfies SamFromWorker,
        [mask.data.buffer],
      );
    }
  } catch (err) {
    post({ type: "error", id: m.id, message: err instanceof Error ? err.message : String(err) });
  }
};
