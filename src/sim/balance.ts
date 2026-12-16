// Energiebilanz-Anzeige und Genauigkeitsampel (Task_09). Kein DOM. Schwellen und Begründung:
// docs/design.md, Abschnitt „Sensoren, Graph und Energiebilanz (Task_09)“.
//
// Bilanzfenster: seit dem letzten Zurücksetzen der Löserbilanz (Reset, Laden, jede Szenenänderung, die
// das Problem ändert). Alle Größen je Meter Tiefe (J/m bzw. W/m).

import { minWallThickness } from "../core/scene/container";
import { localBox, shapeBounds } from "../core/scene/geometry";
import type { SceneDocument } from "../core/scene/types";
import type { EnergyReport } from "./solver";

export interface BalanceSummary {
  /** Länge des Bilanzfensters (simulierte Zeit), s */
  window: number;
  /** Summe aller zuführenden Terme (Quellen, Ränder, feste Körper mit Zufluss), J/m */
  supplied: number;
  /** Summe aller abführenden Terme, J/m (positiv) */
  removed: number;
  /** Änderung der gespeicherten Energie, J/m */
  storedChange: number;
  /** ΔE − Σ Zufuhr, J/m (ideal 0) */
  imbalance: number;
  /** mittlere Leistungen über das Fenster, W/m */
  suppliedPower: number;
  removedPower: number;
  storedPower: number;
  errorPower: number;
  /** Umsatz = größere Seite von Zu- und Abfluss (Speicher eingerechnet), J/m */
  turnover: number;
  /** |Rest| / Umsatz; Umsatz = größere Seite von Zu- und Abfluss (Speicher eingerechnet); NaN ohne Umsatz */
  relError: number;
  /** Messgrenze (f32-Auflösung von E und E₀) relativ zum Umsatz */
  floor: number;
  /** Wärmetropfer (Task_35): Netto-Zufuhr im Fenster, J/m (0 ohne), und mittlere Leistung, W/m */
  brush?: number;
  brushPower?: number;
  /** Wärmeverlust in die Tiefe (Task_36): Netto-Zufuhr im Fenster, J/m (≤ 0; fehlt ohne) */
  depth?: number;
  /** Wärmeaustausch mit Partikeln (Task_39), J/m; fehlt ohne */
  particles?: number;
  /** Stoßwärme der Partikel („mechanische Arbeit“, Task_39), J/m; fehlt ohne */
  mechanical?: number;
}

/** Relative Auflösung einer f32-Paarsummen-Reduktion der gespeicherten Energie (Aufarbeitung Task_05, 4.3). */
export const STORED_ENERGY_RESOLUTION = 1e-6;

export function summarizeBalance(r: EnergyReport): BalanceSummary {
  const s = r.supplied;
  const terms = [
    s.west,
    s.east,
    s.south,
    s.north,
    s.source,
    s.fixed,
    s.radiation ?? 0,
    s.brush ?? 0,
    s.depth ?? 0,
    s.particles ?? 0,
    s.mechanical ?? 0,
  ];
  let supplied = 0;
  let removed = 0;
  for (const v of terms) {
    if (v > 0) supplied += v;
    else removed -= v;
  }
  const dE = r.storedChange;
  const inflow = supplied + Math.max(0, -dE);
  const outflow = removed + Math.max(0, dE);
  const turnover = Math.max(inflow, outflow);
  const e0 = r.stored - dE;
  const sigma = STORED_ENERGY_RESOLUTION * (Math.abs(r.stored) + Math.abs(e0));
  const w = r.time > 0 ? r.time : Number.NaN;
  return {
    window: r.time,
    supplied,
    removed,
    storedChange: dE,
    imbalance: r.imbalance,
    suppliedPower: supplied / w,
    removedPower: removed / w,
    storedPower: dE / w,
    errorPower: r.imbalance / w,
    turnover,
    relError: turnover > 0 ? Math.abs(r.imbalance) / turnover : Number.NaN,
    floor: turnover > 0 ? sigma / turnover : Number.NaN,
    brush: s.brush ?? 0,
    brushPower: (s.brush ?? 0) / w,
    ...(s.depth !== undefined ? { depth: s.depth } : {}),
    ...(s.particles !== undefined ? { particles: s.particles } : {}),
    ...(s.mechanical !== undefined ? { mechanical: s.mechanical } : {}),
  };
}

