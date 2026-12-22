// Rechenkern des CPU-Modus (Task_12): Szene → CPU-Rasterung (f64) → Referenzlöser (RKL2/BE/MGPCG) mit
// Sensoren, Energiebilanz, Feldstatistik und Wärmestrompfeilen. Läuft einsträngig im Web Worker
// (`worker.ts`), ist aber DOM-frei und direkt testbar. Gleiches Verhalten wie `SimRuntime` mit dem
// GPU-Löser: Szenenänderung bei gleichem Gitter behält das Feld, Zeit/Schritte laufen über
// Problemwechsel weiter, „stationär lösen“ übernimmt das Ergebnis und führt die Zeit fort.

import { physicsUnchanged, sceneSensors } from "../../core/scene/sensors";
import { shadesAt } from "../../core/scene/shades";
import type { SceneDocument } from "../../core/scene/types";
import type { ArrowWindow } from "../../render/scale";
import type { HeatBrush, ThermostatBankState } from "../dynamics";
import {
  brushSources,
  combineSources,
  heaterModulation,
  limitedStep,
  needsRadiationModel,
  radiationModelDoc,
  SUN_RECOMPUTE,
  shadeStateKey,
  splitToLimit,
  steadyBlocked,
  sunFrameLimit,
  sunNow,
  ThermostatBank,
  timeLimitTolerance,
} from "../dynamics";
import { type FixedScheduleMap, fixedScheduleMap, fixedScheduleValues } from "../fixed-schedule";
import { blockMean, FrameJournal, type HistoryThumb } from "../history/journal";
import { emptyHistoryInfo, type HistoryEntryInfo, type HistoryInfo, HistoryRing } from "../history/ring";
import { type AccuracyMode, MODES, type ModeConfig } from "../modes";
import { type ParticleEnergy, ParticleRunner, type ParticleView } from "../particles/runner";
import { radiationKey, sunExtrasKey } from "../radiation/client";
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
import { RefHeatSolver, type RefSolverState } from "../ref-solver";
import {
  compileSensors,
  evaluateSensorsCpu,
  fluxSampler,
  type SensorSpec,
  type SensorValues,
} from "../sensors/program";
import type { EnergyReport, SteadyResult, StepPlan } from "../solver";
import { type SunDeposit, sunDeposit } from "../sun/beam";
import { THERMOSTAT_FRAME_DT } from "../thermostat";

/** „Stationär lösen“ mit Thermistor (Task_35): Abbruch bei max|ΔT| ≤ 10⁻⁶ · Spanne, höchstens 30 Durchgänge. */
export const STEADY_PICARD_TOL = 1e-6;
export const STEADY_PICARD_MAX = 30;

/** Vollzustand des CPU-Rechenkerns für den Verlauf (Task_26); bleibt im Worker. */
export interface CpuHistoryState {
  solver: RefSolverState;
  timeBase: number;
  stepBase: number;
  J: Float64Array | undefined;
  sun: SunDeposit | null;
  bank: ThermostatBankState;
  ctlTime: number;
  lastSensors: Float64Array | null;
  meta: { time: number; stepCount: number; jump?: "steady" };
  /** Szene des Eintrags und ihre Nummer (Task_43, Szenenstände) */
  doc?: SceneDocument | null;
  scene?: number;
}

/** Journal-Bild des CPU-Rechenkerns (Task_43): Eingaben des Bilds für die exakte Neuberechnung */
interface CpuJournalFrame {
  time: number;
  stepCount: number;
  steps: number;
  brush: HeatBrush | null;
  limit: number;
}

export interface FrameRequest {
  /** so viele (Super-)Schritte vor der Auswertung rechnen */
  steps: number;
  /** sichtbarer Pfeilausschnitt (null = keine Pfeile) */
  arrows: ArrowWindow | null;
  /** Wärmetropfer für die Schritte dieses Bilds (Task_35); fehlt/null = keiner */
  brush?: HeatBrush | null;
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
  /** Anteile der Wärmestromsensoren (je Sensor Leitung, Enthalpiestrom, Strahlung in W/m, sonst NaN; Task_37) */
  sensorParts?: Float64Array<ArrayBuffer>;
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
  /** Sonne (Task_17): Profilwinkel, G₂D; null ohne Sonne. `electric`: Photovoltaik, W/m (Task_40) */
  sun: { beta: number; irradiance: number; ready: boolean; electric?: number } | null;
  /** Stellgrößen der Thermostate (Task_17) */
  thermostats: { shape: string; sensor: string; output: number }[];
  /** Partikel (Task_38): IDs und je Partikel x, y, vx, vy, d, Art; fehlt ohne Partikel */
  particles?: ParticleView;
  /** Energiestand der Partikel (Task_39), J/m; fehlt ohne Partikel */
  particleEnergy?: ParticleEnergy;
}

