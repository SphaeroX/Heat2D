// Task_78: Modellspeicher des KI-Segmentierers. Orakel: SHA-256 (Node-crypto als unabhängige Referenz), feste
// Herausgeber-URLs (Commit gepinnt), Fortschritt in Bytes, Cache-Treffer ohne Netz, Prüfsummenfehler verwirft.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  EDGETAM_FILES,
  loadModelFiles,
  MODEL_CACHE,
  type ModelFile,
  modelCached,
  modelSize,
} from "../../../../src/ui/sam/model-store";

const enc = new TextEncoder();
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** Ersatz für Cache Storage (nur was der Speicher braucht) */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  return {
    stores,
    async open(name: string) {
      if (!stores.has(name)) stores.set(name, new Map());
      const m = stores.get(name) as Map<string, Response>;
      return {
        async match(url: string) {
          const r = m.get(url);
          return r ? r.clone() : undefined;
        },
        async put(url: string, r: Response) {
          m.set(url, r);
        },
        async delete(url: string) {
          return m.delete(url);
        },
      };
    },
  };
}

function files(): { list: ModelFile[]; bodies: Map<string, Uint8Array> } {
  const bodies = new Map<string, Uint8Array>();
  const list = ["a.onnx", "a.onnx_data"].map((name, k) => {
    const b = enc.encode(`inhalt-${k}-`.repeat(1000 + k));
    const url = `https://huggingface.co/x/resolve/abc/onnx/${name}`;
    bodies.set(url, b);
    return { name, url, size: b.length, sha256: sha(b) };
  });
  return { list, bodies };
}

function fakeFetch(bodies: Map<string, Uint8Array>, calls: string[]) {
  return async (url: string) => {
    calls.push(url);
    const b = bodies.get(url);
    if (!b) return new Response("nicht gefunden", { status: 404 });
    // in zwei Stücken liefern (Fortschritt)
    const half = Math.floor(b.length / 2);
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(b.slice(0, half));
        c.enqueue(b.slice(half));
        c.close();
      },
    });
    return new Response(stream, { status: 200, headers: { "content-length": String(b.length) } });
  };
}

describe("Herausgeber-Manifest", () => {
  it("EdgeTAM fp16: vier Dateien vom Hugging-Face-Konto des Herausgebers, Commit gepinnt, Summe ≈ 20,6 MB", () => {
    expect(EDGETAM_FILES).toHaveLength(4);
    for (const f of EDGETAM_FILES) {
      expect(f.url).toMatch(
        /^https:\/\/huggingface\.co\/onnx-community\/EdgeTAM-ONNX\/resolve\/9c77c7bff7fd0f3079585fa17af7f730ddc531ed\/onnx\//,
      );
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(modelSize(EDGETAM_FILES)).toBe(167617 + 9739536 + 229799 + 10454016);
  });
});

describe("loadModelFiles", () => {
  it("lädt, prüft SHA-256, meldet Fortschritt und legt im Cache ab", async () => {
    const { list, bodies } = files();
    const caches = fakeCaches();
    const calls: string[] = [];
    const seen: number[] = [];
    const out = await loadModelFiles(list, {
      fetch: fakeFetch(bodies, calls),
      caches,
      subtle: crypto.subtle,
      onProgress: (loaded, total) => {
        expect(total).toBe(modelSize(list));
        seen.push(loaded);
      },
    });
    expect(calls).toHaveLength(2);
    expect(out.map((b) => b.byteLength)).toEqual(list.map((f) => f.size));
    expect(seen[seen.length - 1]).toBe(modelSize(list));
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(caches.stores.get(MODEL_CACHE)?.size).toBe(2);
    expect(await modelCached(list, { caches })).toBe(true);
  });

  it("zweiter Aufruf: aus dem Cache, ohne Netz", async () => {
    const { list, bodies } = files();
    const caches = fakeCaches();
    const calls: string[] = [];
    const deps = { fetch: fakeFetch(bodies, calls), caches, subtle: crypto.subtle };
    await loadModelFiles(list, deps);
    calls.length = 0;
    const out = await loadModelFiles(list, deps);
    expect(calls).toHaveLength(0);
    expect(new Uint8Array(out[0] as ArrayBuffer)).toEqual(bodies.get(list[0]?.url as string));
  });

  it("falsche Prüfsumme: Fehler, nichts im Cache", async () => {
    const { list, bodies } = files();
    const bad = list.map((f, k) => (k === 1 ? { ...f, sha256: "0".repeat(64) } : f));
    const caches = fakeCaches();
    await expect(
      loadModelFiles(bad, { fetch: fakeFetch(bodies, []), caches, subtle: crypto.subtle }),
    ).rejects.toThrow(/Prüfsumme/);
    expect(caches.stores.get(MODEL_CACHE)?.has(bad[1]?.url as string) ?? false).toBe(false);
    expect(await modelCached(bad, { caches })).toBe(false);
  });

  it("HTTP-Fehler: verständliche Meldung", async () => {
    const { list } = files();
    await expect(
      loadModelFiles(list, { fetch: fakeFetch(new Map(), []), caches: fakeCaches(), subtle: crypto.subtle }),
    ).rejects.toThrow(/404/);
  });

  it("ohne Cache Storage (z. B. unsicherer Ursprung): lädt trotzdem", async () => {
    const { list, bodies } = files();
    const out = await loadModelFiles(list, {
      fetch: fakeFetch(bodies, []),
      caches: null,
      subtle: crypto.subtle,
    });
    expect(out).toHaveLength(2);
  });
});
