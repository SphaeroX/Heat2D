// Teilen per Link (Task_20): Szene → JSON (Dateiformat v1) → deflate-raw → Base64url im URL-Fragment
// `#s=…`. Das Fragment geht nicht an einen Server. Einbettung über Suchparameter `embed=1&controls=…&sensors=…`.
// Läuft im Browser und in Node (CompressionStream), kein DOM.

import { shareableScene } from "./annotations";
import { parseScene, serializeScene } from "./serialize";
import type { SceneDocument } from "./types";

/** Größte Länge des Fragments (Zeichen). Darüber kürzen Messenger und Lernplattformen Links oft. */
export const MAX_SHARE_CHARS = 32_000;

export class ShareError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShareError";
  }
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new ShareError("Link ist beschädigt (ungültige Zeichen)");
  const b64 = text
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(text.length / 4) * 4, "=");
  let bin: string;
  try {
    bin = atob(b64);
  } catch {
    throw new ShareError("Link ist beschädigt (Base64)");
  }
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Fragment ohne „#“: `s=<base64url>`; wirft ShareError, wenn die Szene zu groß ist. */
export async function encodeShareFragment(doc: SceneDocument): Promise<string> {
  // eingebettete Bilder nur in der Datei (Task_34, Entscheidung F8); die App meldet das beim Teilen
  const json = serializeScene(shareableScene(doc).doc).trim();
  const packed = await pipe(
    new TextEncoder().encode(JSON.stringify(JSON.parse(json))),
    new CompressionStream("deflate-raw"),
  );
  const frag = `s=${toBase64Url(packed)}`;
  if (frag.length > MAX_SHARE_CHARS) {
    throw new ShareError(
      `Szene ist zu groß für einen Link (${Math.ceil(frag.length / 1000)} kB komprimiert, Grenze ${MAX_SHARE_CHARS / 1000} kB) – bitte als Datei speichern und weitergeben.`,
    );
  }
  return frag;
}

/** Liest eine geteilte Szene aus `#s=…` (mit oder ohne „#“); wirft ShareError mit verständlichem Grund. */
export async function decodeShareFragment(hash: string): Promise<SceneDocument> {
  const h = hash.startsWith("#") ? hash.slice(1) : hash;
  const m = /(?:^|&)s=([^&]*)/.exec(h);
  if (!m) throw new ShareError("Der Link enthält keine geteilte Szene");
  const bytes = fromBase64Url(m[1] as string);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(
      await pipe(bytes, new DecompressionStream("deflate-raw")),
    );
  } catch {
    throw new ShareError("Link ist beschädigt (Daten unvollständig)");
  }
  try {
    return parseScene(text);
  } catch (e) {
    throw new ShareError(`Link ist beschädigt: ${(e as Error).message}`);
  }
}

export interface EmbedOptions {
  /** schlanke Ansicht ohne Editor */
  embed: boolean;
  /** Zeitsteuerung zeigen */
  controls: boolean;
  /** Sensoren und Graph zeigen */
  sensors: boolean;
}

export function embedOptionsFromUrl(url: string): EmbedOptions {
  let p: URLSearchParams;
  try {
    p = new URL(url).searchParams;
  } catch {
    p = new URLSearchParams();
  }
  return {
    embed: p.get("embed") === "1",
    controls: p.get("controls") !== "0",
    sensors: p.get("sensors") === "1",
  };
}

/** Einbettung (Task_25): `materials=0|1` schaltet die Materialdarstellung; null = keine Vorgabe. */
export function materialsFromUrl(url: string): boolean | null {
  try {
    const v = new URL(url).searchParams.get("materials");
    return v === "0" ? false : v === "1" ? true : null;
  } catch {
    return null;
  }
}

/** Vollständiger Link auf `base` (Suchparameter bleiben, altes Fragment entfällt). */
export async function shareUrl(
  doc: SceneDocument,
  base: string,
  opts: { embed: boolean; controls?: boolean; sensors?: boolean },
): Promise<string> {
  const u = new URL(base);
  u.hash = "";
  if (opts.embed) {
    u.searchParams.set("embed", "1");
    u.searchParams.set("controls", opts.controls === false ? "0" : "1");
    u.searchParams.set("sensors", opts.sensors ? "1" : "0");
  }
  return `${u.toString().replace(/#$/, "")}#${await encodeShareFragment(doc)}`;
}
