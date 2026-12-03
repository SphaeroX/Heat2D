// Dynamische Zellquellen (Task_17), gemeinsam für GPU- und CPU-Laufzeit: Sonnenstand aus der simulierten
// Zeit, Bedarf an einem Strahlungsmodell (Flächenstrahlung oder Sonne), Reglerbank der Thermostate und das
// Zusammensetzen Q_c = A (T_lin − T) + B mit B = B_Strahlung + G₂D·S + (u − 1)·q·V. Aufarbeitung:
// docs/research/Task_17-sonne-thermostat.md, 8. Kein DOM.

import type { SceneDocument, Shape, Thermostat } from "../core/scene/types";
import { projectSun, solarPosition } from "./sun/position";
import { ThermostatController } from "./thermostat";

/** Neuberechnung der Sonnen-Deposition ab dieser Änderung des Profilwinkels, rad (Interaktiv/Genau). */
export const SUN_RECOMPUTE = {
  interactive: 0.5 * (Math.PI / 180),
  accurate: 0.25 * (Math.PI / 180),
} as const;

/**
 * Größte simulierte Zeit je Bild bei laufender Sonne (Tagesgang), s: β ändert sich bis ≈ 0,25°/min
 * (Aufarbeitung 5) → ≈ 0,5° bzw. 0,25° je Bild.
 */
export const SUN_FRAME_DT = { interactive: 120, accurate: 60 } as const;

/** Grenze der simulierten Zeit je Bild durch Sonne (Tagesgang); ∞ ohne laufende Sonne. */
export function sunFrameLimit(doc: SceneDocument, mode: "interactive" | "accurate"): number {
  return doc.sun?.kind === "location" && doc.sun.dayCourse ? SUN_FRAME_DT[mode] : Number.POSITIVE_INFINITY;
}

/**
 * Schrittlänge des Leitungslösers bei einer Grenze je Bild: die Grenze kürzt auch den einzelnen Schritt (lange
 * RKL2-Superschritte grober Gitter wären sonst länger als die Grenze).
 */
export function limitedStep(base: number, limit: number): number {
  return Number.isFinite(limit) && limit > 0 ? Math.min(base, limit) : base;
}

/** Toleranz beim Erreichen einer Zeitgrenze, s. */
export const timeLimitTolerance = (limit: number): number =>
  Number.isFinite(limit) ? 1e-9 * Math.max(1, Math.abs(limit)) : 0;

/**
 * Zeitgrenze des Planers (Task_18): höchstens `steps` volle Schritte der Länge `dt` ab `time`, ohne `limit`
 * zu überschreiten; bleibt Budget, schließt ein verkürzter Schritt `rest` exakt an die Grenze an.
 */
export function splitToLimit(
  time: number,
  limit: number,
  dt: number,
  steps: number,
): { full: number; rest: number } {
  if (!Number.isFinite(limit)) return { full: steps, rest: 0 };
  const tol = timeLimitTolerance(limit);
  const remaining = limit - time;
  if (!(remaining > tol) || !(dt > 0)) return { full: 0, rest: 0 };
  const full = Math.min(steps, Math.floor(remaining / dt + 1e-9));
  if (full >= steps) return { full, rest: 0 };
  const rest = remaining - full * dt;
  return { full, rest: rest > tol ? rest : 0 };
}

/** Sonne zur simulierten Zeit t (s seit Reset): Profilwinkel und G₂D; null ohne Sonne. */
export function sunNow(doc: SceneDocument, t: number): { beta: number; irradiance: number } | null {
  const s = doc.sun;
  if (!s) return null;
  if (s.kind === "angle") return { beta: s.angle, irradiance: s.irradiance };
  const ms = Date.parse(s.start) + (s.dayCourse ? t * 1000 : 0);
  const p = solarPosition(ms, s.latitude, s.longitude);
  const q = projectSun(p.elevation, p.azimuth, s.planeAzimuth, s.dni);
  return { beta: q.beta, irradiance: q.irradiance };
}

export function needsRadiationModel(doc: SceneDocument): boolean {
  return !!doc.radiation || !!doc.sun;
}

