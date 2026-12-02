// Rechenkern des CPU-Modus (Task_12): Szene → CPU-Rasterung (f64) → Referenzlöser (RKL2/BE/MGPCG) mit
// Sensoren, Energiebilanz, Feldstatistik und Wärmestrompfeilen. Läuft einsträngig im Web Worker
// (`worker.ts`), ist aber DOM-frei und direkt testbar. Gleiches Verhalten wie `SimRuntime` mit dem
// GPU-Löser: Szenenänderung bei gleichem Gitter behält das Feld, Zeit/Schritte laufen über
// Problemwechsel weiter, „stationär lösen“ übernimmt das Ergebnis und führt die Zeit fort.

import { physicsUnchanged } from "../../core/scene/sensors";
import type { SceneDocument } from "../../core/scene/types";
import type { ArrowWindow } from "../../render/scale";
import { type AccuracyMode, MODES, type ModeConfig } from "../modes";
import type { HeaterReport } from "../raster/assemble";
import { CpuRasterBackend, SceneCompiler } from "../raster/compiler";
import { RefHeatSolver } from "../ref-solver";
import { compileSensors, evaluateSensorsCpu, fluxSampler, type SensorSpec } from "../sensors/program";
import type { EnergyReport, SteadyResult, StepPlan } from "../solver";

export interface FrameRequest {
  /** so viele (Super-)Schritte vor der Auswertung rechnen */
  steps: number;
  /** sichtbarer Pfeilausschnitt (null = keine Pfeile) */
  arrows: ArrowWindow | null;
}

export interface CpuFrame {
  nx: number;
  ny: number;
  /** Bezugstemperatur, K */
  tRef: number;
  /** Feld in Differenzform θ = T − T_ref (K), zeilenweise j·nx + i, j = 0 unten */
  theta: Float32Array<ArrayBuffer>;
  /** simulierte Zeit seit dem letzten Reset bzw. Gitterwechsel, s */
  time: number;
  stepCount: number;
  plan: StepPlan | null;
  energy: EnergyReport | null;
  /** Werte des Sensorprogramms (Reihenfolge wie `setProbe`; K bzw. W/m) */
  sensors: Float64Array<ArrayBuffer>;
  /** Min/Max in K, größter Pfeilbetrag in W/m² (NaN ohne Pfeile) */
  field: { minK: number; maxK: number; qMax: number };
  /** je Pfeil (x, y, q_x, q_y), x/y in Zellkoordinaten; null ohne Pfeile */
  arrows: Float32Array<ArrayBuffer> | null;
  /** Rechenzeit der Schritte dieses Bildes, ms */
  computeMs: number;
}

export interface SceneInfo {
  grid: { nx: number; ny: number };
  heaters: HeaterReport[];
  /** false, wenn sich nur Sensoren/Name/Tiefe geändert haben (keine Rasterung, Bilanz läuft weiter) */
  physicsChanged: boolean;
}

export class CpuEngine {
  private readonly compiler = new SceneCompiler(new CpuRasterBackend());
  private solver: RefHeatSolver | null = null;
  private applied: SceneDocument | null = null;
  private T0: Float64Array | null = null;
  private heaters: HeaterReport[] = [];
  private modeCfg: ModeConfig = MODES.interactive;
  private specs: readonly SensorSpec[] = [];
  private probeKey = "";
  private program: ReturnType<typeof compileSensors> | null = null;
  /** Zeit/Schritte vor dem letzten Problemwechsel (der Löser zählt ab jedem setProblem neu) */
  private timeBase = 0;
  private stepBase = 0;
  private backup: { T: Float64Array; time: number; steps: number } | null = null;

  /** Übernimmt eine Szene; `reset` = Anfangsfeld und t = 0 (Laden), sonst bleibt das Feld bei gleichem Gitter. */
  async setScene(doc: SceneDocument, reset: boolean): Promise<SceneInfo> {
    const prev = this.applied;
    if (prev && this.solver && physicsUnchanged(prev, doc)) {
      this.applied = doc;
      if (reset) this.reset();
      return { grid: this.gridSize(), heaters: this.heaters, physicsChanged: false };
    }
    const r = await this.compiler.compile(doc);
    this.applied = doc;
    const { nx, ny } = r.problem.grid;
    const s = this.solver;
    if (s && s.grid.nx === nx && s.grid.ny === ny && s.tRef === r.tRef) {
      this.timeBase += s.time;
      this.stepBase += s.stepCount;
      s.setProblem(r.problem);
    } else {
      this.timeBase = 0;
      this.stepBase = 0;
      const solver = new RefHeatSolver(r.problem, { tRef: r.tRef });
      solver.setTemperature(r.T0);
      this.solver = solver;
      this.probeKey = "";
    }
    this.applyMode();
    // der Compiler hält T₀ bei Teiländerungen an Ort und Stelle aktuell
    this.T0 = r.T0;
    this.heaters = r.heaters;
    this.backup = null;
    if (reset) this.reset();
    return { grid: { nx, ny }, heaters: this.heaters, physicsChanged: true };
  }

  private gridSize(): { nx: number; ny: number } {
    const g = this.solver?.grid;
    return { nx: g?.nx ?? 0, ny: g?.ny ?? 0 };
  }