export type AccuracyLevel = "ok" | "warn" | "error" | "none";

/**
 * Schwellen der Ampel (festgelegt in Task_09):
 * - Bilanzfehler: das Schema ist konservativ, gemessen werden ≈ 1e-7 (Aufarbeitung Task_05, 8). Ein Rest
 *   ab 1e-4 zeigt einen Fehler in Löser/Rasterung oder f32-Drift → prüfen; ab 1e-2 unzuverlässig.
 * - Zeitschritt τ/Δt_pos: RKL2 ist für jedes τ stabil, die Genauigkeit schneller Vorgänge sinkt aber mit
 *   der Stufenzahl s ≈ 2·√(τ/Δt_pos) (Aufarbeitung Task_05, 7: „s > ~100“). Gut bis 100 (s ≈ 20),
 *   prüfen bis 2500 (s ≈ 100), darüber unzuverlässig.
 * - Auflösung: kleinste Körperausdehnung in Zellen. Ab 10 Zellen Flächenfehler < 0,05 %, bei 1×1 Zellen
 *   bis 5 % (Aufarbeitung Task_06, 6) → gut ab 10, prüfen ab 2, darunter unzuverlässig.
 * - Implizite Schritte (Task_11): Rückwärts-Euler ist für jedes Δt stabil; bewertet wird die relative
 *   Änderung je Schritt max|δ|/ΔT_Feld (Zeitfehler erster Ordnung ∝ Änderung je Schritt): gut ≤ 2 %,
 *   prüfen ≤ 20 % (Aufarbeitung Task_11, Abschnitt 7).
 * Modus „Genau“ hat strengere Schwellen (src/sim/modes.ts).
 */
export interface AccuracyThresholds {
  balance: { ok: number; warn: number };
  timeStep: { ok: number; warn: number };
  resolution: { ok: number; warn: number };
  implicitStep: { ok: number; warn: number };
}

export const ACCURACY_THRESHOLDS: AccuracyThresholds = {
  balance: { ok: 1e-4, warn: 1e-2 },
  timeStep: { ok: 100, warn: 2500 },
  resolution: { ok: 10, warn: 2 },
  implicitStep: { ok: 0.02, warn: 0.2 },
};

export interface AccuracyCheck {
  key: "balance" | "timeStep" | "resolution" | "implicitStep" | "solver";
  level: AccuracyLevel;
  /** bewerteter Wert (Bilanz: relativer Fehler nach Abzug der Messgrenze) */
  value: number;
}

export interface AccuracyVerdict {
  level: AccuracyLevel;
  checks: AccuracyCheck[];
}

export interface AccuracyInputs {
  balance: BalanceSummary | null;
  /** τ/Δt_pos des aktuellen Schritts (null ohne Plan) */
  dtRatio: number | null;
  /** kleinste Körperausdehnung in Zellen (null ohne Körper) */
  minCells: number | null;
  /** Schwellen des Modus (Standard: Interaktiv, ACCURACY_THRESHOLDS) */
  thresholds?: AccuracyThresholds;
  /** implizite Schritte: max|δ|/ΔT_Feld je Schritt; ersetzt dann das Kriterium τ/Δt_pos */
  implicitChange?: number | null;
  /** ein impliziter Lösevorgang hat die Toleranz verfehlt (Task_11) */
  solverFailed?: boolean;
}

const RANK: Record<AccuracyLevel, number> = { none: 0, ok: 1, warn: 2, error: 3 };

