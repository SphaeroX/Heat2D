// Task_78: Haupt-Thread-Seite des KI-Segmentierers. Orakel: Nachrichtenprotokoll mit einem Ersatz-Worker – ein
// Ladevorgang für mehrere Anfragen, Fortschritt kommt an, Fehler des Workers werden zu abgelehnten Promises.
import { describe, expect, it } from "vitest";
import {
  SamClient,
  type SamFromWorker,
  type SamToWorker,
  type SamWorkerLike,
} from "../../../../src/ui/sam/client";

class FakeWorker implements SamWorkerLike {
  onmessage: ((e: MessageEvent<SamFromWorker>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  sent: SamToWorker[] = [];
  terminated = false;
  postMessage(m: SamToWorker) {
    this.sent.push(m);
    queueMicrotask(() => this.answer(m));
  }
  answer(m: SamToWorker) {
    const emit = (d: SamFromWorker) => this.onmessage?.({ data: d } as MessageEvent<SamFromWorker>);
    if (m.type === "load") {
      emit({ type: "progress", id: m.id, loaded: 5, total: 10 });
      emit({ type: "progress", id: m.id, loaded: 10, total: 10 });
      emit({ type: "loaded", id: m.id });
    } else if (m.type === "segment") {
      if (m.prompt.points.length === 0 && !m.prompt.box)
        emit({ type: "error", id: m.id, message: "kein Prompt" });
      else
        emit({
          type: "mask",
          id: m.id,
          mask: {
            data: new Float32Array(m.image.width * m.image.height).fill(1),
            width: m.image.width,
            height: m.image.height,
            score: 0.9,
          },
        });
    }
  }
  terminate() {
    this.terminated = true;
  }
}

const img = { width: 4, height: 3, data: new Uint8ClampedArray(48) };

describe("SamClient", () => {
  it("lädt einmal, meldet Fortschritt, segmentiert", async () => {
    const w = new FakeWorker();
    const c = new SamClient(() => w);
    const seen: number[] = [];
    const [a, b] = await Promise.all([
      c.segment(img, { points: [{ x: 1, y: 1, label: 1 }] }, (l, t) => seen.push(l / t)),
      c.segment(img, { points: [], box: [0, 0, 4, 3] }),
    ]);
    expect(w.sent.filter((m) => m.type === "load")).toHaveLength(1);
    expect(seen).toEqual([0.5, 1]);
    expect(a.width).toBe(4);
    expect(b.data[0]).toBe(1);
    expect(c.loaded).toBe(true);
  });

  it("Fehler des Workers: abgelehnt mit Meldung", async () => {
    const c = new SamClient(() => new FakeWorker());
    await expect(c.segment(img, { points: [] })).rejects.toThrow(/kein Prompt/);
  });

  it("Worker nicht startbar: alle offenen Anfragen abgelehnt, nächster Versuch startet neu", async () => {
    let n = 0;
    const c = new SamClient(() => {
      n++;
      const w = new FakeWorker();
      w.postMessage = () => queueMicrotask(() => w.onerror?.({ message: "kaputt" } as ErrorEvent));
      return w;
    });
    await expect(c.segment(img, { points: [{ x: 1, y: 1, label: 1 }] })).rejects.toThrow(/kaputt/);
    await expect(c.segment(img, { points: [{ x: 1, y: 1, label: 1 }] })).rejects.toThrow();
    expect(n).toBe(2);
  });
});
