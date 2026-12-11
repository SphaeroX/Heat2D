// Testhost der Kommando-API: Historie und Laufzeitzustand im Speicher (keine Rechnung). Zeichnet die Aufrufe
// auf, damit Tests prüfen können, dass ein API-Kommando dieselbe Wirkung hat wie die Bedienaktion.

import type { ApiHost, ApiSpeed, ApiStats, ApiTimeMode } from "../../../src/api/host";
import { addCase, projectFromScene } from "../../../src/core/project/project";
import { ProjectSession } from "../../../src/core/project/session";
import type { SceneHistory } from "../../../src/core/scene/history";
import type { SceneDocument } from "../../../src/core/scene/types";
import type { TempUnit } from "../../../src/core/units/units";
import { DEFAULT_VIEW_SETTINGS, type ViewSettings } from "../../../src/render/view-settings";
import type { HistoryEntryInfo, HistoryInfo } from "../../../src/sim/history/ring";
import type { AccuracyMode } from "../../../src/sim/modes";
import { SensorLog } from "../../../src/sim/sensors/log";
import type { SteadyResult } from "../../../src/sim/solver";
import { MAT, scene, shape } from "../sim/raster/helpers";

export function fixtureScene(): SceneDocument {
  return {
    ...scene({
      domain: { width: 0.2, height: 0.1 },
      grid: { nx: 64, ny: 32 },
      background: { material: "air" },
      materials: { air: MAT.air, copper: MAT.copper },
      shapes: [
        {
          ...shape({ kind: "rect", width: 0.04, height: 0.02 }, { x: 0.05, y: 0.05 }),
          id: "rect-1",
          name: "Block",
        },
      ],
    }),
    sensors: [{ id: "T1", name: "Mitte", kind: "thermometer", x: 0.1, y: 0.05 }],
    // Task_34: ein Text und ein Bild für die Beispiele von label.* und image.*
    annotations: [
      { id: "N1", kind: "text", text: "Probe", x: 0.02, y: 0.09, size: 0.005 },
      { id: "N2", kind: "image", src: "clipart:sun", x: 0.17, y: 0.08, width: 0.02, height: 0.02 },
    ],
    // Task_41: ein Verschatter für die Beispiele von shade.*
    sunShades: [
      {
        id: "V1",
        name: "Wolke",
        kind: "cloud",
        x: 0.1,
        y: 0.09,
        width: 0.05,
        height: 0.02,
        transmittance: 0.3,
      },
    ],
    // Task_38: ein Partikel und eine Quelle für die Beispiele von particle.* und feeder.*
    particles: [{ id: "P1", name: "Kugel", x: 0.15, y: 0.07, diameter: 0.002, density: 7800 }],
    particleFeeders: [
      {
        id: "F1",
        name: "Quelle",
        x: 0.1,
        y: 0.09,
        width: 0.02,
        angle: -Math.PI / 2,
        rate: 10,
        speed: 0,
        diameter: 0.001,
        density: 1000,
      },
    ],
  };
}

export class FakeHost implements ApiHost {
  /** Projekt (Task_50): Variante A (Testszene, aktiv) und ihre Kopie B – für die Beispiele von case.* */
  readonly cases: ProjectSession;
  /** Historie der aktiven Variante */
  get history(): SceneHistory {
    return this.cases.history;
  }
  running = false;
  steps = 0;
  resets = 0;
  limit = Number.POSITIVE_INFINITY;
  private _mode: AccuracyMode = "interactive";
  private _speed: ApiSpeed = "max";
  private _timeMode: ApiTimeMode = "transient";
  current: ApiStats | null;
  readonly sensorLog = new SensorLog();
  steadyResult: SteadyResult | null = { converged: true, cancelled: false, iterations: 12, eta: 1e-9, ms: 5 };