export function accuracyVerdict(inp: AccuracyInputs): AccuracyVerdict {
  const T = inp.thresholds ?? ACCURACY_THRESHOLDS;
  const checks: AccuracyCheck[] = [];
  const b = inp.balance;
  if (b && Number.isFinite(b.relError)) {
    const eff = Math.max(0, b.relError - (Number.isFinite(b.floor) ? b.floor : 0));
    checks.push({
      key: "balance",
      value: eff,
      level: eff < T.balance.ok ? "ok" : eff < T.balance.warn ? "warn" : "error",
    });
  } else {
    checks.push({ key: "balance", value: Number.NaN, level: "none" });
  }
  if (inp.implicitChange !== undefined && inp.implicitChange !== null) {
    const r = inp.implicitChange;
    checks.push({
      key: "implicitStep",
      value: r,
      level: !Number.isFinite(r)
        ? "none"
        : r <= T.implicitStep.ok
          ? "ok"
          : r <= T.implicitStep.warn
            ? "warn"
            : "error",
    });
  } else if (inp.dtRatio !== null && Number.isFinite(inp.dtRatio)) {
    const r = inp.dtRatio;
    checks.push({
      key: "timeStep",
      value: r,
      level: r <= T.timeStep.ok ? "ok" : r <= T.timeStep.warn ? "warn" : "error",
    });
  } else {
    checks.push({ key: "timeStep", value: Number.NaN, level: "none" });
  }
  if (inp.minCells !== null && Number.isFinite(inp.minCells)) {
    const c = inp.minCells;
    checks.push({
      key: "resolution",
      value: c,
      level: c >= T.resolution.ok ? "ok" : c >= T.resolution.warn ? "warn" : "error",
    });
  } else {
    checks.push({ key: "resolution", value: Number.NaN, level: "ok" });
  }
  if (inp.solverFailed) checks.push({ key: "solver", value: 1, level: "error" });
  let worst: AccuracyLevel = "none";
  for (const c of checks) if (RANK[c.level] > RANK[worst]) worst = c.level;
  // ohne Bilanz keine Gesamtaussage „gut“ (nur Warnungen anderer Kriterien werden schon gezeigt)
  const balanceKnown = checks[0]?.level !== "none";
  const level: AccuracyLevel = !balanceKnown && RANK[worst] <= RANK.ok ? "none" : worst;
  return { level, checks };
}

/** Kleinste Ausdehnung aller Körper (lokale Maße, d. h. ohne Drehung) in Zellen der gröberen Richtung. */
export function minCellsAcrossBodies(doc: SceneDocument): number | null {
  if (doc.shapes.length === 0) return null;
  const h = Math.max(doc.domain.width / doc.grid.nx, doc.domain.height / doc.grid.ny);
  let min = Number.POSITIVE_INFINITY;
  for (const s of doc.shapes) {
    const g = s.geometry;
    const box = localBox(g);
    // Behälter: die dünnste Wand entscheidet (Task_31)
    const ext = Math.min(
      box.x1 - box.x0,
      box.y1 - box.y0,
      s.container ? minWallThickness(s.container) : Infinity,
    );
    // Formen ganz außerhalb des Gebiets spielen keine Rolle
    const b = shapeBounds(s);
    if (b.x1 <= 0 || b.y1 <= 0 || b.x0 >= doc.domain.width || b.y0 >= doc.domain.height) continue;
    min = Math.min(min, ext);
  }
  return Number.isFinite(min) ? min / h : null;
}

/** Wasserbilanz (Task_61), je Meter Tiefe */
export interface WaterSummary {
  /** gespeicherte Dampfmasse zu Beginn bzw. jetzt, kg/m */
  mass0: number;
  mass: number;
  /** Austausch über offene Ränder seit Beginn (positiv = Zufluss), kg/m; ohne Quellen = mass − mass0 */
  exchanged: number;
  /** mittlerer Austausch, kg/(m·s); NaN ohne verstrichene Zeit */
  rate: number;
}

/**
 * Dampfmasse aus der Menge Σ ε_eff·V·q (m²·kg/kg je Meter Tiefe) mit der Bezugsdichte ρ₀ (Boussinesq: kalte
 * Außenluft ist real dichter). Das Schema hat keine Quellen und rechnet in Flussform: die Änderung ist genau der
 * Austausch über offene Ränder.
 */
export function summarizeWater(o: {
  rho: number;
  stored0: number;
  stored: number;
  time: number;
}): WaterSummary {
  const mass0 = o.rho * o.stored0;
  const mass = o.rho * o.stored;
  const exchanged = mass - mass0;
  return { mass0, mass, exchanged, rate: o.time > 0 ? exchanged / o.time : Number.NaN };
}
