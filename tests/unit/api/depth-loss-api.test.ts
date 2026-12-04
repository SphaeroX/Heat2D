// Task_36: Tiefenverlust und Randprofil über die Kommando-API (Einheiten wie im Inspector, Profil in SI).
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { FakeHost } from "./fake-host";

const setup = () => {
  const host = new FakeHost();
  return { host, api: new HeatApi(host) };
};

describe("scene.setDepthLoss", () => {
  it("setzt h und T∞ mit Einheiten, h = 0 schaltet aus", async () => {
    const { api, host } = setup();
    const r = await api.call("scene.setDepthLoss", { h: 12, Tinf: "10 °C" });
    expect(r).toMatchObject({ ok: true });
    expect(host.doc().depthLoss?.h).toBe(12);
    expect(host.doc().depthLoss?.Tinf).toBeCloseTo(283.15, 9);
    // T∞ fehlt: bisheriger Wert bleibt
    await api.call("scene.setDepthLoss", { h: 20 });
    expect(host.doc().depthLoss).toEqual({ h: 20, Tinf: host.doc().depthLoss?.Tinf });
    await api.call("scene.setDepthLoss", { h: 0 });
    expect(host.doc().depthLoss).toBeUndefined();
    expect(await api.call("scene.setDepthLoss", { h: -1 })).toMatchObject({ ok: false });
  });
});

describe("scene.setBoundary mit Profil", () => {
  it("übernimmt das Profil in SI, lehnt fallende Positionen ab", async () => {
    const { api, host } = setup();
    const ok = await api.call("scene.setBoundary", {
      side: "south",
      type: "dirichlet",
      T: 300,
      profile: [
        [0, 300],
        [0.2, 360],
      ],
    });
    expect(ok).toMatchObject({ ok: true });
    expect(host.doc().boundary.south).toEqual({
      type: "dirichlet",
      T: 300,
      profile: [
        [0, 300],
        [0.2, 360],
      ],
    });
    const bad = await api.call("scene.setBoundary", {
      side: "south",
      type: "dirichlet",
      T: 300,
      profile: [
        [0.2, 300],
        [0.1, 360],
      ],
    });
    expect(bad).toMatchObject({ ok: false });
  });
});