  private applyMode(): void {
    const s = this.solver;
    if (!s) return;
    s.setLinearTolerance(this.modeCfg.linearTol);
    s.setTimeStep(s.dtPos * this.modeCfg.stepFactor);
  }

  /** Genauigkeitsmodus (Teilschritt und Löser-Toleranz wie im GPU-Modus, `src/sim/modes.ts`). */
  setMode(mode: AccuracyMode): void {
    this.modeCfg = MODES[mode];
    this.applyMode();
  }

  /** Sensorprogramm (Szenensensoren und Hilfsfühler, z. B. „T unter dem Zeiger“) in Weltkoordinaten. */
  setProbe(specs: readonly SensorSpec[]): void {
    this.specs = specs;
    this.probeKey = "";
  }

  /** „Reset auf t = 0“: Anfangsfeld der aktuellen Szene. */
  reset(): void {
    if (!this.solver || !this.T0) return;
    this.solver.setTemperature(this.T0);
    this.timeBase = 0;
    this.stepBase = 0;
    this.backup = null;
  }

  private sensorValues(s: RefHeatSolver): Float64Array<ArrayBuffer> {
    const key = `${JSON.stringify(this.specs)}|${s.grid.nx}x${s.grid.ny}`;
    if (key !== this.probeKey || !this.program) {
      this.probeKey = key;
      this.program = compileSensors(this.specs, s.grid);
    }
    return evaluateSensorsCpu(this.program, s.coefficients, s.field) as Float64Array<ArrayBuffer>;
  }

  /** Rechnet `steps` Schritte und liefert den Zustand danach (null ohne Szene). */
  async frame(req: FrameRequest): Promise<CpuFrame | null> {
    const s = this.solver;
    if (!s) return null;
    const t0 = performance.now();
    if (req.steps > 0) {
      s.step(req.steps);
      this.backup = null;
    }
    const computeMs = performance.now() - t0;
    const T = s.field;
    const { nx, ny } = s.grid;
    const theta = new Float32Array(T.length);
    let minK = Number.POSITIVE_INFINITY;
    let maxK = Number.NEGATIVE_INFINITY;
    for (let p = 0; p < T.length; p++) {
      const v = T[p] as number;
      theta[p] = v - s.tRef;
      if (v < minK) minK = v;
      if (v > maxK) maxK = v;
    }
    let arrows: Float32Array<ArrayBuffer> | null = null;
    let qMax = Number.NaN;
    const w = req.arrows;
    if (w && w.na > 0 && w.nb > 0) {
      const { qxAt, qyAt } = fluxSampler(s.coefficients, T);
      arrows = new Float32Array(4 * w.na * w.nb);
      qMax = 0;
      for (let k = 0; k < w.na * w.nb; k++) {
        const x = (w.a0 + (k % w.na) + 0.5) * w.s;
        const y = (w.b0 + Math.floor(k / w.na) + 0.5) * w.s;
        const inside = x < nx && y < ny;
        const qx = inside ? qxAt(x, y) : 0;
        const qy = inside ? qyAt(x, y) : 0;
        arrows.set([x, y, qx, qy], 4 * k);
        qMax = Math.max(qMax, Math.hypot(qx, qy));
      }
    }
    return {
      nx,
      ny,
      tRef: s.tRef,
      theta,
      time: this.timeBase + s.time,
      stepCount: this.stepBase + s.stepCount,
      plan: s.plan,
      energy: await s.readEnergy(),
      sensors: this.sensorValues(s),
      field: { minK, maxK, qMax },
      arrows,
      computeMs,
    };
  }

  /**
   * „Stationär lösen“ (f64-MGPCG) ab dem aktuellen Feld; bei Konvergenz übernommen, die simulierte Zeit
   * läuft weiter, die Bilanz beginnt neu. Der Zustand davor bleibt bis zum nächsten Schritt für
   * `restoreBeforeSteady` erhalten (Abbruch, der den Worker erst nach dem Lösen erreicht).
   * Wirft SingularProblemError ohne Verankerung.
   */
  async solveSteady(opts: {
    tol?: number;
    onProgress?: (fraction: number, eta: number) => void;
  }): Promise<SteadyResult> {
    const s = this.solver;
    if (!s) throw new Error("Keine Szene geladen");
    const before = {
      T: Float64Array.from(s.field),
      time: this.timeBase + s.time,
      steps: this.stepBase + s.stepCount,
    };
    const t = s.time;
    const n = s.stepCount;
    const r = await s.solveSteady({ tol: opts.tol ?? this.modeCfg.linearTol, onProgress: opts.onProgress });
    if (r.converged) {
      this.timeBase += t;
      this.stepBase += n;
      this.backup = before;
    }
    return r;
  }

  /** Macht das letzte „stationär lösen“ rückgängig (Feld, Zeit; die Bilanz beginnt neu). */
  restoreBeforeSteady(): void {
    const b = this.backup;
    const s = this.solver;
    if (!b || !s) return;
    s.setTemperature(b.T);
    this.timeBase = b.time;
    this.stepBase = b.steps;
    this.backup = null;
  }
}
