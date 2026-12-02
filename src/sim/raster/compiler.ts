// Szene → Leitungsproblem mit Änderungserkennung: hält die gerasterten Felder und rastert nach einer
// Dokumentänderung nur den betroffenen Bereich neu (CPU-Referenz oder GPU-Kernel als Backend).

import type { SceneDocument } from "../../core/scene/types";
import type { Grid } from "../ref/problem";
import { type AssembledScene, assembleProblem } from "./assemble";
import { allocateFields, type CellRegion, fullRegion, type RasterFields } from "./fields";
import { DEFAULT_SUBSAMPLES, rasterizeCpu } from "./raster-cpu";
import { changedRegion } from "./region";
import { compileShapes, type RasterScene } from "./shapes";

export interface RasterBackend {
  /** Rastert `region` in `out` (übrige Zellen bleiben unverändert). */
  rasterize(scene: RasterScene, grid: Grid, region: CellRegion, out: RasterFields): Promise<void>;
}

export class CpuRasterBackend implements RasterBackend {
  constructor(private readonly subsamples = DEFAULT_SUBSAMPLES) {}
  async rasterize(scene: RasterScene, grid: Grid, region: CellRegion, out: RasterFields): Promise<void> {
    rasterizeCpu(scene, grid, out, region, this.subsamples);
  }
}

export interface CompiledScene extends AssembledScene {
  doc: SceneDocument;
  /** neu gerasterter Bereich dieses Aufrufs */
  region: CellRegion | "full" | null;
}

export function sceneGrid(doc: SceneDocument): Grid {
  return {
    nx: doc.grid.nx,
    ny: doc.grid.ny,
    dx: doc.domain.width / doc.grid.nx,
    dy: doc.domain.height / doc.grid.ny,
  };
}

export class SceneCompiler {
  private doc: SceneDocument | null = null;
  private _fields: RasterFields | null = null;
  /** stabile Slots der Wärmequellen (ID → Slot), damit Felder außerhalb des Änderungsbereichs gültig bleiben */
  readonly heaterSlots = new Map<string, number>();
  private nextSlot = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly backend: RasterBackend) {}

  get fields(): RasterFields | null {
    return this._fields;
  }

  /** Erzwingt beim nächsten `compile` eine vollständige Rasterung (z. B. nach Geräteverlust). */
  invalidate(): void {
    this.doc = null;
  }

  /** Aufrufe werden nacheinander abgearbeitet (Reihenfolge bleibt erhalten). */
  compile(doc: SceneDocument): Promise<CompiledScene> {
    const run = this.queue.then(() => this.run(doc));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async run(doc: SceneDocument): Promise<CompiledScene> {
    let region = changedRegion(this.doc, doc);
    const grid = sceneGrid(doc);
    if (region === "full" || !this._fields) {
      region = "full";
      this._fields = allocateFields(grid);
    }
    this.updateSlots(doc);
    if (region) {
      const r = region === "full" ? fullRegion(grid) : region;
      // bei Fehler (z. B. Geräteverlust) beim nächsten Mal vollständig rastern
      this.doc = null;
      await this.backend.rasterize(compileShapes(doc, this.heaterSlots), grid, r, this._fields);
    }
    this.doc = doc;
    return { ...assembleProblem(doc, this._fields, this.heaterSlots), doc, region };
  }

  private updateSlots(doc: SceneDocument): void {
    const heaters = new Set(doc.shapes.filter((s) => s.role.kind === "heater").map((s) => s.id));
    for (const id of [...this.heaterSlots.keys()]) if (!heaters.has(id)) this.heaterSlots.delete(id);
    for (const id of heaters) if (!this.heaterSlots.has(id)) this.heaterSlots.set(id, this.nextSlot++);
  }
}
