// Kopflose Anwendung für die Kommando-API (Task_19): Szene mit Historie und f64-Rechenkern (`CpuEngine`) im
// selben Thread, ohne DOM. Für Tests der MCP-Kette und für Skripte ohne Oberfläche. Gleiches Verhalten wie der
// CPU-Modus der App (Gitter wie geladen; keine Strömung).

import { projectFromScene } from "../core/project/project";
import { ProjectSession } from "../core/project/session";
import type { Project } from "../core/project/types";
import type { SceneHistory } from "../core/scene/history";
import { sceneSensors } from "../core/scene/sensors";
import type { SceneDocument } from "../core/scene/types";
import type { TempUnit } from "../core/units/units";
import { DEFAULT_VIEW_SETTINGS, type ViewSettings } from "../render/view-settings";
import { CpuEngine, type CpuFrame } from "../sim/cpu/engine";
import { CPU_MAX_GRID } from "../sim/cpu/limits";
import type { AccuracyMode } from "../sim/modes";
import { SensorLog } from "../sim/sensors/log";
import { logColumns, logRow } from "../sim/sensors/parts";
import type { SensorSpec } from "../sim/sensors/program";
import type { SteadyResult } from "../sim/solver";
import type { HeatApi } from "./api";
import type { ApiHost, ApiSpeed, ApiStats, ApiTimeMode } from "./host";

/** Schritte je Bild der kopflosen Schleife */
const STEPS_PER_FRAME = 200;

export class HeadlessHost implements ApiHost {
  /** Projekt mit Varianten (Task_50); `history` ist die Historie der aktiven Variante */
  readonly cases: ProjectSession;
  get history(): SceneHistory {
    return this.cases.history;
  }
  private readonly engine = new CpuEngine();
  private api: HeatApi | null = null;
  private running = false;
  private looping = false;
  private _mode: AccuracyMode = "interactive";
  private _speed: ApiSpeed = "max";
  private _timeMode: ApiTimeMode = "transient";
  private limit = Number.POSITIVE_INFINITY;
  private frame: CpuFrame | null = null;
  private pending: Promise<unknown> = Promise.resolve();
  private readonly sensorLog = new SensorLog();
  /** Ansicht und Temperatureinheit (Task_42): ohne Darstellung nur gespeichert */
  private view: ViewSettings = { ...DEFAULT_VIEW_SETTINGS };
  private tempUnit: TempUnit = "K";

  constructor(doc: SceneDocument) {
    this.cases = new ProjectSession(projectFromScene(doc));
    // Wechsel der Variante: neue Szene ab t = 0, Sensorverlauf neu
    this.cases.subscribe((d, switched) => this.apply(d, switched));
    this.apply(doc, true);
  }

  /** Planer der API anbinden (Bilder melden die simulierte Zeit). */
  attach(api: HeatApi): void {
    this.api = api;
  }

  /** wartet, bis die aktuelle Szene im Rechenkern liegt */
  ready(): Promise<unknown> {
    return this.pending;
  }

  private apply(doc: SceneDocument, reset: boolean): void {
    this.pending = this.pending.then(async () => {
      await this.engine.setScene(doc, reset);
      const specs: SensorSpec[] = [...sceneSensors(doc)];
      this.engine.setProbe(specs);
      this.sensorLog.setColumns(logColumns(sceneSensors(doc)));
      if (reset) this.sensorLog.clear();
      this.frame = await this.engine.frame({ steps: 0, arrows: null });
    });
  }