export interface SceneInfo {
  grid: { nx: number; ny: number };
  heaters: HeaterReport[];
  /** false, wenn sich nur Sensoren/Name/Tiefe geändert haben (keine Rasterung, Bilanz läuft weiter) */
  physicsChanged: boolean;
  /** Nummer des Szenenstands (Task_43): steigt mit jeder physikalisch wirksamen Änderung */
  scene: number;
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
  private programModel: RadiationModel | null = null;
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
  /** Schlüssel der Sonnenfunktionen der Formen (Task_40) */
  private sunKey = "";
  /** Lageschlüssel der bewegten Verschatter der letzten Ablage (Task_41) */
  private sunShadeKey = "";
  /** Thermostate (Task_17) */
  private readonly bank = new ThermostatBank();
  /** Partikel (Task_38), f64 auf der CPU */
  private readonly particles = new ParticleRunner();
  private heaterCells: Int32Array | null = null;
  private qV: Float64Array | null = null;
  /** Zeitprofile fester Temperaturen (Task_35) */
  private fixedSched: FixedScheduleMap | null = null;
  private ctlTime = Number.NaN;
  private lastSensors: Float64Array | null = null;
  /** Zeitgrenze des Planers (Task_18): simulierte Zeit, über die nicht hinausgerechnet wird */
  private timeLimit = Number.POSITIVE_INFINITY;

  /** Verlauf (Task_26): Ring über dem Budget, Zustände je Platz */
  private hist: HistoryRing<{ time: number; stepCount: number; jump?: "steady" }> | null = null;
  private histStates = new Map<number, CpuHistoryState>();
  private histBudget = 0;
  /** Bild-Journal (Task_43): Bilder zwischen den Schlüsseln, Arbeitsplätze der Bisektion */
  private readonly journal = new FrameJournal<CpuJournalFrame, CpuHistoryState>();
  private replaying = false;
  /** Szenenstände (Task_43, Variante B): Bearbeiten leert den Verlauf nicht (Standard aus = Variante A) */
  private sceneStates = false;
  private sceneRev = 0;
  /** nachgerechnete Bilder des letzten `historyGoto` (Wartezeit-Messung) */
  historyStats = { replayed: 0 };

  /** Szenenstände ein (Variante B, Task_43) oder aus (Variante A: physikalische Änderung leert den Verlauf) */
  setSceneStates(on: boolean): void {
    this.sceneStates = on;
  }

  /** zuletzt übernommene Szene */
  /** ρc_p je Zelle der übernommenen Szene, J/(m³·K) (Ergebnisfeld „Energie“, Task_84); Kopie, null ohne Szene */
  rhoCpField(): Float64Array | null {
    return this.rhoCp ? this.rhoCp.slice() : null;
  }

  get appliedScene(): SceneDocument | null {
    return this.applied;
  }

  /** Speicherbudget des Verlaufs in Byte (0 = aus); leert den Verlauf. */
  setHistoryBudget(bytes: number): void {
    this.histBudget = Math.max(0, bytes);
    this.historyClear();
  }

  private ring(): HistoryRing<{ time: number; stepCount: number; jump?: "steady" }> | null {
    const s = this.solver;
    if (!s || this.histBudget <= 0) return null;
    const slot = 8 * s.grid.nx * s.grid.ny;
    if (!this.hist || this.hist.slotBytes !== slot || this.hist.budgetBytes !== this.histBudget) {
      this.hist = new HistoryRing(this.histBudget, slot);
      this.histStates.clear();
    }
    return this.hist;
  }

  historyInfo(): HistoryInfo {
    const r = this.ring();
    if (!r) return emptyHistoryInfo(this.histBudget, this.histBudget > 0 ? "unavailable" : "off");
    if (!r.supported) return emptyHistoryInfo(this.histBudget, "budget");
    const entries = r.entries.map(({ id, time, stepCount, jump }) => {
      const frames = this.journal.frames(id);
      const scene = this.histStates.get(id)?.scene;
      return {
        id,
        time,
        stepCount,
        ...(jump ? { jump } : {}),
        ...(frames.length > 0
          ? { frames: frames.map((f) => ({ time: f.time, stepCount: f.stepCount })) }
          : {}),
        ...(scene !== undefined ? { scene } : {}),
      };
    });
    return {
      supported: true,
      entries,
      cursor: null,
      head: entries.at(-1)?.id ?? null,
      span: r.span,
      usedBytes: r.usedBytes,
      budgetBytes: r.budgetBytes,
      interval: 0,
      slots: r.slots,
    };
  }

