// Video-Export (Task_20): Das Feld-Canvas (WebGPU bzw. 2D in Gittergröße) wird während der laufenden
// Simulation in festen Wandzeit-Abständen in ein 2D-Canvas kopiert (längere Seite `size` px) und mit WebCodecs
// (VP9, sonst VP8) zu WebM kodiert (Mediabunny). Ohne WebCodecs: MediaRecorder (WebM bzw. MP4 je nach Browser).
// MediaRecorder allein liefert in Headless-Chromium keine Daten – deshalb WebCodecs zuerst.
// Die Materialebene (Task_25) wird je Einzelbild über das kopierte Feld gelegt, wenn sie eingeschaltet ist.

import type { SceneDocument } from "../core/scene/types";
import { drawMaterialOver, type MaterialLayerMode } from "../render/material-layer";

const RECORDER_TYPES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];

function recorderType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return RECORDER_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

/** Videoformat, das dieser Browser erzeugen kann (null = kein Video). */
export function videoMimeType(): string | null {
  if (typeof VideoEncoder !== "undefined") return "video/webm";
  return recorderType();
}

/** Dateiendung zum Videotyp */
export const videoExtension = (type: string): string => (type.includes("mp4") ? "mp4" : "webm");

/** Ebene über dem Feld je Einzelbild (Materialebene, Task_25); null = keine */
export type VideoOverlay = () => { doc: SceneDocument; mode: MaterialLayerMode } | null;
/** Zusatzansichten je Einzelbild (Task_33): zeichnet über Feld und Materialebene; null = keine */
export type VideoExtras = () => ((ctx: CanvasRenderingContext2D, w: number, h: number) => void) | null;

function copyCanvas(
  source: HTMLCanvasElement,
  size: number,
  overlay: VideoOverlay | null = null,
  extras: VideoExtras | null = null,
) {
  const s = size / Math.max(1, source.width, source.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.round((source.width * s) / 2) * 2);
  canvas.height = Math.max(2, Math.round((source.height * s) / 2) * 2);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Videoaufnahme: kein 2D-Kontext");
  ctx.imageSmoothingEnabled = false;
  const draw = () => {
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const o = overlay?.();
    if (o) drawMaterialOver(ctx, o.doc, o.mode, canvas.width, canvas.height);
    extras?.()?.(ctx, canvas.width, canvas.height);
  };
  return { canvas, draw };
}

/** Nimmt `seconds` Sekunden Wandzeit des Canvas auf (`fps` Bilder/s) und liefert das Video. */
export async function recordCanvas(
  source: HTMLCanvasElement,
  seconds: number,
  fps = 30,
  size = 1024,
  overlay: VideoOverlay | null = null,
  extras: VideoExtras | null = null,
): Promise<Blob> {
  if (typeof VideoEncoder !== "undefined")
    return recordWebCodecs(source, seconds, fps, size, overlay, extras);
  return recordMediaRecorder(source, seconds, fps, size, overlay, extras);
}

async function recordWebCodecs(
  source: HTMLCanvasElement,
  seconds: number,
  fps: number,
  size: number,
  overlay: VideoOverlay | null,
  extras: VideoExtras | null,
): Promise<Blob> {
  const { BufferTarget, CanvasSource, Output, Quality, WebMOutputFormat, canEncodeVideo } = await import(
    "mediabunny"
  );
  const { canvas, draw } = copyCanvas(source, size, overlay, extras);
  const cfg = { width: canvas.width, height: canvas.height, frameRate: fps, quality: new Quality("high") };
  const codec = (await canEncodeVideo("vp9", cfg))
    ? "vp9"
    : (await canEncodeVideo("vp8", cfg))
      ? "vp8"
      : null;
  if (!codec) throw new Error("Videoaufnahme: weder VP9 noch VP8 kodierbar");
  const target = new BufferTarget();
  const output = new Output({ format: new WebMOutputFormat(), target });
  const video = new CanvasSource(canvas, { codec, quality: new Quality("high") });
  output.addVideoTrack(video, { frameRate: fps });
  await output.start();
  const frames = Math.max(1, Math.round(seconds * fps));
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    // Wandzeit-Takt: Bild i bei i/fps Sekunden nach dem Start
    const wait = t0 + (i * 1000) / fps - performance.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    draw();
    await video.add(i / fps, 1 / fps);
  }
  await output.finalize();
  const buf = target.buffer;
  if (!buf) throw new Error("Videoaufnahme fehlgeschlagen");
  return new Blob([buf], { type: "video/webm" });
}

