// Desktop-Hülle (Task_22): Rauchtest der Tauri-App. Startet die Rust-Seite mit `--smoke=<datei>`, rechnet die
// App einige Bilder, prüft WebGPU in WebView2 (Rechenwerk, Adapter, ISO 10211 Fall 1 auf der GPU) und meldet
// das Ergebnis zurück; die App beendet sich danach.

import type { HeatApi } from "../api/api";
import { judge, VALIDATION_CASES } from "../validation/cases";

export const isTauri = (): boolean => "__TAURI_INTERNALS__" in globalThis;

export interface SmokeInfo {
  device: GPUDevice | null;
  adapter: string | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function desktopSmoke(api: HeatApi, info: () => SmokeInfo): Promise<void> {
  if (!isTauri()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  if (!(await invoke<boolean>("smoke_mode"))) return;
  const report: Record<string, unknown> = { webgpu: "gpu" in navigator, userAgent: navigator.userAgent };
  let ok = false;
  try {
    api.callSync("sim.play");
    const t0 = performance.now();
    let st = { backend: null as string | null, stepCount: 0, simTime: 0 };
    while (performance.now() - t0 < 90_000) {
      const r = api.callSync("sim.status");
      if (r.ok) st = r.value as typeof st;
      if (st.backend && st.stepCount >= 50 && st.simTime > 0) break;
      await sleep(200);
    }
    Object.assign(report, {
      backend: st.backend,
      steps: st.stepCount,
      simTime: st.simTime,
      adapter: info().adapter,
    });
    ok = st.stepCount >= 50 && st.simTime > 0;
    const dev = info().device;
    const iso = VALIDATION_CASES.find((c) => c.id === "iso-1");
    if (dev && iso) {
      const r = await iso.run({ device: dev, mode: "accurate" });
      const j = judge(iso, r.measured);
      report.iso10211case1 = { maxDeviationK: r.measured, ok: j.ok };
      ok &&= j.ok;
    }
  } catch (e) {
    report.error = (e as Error).message;
    ok = false;
  }
  report.ok = ok;
  await invoke("smoke_done", { report: JSON.stringify(report, null, 2), ok });
}
