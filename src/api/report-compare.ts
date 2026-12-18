// Vergleichsbericht über die Kommando-API (Task_54): Auswahl prüfen, Eingabe aus der Projektsitzung, Bilder,
// Modell, Formate. Ein Weg für Dialog, Skripte und MCP (der Dialog ruft report.compare).
import { compareTable } from "../core/project/compare";
import {
  type CompareChoice,
  chosenCaseIds,
  normalizeCompareChoice,
  resolveChoice,
} from "../core/project/compare-choice";
import { resultStatus, runSettingsOf } from "../core/project/results";
import type { ProjectSession } from "../core/project/session";
import { APP_VERSION } from "../core/version";
import { buildCompareReport } from "../report/compare/build";
import { compareFigures, compareImageSets } from "../report/compare/figures";
import type {
  CompareOptimization,
  CompareReportInput,
  CompareReportOptions,
  CompareTarget,
} from "../report/compare/model";
import { projectChecksum } from "../report/file-name";
import { base64 } from "../report/format/encode";
import type { ReportFormat } from "../report/options";
import { ApiError } from "./errors";
import type { ApiHost } from "./host";
import { optimizeState } from "./optimize-run";
import { type ReportFileResult, renderReport, reportModelJson } from "./report";

const reject = (message: string) => new ApiError("rejected", message);

export interface CompareSelection {
  /** gezeigte Varianten in Reihenfolge (Standard: alle) */
  ids?: readonly string[];
  /** Bezugsvariante (Standard: gespeicherte, wenn gewählt, sonst die erste gewählte) */
  reference?: string;
  /** Zielgröße (Zeilenschlüssel) und Richtung; null/fehlt: keine Rangfolge */
  target?: CompareTarget | null;
  /** Task_85: Bildgrößen, Sensoren, Kennwert-Gruppen; gesetzte Felder ersetzen die im Projekt gespeicherten */
  choice?: CompareChoice;
}

/** Auswahl: ausdrücklich gesetzte Felder vor der im Projekt gespeicherten (`compare.choice`) */
export function effectiveChoice(s: ProjectSession, sel: CompareSelection): CompareChoice | undefined {
  const { cases: _c, ...stored } = s.project.compare?.choice ?? {};
  return normalizeCompareChoice({ ...stored, ...(sel.choice ?? {}) });
}

const FIXED_KEYS = /^(field\.(max|mean|min)|balance\.(supplied|removed|relError))$/;

/** Zielgröße bekannt? In einer Zeile der Tabelle oder aus den Szenen der gewählten Varianten ableitbar. */
function knownTarget(
  s: ProjectSession,
  ids: readonly string[],
  key: string,
  rows: readonly string[],
): boolean {
  if (rows.includes(key) || FIXED_KEYS.test(key)) return true;
  const cases = s.project.cases.filter((c) => ids.includes(c.id));
  const body = /^body\.(.+)\.(max|mean)$/.exec(key);
  if (body) return cases.some((c) => c.scene.shapes.some((x) => x.id === body[1]));
  const sensor = /^sensor\.(.+)$/.exec(key);
  if (sensor) return cases.some((c) => (c.scene.sensors ?? []).some((x) => x.id === sensor[1]));
  return false;
}

/** Auswahl prüfen und vervollständigen (Fehler: weniger als zwei, unbekannte Variante/Zielgröße, Bezug) */
export function resolveSelection(
  s: ProjectSession,
  sel: CompareSelection,
): { ids: string[]; reference: string; target: CompareTarget | null } {
  const p = s.project;
  const all = p.cases.map((c) => c.id);
  const ids = [...(sel.ids ?? chosenCaseIds(p.compare?.choice, all) ?? all)];
  for (const id of ids) if (!p.cases.some((c) => c.id === id)) throw reject(`Variante „${id}“ gibt es nicht`);
  if (new Set(ids).size !== ids.length) throw reject("Jede Variante nur einmal wählen");
  if (ids.length < 2) throw reject("Ein Vergleichsbericht braucht mindestens zwei Varianten");
  const stored = p.compare?.reference;
  const reference =
    sel.reference ?? (stored !== undefined && ids.includes(stored) ? stored : (ids[0] as string));
  if (!ids.includes(reference)) throw reject(`Bezugsvariante „${reference}“ ist nicht gewählt`);
  const target = sel.target ?? null;
  if (target) {
    const settings = runSettingsOf(p);
    const t = compareTable(
      p.cases
        .filter((c) => ids.includes(c.id))
        .map((c) => ({
          id: c.id,
          name: c.name,
          status: resultStatus(c, settings),
          ...(c.result ? { result: c.result } : {}),
        })),
      { reference },
    );
    if (
      !knownTarget(
        s,
        ids,
        target.key,
        t.rows.map((r) => r.key),
      )
    )
      throw reject(`Zielgröße „${target.key}“ gibt es nicht (Schlüssel wie bei case.compare)`);
  }
  for (const id of sel.choice?.sensors ?? [])
    if (
      !p.cases
        .filter((c) => ids.includes(c.id))
        .some(
          (c) =>
            (c.scene.sensors ?? []).some((x) => x.id === id) ||
            (c.result?.sensors ?? []).some((x) => x.id === id),
        )
    )
      throw reject(`Sensor „${id}“ gibt es in den gewählten Varianten nicht`);
  return { ids, reference, target };
}

