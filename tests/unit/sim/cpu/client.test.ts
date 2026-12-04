import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { CpuClient, type WorkerLike } from "../../../../src/sim/cpu/client";
import { createCpuHost } from "../../../../src/sim/cpu/host";
import type { FromWorker, ToWorker } from "../../../../src/sim/cpu/protocol";
import { SingularProblemError } from "../../../../src/sim/ref/implicit";
import { sampleScene } from "../../core/scene/fixtures";

// Task_12: Nachrichtenweg Haupt-Thread ↔ Worker ohne echten Worker (Brücke im selben Thread, asynchron
// wie postMessage). Der echte Modul-Worker wird im Browser-Test geprüft.

function bridge(): { client: CpuClient; sent: ToWorker[]; transfers: Transferable[][] } {
  const sent: ToWorker[] = [];
  const transfers: Transferable[][] = [];
  let host: ((m: ToWorker) => void) | null = null;
  const worker: WorkerLike = {
    onmessage: null,
    postMessage(msg) {
      sent.push(msg);
      setTimeout(() => host?.(structuredClone(msg)), 0);
    },
    terminate() {
      host = null;
    },
  };
  host = createCpuHost((msg: FromWorker, transfer) => {
    transfers.push(transfer ?? []);
    setTimeout(() => worker.onmessage?.({ data: msg } as MessageEvent<FromWorker>), 0);
  });
  return { client: new CpuClient(worker), sent, transfers };
}

describe("CpuClient + Worker-Host", () => {
  it("Szene, Schritte, Sensoren und Bild in Eingangsreihenfolge; θ und Pfeile als Transferable", async () => {
    const { client, transfers } = bridge();
    const doc = sampleScene();
    client.probe([{ kind: "thermometer", x: 0.1, y: 0.05 }]);
    const info = await client.scene(doc, true);
    expect(info.grid).toEqual({ nx: 40, ny: 20 });
    const f = await client.frame({ steps: 2, arrows: { s: 4, a0: 0, b0: 0, na: 10, nb: 5 } });
    expect(f?.stepCount).toBe(2);
    expect(f?.sensors.length).toBe(1);
    expect(Number.isFinite(f?.sensors[0])).toBe(true);
    expect(f?.arrows?.length).toBe(200);
    const last = transfers.at(-1) ?? [];
    expect(last.length).toBe(2);
    expect(last[0]).toBe(f?.theta.buffer);
    client.destroy();
  });

  it("stationär lösen mit Fortschritt; Rückgängig stellt das Feld wieder her", async () => {
    const { client } = bridge();
    await client.scene(sampleScene(), true);
    const before = await client.frame({ steps: 1, arrows: null });
    const progress: number[] = [];
    const r = await client.steady(1e-6, (p) => progress.push(p));
    expect(r.converged).toBe(true);
    expect(progress.length).toBeGreaterThan(0);
    client.restore();
    const after = await client.frame({ steps: 0, arrows: null });
    expect(Array.from(after?.theta ?? [])).toEqual(Array.from(before?.theta ?? []));
    expect(after?.time).toBeCloseTo(before?.time ?? Number.NaN, 12);
    client.destroy();
  });

  it("Fehler kommen als abgelehnte Promise an (SingularProblemError bleibt erkennbar)", async () => {
    const { client } = bridge();
    const doc: SceneDocument = {
      ...sampleScene(),
      shapes: [],
      boundary: {
        west: { type: "adiabatic" },
        east: { type: "adiabatic" },
        south: { type: "adiabatic" },
        north: { type: "adiabatic" },
      },
    };
    await client.scene(doc, true);
    await expect(client.steady(undefined)).rejects.toBeInstanceOf(SingularProblemError);
    // danach geht es normal weiter
    expect((await client.frame({ steps: 1, arrows: null }))?.stepCount).toBe(1);
    client.destroy();
  });

  it("ohne Szene liefert ein Bild null", async () => {
    const { client } = bridge();
    expect(await client.frame({ steps: 3, arrows: null })).toBeNull();
    client.destroy();
  });
  it("Verlauf (Task_26): Budget, Sichern, Spulen, Kürzen, Leeren über den Worker", async () => {
    const { client } = bridge();
    await client.scene(sampleScene(), true);
    let r = await client.history({ op: "budget", bytes: 64 * 2 ** 20 });
    expect(r.info.supported).toBe(true);
    const a = await client.frame({ steps: 3, arrows: null });
    r = await client.history({ op: "capture" });
    const first = r.entry?.id as number;
    expect(r.entry?.time).toBeCloseTo(a?.time ?? Number.NaN, 12);
    await client.frame({ steps: 5, arrows: null });
    r = await client.history({ op: "capture" });
    expect(r.info.entries.length).toBe(2);
    r = await client.history({ op: "restore", entry: first });
    expect(r.entry?.id).toBe(first);
    const b = await client.frame({ steps: 0, arrows: null });
    expect(b?.time).toBeCloseTo(a?.time ?? Number.NaN, 12);
    expect(Array.from(b?.theta ?? [])).toEqual(Array.from(a?.theta ?? []));
    r = await client.history({ op: "truncate", entry: first });
    expect(r.info.entries.map((e) => e.id)).toEqual([first]);
    r = await client.history({ op: "restore", entry: 999 });
    expect(r.entry).toBeNull();
    r = await client.history({ op: "clear" });
    expect(r.info.entries).toEqual([]);
    client.destroy();
  });
});
