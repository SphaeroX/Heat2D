// Abgeleitete Kennzahlen für Oberfläche und Kommando-API (Task_18, vorher in App.svelte): Kennzahlen der
// gekoppelten Strömung (Task_14) und Genauigkeitsampel (Task_09/11). Rein, ohne DOM/GPU.

import { gravityLength, sceneGravity } from "../core/scene/gravity";
import { sceneSensors } from "../core/scene/sensors";
import type { SceneDocument } from "../core/scene/types";
import { type AccuracyVerdict, accuracyVerdict, type BalanceSummary, minCellsAcrossBodies } from "./balance";
import { FlowSceneError, sceneFluid } from "./flow-scene";
import { type AccuracyMode, MODES } from "./modes";
import { classifyRegime, nusselt, type RegimeResult } from "./regime";
import type { StepPlan } from "./solver";

export interface FlowNumbers {
  regime: RegimeResult;
  /** Nusselt-Zahl je Wärmestrom-Sensor */
  nu: { id: string; name: string; value: number }[];
}

/**
 * Kennzahlen der gekoppelten Strömung: L = Ausdehnung in Schwerkraftrichtung (Standard: Gebietshöhe, Task_32), |g|, ΔT = Feldspanne, U = |u|max, h = Zellweite; null ohne
 * gekoppelte Strömung oder bei ungültigem Fluid.
 */
export function flowNumbers(
  doc: SceneDocument,
  s: {
    flow: { coupled: boolean; maxSpeed: number } | null;
    field: { minK: number; maxK: number } | null;
  },
  sensorValue: (id: string) => number | undefined,
): FlowNumbers | null {
  const f = s.flow;
  if (!f?.coupled || !doc.flow) return null;
  let fluid: ReturnType<typeof sceneFluid>;
  try {
    fluid = sceneFluid(doc);
  } catch (e) {
    if (e instanceof FlowSceneError) return null;
    throw e;
  }
  const grav = sceneGravity(doc);
  const L = gravityLength(grav, doc.domain);
  const dT = s.field ? s.field.maxK - s.field.minK : 0;
  const h = Math.min(doc.domain.width / doc.grid.nx, doc.domain.height / doc.grid.ny);
  const regime = classifyRegime({
    fluid,
    L,
    dT,
    U: Number.isFinite(f.maxSpeed) ? f.maxSpeed : 0,
    h,
    g: grav.magnitude,
  });
  const nu = sceneSensors(doc)
    .filter((x) => x.kind === "heatFlux")
    .map((x) => ({
      id: x.id,
      name: x.name,
      value: nusselt({
        q: Math.abs(sensorValue(x.id) ?? Number.NaN),
        length: x.kind === "heatFlux" ? x.length : 1,
        L,
        k: fluid.k,
        dT,
      }),
    }));
  return { regime, nu };
}

/** Genauigkeitsampel aus dem Laufzeitzustand (gekoppelt: Strömungsteilschritt statt Leitungs-Superschritt). */
export function accuracyOf(
  doc: SceneDocument,
  s: {
    plan: StepPlan | null;
    flow: { coupled: boolean; dt: number } | null;
    solver: { solves: number; maxDelta: number; failed: number } | null;
    field: { minK: number; maxK: number } | null;
  },
  balance: BalanceSummary | null,
  mode: AccuracyMode,
): AccuracyVerdict {
  return accuracyVerdict({
    balance: s.plan ? balance : null,
    dtRatio: s.plan
      ? s.flow?.coupled && Number.isFinite(s.flow.dt)
        ? s.flow.dt / s.plan.dtPos
        : s.plan.dt / s.plan.dtPos
      : null,
    minCells: minCellsAcrossBodies(doc),
    thresholds: MODES[mode].thresholds,
    // implizite Schritte: relative Änderung je Schritt statt τ/Δt_pos (Aufarbeitung Task_11, 7)
    implicitChange:
      s.plan?.scheme === "implicit" && s.solver && s.solver.solves > 0 && s.field
        ? s.solver.maxDelta / Math.max(1e-12, s.field.maxK - s.field.minK)
        : null,
    solverFailed: (s.solver?.failed ?? 0) > 0,
  });
}
