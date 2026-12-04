// Zugang zum Strahlungs-Worker (Task_16/17): immer nur der neueste Auftrag zählt (beim Ziehen entstehen viele
// Zwischenstände); ohne Worker-Unterstützung wird synchron gerechnet.

import type { SceneDocument } from "../../core/scene/types";
import type { AccuracyMode } from "../modes";
import { RADIATION_MODES } from "./model";
import {
  handleRadiationRequest,
  type RadiationCache,
  type RadiationRequest,
  type RadiationResponse,
} from "./protocol";

/** Schlüssel der strahlungsrelevanten Teile einer Szene (Geometrie, Materialien, Ränder, Gitter, Modus). */
export function radiationKey(doc: SceneDocument, mode: AccuracyMode): string {
  if (!doc.radiation) return "";
  return JSON.stringify([
    mode,
    doc.domain,
    doc.grid,
    doc.initialTemperature,
    doc.background,
    doc.materials,
    doc.radiation,
    doc.shapes.map((s) => [s.geometry, s.transform, s.material, s.container ?? null]),
  ]);
}

/**
 * Schlüssel der Sonnenfunktionen der Formen (Task_40: Heliostat, Photovoltaik) und der Verschatter (Task_41,
 * Ausgangslage). Ändern sie sich, wird nur die
 * Sonnenablage neu gerechnet, das Strahlungsmodell (Sichtfaktoren) bleibt.
 */
export function sunExtrasKey(doc: SceneDocument): string {
  return JSON.stringify([
    doc.shapes.map((s) => [s.heliostat ?? null, s.photovoltaic ?? null]),
    doc.sunShades ?? null,
  ]);
}

export class RadiationClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private inflight: number | null = null;
  private queued: Omit<RadiationRequest, "id"> | null = null;
  private readonly cache: RadiationCache = { key: "", model: null };
  private destroyed = false;

  constructor(private readonly onResponse: (r: RadiationResponse) => void) {
    try {
      this.worker = new Worker(new URL("./worker.ts", import.meta.url), {
        type: "module",
        name: "heat2d-radiation",
      });
      this.worker.onmessage = (e: MessageEvent<RadiationResponse>) => this.receive(e.data);
    } catch {
      this.worker = null;
    }
  }

  /** Modell (bei neuem Schlüssel) und Sonnen-Deposition für `sunBeta` anfordern. */
  request(doc: SceneDocument, mode: AccuracyMode, key: string, sunBeta: number | null): void {
    if (this.destroyed) return;
    const cfg = RADIATION_MODES[mode];
    this.send({ key, doc, patchCells: cfg.patchCells, rays: cfg.rays, sunBeta });
  }

  private send(req: Omit<RadiationRequest, "id">): void {
    if (this.inflight !== null) {
      this.queued = req;
      return;
    }
    const id = this.nextId++;
    if (!this.worker) {
      this.onResponse(handleRadiationRequest(this.cache, { ...req, id }));
      return;
    }
    this.inflight = id;
    this.worker.postMessage({ ...req, id } satisfies RadiationRequest);
  }

  get busy(): boolean {
    return this.inflight !== null;
  }

  private receive(r: RadiationResponse): void {
    if (this.destroyed) return;
    if (this.inflight === r.id) this.inflight = null;
    this.onResponse(r);
    const q = this.queued;
    this.queued = null;
    if (q) this.send(q);
  }

  destroy(): void {
    this.destroyed = true;
    this.worker?.terminate();
    this.worker = null;
  }
}
