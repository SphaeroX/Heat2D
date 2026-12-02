// Web Worker der Sichtfaktoren (Task_16): rechnet `buildRadiationModel` abseits des Haupt-Threads
// (Interaktiv bei 512² ≈ 50 ms, Genau bis einige 100 ms). Einstieg: `RadiationClient.create`.

import type { SceneDocument } from "../../core/scene/types";
import { buildRadiationModel, type RadiationModel } from "./model";

export interface RadiationRequest {
  id: number;
  doc: SceneDocument;
  patchCells: number;
  rays: number;
}

export interface RadiationResponse {
  id: number;
  model: RadiationModel | null;
  error?: string;
  ms: number;
}

/** Typed Arrays des Modells zum Übertragen (ohne Kopie). */
export function modelTransfer(m: RadiationModel | null): Transferable[] {
  if (!m) return [];
  const t: Transferable[] = [m.vf.rowPtr.buffer, m.vf.col.buffer, m.vf.val.buffer, m.vf.exchange.buffer];
  for (const p of m.patches) {
    if (p.cells.byteLength) t.push(p.cells.buffer, p.weights.buffer);
  }
  return [...new Set(t)];
}

const scope = self as unknown as {
  postMessage(msg: RadiationResponse, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<RadiationRequest>) => void) | null;
};
scope.onmessage = (e) => {
  const { id, doc, patchCells, rays } = e.data;
  const t0 = performance.now();
  try {
    const model = buildRadiationModel(doc, { patchCells, rays });
    scope.postMessage({ id, model, ms: performance.now() - t0 }, modelTransfer(model));
  } catch (err) {
    scope.postMessage({ id, model: null, error: (err as Error).message, ms: performance.now() - t0 }, []);
  }
};