export async function compareReportInputFromHost(
  host: ApiHost,
  sel: CompareSelection,
  now = new Date(),
): Promise<CompareReportInput> {
  const s = host.session?.();
  if (!s) throw new ApiError("unavailable", "Varianten werden von dieser Anwendung nicht unterstützt");
  const { ids, reference, target } = resolveSelection(s, sel);
  const project = structuredClone(s.project);
  const colormap = host.viewSettings?.().colormap ?? "inferno";
  const choice = effectiveChoice(s, sel);
  const figures = await compareFigures(project, ids, reference, colormap);
  const images = await compareImageSets(
    project,
    ids,
    reference,
    colormap,
    resolveChoice(choice).fields,
    figures,
  );
  const u = host.csvUnits();
  return {
    project,
    ids,
    reference,
    target,
    directions: { ...(project.compare?.directions ?? {}) },
    units: { temperature: u.temperature, power: u.power },
    colormap,
    figures: figures.figures,
    figureIndex: figures.figureIndex,
    describeChanges: host.describeChanges ?? null,
    app: { version: APP_VERSION },
    now,
    checksum: await projectChecksum(project),
    optimization: optimizationOf(host, s),
    ...(choice ? { choice } : {}),
    images,
  };
}

/** Task_55: letzter abgeschlossener Lauf des Optimierers (Ausgangsvariante muss noch bestehen); sonst null */
function optimizationOf(host: ApiHost, s: ProjectSession): CompareOptimization | null {
  const o = optimizeState(host);
  if (!o || o.running || o.evaluations.length === 0) return null;
  const base = s.project.cases.find((c) => c.id === o.base);
  if (!base) return null;
  const mats = base.scene.materials;
  return {
    method: o.method,
    baseName: base.name,
    objective: { ...o.objective },
    objectiveRow: o.objectiveRow,
    constraints: o.constraints.map((c) => ({ ...c })),
    variables: o.variables.map((v) => ({
      ...v,
      ...(v.options ? { options: v.options.map((k) => mats[k]?.name ?? k) } : {}),
    })),
    evaluations: o.evaluations.map((e) => ({
      n: e.n,
      x: [...e.x],
      value: e.value,
      feasible: e.feasible,
      invalid: e.invalid,
      bestSoFar: e.bestSoFar,
    })),
    best: o.best,
    reason: o.reason,
    diagnosis: o.diagnosis.map((d) => ({ uncertainty: d.uncertainty, gridLimited: d.gridLimited })),
    budget: o.budget,
    grid: { nx: base.scene.grid.nx, ny: base.scene.grid.ny },
  };
}

export async function createCompareReport(
  host: ApiHost,
  sel: CompareSelection,
  options: CompareReportOptions,
  format: ReportFormat,
  download: boolean,
): Promise<unknown> {
  const model = buildCompareReport(await compareReportInputFromHost(host, sel), options);
  if (format === "json") return reportModelJson(model);
  const r = await renderReport(host, model, format);
  if (download) {
    if (!host.download)
      throw new ApiError("unavailable", "Herunterladen ist in dieser Umgebung nicht möglich");
    host.download(r.fileName, r.mimeType, r.bytes);
  }
  const out: ReportFileResult = {
    fileName: r.fileName,
    mimeType: r.mimeType,
    data: base64(r.bytes),
    bytes: r.bytes.length,
  };
  if (r.text !== undefined) out.text = r.text;
  return out;
}
