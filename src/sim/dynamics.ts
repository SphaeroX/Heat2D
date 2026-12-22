// Dynamische Zellquellen (Task_17), gemeinsam für GPU- und CPU-Laufzeit: Sonnenstand aus der simulierten
// Zeit, Bedarf an einem Strahlungsmodell (Flächenstrahlung oder Sonne), Reglerbank der Thermostate und das
// Zusammensetzen Q_c = A (T_lin − T) + B mit B = B_Strahlung + G₂D·S + (u − 1)·q·V. Aufarbeitung:
// docs/research/Task_17-sonne-thermostat.md, 8. Seit Task_35 auch Thermistor (linearisiert), Zeitprofil
// (Faktor) und Wärmetropfer: docs/research/Task_35-waermetropfer-thermistor.md, 3–5. Kein DOM.

import { expandScene } from "../core/scene/container";
import { scheduleValue } from "../core/scene/schedule";
import { maxShadeSpeed, sceneShades, shadeAt } from "../core/scene/shades";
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
  let lim = doc.sun?.kind === "location" && doc.sun.dayCourse ? SUN_FRAME_DT[mode] : Number.POSITIVE_INFINITY;
  // Task_41: bewegte Verschatter höchstens eine Zellweite je Bild
  const v = doc.sun ? maxShadeSpeed(doc) : 0;
  if (v > 0) lim = Math.min(lim, cellSize(doc) / v);
  return lim;
}

const cellSize = (doc: SceneDocument) =>
  Math.min(doc.domain.width / doc.grid.nx, doc.domain.height / doc.grid.ny);

/**
 * Lageschlüssel der bewegten Verschatter zur Zeit t (Task_41): Lagen auf Zellweiten gerundet. Ändert er sich, wird
 * die Sonnenablage neu gerechnet (`shadesAt`). Leer ohne bewegte Verschatter.
 */
export function shadeStateKey(doc: SceneDocument, t: number): string {
  const h = cellSize(doc);
  const parts: number[] = [];
  for (const s of sceneShades(doc)) {
    if (!s.velocity || (s.velocity.x === 0 && s.velocity.y === 0)) continue;
    const p = shadeAt(doc, s, t);
    parts.push(Math.round(p.x / h), Math.round(p.y / h));
  }
  return parts.join(",");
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

const heaterShapes = (doc: SceneDocument): Shape[] =>
  expandScene(doc).shapes.filter((s) => s.role.kind === "heater");

/**
 * „Stationär lösen“ rechnet nur Leitung: mit Strahlung, Sonne oder Thermostat gibt es kein Ergebnis (CPU-Kern;
 * die GPU-Laufzeit sperrt zusätzlich Strömung, Thermistor und Zeitprofil).
 */
export function steadyBlocked(doc: SceneDocument): boolean {
  return (
    !!doc.radiation ||
    !!doc.sun ||
    heaterShapes(doc).some((s) => s.role.kind === "heater" && !!s.role.thermostat)
  );
}

/** Thermostate aller Wärmequellen (Index = Reihenfolge der Wärmequellen, wie `AssembledScene.heaters`). */
export interface ThermostatBankState {
  u: Float64Array;
  ctl: ({ u: number; integral: number; started: boolean } | null)[];
}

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

  /** Zustand aller Regler und Stellgrößen (Verlauf, Task_26); gilt für dieselbe Szene. */
  capture(): ThermostatBankState {
    return {
      u: Float64Array.from(this.u),
      ctl: this.entries.map((e) => (e.ctl ? e.ctl.capture() : null)),
    };
  }

  restore(s: ThermostatBankState): void {
    if (s.ctl.length !== this.entries.length) return;
    this.entries.forEach((e, i) => {
      const c = s.ctl[i];
      if (e.ctl && c) e.ctl.restore(c);
    });
    this.u = Float64Array.from(s.u);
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
  /**
   * Anteil von A, den implizite f64-Schritte und „stationär lösen“ in die Diagonale nehmen (Thermistor mit α < 0,
   * Task_35); fehlt ohne solche Quellen (bisheriges Verhalten bitgleich).
   */
  Aimp?: Float64Array;
}

/** Thermistor und Zeitprofil je Wärmequelle (Index wie `AssembledScene.heaters`) zur Zeit t. */
export interface HeaterModulation {
  /** Faktor aus dem Zeitprofil (1 ohne Profil) */
  scale: Float64Array;
  /** α, 1/K (0 ohne Thermistor) */
  alpha: Float64Array;
  /** Bezugstemperatur T₀, K */
  reference: Float64Array;
  /** mindestens eine Quelle mit Thermistor oder Zeitprofil */
  active: boolean;
}

export function heaterModulation(doc: SceneDocument, t: number): HeaterModulation {
  const hs = heaterShapes(doc);
  const scale = new Float64Array(hs.length).fill(1);
  const alpha = new Float64Array(hs.length);
  const reference = new Float64Array(hs.length);
  let active = false;
  hs.forEach((s, i) => {
    if (s.role.kind !== "heater") return;
    const { thermistor, schedule } = s.role;
    if (schedule) {
      scale[i] = scheduleValue(schedule, t);
      active = true;
    }
    if (thermistor) {
      alpha[i] = thermistor.alpha;
      reference[i] = thermistor.reference;
      active = true;
    }
  });
  return { scale, alpha, reference, active };
}

/** Wärmetropfer (Task_35): Kreis um (x, y) mit Radius r (m), Leistung P (W/m, negativ = kühlen). */
export interface HeatBrush {
  x: number;
  y: number;
  radius: number;
  power: number;
}

/**
 * Zellquellen des Wärmetropfers, W/m je Zelle: P gleichmäßig auf die freien Zellen, deren Mittelpunkt in der
 * Kreisscheibe liegt (Σ = P); keine solche Zelle → die Zelle unter dem Mittelpunkt (falls frei).
 */
export function brushSources(
  grid: { nx: number; ny: number; dx: number; dy: number },
  fixed: ArrayLike<number>,
  b: HeatBrush,
): Float64Array {
  const { nx, ny, dx, dy } = grid;
  const out = new Float64Array(nx * ny);
  const r2 = b.radius * b.radius;
  const i0 = Math.max(0, Math.floor((b.x - b.radius) / dx));
  const i1 = Math.min(nx - 1, Math.floor((b.x + b.radius) / dx));
  const j0 = Math.max(0, Math.floor((b.y - b.radius) / dy));
  const j1 = Math.min(ny - 1, Math.floor((b.y + b.radius) / dy));
  const hit: number[] = [];
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const p = j * nx + i;
      if (fixed[p] === 1) continue;
      const ex = (i + 0.5) * dx - b.x;
      const ey = (j + 0.5) * dy - b.y;
      if (ex * ex + ey * ey <= r2) hit.push(p);
    }
  if (hit.length === 0) {
    const i = Math.floor(b.x / dx);
    const j = Math.floor(b.y / dy);
    if (i >= 0 && i < nx && j >= 0 && j < ny && fixed[j * nx + i] !== 1) hit.push(j * nx + i);
  }
  const w = b.power / Math.max(1, hit.length);
  if (hit.length > 0) for (const p of hit) out[p] = w;
  return out;
}

