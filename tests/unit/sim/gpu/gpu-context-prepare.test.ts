import { describe, expect, it } from "vitest";
import { createGpuContext } from "../../../../src/sim/gpu/gpu-context";

// Task_68: Bereit-Zustand. `prepare` (Pipeline-Vorbau) läuft vor der Rückgabe des Kontexts und nach einem
// Geräteverlust vor `onRestored` – die Laufzeit baut erst auf, wenn die Pipelines des neuen Device vorliegen.
// Ein Fehler in `prepare` hält den Start nicht auf.

interface FakeDevice {
  id: number;
  lost: Promise<GPUDeviceLostInfo>;
  loseNow: () => void;
  destroy: () => void;
}

function fakeGpu() {
  const devices: FakeDevice[] = [];
  let id = 0;
  const adapter = {
    features: new Set<string>(),
    limits: {
      maxStorageBufferBindingSize: 1,
      maxBufferSize: 1,
      maxComputeWorkgroupSizeX: 1,
      maxComputeInvocationsPerWorkgroup: 1,
    },
    info: { vendor: "v", architecture: "a", description: "", device: "", isFallbackAdapter: false },
    requestDevice: async () => {
      let resolveLost: (i: GPUDeviceLostInfo) => void = () => {};
      const d: FakeDevice = {
        id: ++id,
        lost: new Promise((r) => {
          resolveLost = r;
        }),
        loseNow: () => resolveLost({ reason: "unknown", message: "test" } as GPUDeviceLostInfo),
        destroy: () => resolveLost({ reason: "destroyed", message: "" } as GPUDeviceLostInfo),
      };
      devices.push(d);
      return d as unknown as GPUDevice;
    },
  };
  return { devices, nav: { gpu: { requestAdapter: async () => adapter } as unknown as GPU } };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const idOf = (d: GPUDevice) => (d as unknown as FakeDevice).id;

describe("GPU-Kontext: Vorbereitung je Device (Task_68)", () => {
  it("prepare läuft vor der Rückgabe und vor onRestored, je neuem Device", async () => {
    const g = fakeGpu();
    const events: string[] = [];
    let release: () => void = () => {};
    const ctx = await createGpuContext(g.nav, {
      prepare: async (d) => {
        events.push(`prepare:${idOf(d)}`);
        if (idOf(d) === 2) await new Promise<void>((r) => (release = r));
        events.push(`ready:${idOf(d)}`);
      },
    });
    if (ctx.kind !== "ok") throw new Error("erwartet ok");
    expect(events).toEqual(["prepare:1", "ready:1"]);
    ctx.onRestored((d) => events.push(`restored:${idOf(d)}`));
    g.devices[0]?.loseNow();
    for (let k = 0; k < 4; k++) await tick();
    // Vorbau des neuen Device läuft noch: noch keine Meldung
    expect(events).toEqual(["prepare:1", "ready:1", "prepare:2"]);
    release();
    for (let k = 0; k < 4; k++) await tick();
    expect(events).toEqual(["prepare:1", "ready:1", "prepare:2", "ready:2", "restored:2"]);
  });

  it("Fehler in prepare hält den Start nicht auf", async () => {
    const g = fakeGpu();
    const ctx = await createGpuContext(g.nav, {
      prepare: async () => {
        throw new Error("Vorbau gescheitert");
      },
    });
    expect(ctx.kind).toBe("ok");
  });

  it("dispose während prepare nach Geräteverlust: kein restored", async () => {
    const g = fakeGpu();
    let release: () => void = () => {};
    const ctx = await createGpuContext(g.nav, {
      prepare: async (d) => {
        if (idOf(d) === 2) await new Promise<void>((r) => (release = r));
      },
    });
    if (ctx.kind !== "ok") throw new Error("erwartet ok");
    let restored = 0;
    ctx.onRestored(() => restored++);
    g.devices[0]?.loseNow();
    for (let k = 0; k < 4; k++) await tick();
    ctx.dispose();
    release();
    for (let k = 0; k < 4; k++) await tick();
    expect(restored).toBe(0);
  });
});
