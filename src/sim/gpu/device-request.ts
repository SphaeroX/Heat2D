/** Device mit den Features, die Heat2D nutzt (timestamp-query für den Profiler, Task_64), wenn vorhanden. */
export function requestHeat2dDevice(adapter: GPUAdapter): Promise<GPUDevice> {
  const requiredFeatures: GPUFeatureName[] = adapter.features.has("timestamp-query")
    ? ["timestamp-query"]
    : [];
  return adapter.requestDevice({ label: "heat2d", requiredFeatures });
}
