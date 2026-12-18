// Modellspeicher des KI-Segmentierers (Task_78): Gewichte nicht im Repo und nicht im Vorab-Cache der PWA, sondern
// beim ersten Gebrauch vom Hugging-Face-Konto des Herausgebers geladen (Commit gepinnt), per SHA-256 geprüft und im
// Cache Storage abgelegt; danach offline. Gleicher Weg in Tauri. Abhängigkeiten (fetch, Cache, Krypto) werden
// übergeben, damit der Speicher ohne Browser testbar ist.

export interface ModelFile {
  /** Dateiname, wie ihn das Modell für externe Daten erwartet */
  name: string;
  url: string;
  size: number;
  sha256: string;
}

/** Cache-Storage-Name (Version im Namen: neues Modell → neuer Cache) */
export const MODEL_CACHE = "heat2d-models-v1";

const EDGETAM_BASE =
  "https://huggingface.co/onnx-community/EdgeTAM-ONNX/resolve/9c77c7bff7fd0f3079585fa17af7f730ddc531ed/onnx/";

/** EdgeTAM (Apache-2.0, Code facebookresearch/EdgeTAM, ONNX-Export onnx-community), fp16, ≈ 20,6 MB */
export const EDGETAM_FILES: readonly ModelFile[] = [
  {
    name: "vision_encoder_fp16.onnx",
    url: `${EDGETAM_BASE}vision_encoder_fp16.onnx`,
    size: 167617,
    sha256: "d8f560849085892866a5c652a600cafbbd301e11c15ff0d89c81e15fe91264ac",
  },
  {
    name: "vision_encoder_fp16.onnx_data",
    url: `${EDGETAM_BASE}vision_encoder_fp16.onnx_data`,
    size: 9739536,
    sha256: "6a6741eb00b3049939675569818b207953cb13113a80ca9580c9c714d8646b38",
  },
  {
    name: "prompt_encoder_mask_decoder_fp16.onnx",
    url: `${EDGETAM_BASE}prompt_encoder_mask_decoder_fp16.onnx`,
    size: 229799,
    sha256: "f6c0e539017b05ff12cd5be869f2a125d946dee10f6e79b64a7466dfceafafb9",
  },
  {
    name: "prompt_encoder_mask_decoder_fp16.onnx_data",
    url: `${EDGETAM_BASE}prompt_encoder_mask_decoder_fp16.onnx_data`,
    size: 10454016,
    sha256: "bda4d98aef24b7589313f9771c8d2d6380716a256bf5c926326eaf5054097d5b",
  },
];

/** Gesamtgröße in Bytes */
export function modelSize(files: readonly ModelFile[]): number {
  return files.reduce((s, f) => s + f.size, 0);
}

interface CacheLike {
  match(url: string): Promise<Response | undefined>;
  put(url: string, r: Response): Promise<void>;
  delete(url: string): Promise<boolean>;
}
interface CachesLike {
  open(name: string): Promise<CacheLike>;
}

export interface StoreDeps {
  fetch: (url: string) => Promise<Response>;
  /** null: kein Cache Storage (unsicherer Ursprung) – dann jedes Mal laden */
  caches: CachesLike | null;
  subtle: SubtleCrypto;
  onProgress?: (loaded: number, total: number) => void;
}

/** Standard-Abhängigkeiten im Browser bzw. Worker */
export function browserDeps(onProgress?: (loaded: number, total: number) => void): StoreDeps {
  const g = globalThis as { caches?: CachesLike };
  return {
    fetch: (url) => fetch(url),
    caches: g.caches ?? null,
    subtle: crypto.subtle,
    ...(onProgress ? { onProgress } : {}),
  };
}

const hex = (b: ArrayBuffer) =>
  Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

/** Liegen alle Dateien im Cache? (für den Größenhinweis vor dem ersten Laden) */
export async function modelCached(
  files: readonly ModelFile[],
  deps: Pick<StoreDeps, "caches">,
): Promise<boolean> {
  if (!deps.caches) return false;
  const c = await deps.caches.open(MODEL_CACHE);
  for (const f of files) if (!(await c.match(f.url))) return false;
  return true;
}

/** Dateien laden (Cache zuerst), SHA-256 prüfen, Fortschritt in Bytes über alle Dateien */
export async function loadModelFiles(files: readonly ModelFile[], deps: StoreDeps): Promise<ArrayBuffer[]> {
  const total = modelSize(files);
  const cache = deps.caches ? await deps.caches.open(MODEL_CACHE) : null;
  let done = 0;
  const out: ArrayBuffer[] = [];
  for (const f of files) {
    const hit = cache ? await cache.match(f.url) : undefined;
    if (hit) {
      const b = await hit.arrayBuffer();
      if (b.byteLength === f.size) {
        out.push(b);
        done += f.size;
        deps.onProgress?.(done, total);
        continue;
      }
      await cache?.delete(f.url);
    }
    const r = await deps.fetch(f.url);
    if (!r.ok) throw new Error(`Modell laden: ${f.name} – HTTP ${r.status}`);
    const parts: Uint8Array[] = [];
    let got = 0;
    if (r.body) {
      const rd = r.body.getReader();
      for (;;) {
        const { done: end, value } = await rd.read();
        if (end) break;
        parts.push(value);
        got += value.length;
        deps.onProgress?.(done + Math.min(got, f.size), total);
      }
    } else {
      const b = new Uint8Array(await r.arrayBuffer());
      parts.push(b);
      got = b.length;
    }
    const buf = new Uint8Array(got);
    let at = 0;
    for (const p of parts) {
      buf.set(p, at);
      at += p.length;
    }
    const digest = hex(await deps.subtle.digest("SHA-256", buf));
    if (digest !== f.sha256) throw new Error(`Modell laden: Prüfsumme von ${f.name} stimmt nicht`);
    await cache?.put(f.url, new Response(buf, { headers: { "content-type": "application/octet-stream" } }));
    out.push(buf.buffer);
    done += f.size;
    deps.onProgress?.(done, total);
  }
  return out;
}
