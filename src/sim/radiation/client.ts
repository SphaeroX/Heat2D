// Zugang zum Sichtfaktor-Worker (Task_16): immer nur der neueste Auftrag zählt (beim Ziehen entstehen viele
// Zwischenstände); ohne Worker-Unterstützung wird synchron gerechnet.

import type { SceneDocument } from "../../core/scene/types";
import type { AccuracyMode } from "../modes";
import { buildRadiationModel, RADIATION_MODES, type RadiationModel } from "./model";
import type { RadiationRequest, RadiationResponse } from "./worker";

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
    doc.shapes.map((s) => [s.geometry, s.transform, s.material]),
  ]);
}

export class RadiationClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private inflight: number | null = null;
  private queued: { doc: SceneDocument; mode: AccuracyMode; key: string } | null = null;
  private readonly keys = new Map<number, string>();
  private destroyed = false;

  constructor(
    private readonly onModel: (model: RadiationModel | null, key: string, ms: number, error?: string) => void,
  ) {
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

  /** Neues Modell anfordern; ein laufender Auftrag läuft zu Ende, danach nur der neueste wartende. */
  request(doc: SceneDocument, mode: AccuracyMode, key: string): void {
    if (this.destroyed) return;
    if (this.inflight !== null) {
      this.queued = { doc, mode, key };
      return;
    }
    const cfg = RADIATION_MODES[mode];
    if (!this.worker) {
      const t0 = performance.now();
      try {
        const m = buildRadiationModel(doc, cfg);
        this.onModel(m, key, performance.now() - t0);
      } catch (e) {
        this.onModel(null, key, performance.now() - t0, (e as Error).message);
      }
      return;
    }
    const id = this.nextId++;
    this.inflight = id;
    this.keys.set(id, key);
    const msg: RadiationRequest = { id, doc, patchCells: cfg.patchCells, rays: cfg.rays };
    this.worker.postMessage(msg);
  }

  private receive(r: RadiationResponse): void {
    if (this.destroyed) return;
    const key = this.keys.get(r.id) ?? "";
    this.keys.delete(r.id);
    if (this.inflight === r.id) this.inflight = null;
    this.onModel(r.model, key, r.ms, r.error);
    const q = this.queued;
    this.queued = null;
    if (q) this.request(q.doc, q.mode, q.key);
  }

  destroy(): void {
    this.destroyed = true;
    this.worker?.terminate();
    this.worker = null;
  }
}