  private snapshot(jump?: "steady"): CpuHistoryState {
    const s = this.solver as RefHeatSolver;
    return {
      solver: s.captureState(),
      timeBase: this.timeBase,
      stepBase: this.stepBase,
      J: this.rad?.J ? Float64Array.from(this.rad.J) : undefined,
      sun: this.sun,
      bank: this.bank.capture(),
      ctlTime: this.ctlTime,
      lastSensors: this.lastSensors ? Float64Array.from(this.lastSensors) : null,
      doc: this.applied,
      scene: this.sceneRev,
      meta: {
        time: this.timeBase + s.time,
        stepCount: this.stepBase + s.stepCount,
        ...(jump ? { jump } : {}),
      },
    };
  }

  /** Aktuellen Zustand als neuen Eintrag sichern (überschreibt bei vollem Ring den ältesten). */
  historyCapture(jump?: "steady"): HistoryEntryInfo {
    const r = this.ring();
    if (!r?.supported || !this.solver) throw new Error("Verlauf nicht verfügbar");
    const st = this.snapshot(jump);
    const before = new Set(r.entries.map((e) => e.id));
    const e = r.push(st.meta);
    for (const id of before) if (!r.get(id)) this.histStates.delete(id);
    this.histStates.set(e.id, st);
    this.journal.startKey(e.id, st.meta);
    this.journal.retain(r.entries.map((x) => x.id));
    return {
      id: e.id,
      time: e.time,
      stepCount: e.stepCount,
      ...(jump ? { jump } : {}),
      scene: this.sceneRev,
    };
  }

  private apply(st: CpuHistoryState): void {
    const s = this.solver;
    if (!s) return;
    s.restoreState(st.solver);
    this.timeBase = st.timeBase;
    this.stepBase = st.stepBase;
    if (this.rad) this.rad.J = st.J ? Float64Array.from(st.J) : undefined;
    this.sun = st.sun;
    this.bank.restore(st.bank);
    this.ctlTime = st.ctlTime;
    this.lastSensors = st.lastSensors ? Float64Array.from(st.lastSensors) : null;
    this.backup = null;
  }

  /** Zustand eines Eintrags einsetzen (Spulen); null, wenn es ihn nicht gibt. */
  historyRestore(id: number): HistoryEntryInfo | null {
    const st = this.histStates.get(id);
    const e = this.hist?.get(id);
    if (!st || !e) return null;
    this.apply(st);
    this.journal.arrive(id, 0);
    return { id, time: e.time, stepCount: e.stepCount, ...(e.jump ? { jump: e.jump } : {}) };
  }

  /**
   * Bildposition (Eintrag `id`, Bild `k`; 0 = Schlüssel) exakt einsetzen (Task_43): Szene des Eintrags übernehmen
   * (Szenenstand), vom Schlüssel, einem Arbeitsplatz oder der aktuellen Position aus die Journal-Bilder
   * nachrechnen. null, wenn es die Position nicht gibt.
   */
  async historyGoto(id: number, k: number): Promise<(HistoryEntryInfo & { frame: number }) | null> {
    this.historyStats = { replayed: 0 };
    const st = this.histStates.get(id);
    const e = this.hist?.get(id);
    if (!st || !e || !this.journal.plan(id, k)) return null;
    if (st.doc && st.doc !== this.applied) {
      const keep = this.sceneStates;
      this.sceneStates = true;
      try {
        await this.setScene(st.doc, false);
      } finally {
        this.sceneStates = keep;
      }
      this.sceneRev = st.scene ?? this.sceneRev;
      if (this.histStates.get(id) !== st) return null;
    }
    const plan = this.journal.plan(id, k);
    if (!plan) return null;
    if (!plan.fromCurrent) this.apply(plan.state ?? st);
    const frames = this.journal.frames(id);
    const limit = this.timeLimit;
    this.replaying = true;
    try {
      for (let f = plan.start + 1; f <= k; f++) {
        const jf = frames[f - 1] as CpuJournalFrame;
        this.timeLimit = jf.limit;
        await this.frame({ steps: jf.steps, arrows: null, brush: jf.brush });
        this.historyStats.replayed++;
        if (plan.saves.includes(f)) this.journal.saveWork(id, f, this.snapshot());
      }
    } finally {
      this.replaying = false;
      this.timeLimit = limit;
    }
    this.journal.arrive(id, k);
    const at = k === 0 ? e : (frames[k - 1] as CpuJournalFrame);
    return {
      id,
      time: at.time,
      stepCount: at.stepCount,
      frame: k,
      ...(k === 0 && e.jump ? { jump: e.jump } : {}),
      ...(st.scene !== undefined ? { scene: st.scene } : {}),
    };
  }

