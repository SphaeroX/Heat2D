// Testhilfen für das Berichtsmodell (Task_29): Eingaben aus Hand-Stats bzw. aus dem HeadlessHost.
import { readFileSync } from "node:fs";
import { parseScene } from "../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../src/core/scene/types";
import type { Block, ReportInput, ReportModel, ReportStats, SectionId } from "../../../src/report/model";
import { SensorLog } from "../../../src/sim/sensors/log";

export const NOW = new Date("2026-12-03T10:00:00Z");

export function exampleScene(name: string): SceneDocument {
  return parseScene(readFileSync(`src/core/scene/examples/${name}.json`, "utf8"));
}

/** Eingabe ohne Laufzeit (nur Szene) bzw. mit gegebenen Stats. */
export function inputOf(doc: SceneDocument, over: Partial<ReportInput> = {}): ReportInput {
  return {
    doc,
    stats: null,
    log: null,
    mode: "interactive",
    timeMode: "transient",
    units: { temperature: "°C", power: "W/m", depth: doc.depth ?? 1 },
    steady: null,
    app: { version: "1.0.0", adapter: null },
    shareUrl: null,
    figures: [],
    now: NOW,
    checksum: "0123456789abcdef",
    ...over,
  };
}

export function statsOf(over: Partial<ReportStats> = {}): ReportStats {
  return {
    backend: "gpu",
    simTime: 120,
    stepCount: 1000,
    grid: { nx: 40, ny: 20 },
    plan: { dt: 0.05, scheme: "rkl2", stages: 6, dtPos: 0.01 },
    energy: null,
    field: { minK: 293.15, maxK: 350 },
    solver: null,
    sensors: null,
    flow: null,
    ...over,
  };
}

/** Verlauf mit linearer Rampe a → b je Spalte über [0, T] */
export function rampLog(ids: readonly string[], a: number, b: number, T: number, n = 11): SensorLog {
  const log = new SensorLog();
  log.setColumns(ids);
  for (let k = 0; k < n; k++) {
    const t = (T * k) / (n - 1);
    log.push(
      t,
      ids.map(() => a + ((b - a) * k) / (n - 1)),
    );
  }
  return log;
}

export const section = (m: ReportModel, id: SectionId) => m.sections.find((s) => s.id === id);
export const blocks = <K extends Block["kind"]>(m: ReportModel, id: SectionId, kind: K) =>
  (section(m, id)?.blocks ?? []).filter((b): b is Extract<Block, { kind: K }> => b.kind === kind);
export const kv = (m: ReportModel, id: SectionId, key: string) =>
  blocks(m, id, "kv")
    .flatMap((b) => b.rows)
    .find((r) => r.key === key)?.value;
