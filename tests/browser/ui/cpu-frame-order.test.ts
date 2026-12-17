import { describe, expect, it } from "vitest";
import { CpuClient, type WorkerLike } from "../../../src/sim/cpu/client";
import { createCpuHost } from "../../../src/sim/cpu/host";
import type { FromWorker, ToWorker } from "../../../src/sim/cpu/protocol";
import { CpuRuntime } from "../../../src/ui/cpu-runtime";
import { sampleScene } from "../../unit/core/scene/fixtures";

// Task_71: Im CPU-Modus geht der nächste Bildauftrag in einem Bildtakt *vor* dem Zeichnen an den Worker. Vorher
// zeichnete der Haupt-Thread erst (256²: Feld + Isothermen ≈ 8 ms) und schickte dann den Auftrag; Zeichnen und
// Rechnen (≈ 12 ms Budget) liefen nacheinander, ein Umlauf passte nicht mehr in 16,7 ms → 30 statt 60 Bilder/s.
// Jetzt überlappen beide: der Worker rechnet, während der Haupt-Thread das vorige Bild zeichnet.

/** Rechenkern im selben Thread hinter einer asynchronen Brücke (wie postMessage); protokolliert Aufträge. */
function bridge(log: string[]): CpuClient {
  let host: ((m: ToWorker) => void) | null = null;
  const worker: WorkerLike = {
    onmessage: null,
    postMessage(msg) {
      if (msg.type === "frame") log.push("auftrag");
      setTimeout(() => host?.(structuredClone(msg)), 0);
    },
    terminate() {
      host = null;
    },
  };
  host = createCpuHost((msg: FromWorker) => {
    setTimeout(() => worker.onmessage?.({ data: msg } as MessageEvent<FromWorker>), 0);
  });
  return new CpuClient(worker);
}

describe("CpuRuntime: Bildauftrag vor dem Zeichnen", () => {
  it("in jedem Takt, der zeichnet und einen Auftrag schickt, kommt der Auftrag zuerst", async () => {
    const log: string[] = [];
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const put = ctx.putImageData.bind(ctx);
    ctx.putImageData = ((...a: Parameters<CanvasRenderingContext2D["putImageData"]>) => {
      log.push("zeichnen");
      put(...a);
    }) as CanvasRenderingContext2D["putImageData"];
    const raf = window.requestAnimationFrame;
    window.requestAnimationFrame = (cb) =>
      raf((t) => {
        log.push("takt");
        cb(t);
      });
    try {
      const rt = new CpuRuntime(
        canvas,
        { scene: sampleScene(), stepsPerFrame: 2, running: true, client: bridge(log) },
        () => {},
      );
      await new Promise((r) => setTimeout(r, 1500));
      rt.destroy();
    } finally {
      window.requestAnimationFrame = raf;
    }
    // Takte mit beidem
    const ticks: string[][] = [];
    for (const e of log) {
      if (e === "takt") ticks.push([]);
      else ticks.at(-1)?.push(e);
    }
    const both = ticks.filter((t) => t.includes("auftrag") && t.includes("zeichnen"));
    expect(both.length).toBeGreaterThan(5);
    for (const t of both) expect(t.indexOf("auftrag")).toBeLessThan(t.indexOf("zeichnen"));
  });
});