  /** Vorschaubild eines Eintrags: Blockmittel der Temperatur, längere Seite ≤ `max` (null ohne Eintrag) */
  historyThumb(id: number, max = 64): HistoryThumb | null {
    const st = this.histStates.get(id);
    const g = this.solver?.grid;
    if (!st || !g || st.solver.T.length !== g.nx * g.ny) return null;
    return blockMean(st.solver.T, g.nx, g.ny, max);
  }

  /** Einträge nach `id` und Bilder nach `frame` verwerfen (Weiterrechnen ab einem früheren Zeitpunkt). */
  historyTruncate(id: number, frame = 0): void {
    if (!this.hist) return;
    this.hist.truncateAfter(id);
    for (const k of [...this.histStates.keys()]) if (k > id) this.histStates.delete(k);
    this.journal.truncate(id, frame);
  }

  historyClear(): void {
    this.hist?.clear();
    this.histStates.clear();
    this.journal.clear();
  }

  /** Zustand eines Eintrags (Tests: Übertragung in eine andere Instanz) */
  historyExport(id: number): CpuHistoryState {
    const st = this.histStates.get(id);
    if (!st) throw new Error(`kein Eintrag ${id}`);
    return st;
  }

  /** Zustand aus `historyExport` einsetzen (gleiche Szene) */
  historyImport(st: CpuHistoryState): void {
    this.apply(st);
  }

  /** Zeitgrenze setzen (∞ = keine); der letzte Schritt vor der Grenze wird verkürzt. */
  setTimeLimit(t: number): void {
    this.timeLimit = Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
  }

