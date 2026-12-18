// Task_78: Ablauf des KI-Segmentierers mit einem Ersatz für onnxruntime-web (kein Modell in CI). Orakel: die
// Ein-/Ausgänge des EdgeTAM-ONNX-Exports (vom Herausgeber, mit ORT vermessen): Encoder pixel_values [1, 3, 1024,
// 1024] → image_embeddings.0/1/2; Decoder input_points/input_labels/input_boxes + Embeddings → iou_scores
// [1, 1, 3], pred_masks [1, 1, 3, 256, 256]. Externe Gewichte per externalData unter dem erwarteten Dateinamen.
import { describe, expect, it } from "vitest";
import { SamEngine } from "../../../../src/ui/sam/engine";
import { EDGETAM_FILES } from "../../../../src/ui/sam/model-store";

class FakeTensor {
  constructor(
    readonly type: string,
    readonly data: ArrayLike<number | bigint>,
    readonly dims: readonly number[],
  ) {}
}

function fakeOrt() {
  const log: {
    created: { size: number; opts: unknown }[];
    runs: { name: string; feeds: Record<string, FakeTensor> }[];
  } = { created: [], runs: [] };
  let n = 0;
  const ort = {
    Tensor: FakeTensor,
    InferenceSession: {
      async create(model: Uint8Array, opts: unknown) {
        const name = n++ === 0 ? "encoder" : "decoder";
        log.created.push({ size: model.byteLength, opts });
        return {
          async run(feeds: Record<string, FakeTensor>) {
            log.runs.push({ name, feeds });
            if (name === "encoder")
              return {
                "image_embeddings.0": new FakeTensor("float32", new Float32Array(4), [1, 32, 256, 256]),
                "image_embeddings.1": new FakeTensor("float32", new Float32Array(4), [1, 64, 128, 128]),
                "image_embeddings.2": new FakeTensor("float32", new Float32Array(4), [1, 256, 64, 64]),
              };
            // Maske 2 (beste): Rechteck im Maskenraum x 64…192, y 64…192
            const m = new Float32Array(3 * 256 * 256).fill(-6);
            for (let j = 64; j < 192; j++) for (let i = 64; i < 192; i++) m[2 * 256 * 256 + j * 256 + i] = 6;
            return {
              iou_scores: new FakeTensor("float32", new Float32Array([0.1, 0.3, 0.9]), [1, 1, 3]),
              pred_masks: new FakeTensor("float32", m, [1, 1, 3, 256, 256]),
            };
          },
          release: async () => {},
        };
      },
    },
  };
  return { ort, log };
}

const img = (w: number, h: number, g = 128) => ({
  width: w,
  height: h,
  data: new Uint8ClampedArray(w * h * 4).fill(g),
});
const buffers = () => EDGETAM_FILES.map((_f, k) => new ArrayBuffer(10 + k));

describe("SamEngine (EdgeTAM)", () => {
  it("Sitzungen mit externen Gewichten unter den erwarteten Dateinamen", async () => {
    const { ort, log } = fakeOrt();
    const e = new SamEngine(ort as never);
    await e.init(buffers(), EDGETAM_FILES);
    expect(log.created.map((c) => c.size)).toEqual([10, 12]);
    const opts = log.created[0]?.opts as { externalData: { path: string; data: Uint8Array }[] } | undefined;
    const ext = opts?.externalData ?? [];
    expect(ext[0]?.path).toBe("vision_encoder_fp16.onnx_data");
    expect(ext[0]?.data.byteLength).toBe(11);
  });

  it("Klick + Rahmen: Eingänge mit Formen des Exports, beste Maske auf Bildgröße", async () => {
    const { ort, log } = fakeOrt();
    const e = new SamEngine(ort as never);
    await e.init(buffers(), EDGETAM_FILES);
    const m = await e.segment(img(200, 100), {
      points: [{ x: 100, y: 50, label: 1 }],
      box: [10, 10, 190, 90],
    });
    const enc = log.runs.find((r) => r.name === "encoder");
    expect(enc?.feeds.pixel_values?.dims).toEqual([1, 3, 1024, 1024]);
    const dec = log.runs.find((r) => r.name === "decoder");
    expect(dec?.feeds.input_points?.dims).toEqual([1, 1, 1, 2]);
    expect(dec?.feeds.input_labels?.type).toBe("int64");
    expect(dec?.feeds.input_boxes?.dims).toEqual([1, 1, 4]);
    expect(Object.keys(dec?.feeds ?? {})).toEqual(
      expect.arrayContaining(["image_embeddings.0", "image_embeddings.1", "image_embeddings.2"]),
    );
    expect(m.width).toBe(200);
    expect(m.score).toBeCloseTo(0.9, 5);
    expect(m.data[50 * 200 + 100]).toBeGreaterThan(0.99);
    expect(m.data[5 * 200 + 5]).toBeLessThan(0.01);
  });

  it("nur Klick: leerer Rahmen-Eingang [1, 0, 4]", async () => {
    const { ort, log } = fakeOrt();
    const e = new SamEngine(ort as never);
    await e.init(buffers(), EDGETAM_FILES);
    await e.segment(img(200, 100), { points: [{ x: 100, y: 50, label: 1 }] });
    expect(log.runs.find((r) => r.name === "decoder")?.feeds.input_boxes?.dims).toEqual([1, 0, 4]);
  });

  it("gleiches Bild zweimal: Encoder nur einmal (Embeddings zwischengespeichert), anderes Bild neu", async () => {
    const { ort, log } = fakeOrt();
    const e = new SamEngine(ort as never);
    await e.init(buffers(), EDGETAM_FILES);
    const a = img(200, 100);
    await e.segment(a, { points: [{ x: 100, y: 50, label: 1 }] });
    await e.segment(a, { points: [{ x: 50, y: 50, label: 1 }] });
    expect(log.runs.filter((r) => r.name === "encoder")).toHaveLength(1);
    await e.segment(img(200, 100, 90), { points: [{ x: 50, y: 50, label: 1 }] });
    expect(log.runs.filter((r) => r.name === "encoder")).toHaveLength(2);
  });

  it("vor init: Fehler", async () => {
    const { ort } = fakeOrt();
    await expect(new SamEngine(ort as never).segment(img(10, 10), { points: [] })).rejects.toThrow();
  });
});
