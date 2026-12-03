/// <reference lib="webworker" />
// Skript-Sandbox als Web Worker (Task_18): kein DOM, und vor dem ersten Skript werden Netzwerk- und
// Nachrichten-Globals aus dem Worker-Global und seinen Prototypen entfernt (auch über Umwege wie
// `Function("return this")()` nicht mehr erreichbar). Die Verbindung zum Hauptthread hält nur dieser Code.

import type { ToScript } from "./protocol";
import { createScriptRuntime, SHADOWED } from "./runtime";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = scope.postMessage.bind(scope);
const receive = createScriptRuntime((m) => post(m));
scope.addEventListener("message", (e: MessageEvent<ToScript>) => receive(e.data));

/** Weitere Namen, die nur entfernt (nicht als Parameter verdeckt) werden. */
const REMOVE = [
  ...SHADOWED,
  "Request",
  "Response",
  "Headers",
  "RTCPeerConnection",
  "FileReaderSync",
  "OffscreenCanvas",
  "Notification",
  "removeEventListener",
  "dispatchEvent",
];

function strip(obj: object | null, depth = 0): void {
  if (!obj || depth > 8) return;
  for (const name of REMOVE) {
    const d = Object.getOwnPropertyDescriptor(obj, name);
    if (d?.configurable) delete (obj as Record<string, unknown>)[name];
  }
  strip(Object.getPrototypeOf(obj), depth + 1);
}
strip(scope);
