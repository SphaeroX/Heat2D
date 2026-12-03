// Rechenkern des CPU-Modus (Task_12): Szene → CPU-Rasterung (f64) → Referenzlöser (RKL2/BE/MGPCG) mit
// Sensoren, Energiebilanz, Feldstatistik und Wärmestrompfeilen. Läuft einsträngig im Web Worker
// (`worker.ts`), ist aber DOM-frei und direkt testbar. Gleiches Verhalten wie `SimRuntime` mit dem
// GPU-Löser: Szenenänderung bei gleichem Gitter behält das Feld, Zeit/Schritte laufen über
// Problemwechsel weiter, „stationär lösen“ übernimmt das Ergebnis und führt die Zeit fort.

import { physicsUnchanged, sceneSensors } from "../../core/scene/sensors";
import type { SceneDocument } from "../../core/scene/types";
import type { ArrowWindow } from "../../render/scale";
import {
  combineSources,
  limitedStep,
  needsRadiationModel,
  radiationModelDoc,
  SUN_RECOMPUTE,
  splitToLimit,
  sunFrameLimit,
  sunNow,
  ThermostatBank,
  timeLimitTolerance,
} from "../dynamics";
import { type AccuracyMode, MODES, type ModeConfig } from "../modes";
import { radiationKey } from "../radiation/client";
import {
  buildRadiationModel,
  RADIATION_MODES,
  type RadiationModel,
  radiationDtLimitAt,
  radiationSources,
  sceneMaxTemperature,
} from "../radiation/model";
import type { HeaterReport } from "../raster/assemble";
import { CpuRasterBackend, SceneCompiler } from "../raster/compiler";
import { RefHeatSolver } from "../ref-solver";
import { compileSensors, evaluateSensorsCpu, fluxSampler, type SensorSpec } from "../sensors/program";
import type { EnergyReport, SteadyResult, StepPlan } from "../solver";
import { type SunDeposit, sunDeposit } from "../sun/beam";
import { THERMOSTAT_FRAME_DT } from "../thermostat";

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
  /** Flächenstrahlung (Task_16), null ohne Strahlung */
  radiation: {
    patches: number;
    exterior: number;
    viewFactorMs: number;
    frameDtLimit: number;
    error: string | null;
  } | null;
  /** Sonne (Task_17): Profilwinkel, G₂D; null ohne Sonne */
  sun: { beta: number; irradiance: number; ready: boolean } | null;
  /** Stellgrößen der Thermostate (Task_17) */
  thermostats: { shape: string; sensor: string; output: number }[];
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
  /** Flächenstrahlung (Task_16): Modell der Szene, Radiosität des letzten Bilds (Warmstart) */
  private rad: {
    key: string;
    model: RadiationModel | null;
    J: Float64Array | undefined;
    ms: number;
    error: string | null;
    dtLimit: number;
  } | null = null;
  private rhoCp: Float64Array | null = null;
  /** Sonne (Task_17): Deposition je 1 W/m² */
  private sun: SunDeposit | null = null;
  /** Thermostate (Task_17) */
  private readonly bank = new ThermostatBank();
  private heaterCells: Int32Array | null = null;
  private qV: Float64Array | null = null;
  private ctlTime = Number.NaN;
  private lastSensors: Float64Array | null = null;
  /** Zeitgrenze des Planers (Task_18): simulierte Zeit, über die nicht hinausgerechnet wird */
  private timeLimit = Number.POSITIVE_INFINITY;

  /** Zeitgrenze setzen (∞ = keine); der letzte Schritt vor der Grenze wird verkürzt. */
  setTimeLimit(t: number): void {
    this.timeLimit = Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
  }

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
    this.rhoCp = r.problem.rhoCp;
    this.bank.sync(doc);
    this.heaterCells = r.heaterCells;
    const V = r.problem.grid.dx * r.problem.grid.dy;
    this.qV = Float64Array.from(r.problem.q, (v) => v * V);
    this.updateRadiation(doc);
    // der Compiler hält T₀ bei Teiländerungen an Ort und Stelle aktuell
    this.T0 = r.T0;
    this.heaters = r.heaters;
    this.backup = null;
    if (reset) this.reset();
    return { grid: { nx, ny }, heaters: this.heaters, physicsChanged: true };
  }

  /** Strahlungsmodell neu aufbauen, wenn sich Geometrie, Materialien, Ränder, Gitter oder Modus ändern. */
  private updateRadiation(doc: SceneDocument): void {
    const mdoc = needsRadiationModel(doc) ? radiationModelDoc(doc) : null;
    const key = mdoc ? radiationKey(mdoc, this.modeCfg.mode) : "";
    if (!key || !mdoc) {
      this.rad = null;
      this.sun = null;
      if (!this.bank.active) this.solver?.setRadiationSources(null);
      return;
    }
    if (this.rad?.key === key) return;
    this.sun = null;
    const t0 = performance.now();
    let model: RadiationModel | null = null;
    let error: string | null = null;
    try {
      model = buildRadiationModel(mdoc, RADIATION_MODES[this.modeCfg.mode]);
    } catch (e) {
      error = (e as Error).message;
    }
    const dtLimit =
      model && this.rhoCp
        ? radiationDtLimitAt(model, this.rhoCp, sceneMaxTemperature(doc) * 1.1)
        : Number.POSITIVE_INFINITY;
    this.rad = { key, model, J: undefined, ms: performance.now() - t0, error, dtLimit };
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
    if (this.applied) this.updateRadiation(this.applied);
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
    this.bank.reset();
    this.ctlTime = Number.NaN;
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
    const doc = this.applied;
    const time = this.timeBase + s.time;
    const sunState = doc ? sunNow(doc, time) : null;
    const held = !(this.timeLimit - time > timeLimitTolerance(this.timeLimit));
    if (req.steps > 0 && !held) {
      let steps = req.steps;
      const rad = this.rad;
      const m = rad?.model;
      const n = s.grid.nx * s.grid.ny;
      const modelOk = !!(rad && m && m.nx === s.grid.nx && m.ny === s.grid.ny);
      const longwave = modelOk && !!doc?.radiation;
      let lim = longwave && rad ? rad.dtLimit : Number.POSITIVE_INFINITY;
      if (this.bank.active) lim = Math.min(lim, THERMOSTAT_FRAME_DT);
      if (doc) lim = Math.min(lim, sunFrameLimit(doc, this.modeCfg.mode));
      // Grenze kürzt auch den einzelnen Schritt (lange RKL2-Superschritte grober Gitter)
      const want = limitedStep(s.dtPos * this.modeCfg.stepFactor, lim);
      if (s.plan?.dt !== want) s.setTimeStep(want);
      const dt = s.plan?.dt ?? 0;
      if (dt > 0 && Number.isFinite(lim)) steps = Math.max(1, Math.min(steps, Math.floor(lim / dt + 1e-9)));
      // Strahlung (Task_16): Quellen am Bildanfang
      let radSrc: ReturnType<typeof radiationSources> | null = null;
      if (longwave && rad && m) {
        radSrc = radiationSources(m, s.field, {
          ...(rad.J ? { J0: rad.J } : {}),
          sweeps: RADIATION_MODES[this.modeCfg.mode].sweeps,
        });
        rad.J = radSrc.J;
      }
      // Sonne (Task_17): Deposition bei Änderung des Profilwinkels neu
      if (doc?.sun && modelOk && m && sunState) {
        if (!this.sun || !(Math.abs(this.sun.beta - sunState.beta) < SUN_RECOMPUTE[this.modeCfg.mode]))
          this.sun = sunDeposit(radiationModelDoc(doc), m, sunState.beta);
      }
      // Thermostate (Task_17): mit den Sensorwerten des letzten Bilds abtasten
      if (this.bank.active && doc) {
        const h = Number.isFinite(this.ctlTime) ? Math.max(0, time - this.ctlTime) : 0;
        this.ctlTime = time;
        const ids = sceneSensors(doc).map((x) => x.id);
        const vals = this.lastSensors;
        this.bank.update((id) => {
          const k = ids.indexOf(id);
          return vals && k >= 0 ? (vals[k] as number) : undefined;
        }, h);
      }
      const dynamic = !!radSrc || !!(doc?.sun && this.sun) || this.bank.active;
      if (dynamic) {
        const c = combineSources(n, {
          radiation: radSrc,
          sun: doc?.sun && this.sun && sunState ? { S: this.sun.S, irradiance: sunState.irradiance } : null,
          heaters:
            this.bank.active && this.heaterCells && this.qV
              ? { cells: this.heaterCells, qV: this.qV, u: this.bank.outputs }
              : null,
          T: s.field,
        });
        s.setRadiationSources(c);
      } else s.setRadiationSources(null);
      // Zeitgrenze (Task_18): volle Schritte bis zur Grenze, dann ein verkürzter Schritt genau bis dorthin
      const split = splitToLimit(time, this.timeLimit, dt, steps);
      if (split.full > 0) s.step(split.full);
      const rest = this.timeLimit - (this.timeBase + s.time);
      if (split.full < steps && rest > timeLimitTolerance(this.timeLimit)) {
        s.setTimeStep(rest);
        s.step(1);
      }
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
    const sensors = this.sensorValues(s);
    this.lastSensors = sensors;
    return {
      nx,
      ny,
      tRef: s.tRef,
      theta,
      time: this.timeBase + s.time,
      stepCount: this.stepBase + s.stepCount,
      plan: s.plan,
      energy: await s.readEnergy(),
      sensors,
      field: { minK, maxK, qMax },
      arrows,
      computeMs,
      radiation:
        this.rad && doc?.radiation
          ? {
              patches: this.rad.model?.patches.length ?? 0,
              exterior: this.rad.model?.exterior.length ?? 0,
              viewFactorMs: this.rad.ms,
              frameDtLimit: this.rad.dtLimit,
              error: this.rad.error,
            }
          : null,
      sun: sunState ? { ...sunState, ready: !!this.sun } : null,
      thermostats: this.bank.controlled.map((c) => ({
        shape: this.heaters[c.index]?.id ?? "",
        sensor: c.sensor,
        output: this.bank.outputs[c.index] as number,
      })),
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
