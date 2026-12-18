// Ablauf des KI-Segmentierers (Task_78) unabhängig vom Ort (Worker oder Test): zwei ONNX-Sitzungen (Bild-Encoder,
// Prompt-Encoder + Masken-Decoder) über eine übergebene onnxruntime-web-Instanz; Embeddings je Bild
// zwischengespeichert, damit weitere Klicks auf dasselbe Bild nur den schnellen Decoder brauchen.

import type { ObjectMask } from "../../core/trace/mask";
import {
  EDGETAM,
  type SamModelSpec,
  type SamPrompt,
  samMask,
  samPreprocess,
  samPrompt,
} from "../../core/trace/sam";
import type { RgbaImage } from "../../core/trace/trace";
import type { ModelFile } from "./model-store";

interface TensorLike {
  readonly data: unknown;
  readonly dims: readonly number[];
}
interface SessionLike {
  run(feeds: Record<string, TensorLike>): Promise<Record<string, TensorLike>>;
  release?(): Promise<void>;
}
/** Teil von onnxruntime-web, den der Ablauf braucht */
export interface OrtLike {
  Tensor: new (type: string, data: ArrayLike<number | bigint>, dims: readonly number[]) => TensorLike;
  InferenceSession: {
    create(model: Uint8Array, options?: Record<string, unknown>): Promise<SessionLike>;
  };
}

/** einfacher Fingerabdruck eines Bilds (Größe + Stichproben), für den Embedding-Cache */
function fingerprint(img: RgbaImage): string {
  let h = 2166136261;
  const n = img.data.length;
  const step = Math.max(1, Math.floor(n / 4096));
  for (let p = 0; p < n; p += step) h = Math.imul(h ^ (img.data[p] as number), 16777619);
  return `${img.width}x${img.height}:${h >>> 0}`;
}

export class SamEngine {
  private encoder: SessionLike | null = null;
  private decoder: SessionLike | null = null;
  private cached: { key: string; out: Record<string, TensorLike> } | null = null;

  constructor(
    private readonly ort: OrtLike,
    private readonly spec: SamModelSpec = EDGETAM,
    private readonly options: Record<string, unknown> = {},
  ) {}

  /** Sitzungen aus den Dateien (Reihenfolge: Encoder, Encoder-Daten, Decoder, Decoder-Daten) */
  async init(buffers: readonly ArrayBuffer[], files: readonly ModelFile[]): Promise<void> {
    const make = (k: number) =>
      this.ort.InferenceSession.create(new Uint8Array(buffers[k] as ArrayBuffer), {
        ...this.options,
        externalData: [
          { path: (files[k + 1] as ModelFile).name, data: new Uint8Array(buffers[k + 1] as ArrayBuffer) },
        ],
      });
    this.encoder = await make(0);
    this.decoder = await make(2);
    this.cached = null;
  }

  get ready(): boolean {
    return this.encoder !== null && this.decoder !== null;
  }

  /** Maske für Klicks/Rahmen (Bildpixel) */
  async segment(
    img: RgbaImage,
    prompt: SamPrompt,
  ): Promise<ObjectMask & { data: Float32Array; score: number }> {
    if (!this.encoder || !this.decoder) throw new Error("KI-Segmentierer nicht geladen");
    const { Tensor } = this.ort;
    const key = fingerprint(img);
    if (this.cached?.key !== key) {
      const pre = samPreprocess(img, this.spec);
      const out = await this.encoder.run({
        pixel_values: new Tensor("float32", pre.pixels, [1, 3, this.spec.size, this.spec.size]),
      });
      this.cached = { key, out };
    }
    const emb = this.cached.out;
    const pr = samPrompt(this.spec, img.width, img.height, prompt);
    const feeds: Record<string, TensorLike> = {
      input_points: new Tensor("float32", pr.points, [1, 1, pr.points.length / 2, 2]),
      input_labels: new Tensor("int64", pr.labels, [1, 1, pr.labels.length]),
    };
    if (this.spec.id === "edgetam") {
      for (const k of ["image_embeddings.0", "image_embeddings.1", "image_embeddings.2"])
        feeds[k] = emb[k] as TensorLike;
      feeds.input_boxes = new Tensor("float32", pr.boxes ?? new Float32Array(0), [1, pr.boxes ? 1 : 0, 4]);
    } else {
      feeds.image_embeddings = emb.image_embeddings as TensorLike;
      feeds.image_positional_embeddings = emb.image_positional_embeddings as TensorLike;
    }
    const out = await this.decoder.run(feeds);
    return samMask(
      this.spec,
      img.width,
      img.height,
      (out.pred_masks as TensorLike).data as Float32Array,
      (out.iou_scores as TensorLike).data as Float32Array,
    );
  }
}