/** Bildweise Aufnahme möglich (WebCodecs): Video aus dem Verlaufspuffer (Task_43) */
export const frameVideoSupported = (): boolean => typeof VideoEncoder !== "undefined";

/**
 * Video aus einzeln vorbereiteten Bildern (Task_43, Video aus dem Verlaufspuffer): für jedes Bild i erst
 * `prepare(i)` abwarten (z. B. Spulen und Zeichnen), dann das Canvas kopieren; Bildtakt `fps`, unabhängig
 * von der Wandzeit. Nur mit WebCodecs (VP9, sonst VP8) als WebM.
 */
export async function recordFrames(
  source: HTMLCanvasElement,
  count: number,
  prepare: (i: number) => Promise<void>,
  fps = 30,
  size = 1024,
  overlay: VideoOverlay | null = null,
  extras: VideoExtras | null = null,
): Promise<Blob> {
  if (!frameVideoSupported()) throw new Error("Videoaufnahme: WebCodecs fehlt in diesem Browser");
  const { BufferTarget, CanvasSource, Output, Quality, WebMOutputFormat, canEncodeVideo } = await import(
    "mediabunny"
  );
  const { canvas, draw } = copyCanvas(source, size, overlay, extras);
  const cfg = { width: canvas.width, height: canvas.height, frameRate: fps, quality: new Quality("high") };
  const codec = (await canEncodeVideo("vp9", cfg))
    ? "vp9"
    : (await canEncodeVideo("vp8", cfg))
      ? "vp8"
      : null;
  if (!codec) throw new Error("Videoaufnahme: weder VP9 noch VP8 kodierbar");
  const target = new BufferTarget();
  const output = new Output({ format: new WebMOutputFormat(), target });
  const video = new CanvasSource(canvas, { codec, quality: new Quality("high") });
  output.addVideoTrack(video, { frameRate: fps });
  await output.start();
  for (let i = 0; i < count; i++) {
    await prepare(i);
    draw();
    await video.add(i / fps, 1 / fps);
  }
  await output.finalize();
  const buf = target.buffer;
  if (!buf) throw new Error("Videoaufnahme fehlgeschlagen");
  return new Blob([buf], { type: "video/webm" });
}

function recordMediaRecorder(
  source: HTMLCanvasElement,
  seconds: number,
  fps: number,
  size: number,
  overlay: VideoOverlay | null,
  extras: VideoExtras | null,
): Promise<Blob> {
  const mime = recorderType();
  if (!mime) return Promise.reject(new Error("Videoaufnahme wird von diesem Browser nicht unterstützt"));
  const { canvas, draw } = copyCanvas(source, size, overlay, extras);
  let raf = 0;
  const loop = () => {
    draw();
    raf = requestAnimationFrame(loop);
  };
  loop();
  const stream = canvas.captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = [];
  return new Promise((resolve, reject) => {
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onerror = () => {
      cancelAnimationFrame(raf);
      reject(new Error("Videoaufnahme fehlgeschlagen"));
    };
    rec.onstop = () => {
      cancelAnimationFrame(raf);
      for (const tr of stream.getTracks()) tr.stop();
      resolve(new Blob(chunks, { type: mime.split(";")[0] }));
    };
    rec.start(250);
    setTimeout(() => rec.state !== "inactive" && rec.stop(), seconds * 1000);
  });
}