/** Zellquellen aus Strahlung, Sonne und Regelkorrektur (f64, CPU-Modus und Orakel der GPU). */
export function combineSources(
  n: number,
  parts: {
    radiation?: { A: Float64Array; Tlin: Float64Array; B: Float64Array } | null;
    sun?: { S: Float64Array; irradiance: number } | null;
    heaters?: {
      cells: Int32Array;
      qV: Float64Array;
      u: Float64Array;
      /** Thermistor und Zeitprofil je Quelle (Task_35), optional */
      alpha?: Float64Array;
      reference?: Float64Array;
      scale?: Float64Array;
    } | null;
    /** Wärmetropfer je Zelle, W/m (Task_35) */
    brush?: Float64Array | null;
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
  let Aimp: Float64Array | undefined;
  if (h) {
    for (let p = 0; p < n; p++) {
      const k = h.cells[p] as number;
      if (k < 0) continue;
      const U = (h.u[k] as number) * (h.scale ? (h.scale[k] as number) : 1);
      const a = h.alpha ? (h.alpha[k] as number) : 0;
      const qV = h.qV[p] as number;
      if (a === 0) {
        // bisheriger Weg (bitgleich): Korrektur (u − 1)·q·V
        if (U !== 1) B[p] = (B[p] as number) + (U - 1) * qV;
        continue;
      }
      // Thermistor: Q = g·max(0, f), linearisiert um T_b (Aufarbeitung Task_35, 3)
      const g = U * qV;
      const f = 1 + a * ((Tb[p] as number) - (h.reference?.[k] as number));
      if (!(f > 0)) {
        B[p] = (B[p] as number) - qV;
        continue;
      }
      B[p] = (B[p] as number) + g * f - qV;
      if (a < 0) {
        const ai = -g * a;
        A[p] = (A[p] as number) + ai;
        Aimp ??= new Float64Array(n);
        Aimp[p] = ai;
      }
    }
  }
  const br = parts.brush;
  if (br) for (let p = 0; p < n; p++) if (br[p] !== 0) B[p] = (B[p] as number) + (br[p] as number);
  return Aimp ? { A, Tb, B, Aimp } : { A, Tb, B };
}