  constructor(doc: SceneDocument = fixtureScene()) {
    this.cases = new ProjectSession(addCase(projectFromScene(doc), { from: "C1" }).project);
    this.current = {
      backend: "gpu",
      running: false,
      simTime: 12.5,
      stepCount: 40,
      stepsPerSecond: 100,
      realtimeFactor: 20,
      grid: { nx: doc.grid.nx, ny: doc.grid.ny },
      plan: { dt: 0.5, scheme: "rkl2", stages: 10, dtPos: 0.02 },
      energy: {
        time: 12.5,
        steps: 40,
        stored: 1000,
        storedChange: 10,
        supplied: { west: 10, east: 0, south: 0, north: 0, fixed: 0, source: 0, total: 10 },
        imbalance: 1e-9,
      },
      field: { minK: 293.15, maxK: 300 },
      solver: null,
      sensors: { time: 12.5, ids: ["T1"], values: Float64Array.of(295.5) },
      flow: null,
      radiation: null,
      sun: null,
      thermostats: [],
    };
    this.sensorLog.setColumns(["T1"]);
    this.sensorLog.push(0, [293.15]);
    this.sensorLog.push(12.5, [295.5]);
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
    return doc;
  }
  session(): ProjectSession {
    return this.cases;
  }
  setRunning(on: boolean): void {
    this.running = on;
  }
  step(): void {
    this.steps++;
  }
  reset(): void {
    this.resets++;
  }
  setMode(m: AccuracyMode): void {
    this._mode = m;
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
    return this.steadyResult;
  }
  setTimeLimit(t: number): void {
    this.limit = t;
  }
  stats(): ApiStats | null {
    return this.current;
  }
  log(): SensorLog | null {
    return this.sensorLog;
  }
  tempUnit: TempUnit = "°C";
  csvUnits(): { temperature: TempUnit; power: "W/m" | "W" } {
    return { temperature: this.tempUnit, power: "W/m" };
  }
  /** Ansicht (Task_42) */
  view: ViewSettings = { ...DEFAULT_VIEW_SETTINGS };
  viewSettings(): ViewSettings {
    return { ...this.view };
  }
  setViewSettings(patch: Partial<ViewSettings>): void {
    this.view = { ...this.view, ...patch };
  }
  setTemperatureUnit(u: TempUnit): void {
    this.tempUnit = u;
  }
  locale(): "de" | "en" {
    return "de";
  }
  gridLimit(): number | null {
    return null;
  }
  /** Task_52: gleichförmiges Feld im Gitter der Szene (für die Beispiele von case.run) */
  async readField(): Promise<{ nx: number; ny: number; tRef: number; theta: Float32Array }> {
    const g = this.history.doc.grid;
    return { nx: g.nx, ny: g.ny, tRef: 293.15, theta: new Float32Array(g.nx * g.ny) };
  }
  /** Wärmetropfer (Task_35) */
  brush: { x: number; y: number; radius: number; power: number } | null = null;
  setBrush(b: { x: number; y: number; radius: number; power: number } | null): void {
    this.brush = b;
  }
  materialsShown = true;
  setMaterialsVisible(on: boolean): void {
    this.materialsShown = on;
  }
  materialsVisible(): boolean {
    return this.materialsShown;
  }
  /** Verlauf (Task_26): drei Einträge, Spulen setzt die simulierte Zeit */
  histEntries = [
    { id: 1, time: 5, stepCount: 16 },
    { id: 2, time: 10, stepCount: 32 },
    { id: 3, time: 12.5, stepCount: 40 },
  ];
  histCursor: number | null = null;
  historyInfo(): HistoryInfo {
    const last = this.histEntries.at(-1);
    return {
      supported: true,
      entries: this.histEntries,
      cursor: this.histCursor,
      head: last?.id ?? null,
      span: (last?.time ?? 0) - (this.histEntries[0]?.time ?? 0),
      usedBytes: 3 * 1024,
      budgetBytes: 64 * 1024,
      interval: 12,
    };
  }
  private histGo(e: HistoryEntryInfo | undefined): HistoryEntryInfo | null {
    if (!e || this.running) return null;
    this.histCursor = e.id === this.histEntries.at(-1)?.id ? null : e.id;
    if (this.current) this.current = { ...this.current, simTime: e.time, stepCount: e.stepCount };
    return e;
  }
  async historySeek(t: { entry: number } | { time: number }): Promise<HistoryEntryInfo | null> {
    if ("entry" in t) return this.histGo(this.histEntries.find((e) => e.id === t.entry));
    let best: HistoryEntryInfo | undefined;
    for (const e of this.histEntries)
      if (!best || Math.abs(e.time - t.time) < Math.abs(best.time - t.time)) best = e;
    return this.histGo(best);
  }
  async historyStep(direction: -1 | 1, big = false): Promise<HistoryEntryInfo | null> {
    const list = this.histEntries;
    const i = list.findIndex((e) => e.id === (this.histCursor ?? list.at(-1)?.id));
    const j = Math.min(list.length - 1, Math.max(0, i + direction * (big ? 10 : 1)));
    return j === i ? null : this.histGo(list[j]);
  }
  /** Task_45: synthetisches Bild (schwarze Scheibe auf Weiß) für image.trace */
  async decodeImage(_src: string) {
    const n = 64;
    const data = new Uint8ClampedArray(n * n * 4).fill(255);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++)
        if (Math.hypot(i + 0.5 - 32, j + 0.5 - 32) < 20) data.fill(0, 4 * (j * n + i), 4 * (j * n + i) + 3);
    return { width: n, height: n, data };
  }
  async image(maxSize: number) {
    // 1 × 1 px PNG (schwarz) als Platzhalter
    const data =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    return {
      mimeType: "image/png" as const,
      data,
      width: Math.min(1, maxSize),
      height: 1,
      colormap: "inferno",
      range: { minK: 293.15, maxK: 300 },
    };
  }
}