  private async loop(): Promise<void> {
    if (this.looping) return;
    this.looping = true;
    try {
      while (this.running) {
        await this.pending;
        this.engine.setTimeLimit(this.limit);
        const f = await this.engine.frame({ steps: STEPS_PER_FRAME, arrows: null, brush: this.brush });
        if (!f) break;
        this.frame = f;
        this.sensorLog.push(
          f.time,
          logRow(sceneSensors(this.doc()), Object.assign(f.sensors.slice(), { parts: f.sensorParts })),
        );
        this.api?.onFrame(f.time);
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally {
      this.looping = false;
    }
  }

  doc(): SceneDocument {
    return this.history.doc;
  }
  execute(cmd: Parameters<SceneHistory["execute"]>[0]): SceneDocument {
    return this.history.execute(cmd);
  }
  undo(): boolean {
    return this.history.undo();
  }
  redo(): boolean {
    return this.history.redo();
  }
  load(doc: SceneDocument): SceneDocument {
    this.history.reset(doc);
    this.apply(doc, true);
    return doc;
  }
  session(): ProjectSession {
    return this.cases;
  }
  loadProject(p: Project): Project {
    this.cases.loadProject(p);
    return this.cases.project;
  }
  /** Wärmetropfer (Task_35): gilt für die folgenden Bilder */
  private brush: { x: number; y: number; radius: number; power: number } | null = null;
  setBrush(b: { x: number; y: number; radius: number; power: number } | null): void {
    this.brush = b;
  }

  setRunning(on: boolean): void {
    this.running = on;
    if (on) void this.loop();
  }
  step(): void {
    if (this.running) return;
    this.pending = this.pending.then(async () => {
      this.engine.setTimeLimit(this.limit);
      const f = await this.engine.frame({ steps: 1, arrows: null, brush: this.brush });
      if (f) {
        this.frame = f;
        this.api?.onFrame(f.time);
      }
    });
  }
  reset(): void {
    this.pending = this.pending.then(async () => {
      this.engine.reset();
      this.sensorLog.clear();
      this.frame = await this.engine.frame({ steps: 0, arrows: null });
    });
  }
  setMode(m: AccuracyMode): void {
    this._mode = m;
    this.engine.setMode(m);
  }
  mode(): AccuracyMode {
    return this._mode;
  }
  setSpeed(s: ApiSpeed): void {
    this._speed = s;
  }
  speed(): ApiSpeed {
    return this._speed;
  }
  setTimeMode(m: ApiTimeMode): void {
    this._timeMode = m;
  }
  timeMode(): ApiTimeMode {
    return this._timeMode;
  }
  async solveSteady(): Promise<SteadyResult | null> {
    await this.pending;
    if (this.engine.steadyBlocked) return null;
    const r = await this.engine.solveSteady({});
    this.frame = await this.engine.frame({ steps: 0, arrows: null });
    return r;
  }
  setTimeLimit(t: number): void {
    this.limit = t;
  }
  stats(): ApiStats | null {
    const f = this.frame;
    if (!f) return null;
    const ids = sceneSensors(this.history.doc).map((s) => s.id);
    return {
      backend: "cpu",
      running: this.running,
      simTime: f.time,
      stepCount: f.stepCount,
      stepsPerSecond: Number.NaN,
      realtimeFactor: Number.NaN,
      grid: { nx: f.nx, ny: f.ny },
      plan: f.plan,
      energy: f.energy,
      field: { minK: f.field.minK, maxK: f.field.maxK },
      solver: null,
      sensors: {
        time: f.time,
        ids,
        values: Array.from(f.sensors.slice(0, ids.length)),
        ...(f.sensorParts ? { parts: Array.from(f.sensorParts.slice(0, 3 * ids.length)) } : {}),
      },
      flow: null,
      radiation: null,
      sun: f.sun
        ? {
            beta: f.sun.beta,
            irradiance: f.sun.irradiance,
            ready: f.sun.ready,
            ...(f.sun.electric !== undefined ? { electric: f.sun.electric } : {}),
          }
        : null,
      thermostats: f.thermostats,
      particles: f.particles ?? null,
    };
  }
  log(): SensorLog | null {
    return this.sensorLog;
  }
  csvUnits(): { temperature: TempUnit; power: "W/m" | "W" } {
    return { temperature: this.tempUnit, power: "W/m" };
  }
  locale(): "de" | "en" {
    return "de";
  }
  viewSettings(): ViewSettings {
    return { ...this.view };
  }
  setViewSettings(patch: Partial<ViewSettings>): void {
    this.view = { ...this.view, ...patch };
  }
  setTemperatureUnit(u: TempUnit): void {
    this.tempUnit = u;
  }
  gridLimit(): number | null {
    return CPU_MAX_GRID;
  }
  /** Task_52: Feld des letzten Bilds */
  async readField(): Promise<{ nx: number; ny: number; tRef: number; theta: Float32Array } | null> {
    await this.pending;
    const f = this.frame;
    return f ? { nx: f.nx, ny: f.ny, tRef: f.tRef, theta: f.theta.slice() } : null;
  }
  /** Task_84: ρc_p für das Ergebnisfeld „Energie“ (keine Strömung im kopflosen Rechenkern) */
  async readResultFields(): Promise<{ rhoCp: Float64Array | null }> {
    await this.pending;
    return { rhoCp: this.engine.rhoCpField() };
  }
  /** Task_52: Szene liegt im Rechenkern, letztes Bild ausgewertet */
  async settle(): Promise<void> {
    while (this.looping) await new Promise((r) => setTimeout(r, 0));
    await this.pending;
  }
}
