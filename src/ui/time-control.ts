// Zeit-Betriebsarten und Zeitraffer (Task_15). Kein DOM.
//
// Betriebsarten (docs/design.md, Zeitsteuerung):
// - „transient“: gemeinsame Uhr; mit Strömung gekoppelte Teilschritte (Task_14).
// - „conduction“ (Leitungs-Zeitraffer): Strömung angehalten (Feld eingefroren, transportiert keine Wärme),
//   die Temperatur läuft nur mit Wärmeleitung und großen Schritten (RKL2) – für langsame Wände.
// - stationär: Knopf „stationär lösen“ (Task_11), ohne Uhr.
// Zeitraffer: Ziel-Echtzeitfaktor ×1 … ×1000 oder „max“ (so schnell das Bildbudget erlaubt).

export type TimeMode = "transient" | "conduction";
export type SpeedSetting = 1 | 10 | 100 | 1000 | "max";

export const SPEED_OPTIONS: readonly SpeedSetting[] = [1, 10, 100, 1000, "max"];
export const TIME_SETTINGS_STORAGE_KEY = "heat2d.time";

/** längste Wandzeit, die ein Bild zählt (Tab im Hintergrund, Haltepunkt): sonst springt die Uhr */
const MAX_WALL_DT = 0.1;

export function parseSpeedSetting(v: unknown): SpeedSetting {
  if (v === "max") return "max";
  const n = typeof v === "string" ? Number(v) : v;
  return (SPEED_OPTIONS as readonly unknown[]).includes(n) ? (n as SpeedSetting) : "max";
}

export function parseTimeMode(v: unknown): TimeMode {
  return v === "conduction" ? "conduction" : "transient";
}

/**
 * Wie viele Schritte dieses Bild rechnet, damit die simulierte Zeit im Mittel mit Faktor F gegenüber der
 * Wandzeit läuft. Rückstand wird nachgeholt, solange das Bildbudget reicht; reicht es nicht, verfällt er
 * (die Simulation läuft sichtbar langsamer, der erreichte Faktor steht in der Zeitanzeige).
 */
export class SpeedGovernor {
  private debt = 0;

  /**
   * @param speed Ziel-Echtzeitfaktor oder „max“
   * @param wallDt Wandzeit seit dem letzten Bild, s
   * @param stepDt simulierte Zeit je Schritt, s (NaN = noch unbekannt)
   * @param maxSteps Schritte, die das Bildbudget erlaubt
   */
  steps(speed: SpeedSetting, wallDt: number, stepDt: number, maxSteps: number): number {
    if (speed === "max") {
      this.debt = 0;
      return maxSteps;
    }
    if (!(stepDt > 0)) {
      this.debt = 0;
      return Math.min(1, maxSteps);
    }
    const wall = Math.min(Math.max(wallDt, 0), MAX_WALL_DT);
    this.debt += speed * wall;
    const n = Math.min(Math.floor((this.debt / stepDt) * (1 + 1e-9)), maxSteps);
    this.debt -= n * stepDt;
    if (n >= maxSteps) this.debt = Math.min(this.debt, stepDt);
    if (this.debt < 0) this.debt = 0;
    return n;
  }

  reset(): void {
    this.debt = 0;
  }
}

export { type ConvectionState, convectionOff, type RuntimeWarning, runtimeWarnings } from "../sim/modes";
