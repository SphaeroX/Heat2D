// Thermostat (Task_17): Zweipunktregler mit Hysterese und PI-Regler mit Klemmen als Anti-Windup, Stellgröße
// u ∈ [0, 1] skaliert die Leistung einer Wärmequelle. Abgetastet je Bild in simulierter Zeit. Formeln und
// Orakel: docs/research/Task_17-sonne-thermostat.md, 6. Kein DOM.

import type { Thermostat } from "../core/scene/types";

export class ThermostatController {
  private u = 0;
  private integral = 0;
  private started = false;

  /**
   * @param cfg Regler der Szene
   * @param sign +1 = Heizen (Leistung > 0), −1 = Kühlen (Leistung < 0): Regelabweichung gespiegelt
   */
  constructor(
    readonly cfg: Thermostat,
    private readonly sign: 1 | -1,
  ) {}

  /** zuletzt ausgegebene Stellgröße */
  get output(): number {
    return this.u;
  }

  /** Neue Stellgröße aus der gemessenen Temperatur T (K) für das folgende Intervall der Länge h (s). */
  update(T: number, h: number): number {
    const c = this.cfg;
    if (!Number.isFinite(T)) return this.u;
    const e = this.sign * (c.setpoint - T);
    if (c.mode === "onOff") {
      const half = 0.5 * c.hysteresis;
      if (!this.started) this.u = e > 0 ? 1 : 0;
      else if (e >= half) this.u = 1;
      else if (e <= -half) this.u = 0;
      this.started = true;
      return this.u;
    }
    const ua = c.kp * e + this.integral;
    const u = Math.min(1, Math.max(0, ua));
    // Klemmen: nicht weiter integrieren, solange gesättigt und die Abweichung die Sättigung verstärkt
    const windup = (ua > 1 && e > 0) || (ua < 0 && e < 0);
    if (!windup && h > 0) this.integral += (c.kp / c.ti) * h * e;
    this.started = true;
    this.u = u;
    return u;
  }

  /** Reglerzustand für den Verlauf (Task_26) */
  capture(): { u: number; integral: number; started: boolean } {
    return { u: this.u, integral: this.integral, started: this.started };
  }

  restore(s: { u: number; integral: number; started: boolean }): void {
    this.u = s.u;
    this.integral = s.integral;
    this.started = s.started;
  }

  reset(): void {
    this.u = 0;
    this.integral = 0;
    this.started = false;
  }
}

/** Größte simulierte Zeit je Bild, solange ein Thermostat aktiv ist (Abtastung, Aufarbeitung 6.4), s. */
export const THERMOSTAT_FRAME_DT = 10;