/** Dokument für das Strahlungsmodell: ohne Flächenstrahlung (nur Sonne) ringsum Umgebung. */
export function radiationModelDoc(doc: SceneDocument): SceneDocument {
  if (doc.radiation) return doc;
  const env = { type: "environment" as const };
  return { ...doc, radiation: { boundary: { west: env, east: env, south: env, north: env } } };
}

const heaterShapes = (doc: SceneDocument): Shape[] => doc.shapes.filter((s) => s.role.kind === "heater");

/** Thermostate aller Wärmequellen (Index = Reihenfolge der Wärmequellen, wie `AssembledScene.heaters`). */
export class ThermostatBank {
  private entries: { key: string; ctl: ThermostatController | null; sensor: string }[] = [];
  private u = new Float64Array(0);

  /** Zur Szene passend machen; Regler mit unveränderter Konfiguration behalten ihren Zustand. */
  sync(doc: SceneDocument): void {
    const old = new Map(this.entries.map((e) => [e.key, e]));
    const hs = heaterShapes(doc);
    const u = new Float64Array(hs.length).fill(1);
    this.entries = hs.map((s, i) => {
      const role = s.role as { kind: "heater"; power: number; thermostat?: Thermostat };
      const th = role.thermostat;
      if (!th) return { key: `${s.id}:-`, ctl: null, sensor: "" };
      const key = `${s.id}:${Math.sign(role.power)}:${JSON.stringify(th)}`;
      const prev = old.get(key);
      if (prev?.ctl) {
        u[i] = prev.ctl.output;
        return prev;
      }
      u[i] = 0;
      return { key, ctl: new ThermostatController(th, role.power < 0 ? -1 : 1), sensor: th.sensor };
    });
    this.u = u;
  }

  get active(): boolean {
    return this.entries.some((e) => e.ctl);
  }

  /** Stellgrößen je Wärmequelle (1 = ungeregelt) */
  get outputs(): Float64Array {
    return this.u;
  }

  /** Thermostate je Wärmequelle: Form-ID und Sensor (für Anzeige und Verlauf) */
  get controlled(): { index: number; sensor: string }[] {
    return this.entries.flatMap((e, index) => (e.ctl ? [{ index, sensor: e.sensor }] : []));
  }

  /** Regler mit den Sensorwerten (K) abtasten; h = simulierte Zeit seit dem letzten Aufruf (s). */
  update(read: (sensorId: string) => number | undefined, h: number): Float64Array {
    this.entries.forEach((e, i) => {
      if (!e.ctl) return;
      const T = read(e.sensor);
      if (T === undefined || !Number.isFinite(T)) return;
      this.u[i] = e.ctl.update(T, h);
    });
    return this.u;
  }

  reset(): void {
    this.entries.forEach((e, i) => {
      if (!e.ctl) return;
      e.ctl.reset();
      this.u[i] = 0;
    });
  }
}

export interface CombinedSources {
  A: Float64Array;
  Tb: Float64Array;
  B: Float64Array;
}

/** Zellquellen aus Strahlung, Sonne und Regelkorrektur (f64, CPU-Modus und Orakel der GPU). */
export function combineSources(
  n: number,
  parts: {
    radiation?: { A: Float64Array; Tlin: Float64Array; B: Float64Array } | null;
    sun?: { S: Float64Array; irradiance: number } | null;
    heaters?: { cells: Int32Array; qV: Float64Array; u: Float64Array } | null;
    T: ArrayLike<number>;
  },
): CombinedSources {
  const A = new Float64Array(n);
  const B = new Float64Array(n);
  const Tb = Float64Array.from({ length: n }, (_, p) => parts.T[p] as number);
  const r = parts.radiation;
  if (r) {
    A.set(r.A);
    B.set(r.B);
    Tb.set(r.Tlin);
  }
  const s = parts.sun;
  if (s && s.irradiance !== 0)
    for (let p = 0; p < n; p++) B[p] = (B[p] as number) + s.irradiance * (s.S[p] as number);
  const h = parts.heaters;
  if (h) {
    for (let p = 0; p < n; p++) {
      const k = h.cells[p] as number;
      if (k < 0) continue;
      const u = h.u[k] as number;
      if (u !== 1) B[p] = (B[p] as number) + (u - 1) * (h.qV[p] as number);
    }
  }
  return { A, Tb, B };
}
