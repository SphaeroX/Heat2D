// Nachrichten des Strahlungs-Workers (Task_16/17) und ihre Bearbeitung (auch synchron ohne Worker nutzbar).

import type { SceneDocument } from "../../core/scene/types";
import { type SunDeposit, sunDeposit } from "../sun/beam";
import { buildRadiationModel, type RadiationModel } from "./model";

export interface RadiationRequest {
  id: number;
  /** Schlüssel des Modells (`radiationKey`); gleicher Schlüssel → Modell aus dem Cache */
  key: string;
  /** Dokument des Modells (`radiationModelDoc`) */
  doc: SceneDocument;
  patchCells: number;
  rays: number;
  /** Profilwinkel der Sonne, für den die Deposition gerechnet wird (null = keine Sonne) */
  sunBeta: number | null;
}

export interface RadiationResponse {
  id: number;
  key: string;
  /** neu gebautes Modell (fehlt, wenn es aus dem Cache kam) */
  model?: RadiationModel | null;
  sun?: SunDeposit | null;
  error?: string;
  /** Rechenzeit Modell bzw. Sonne, ms */
  modelMs: number;
  sunMs: number;
}

export interface RadiationCache {
  key: string;
  model: RadiationModel | null;
}

export function handleRadiationRequest(cache: RadiationCache, r: RadiationRequest): RadiationResponse {
  const out: RadiationResponse = { id: r.id, key: r.key, modelMs: 0, sunMs: 0 };
  try {
    if (r.key !== cache.key) {
      const t0 = performance.now();
      cache.model = buildRadiationModel(r.doc, { patchCells: r.patchCells, rays: r.rays });
      cache.key = r.key;
      out.model = cache.model;
      out.modelMs = performance.now() - t0;
    }
    if (r.sunBeta !== null && cache.model) {
      const t1 = performance.now();
      out.sun = sunDeposit(r.doc, cache.model, r.sunBeta);
      out.sunMs = performance.now() - t1;
    }
  } catch (e) {
    cache.key = "";
    cache.model = null;
    out.model = null;
    out.error = (e as Error).message;
  }
  return out;
}