  /** Übernimmt eine Szene; `reset` = Anfangsfeld und t = 0 (Laden), sonst bleibt das Feld bei gleichem Gitter. */
  async setScene(doc: SceneDocument, reset: boolean): Promise<SceneInfo> {
    const prev = this.applied;
    this.particles.setScene(doc);
    if (prev && this.solver && physicsUnchanged(prev, doc)) {
      this.applied = doc;
      if (reset) this.reset();
      return { grid: this.gridSize(), heaters: this.heaters, physicsChanged: false, scene: this.sceneRev };
    }
    // Verlaufsgrenze (Task_26, Variante A): physikalisch wirksame Änderung leert den Verlauf. Szenenstände
    // (Task_43, Variante B): der Verlauf bleibt, nur ein neues Gitter (anderer Zustand) ist eine Grenze.
    if (!this.sceneStates) this.historyClear();
    else this.journal.breakChain();
    this.sceneRev++;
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
      this.historyClear();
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
    this.fixedSched = fixedScheduleMap(doc, r.problem.grid, r.problem.fixed, r.problem.fixedT);
    this.updateRadiation(doc);
    // der Compiler hält T₀ bei Teiländerungen an Ort und Stelle aktuell
    this.T0 = r.T0;
    this.heaters = r.heaters;
    this.backup = null;
    if (reset) this.reset();
    return { grid: { nx, ny }, heaters: this.heaters, physicsChanged: true, scene: this.sceneRev };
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
    // Task_40: Heliostat/Photovoltaik geändert → nur die Sonnenablage neu
    const sk = sunExtrasKey(doc);
    if (sk !== this.sunKey) {
      this.sunKey = sk;
      this.sun = null;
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
    this.historyClear();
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
    this.particles.reset();
    this.ctlTime = Number.NaN;
    this.lastSensors = null;
    this.historyClear();
  }

  private sensorValues(s: RefHeatSolver): SensorValues {
    // Strahlungsanteil der Wärmestromsensoren (Task_37) mit dem Modell der Flächenstrahlung
    const m = this.rad?.model ?? null;
    const model = this.applied?.radiation && m && m.nx === s.grid.nx && m.ny === s.grid.ny ? m : null;
    // Sensoren an Partikeln (Task_38) messen am aktuellen Ort des Partikels
    const specs = this.particles.active ? this.particles.attachSensors(this.specs) : this.specs;
    const key = `${JSON.stringify(specs)}|${s.grid.nx}x${s.grid.ny}`;
    if (key !== this.probeKey || !this.program || this.programModel !== model) {
      this.probeKey = key;
      this.programModel = model;
      this.program = compileSensors(specs, s.grid, model);
    }
    const J = model ? this.rad?.J : undefined;
    return evaluateSensorsCpu(this.program, s.coefficients, s.field, undefined, J ? { radiosity: J } : {});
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
      // Thermistor/Zeitprofil (Task_35): Modulation je Bild am Bildanfang, Bildgrenze wie Thermostate
      const mod = doc ? heaterModulation(doc, time) : null;
      const modActive = !!mod?.active;
      if (this.fixedSched)
        s.setFixedTemperatures(this.fixedSched.cells, fixedScheduleValues(this.fixedSched, time));
      if (this.bank.active || modActive || this.fixedSched) lim = Math.min(lim, THERMOSTAT_FRAME_DT);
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
        // Task_41: bewegte Verschatter → neu, sobald einer eine Zellweite weiter ist
        const shKey = shadeStateKey(doc, time);
        if (
          !this.sun ||
          shKey !== this.sunShadeKey ||
          !(Math.abs(this.sun.beta - sunState.beta) < SUN_RECOMPUTE[this.modeCfg.mode])
        ) {
          this.sun = sunDeposit(shadesAt(radiationModelDoc(doc), time), m, sunState.beta);
          this.sunShadeKey = shKey;
        }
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
      let brush = req.brush ? brushSources(s.grid, s.coefficients.fixed, req.brush) : null;
      let brushP = 0;
      if (brush) for (const v of brush) brushP += v;
      s.setBrushPower(brushP);
      // Zeitgrenze (Task_18): volle Schritte bis zur Grenze, dann ein verkürzter Schritt genau bis dorthin
      const split = splitToLimit(time, this.timeLimit, dt, steps);
      // Partikel (Task_39): gesammelte Wärme über die Dauer dieses Bilds einspeisen (Weg des Tropfers)
      const sink = this.particles.sink;
      const pp = sink?.power(
        split.full * dt + (split.full < steps ? Math.max(0, this.timeLimit - time - split.full * dt) : 0),
      );
      s.setParticlePower(pp?.heat ?? 0, pp?.mech ?? 0);
      if (pp) {
        if (brush) for (let p = 0; p < n; p++) brush[p] = (brush[p] as number) + (pp.cells[p] as number);
        else brush = pp.cells;
      }
      const t1 = s.time;
      const dynamic = !!radSrc || !!(doc?.sun && this.sun) || this.bank.active || modActive || !!brush;
      if (dynamic) {
        const c = combineSources(n, {
          radiation: radSrc,
          sun: doc?.sun && this.sun && sunState ? { S: this.sun.S, irradiance: sunState.irradiance } : null,
          heaters: this.heaterSources(mod),
          brush,
          T: s.field,
        });
        s.setRadiationSources(c);
      } else s.setRadiationSources(null);
      if (split.full > 0) s.step(split.full);
      const rest = this.timeLimit - (this.timeBase + s.time);
      if (split.full < steps && rest > timeLimitTolerance(this.timeLimit)) {
        s.setTimeStep(rest);
        s.step(1);
      }
      sink?.settle(s.time - t1);
      this.backup = null;
      // Bild-Journal (Task_43): Eingaben des Bilds; Partikel sind nicht Teil des Zustands → nicht nachrechenbar
      if (!this.replaying)
        this.journal.record(
          this.particles.active
            ? null
            : {
                time: this.timeBase + s.time,
                stepCount: this.stepBase + s.stepCount,
                steps: req.steps,
                brush: req.brush ?? null,
                limit: this.timeLimit,
              },
        );
    }
    // Partikel (Task_38): mit der simulierten Zeit mitführen (CPU-Modus ohne Strömung: Fluid ruht)
    if (this.particles.active) this.particles.setField(s.grid, s.field);
    this.particles.advanceTo(this.timeBase + s.time);
    const particles = this.particles.view();
    const particleEnergy = this.particles.energy();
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
    const sv = this.sensorValues(s);
    const sensors = Float64Array.from(sv);
    const sensorParts = sv.parts ? Float64Array.from(sv.parts) : undefined;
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
      ...(sensorParts ? { sensorParts } : {}),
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
      sun: sunState
        ? {
            ...sunState,
            ready: !!this.sun,
            ...(this.sun && this.sun.electric > 0
              ? { electric: this.sun.electric * sunState.irradiance }
              : {}),
          }
        : null,
      thermostats: this.bank.controlled.map((c) => ({
        shape: this.heaters[c.index]?.id ?? "",
        sensor: c.sensor,
        output: this.bank.outputs[c.index] as number,
      })),
      ...(particles ? { particles } : {}),
      ...(particleEnergy ? { particleEnergy } : {}),
    };
  }

  /** Wärmequellen für `combineSources`: Stellgrößen, Thermistor und Zeitprofil; null ohne Bedarf. */
  private heaterSources(mod: ReturnType<typeof heaterModulation> | null) {
    if (!this.heaterCells || !this.qV) return null;
    if (!this.bank.active && !mod?.active) return null;
    return {
      cells: this.heaterCells,
      qV: this.qV,
      u: this.bank.outputs,
      ...(mod?.active ? { alpha: mod.alpha, reference: mod.reference, scale: mod.scale } : {}),
    };
  }

  /**
   * „Stationär lösen“ rechnet nur Leitung (mit Thermistor/Zeitprofil): mit Strahlung, Sonne oder Thermostat
   * gesperrt wie auf der GPU (`SimRuntime.solveSteady`).
   */
  get steadyBlocked(): boolean {
    return !!this.applied && steadyBlocked(this.applied);
  }

  /**
   * „Stationär lösen“ (f64-MGPCG) ab dem aktuellen Feld; bei Konvergenz übernommen, die simulierte Zeit
   * läuft weiter, die Bilanz beginnt neu. Der Zustand davor bleibt bis zum nächsten Schritt für
   * `restoreBeforeSteady` erhalten (Abbruch, der den Worker erst nach dem Lösen erreicht).
   * Wirft SingularProblemError ohne Verankerung, einen Fehler mit Strahlung, Sonne oder Thermostat (`steadyBlocked`).
   */
  async solveSteady(opts: {
    tol?: number;
    onProgress?: (fraction: number, eta: number) => void;
  }): Promise<SteadyResult> {
    const s = this.solver;
    if (!s) throw new Error("Keine Szene geladen");
    if (this.steadyBlocked)
      throw new Error("„Stationär lösen“ kennt weder Strahlung noch Sonne noch Thermostate");
    // Quellen des letzten Bilds (z. B. Wärmetropfer) gehören nicht zur stationären Aufgabe
    s.setRadiationSources(null);
    const before = {
      T: Float64Array.from(s.field),
      time: this.timeBase + s.time,
      steps: this.stepBase + s.stepCount,
    };
    const t = s.time;
    const n = s.stepCount;
    const tol = opts.tol ?? this.modeCfg.linearTol;
    const doc = this.applied;
    const mod = doc ? heaterModulation(doc, this.timeBase + t) : null;
    let r: SteadyResult;
    if (mod?.active) {
      // Thermistor/Zeitprofil (Task_35): Picard mit der Linearisierung (α < 0 in der Matrix), Aufarbeitung 3
      if (this.fixedSched)
        s.setFixedTemperatures(
          this.fixedSched.cells,
          fixedScheduleValues(this.fixedSched, this.timeBase + t),
        );
      const nCells = s.grid.nx * s.grid.ny;
      let it = 0;
      let total = 0;
      for (;;) {
        const prev = Float64Array.from(s.field);
        s.setRadiationSources(combineSources(nCells, { heaters: this.heaterSources(mod), T: prev }));
        r = await s.solveSteady({ tol, onProgress: opts.onProgress });
        total += r.iterations;
        it++;
        if (!r.converged) break;
        let lo = Number.POSITIVE_INFINITY;
        let hi = Number.NEGATIVE_INFINITY;
        let d = 0;
        const T = s.field;
        for (let p = 0; p < nCells; p++) {
          const v = T[p] as number;
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
          d = Math.max(d, Math.abs(v - (prev[p] as number)));
        }
        if (d <= STEADY_PICARD_TOL * Math.max(1, hi - lo)) break;
        if (it >= STEADY_PICARD_MAX) {
          r = { ...r, converged: false };
          s.setTemperature(before.T);
          break;
        }
      }
      r = { ...r, iterations: total };
      s.setRadiationSources(null);
    } else r = await s.solveSteady({ tol, onProgress: opts.onProgress });
    if (r.converged) {
      this.timeBase += t;
      this.stepBase += n;
      this.backup = before;
      this.journal.breakChain();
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
    this.journal.breakChain();
  }
}
