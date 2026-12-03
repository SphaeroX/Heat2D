// Testhost der Kommando-API: Historie und Laufzeitzustand im Speicher (keine Rechnung). Zeichnet die Aufrufe
// auf, damit Tests prüfen können, dass ein API-Kommando dieselbe Wirkung hat wie die Bedienaktion.
import type { ApiHost, ApiSpeed, ApiStats, ApiTimeMode } from "../../../src/api/host";
import { SceneHistory } from "../../../src/core/scene/history";
import type { SceneDocument } from "../../../src/core/scene/types";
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
  };
}

export class FakeHost implements ApiHost {
  readonly history: SceneHistory;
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
    this.history = new SceneHistory(doc);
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
  csvUnits(): { temperature: "°C" | "K"; power: "W/m" | "W" } {
    return { temperature: "°C", power: "W/m" };
  }
  locale(): "de" | "en" {
    return "de";
  }
  gridLimit(): number | null {
    return null;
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
