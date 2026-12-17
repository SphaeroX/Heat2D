// Vorbau der GPU-Pipelines (Task_68). Startsatz: alles, was die Laufzeit beim Aufbau anlegt (Feld, Overlays,
// Rasterung, Sensoren, Leitungsschritt, Reduktion) – die Laufzeit startet erst, wenn er bereit ist; die Übersetzung
// läuft parallel in Worker-Threads des GPU-Prozesses, ohne dessen Hauptthread (und damit das Bild) zu blockieren.
// Leerlaufsatz: Strömung, Mehrgitter, Kopplung, Skalare, Strahlung, implizit/stationär, Feuchte-Ansicht – direkt
// danach im Hintergrund, damit das erste Einschalten nicht stockt. Schlüssel und Deskriptoren kommen aus den Modulen.

import { fieldRendererPipelines } from "../render/field-renderer";
import { flowOverlayPipelines } from "../render/flow-overlay";
import { overlayPipelines } from "../render/overlay";
import { CONVECTION_PIPELINES } from "../sim/gpu/convection";
import { FLOW_PIPELINES } from "../sim/gpu/flow";
import { HEAT_EXTRA_PIPELINES, HEAT_PIPELINES } from "../sim/gpu/heat-solver";
import { HUMIDITY_VIEW_PIPELINES } from "../sim/gpu/humidity-view";
import { MULTIGRID_PIPELINES } from "../sim/gpu/multigrid";
import { type PipelineRecipe, type PrewarmResult, prewarmPipelines } from "../sim/gpu/pipelines";
import { RADIATION_PIPELINES } from "../sim/gpu/radiation";
import { REDUCE_PIPELINES } from "../sim/gpu/reduce";
import { SCALAR_PIPELINES } from "../sim/gpu/scalar";
import { SENSOR_PIPELINES } from "../sim/gpu/sensor-probe";
import { RASTER_PIPELINES } from "../sim/raster/raster-gpu";

/** Pipelines, die der Aufbau der Laufzeit braucht (vor dem ersten Feldbild) */
export function startupPipelines(format: GPUTextureFormat): PipelineRecipe[] {
  return [
    // Rasterung zuerst: mit Abstand die längste Übersetzung (FXC ≈ 1 s), alle laufen parallel
    ...RASTER_PIPELINES,
    ...fieldRendererPipelines(format),
    ...HEAT_PIPELINES,
    ...REDUCE_PIPELINES,
    ...SENSOR_PIPELINES,
    ...overlayPipelines(format),
    ...flowOverlayPipelines(format),
  ];
}

/** Pipelines, die erst mit Strömung, Strahlung, Skalaren, implizit/stationär oder Feuchte gebraucht werden */
export function laterPipelines(_format: GPUTextureFormat): PipelineRecipe[] {
  return [
    ...MULTIGRID_PIPELINES,
    ...FLOW_PIPELINES,
    ...CONVECTION_PIPELINES,
    ...SCALAR_PIPELINES,
    ...RADIATION_PIPELINES,
    ...HEAT_EXTRA_PIPELINES,
    ...HUMIDITY_VIEW_PIPELINES,
  ];
}

/** Längste Wartezeit auf den Startsatz; danach startet die Laufzeit trotzdem (synchroner Weg wie vor Task_68). */
export const STARTUP_WARMUP_TIMEOUT_MS = 15_000;

/**
 * Startsatz vorbauen und abwarten (höchstens `timeoutMs`), Leerlaufsatz danach im Hintergrund anstoßen.
 * Wirft nie. @returns Ergebnis des Startsatzes (null bei Zeitüberschreitung)
 */
export async function warmUpPipelines(
  device: GPUDevice,
  format: GPUTextureFormat,
  timeoutMs = STARTUP_WARMUP_TIMEOUT_MS,
): Promise<PrewarmResult | null> {
  const start = prewarmPipelines(device, startupPipelines(format));
  // Leerlaufsatz erst nach dem Startsatz: die Worker-Threads gehören zuerst den Pipelines des ersten Bilds
  void start.then(() => prewarmPipelines(device, laterPipelines(format)));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((r) => {
    timer = setTimeout(() => r(null), timeoutMs);
  });
  try {
    return await Promise.race([start, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
