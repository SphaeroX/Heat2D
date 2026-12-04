// Task_41: Zeitsteuerung bewegter Verschatter. Orakel: Bildgrenze = Zellweite / größte Geschwindigkeit (nur mit
// Sonne), Lageschlüssel ändert sich genau beim Überschreiten einer Zellweite; kopflos (CPU) folgt die zugeführte
// Sonnenenergie beim Durchzug einer Wolke dem Integral ∫ G·(L − (1 − τ)·Überlappung(t)) dt.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import type { Material, SceneDocument, SunShade } from "../../../src/core/scene/types";
import { shadeStateKey, sunFrameLimit } from "../../../src/sim/dynamics";
import { MAT, scene, shape } from "./raster/helpers";

const black: Material = { name: "Schwarz", k: 1, rho: 1000, cp: 1000, phase: "solid", solarAbsorptance: 1 };
const cloud: SunShade = {
  id: "V1",
  name: "Wolke",
  kind: "custom",
  x: 0,
  y: 0.4,
  width: 0.2,
  height: 0.05,
  transmittance: 0.2,
  velocity: { x: 0.1, y: 0 },
};

function doc(withSun = true): SceneDocument {
  const plate = shape(
    { kind: "rect", width: 0.4, height: 0.05 },
    { x: 0.5, y: 0.025 },
    { material: "black" },
  );
  return {
    ...scene({ domain: { width: 1, height: 0.5 }, grid: { nx: 40, ny: 20 }, shapes: [plate] }),
    background: { material: "air" },
    materials: { ...(MAT as Record<string, Material>), black },
    sunShades: [cloud],
    ...(withSun ? { sun: { kind: "angle", angle: Math.PI / 2, irradiance: 100 } } : {}),
  } as SceneDocument;
}

describe("Bildgrenze und Lageschlüssel", () => {
  it("Grenze = Zellweite / v nur mit Sonne", () => {
    expect(sunFrameLimit(doc(), "interactive")).toBeCloseTo(0.025 / 0.1, 12);
    expect(sunFrameLimit(doc(false), "interactive")).toBe(Number.POSITIVE_INFINITY);
  });

  it("Schlüssel ändert sich erst nach einer Zellweite", () => {
    const d = doc();
    const k0 = shadeStateKey(d, 0);
    expect(shadeStateKey(d, 0.1)).toBe(k0);
    expect(shadeStateKey(d, 0.26)).not.toBe(k0);
    expect(shadeStateKey({ ...d, sunShades: [{ ...cloud, velocity: undefined }] }, 50)).toBe(
      shadeStateKey({ ...d, sunShades: [{ ...cloud, velocity: undefined }] }, 0),
    );
  });
});

describe("Durchzug kopflos", () => {
  it("zugeführte Sonnenenergie = ∫ G·(L − (1 − τ)·Überlappung) dt (± 1 %)", async () => {
    const host = new HeadlessHost(doc());
    const api = new HeatApi(host);
    host.attach(api);
    await host.ready();
    const r = await api.call("sim.runFor", { duration: 10 });
    if (!r.ok) throw new Error(r.error.message);
    const s = host.stats();
    const t = s?.simTime ?? 0;
    // Überlappung der Wolke [x − 0,1; x + 0,1], x = 0,1 t, mit der Platte [0,3; 0,7]
    const overlap = (x: number) => Math.max(0, Math.min(x + 0.1, 0.7) - Math.max(x - 0.1, 0.3));
    let want = 0;
    const N = 20000;
    for (let k = 0; k < N; k++) {
      const tk = ((k + 0.5) / N) * t;
      want += (100 * (0.4 - 0.8 * overlap(0.1 * tk)) * t) / N;
    }
    const got = s?.energy?.supplied.radiation ?? 0;
    expect(Math.abs(got - want) / want).toBeLessThan(0.01);
  });
});
