// Sonne und Thermostat im Editor (Task_17): Vorgaben beim Einschalten und Moduswechsel. Standardwerte nach
// docs/research/Task_17-sonne-thermostat.md (Zweipunkt 20 °C / 1 K wie Energy2D, PI K_p = 0,5 1/K, T_i = 600 s).
import type { SceneDocument, Sensor, SunSettings, Thermostat } from "../../core/scene/types";

const D = Math.PI / 180;

export function defaultSun(kind: SunSettings["kind"]): SunSettings {
  if (kind === "angle") return { kind, angle: 45 * D, irradiance: 800 };
  return {
    kind,
    start: "2026-06-21T10:00:00Z",
    latitude: 52.52 * D,
    longitude: 13.405 * D,
    planeAzimuth: 180 * D,
    dni: 800,
    dayCourse: true,
  };
}

export function thermostatWithMode(
  mode: Thermostat["mode"],
  old: Thermostat | undefined,
  sensor: string,
): Thermostat {
  if (old?.mode === mode) return old;
  const setpoint = old?.setpoint ?? 293.15;
  const s = old?.sensor ?? sensor;
  return mode === "onOff"
    ? { sensor: s, mode, setpoint, hysteresis: 1 }
    : { sensor: s, mode, setpoint, kp: 0.5, ti: 600 };
}

/** Sensoren, die eine Temperatur messen (Thermostat-Eingang) */
export function temperatureSensors(doc: SceneDocument): Sensor[] {
  return (doc.sensors ?? []).filter((s) => s.kind === "thermometer" || s.kind === "areaMean");
}
